"""An agent that looks for the best affordable dates.

Gemini decides what to search next. Code owns every date, price and total, limits the
searches, and checks the final answer, so the model cannot invent a price.
"""
import asyncio
import json
import logging
import re
from datetime import date, timedelta
from typing import AsyncGenerator, Optional

import googlemaps
import httpx
from google import genai
from google.genai import types
from pydantic import Field

from .. import prices
from ..best_time import BestTimeRequest, evaluate, load_conditions, pick_best
from ..schedule import stop_per_day
from .llm import MODEL

logger = logging.getLogger(__name__)

MAX_SEARCHES = 20
MAX_TURNS = 10
MAX_REJECTIONS = 2
DATES_TO_COMPARE = 3
DEFAULT_MIN_RATING = 4.0
NAMED_HOTELS = 2  # priced one by one when searching a whole area finds nothing


class PriceRequest(BestTimeRequest):
    flying_from: Optional[str] = Field(default=None, max_length=200)
    travelers: int = Field(default=1, ge=1, le=8)
    budget: Optional[int] = Field(default=None, ge=1)


SYSTEM_PROMPT = """You find the best affordable dates for a trip by searching live prices with your tools.

How to work:
- Start with the most promising dates from the shortlist and call several tools at once to save time.
- A date only counts once it has every price it needs: flights (if required) and a hotel for every stay.
- Compare at least three dates. Searches are limited, so spend them where they can change the answer.
- For flights, list every sensible airport within about 90 minutes of each end in one search.
- If everything is over budget, adapt: try other start dates in the allowed range (midweek departures are often
  cheaper, holidays dearer), or a lower min_rating for hotels, which reuses results and is usually free.
- Weigh price against the date score (weather and crowds). Do not chase a tiny saving on a much worse date.
- When you have enough, call recommend. Never write prices or totals in the reason; they are added for you."""

TOOLS = [
    types.Tool(
        function_declarations=[
            types.FunctionDeclaration(
                name="search_flights",
                description="Cheapest round trip for the whole group, leaving on start_date and returning on the last day.",
                parameters_json_schema={
                    "type": "object",
                    "properties": {
                        "start_date": {"type": "string", "description": "YYYY-MM-DD"},
                        "from_airports": {"type": "array", "items": {"type": "string"}, "description": "IATA codes"},
                        "to_airports": {"type": "array", "items": {"type": "string"}, "description": "IATA codes"},
                    },
                    "required": ["start_date", "from_airports", "to_airports"],
                },
            ),
            types.FunctionDeclaration(
                name="search_hotels",
                description="Cheapest well-rated hotel for one stay of the trip.",
                parameters_json_schema={
                    "type": "object",
                    "properties": {
                        "start_date": {"type": "string", "description": "Trip start date, YYYY-MM-DD"},
                        "stay": {"type": "integer", "description": "Stay number from the trip description"},
                        "min_rating": {"type": "number", "description": "Lowest guest rating, 3.0 to 4.5. Default 4.0"},
                    },
                    "required": ["start_date", "stay"],
                },
            ),
            types.FunctionDeclaration(
                name="recommend",
                description="Finish with the best overall start date.",
                parameters_json_schema={
                    "type": "object",
                    "properties": {
                        "start_date": {"type": "string", "description": "YYYY-MM-DD"},
                        "reason": {"type": "string", "description": "1-2 sentences for the traveler, without prices"},
                    },
                    "required": ["start_date", "reason"],
                },
            ),
        ]
    )
]


class ToolError(Exception):
    """Sent back to the model so it can correct itself."""


class PriceHunt:
    """Everything known so far, and the only way the model can act."""

    def __init__(self, gmaps: googlemaps.Client, http: httpx.AsyncClient, request: PriceRequest, conditions: dict, limit: int):
        self.gmaps = gmaps
        self.http = http
        self.request = request
        self.conditions = conditions
        self.limit = limit
        self.used = 0
        self.running: dict[str, asyncio.Task] = {}
        self.known_hotels: dict[int, asyncio.Task] = {}
        self.flights: dict[date, dict | None] = {}
        self.hotels: dict[tuple[date, int], dict | None] = {}
        self.stays = self._plan_stays()

    def _plan_stays(self) -> list[dict]:
        """One entry per hotel booking. The last day has no night."""
        request = self.request
        nights = stop_per_day(request.days, len(request.destinations), request.destination_days or [])[:-1]
        stays: list[dict] = []
        for night, stop in enumerate(nights):
            if stays and stays[-1]["stop"] == stop:
                stays[-1]["nights"] += 1
            else:
                stays.append({"stop": stop, "first_night": night, "nights": 1})
        return stays

    # ── Tools ──

    def parse_start(self, value: object) -> date:
        try:
            start = date.fromisoformat(str(value))
        except ValueError:
            raise ToolError("start_date must be YYYY-MM-DD.") from None
        last = self.request.latest - timedelta(days=self.request.days - 1)
        if not self.request.earliest <= start <= last:
            raise ToolError(f"start_date must be from {self.request.earliest} to {last}.")
        return start

    async def _search(self, params: dict) -> dict:
        """Run each distinct search once; cached results are free."""
        key = json.dumps(params, sort_keys=True)
        if key not in self.running:
            cached = prices.read_cache(params)
            if cached is not None:
                return cached
            if self.used >= self.limit:
                raise ToolError("No searches left. Recommend from what you have.")
            self.used += 1
            self.running[key] = asyncio.create_task(self._live_search(params))
        try:
            return await asyncio.shield(self.running[key])
        except prices.PriceError as e:
            raise ToolError(str(e)) from None

    async def _live_search(self, params: dict) -> dict:
        data = await prices.live_search(self.http, params)
        if not data:
            self.used -= 1  # empty replies are not charged
        return data

    async def _hotels_by_name(self, stop: int, rating: float) -> list[str]:
        """Well-reviewed hotels from Google Places, lower price levels first."""
        if stop not in self.known_hotels:
            query = f"hotels in {self.request.destinations[stop]}"
            self.known_hotels[stop] = asyncio.create_task(
                asyncio.to_thread(self.gmaps.places, query=query, type="lodging")
            )
        found = (await asyncio.shield(self.known_hotels[stop])).get("results", [])
        good = [h for h in found if h.get("rating", 0) >= rating and h.get("user_ratings_total", 0) >= 200]
        good.sort(key=lambda h: (h.get("price_level", 5), -h["user_ratings_total"]))
        return [h["name"] for h in good[:NAMED_HOTELS]]

    async def search_flights(self, args: dict) -> dict:
        if not self.request.flying_from:
            raise ToolError("This trip needs no flights.")
        start = self.parse_start(args.get("start_date"))
        airports = []
        for field in ("from_airports", "to_airports"):
            codes = args.get(field)
            codes = sorted({str(c).strip().upper() for c in codes}) if isinstance(codes, list) else []
            if not 1 <= len(codes) <= 5 or not all(re.fullmatch(r"[A-Z]{3}", c) for c in codes):
                raise ToolError(f"{field} must be 1 to 5 three-letter IATA codes.")
            airports.append(codes)
        end = start + timedelta(days=self.request.days - 1)
        data = await self._search(
            prices.flight_params(*airports, start.isoformat(), end.isoformat(), self.request.travelers)
        )
        found = prices.read_flights(data)
        best = self.flights.get(start)
        if found and (not best or found["price"] < best["price"]):
            self.flights[start] = found
        else:
            self.flights.setdefault(start, found)
        return {"start_date": start.isoformat(), "flight": found or "none found"}

    async def search_hotels(self, args: dict) -> dict:
        start = self.parse_start(args.get("start_date"))
        number = args.get("stay")
        number = int(number) if isinstance(number, (int, float)) else 0
        if not 1 <= number <= len(self.stays):
            raise ToolError(f"stay must be from 1 to {len(self.stays)}.")
        rating = args.get("min_rating")
        rating = min(4.5, max(3.0, float(rating))) if isinstance(rating, (int, float)) else DEFAULT_MIN_RATING
        stay = self.stays[number - 1]
        check_in = start + timedelta(days=stay["first_night"])
        check_out = check_in + timedelta(days=stay["nights"])
        place = self.conditions["places"][stay["stop"]]

        async def look_up(query: str, exact: bool) -> dict | None:
            data = await self._search(
                prices.hotel_params(query, check_in.isoformat(), check_out.isoformat(), self.request.travelers)
            )
            return prices.read_hotel(data, rating, exact, place["pin"])

        if place["is_hotel"]:
            found = await look_up(place["name"], exact=True)
        else:
            found = await look_up(f"hotels in {self.request.destinations[stay['stop']]}", exact=False)
            if not found:
                names = await self._hotels_by_name(stay["stop"], rating)
                results = await asyncio.gather(*(look_up(n, exact=False) for n in names), return_exceptions=True)
                hotels = [r for r in results if isinstance(r, dict)]
                found = min(hotels, key=lambda h: h["total"], default=None)
        best = self.hotels.get((start, number))
        if found and (not best or found["total"] < best["total"]):
            self.hotels[start, number] = found
        else:
            self.hotels.setdefault((start, number), found)
        return {"start_date": start.isoformat(), "stay": number, "hotel": found or "nothing available, try other dates"}

    # ── Totals ──

    def total(self, start: date) -> int | None:
        """Full price for a start date, or None if anything is still missing."""
        parts = [self.hotels.get((start, n)) for n in range(1, len(self.stays) + 1)]
        amounts = [p["total"] if p else None for p in parts]
        if self.request.flying_from:
            flight = self.flights.get(start)
            amounts.append(flight["price"] if flight else None)
        return None if None in amounts else round(sum(amounts))

    def priced(self) -> dict[date, int]:
        starts = set(self.flights) | {start for start, _ in self.hotels}
        return {s: t for s in sorted(starts) if (t := self.total(s)) is not None}

    def progress(self) -> dict:
        budget = self.request.budget
        starts = sorted(set(self.flights) | {start for start, _ in self.hotels})
        summary = []
        for start in starts:
            total = self.total(start)
            row = {"start_date": start.isoformat(), "weekday": start.strftime("%a"), "date_score": self.score(start)["score"]}
            if total is None:
                row["total"] = "incomplete"
            else:
                row["total"] = total
                if budget:
                    row["within_budget"] = total <= budget
            summary.append(row)
        return {"searches_left": self.limit - self.used, "dates": summary}

    def score(self, start: date) -> dict:
        c = self.conditions
        option = evaluate(self.request, c["places"], c["climates"], c["holidays"], start)
        return {**option, "score": round(option["score"])}

    # ── Final answer ──

    def check_recommendation(self, args: dict) -> date:
        priced = self.priced()
        start = self.parse_start(args.get("start_date"))
        if start not in priced:
            raise ToolError("That date is missing prices. Choose a date with a total, or search for what is missing.")
        can_search = self.used < self.limit
        if len(priced) < DATES_TO_COMPARE and can_search and self.date_count() > len(priced):
            raise ToolError(f"Compare at least {DATES_TO_COMPARE} dates with full totals first.")
        budget = self.request.budget
        if budget and priced[start] > budget and min(priced.values()) <= budget:
            raise ToolError("That date is over budget, but another one is within it.")
        if re.search(r"[$€£]|\b\d{3,}\b|dollar", str(args.get("reason", ""))):
            raise ToolError("Remove all prices and numbers from the reason.")
        return start

    def date_count(self) -> int:
        return (self.request.latest - self.request.earliest).days - self.request.days + 2

    def describe(self, start: date) -> dict:
        total = self.total(start)
        budget = self.request.budget
        return {
            **self.score(start),
            "total": total,
            "over_budget_by": max(0, total - budget) if budget else None,
            "flight": self.flights.get(start) if self.request.flying_from else None,
            "hotels": [
                {**self.hotels[start, n], "stop": self.request.destinations[stay["stop"]], "nights": stay["nights"]}
                for n, stay in enumerate(self.stays, 1)
            ],
        }

    def result(self, chosen: date | None, reason: str) -> dict:
        priced = self.priced()
        budget = self.request.budget
        affordable = [s for s in priced if not budget or priced[s] <= budget] or [min(priced, key=priced.get)]
        if chosen is None:
            chosen = max(affordable, key=lambda s: (self.score(s)["score"], -priced[s]))
        picks: dict[date, list[str]] = {chosen: ["Best overall"]}
        picks.setdefault(min(priced, key=lambda s: (priced[s], s != chosen)), []).append("Cheapest")
        picks.setdefault(max(priced, key=lambda s: (self.score(s)["score"], s == chosen)), []).append(
            "Best weather and crowds"
        )
        return {
            "type": "result",
            "reason": reason,
            "options": [{"labels": labels, **self.describe(start)} for start, labels in picks.items()],
            "dates_compared": len(priced),
            "searches_used": self.used,
            "budget": budget,
        }


def _brief(hunt: PriceHunt, shortlist: list[dict]) -> str:
    request = hunt.request
    last = request.latest - timedelta(days=request.days - 1)
    stays = "\n".join(
        f"  Stay {n}: {stay['nights']} night(s) in {request.destinations[stay['stop']]}"
        for n, stay in enumerate(hunt.stays, 1)
    )
    dates = "\n".join(
        f"  {o['start_date']} ({o['start_date'].strftime('%a')}): score {o['score']}, "
        f"weather {o['weather_score']}, quietness {o['quiet_score']}"
        + (f", busy: {', '.join(o['busy_periods'])}" if o["busy_periods"] else "")
        for o in shortlist
    )
    needed = len(hunt.stays) + bool(request.flying_from)
    return f"""TRIP
- Length: {request.days} days, starting any day from {request.earliest} to {last}
- Travelers: {request.travelers}
- Flights: {f'needed, round trip from {request.flying_from}' if request.flying_from else 'not needed'}
- Destinations in order: {'; '.join(request.destinations)}
- Budget for flights and hotels together: {f'${request.budget}' if request.budget else 'no limit, but good value matters'}

STAYS
{stays or '  None'}

SHORTLIST BY WEATHER AND CROWDS (best first)
{dates}

You have {hunt.limit} searches. Each date needs {needed}."""


def _announce(hunt: PriceHunt, name: str, args: dict) -> str | None:
    try:
        when = hunt.parse_start(args.get("start_date")).strftime("%b %-d")
        if name == "search_flights":
            return f"Flights {'/'.join(args['from_airports'])} → {'/'.join(args['to_airports'])}, leaving {when}"
        stop = hunt.request.destinations[hunt.stays[int(args["stay"]) - 1]["stop"]]
        return f"Hotels in {stop.split(',')[0]}, trip starting {when}"
    except Exception:
        return None


async def find_prices(
    gmaps: googlemaps.Client, client: genai.Client, request: PriceRequest
) -> AsyncGenerator[dict, None]:
    yield {"type": "status", "message": "Checking weather and crowds…"}
    conditions = await load_conditions(gmaps, request)
    shortlist = pick_best(request, conditions)

    async with httpx.AsyncClient(timeout=45) as http:
        limit = min(MAX_SEARCHES, await prices.searches_left(http))
        hunt = PriceHunt(gmaps, http, request, conditions, limit)
        if not hunt.stays and not request.flying_from:
            yield {"type": "error", "message": "A one-day trip without flights has nothing to price."}
            return

        contents = [types.Content(role="user", parts=[types.Part(text=_brief(hunt, shortlist))])]
        config = types.GenerateContentConfig(
            system_instruction=SYSTEM_PROMPT,
            tools=TOOLS,
            automatic_function_calling=types.AutomaticFunctionCallingConfig(disable=True),
            # Always act through a tool; the loop ends with recommend.
            tool_config=types.ToolConfig(function_calling_config=types.FunctionCallingConfig(mode="ANY")),
        )
        chosen, reason, rejections = None, "", 0
        announced: set[str] = set()
        yield {"type": "status", "message": "Comparing prices…"}

        for _ in range(MAX_TURNS):
            try:
                response = await client.aio.models.generate_content(model=MODEL, contents=contents, config=config)
            except Exception:
                logger.exception("Price agent model call failed")
                break
            calls = response.function_calls or []
            if not calls:
                logger.warning("Price agent made no tool call")
                contents.append(types.Content(role="user", parts=[types.Part(text="Continue by calling a tool.")]))
                continue
            contents.append(response.candidates[0].content)

            for call in calls:
                message = _announce(hunt, call.name, call.args or {}) if call.name != "recommend" else None
                if message and message not in announced:
                    announced.add(message)
                    yield {"type": "search", "message": message}

            async def run(call) -> dict:
                tool = {"search_flights": hunt.search_flights, "search_hotels": hunt.search_hotels}.get(call.name)
                try:
                    if tool is None:
                        raise ToolError("Unknown tool.")
                    return await tool(call.args or {})
                except ToolError as e:
                    return {"error": str(e)}
                except Exception:
                    logger.exception("Tool %s failed", call.name)
                    return {"error": "The search failed."}

            searches = [c for c in calls if c.name != "recommend"]
            results = dict(zip(map(id, searches), await asyncio.gather(*(run(c) for c in searches))))
            parts = []
            for call in calls:
                if call.name == "recommend":
                    try:
                        chosen = hunt.check_recommendation(call.args or {})
                        reason = str((call.args or {}).get("reason", ""))
                        output = {"ok": True}
                    except ToolError as e:
                        rejections += 1
                        output = {"error": str(e)}
                else:
                    output = results[id(call)]
                parts.append(
                    types.Part(function_response=types.FunctionResponse(id=call.id, name=call.name, response=output))
                )
            if chosen or rejections > MAX_REJECTIONS:
                break
            # The running totals are worked out here so the model never has to add up prices.
            parts.append(types.Part(text=f"Progress: {json.dumps(hunt.progress())}"))
            contents.append(types.Content(role="user", parts=parts))

        if not hunt.priced():
            message = (
                "This month's price searches are used up." if limit == 0
                else "Could not find complete prices for any dates. Try a different range or destination."
            )
            yield {"type": "error", "message": message}
            return
        yield hunt.result(chosen, reason)
