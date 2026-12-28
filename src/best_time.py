"""Rank travel dates by typical weather and expected crowds. No AI involved."""
import asyncio
import json
import logging
import math
from datetime import date, timedelta
from pathlib import Path
from typing import Literal

import googlemaps
import httpx
from pydantic import BaseModel, Field, model_validator

from .schedule import stop_per_day

logger = logging.getLogger(__name__)

# Open-Meteo's free service is for non-commercial use only; a paid plan is needed at launch.
WEATHER_URL = "https://archive-api.open-meteo.com/v1/archive"
HOLIDAYS_URL = "https://date.nager.at/api/v3/PublicHolidays/{year}/{country}"
# It also limits how much history can be requested per minute, hence few years and a cache.
YEARS_OF_WEATHER = 5
CACHE_DIR = Path(__file__).parent.parent / ".cache" / "climate"
DAYS_EITHER_SIDE = 7  # pool neighbouring days so one freak storm doesn't decide a date
MAX_RESULTS = 5
EXTREME_HEAT_C = 38
MAX_RANGE_DAYS = 366

Priority = Literal["balanced", "weather", "crowds"]
WEATHER_WEIGHT: dict[str, float] = {"balanced": 0.5, "weather": 0.8, "crowds": 0.2}

# How busy a day is expected to be, from 0 (quiet) to 1 (peak).
WEEKEND, SCHOOL_BREAK, HOLIDAY = 0.3, 0.6, 0.9


class BestTimeRequest(BaseModel):
    destinations: list[str] = Field(min_length=1, max_length=10)
    destination_days: list[int | None] | None = None
    earliest: date
    latest: date
    days: int = Field(ge=1, le=60)
    priority: Priority = "balanced"

    @model_validator(mode="after")
    def check_range(self):
        if (self.latest - self.earliest).days + 1 < self.days:
            raise ValueError("The date range is shorter than the trip.")
        if (self.latest - self.earliest).days > MAX_RANGE_DAYS:
            raise ValueError("Choose a date range of one year or less.")
        return self


class BestTimeError(Exception):
    """A problem worth showing to the traveler."""

    def __init__(self, message: str, status: int = 400):
        super().__init__(message)
        self.status = status


# ─── Places ──────────────────────────────────────────────────────────────────

def _locate(gmaps: googlemaps.Client, stop: str) -> dict:
    found = gmaps.places(query=stop).get("results", [])
    if not found:
        raise BestTimeError(f"Could not find “{stop}”.")
    details = gmaps.place(found[0]["place_id"], fields=["address_component", "geometry"])["result"]
    country = next(
        (c["short_name"] for c in details.get("address_components", []) if "country" in c["types"]), None
    )
    point = _where_visitors_go(gmaps, stop, found[0]["place_id"], details["geometry"]["location"])
    return {
        "lat": round(point["lat"], 2),
        "lng": round(point["lng"], 2),
        "country": country,
        "pin": details["geometry"]["location"],
        "name": found[0]["name"],
        "is_hotel": "lodging" in found[0].get("types", []),
    }


def _where_visitors_go(gmaps: googlemaps.Client, stop: str, place_id: str, pin: dict) -> dict:
    """The most-reviewed attraction. A park's own pin can be on a mountain far from any visitor."""
    try:
        results = gmaps.places(query=f"top tourist attractions in {stop}").get("results", [])
    except Exception:
        logger.exception("Attraction lookup failed, using the map pin for weather")
        return pin
    nearby = [
        r for r in results
        if r.get("place_id") != place_id
        and "lodging" not in r.get("types", [])
        and distance_km(pin, r["geometry"]["location"]) < 100
    ]
    if not nearby:
        return pin
    return max(nearby, key=lambda r: r.get("user_ratings_total", 0))["geometry"]["location"]


def distance_km(a: dict, b: dict) -> float:
    north = (a["lat"] - b["lat"]) * 111
    east = (a["lng"] - b["lng"]) * 111 * math.cos(math.radians(a["lat"]))
    return math.hypot(north, east)


# ─── Weather ─────────────────────────────────────────────────────────────────

def _day_index(day: date) -> int:
    """Position in a 366-day year, so the same calendar day lines up across years."""
    return date(2000, day.month, day.day).timetuple().tm_yday - 1


def weather_quality(high_c: float, rain_mm: float) -> float:
    """0-1 for sightseeing: best with highs of 18-28°C and no rain."""
    if high_c < 18:
        comfort = max(0.0, (high_c - 2) / 16)
    elif high_c > 28:
        comfort = max(0.0, (42 - high_c) / 14)
    else:
        comfort = 1.0
    return comfort * (1.0 if rain_mm < 1 else 0.7 if rain_mm < 10 else 0.4)


def summarize_climate(daily: dict) -> list[dict]:
    """Typical weather for each of the 366 calendar days."""
    pools: list[list[tuple]] = [[] for _ in range(366)]
    rows = zip(
        daily["time"], daily["temperature_2m_max"], daily["temperature_2m_min"], daily["precipitation_sum"]
    )
    for day, high, low, rain in rows:
        if None in (high, low, rain):
            continue
        index = _day_index(date.fromisoformat(day))
        for offset in range(-DAYS_EITHER_SIDE, DAYS_EITHER_SIDE + 1):
            pools[(index + offset) % 366].append((high, low, rain))
    if not all(pools):
        raise ValueError("Weather history has gaps")
    return [
        {
            "high": sum(p[0] for p in pool) / len(pool),
            "low": sum(p[1] for p in pool) / len(pool),
            "rain_chance": sum(p[2] >= 1 for p in pool) / len(pool),
            "quality": sum(weather_quality(p[0], p[2]) for p in pool) / len(pool),
        }
        for pool in pools
    ]


async def _climate(http: httpx.AsyncClient, place: dict) -> list[dict]:
    last_year = date.today().year - 1
    first_year = last_year - YEARS_OF_WEATHER + 1
    cached = CACHE_DIR / f"{place['lat']}_{place['lng']}_{first_year}-{last_year}.json"
    try:
        return summarize_climate(json.loads(cached.read_text()))
    except FileNotFoundError:
        pass
    except (ValueError, KeyError):
        logger.warning("Ignoring damaged weather cache %s", cached.name)
    response = await http.get(
        WEATHER_URL,
        params={
            "latitude": place["lat"],
            "longitude": place["lng"],
            "start_date": f"{first_year}-01-01",
            "end_date": f"{last_year}-12-31",
            "daily": "temperature_2m_max,temperature_2m_min,precipitation_sum",
            "timezone": "auto",
        },
    )
    if response.status_code == 429:
        logger.warning("Weather service limit reached: %s", response.text[:200])
        raise BestTimeError("The weather service is busy. Please try again in a minute.", status=503)
    response.raise_for_status()
    daily = response.json()["daily"]
    climate = summarize_climate(daily)
    try:
        CACHE_DIR.mkdir(parents=True, exist_ok=True)
        cached.write_text(json.dumps(daily))
    except OSError:
        logger.exception("Could not save weather cache")
    return climate


async def _climates(http: httpx.AsyncClient, places: list[dict]) -> list[list[dict]]:
    unique = {(p["lat"], p["lng"]): p for p in places}
    results = await asyncio.gather(*(_climate(http, p) for p in unique.values()))
    by_point = dict(zip(unique, results))
    return [by_point[p["lat"], p["lng"]] for p in places]


# ─── Crowds ──────────────────────────────────────────────────────────────────

def easter(year: int) -> date:
    a, b, c = year % 19, year // 100, year % 100
    d, e = divmod(b, 4)
    g = (8 * b + 13) // 25
    h = (19 * a + b - d - g + 15) % 30
    i, k = divmod(c, 4)
    m = (32 + 2 * e + 2 * i - h - k) % 7
    n = (a + 11 * h + 22 * m) // 451
    month, day = divmod(h + m - 7 * n + 114, 31)
    return date(year, month, day + 1)


def school_break(day: date, country: str | None, southern: bool) -> str | None:
    """Approximate: real dates vary by school district and region."""
    month_day = (day.month, day.day)
    if month_day >= (12, 20) or month_day <= (1, 3):
        return "Christmas and New Year"
    if southern and month_day <= (1, 28):
        return "Summer school break"
    if country in ("US", "CA"):
        if (3, 6) <= month_day <= (4, 10):
            return "Spring break season"
        if (6, 10) <= month_day <= (8, 20):
            return "Summer school break"
    else:
        if abs((day - easter(day.year)).days) <= 7:
            return "Easter break"
        if not southern and (7, 1) <= month_day <= (8, 31):
            return "Summer school break"
    return None


def holiday_dates(holidays: list[dict], country: str | None) -> dict[date, str]:
    """Nationwide public holidays, stretched over the long weekend they create."""
    busy: dict[date, str] = {}
    for holiday in holidays:
        if not holiday.get("global") or "Public" not in (holiday.get("types") or []):
            continue
        day = date.fromisoformat(holiday["date"])
        name = holiday["name"]
        if country == "US" and "Thanksgiving" in name:
            first, last = -2, 3
        else:
            # Weekday → days off around it (Monday is 0).
            first, last = {0: (-2, 0), 1: (-3, 0), 3: (0, 3), 4: (0, 2)}.get(day.weekday(), (0, 0))
        for offset in range(first, last + 1):
            busy.setdefault(day + timedelta(days=offset), name)
    return busy


async def _holidays(http: httpx.AsyncClient, year: int, country: str) -> list[dict] | None:
    try:
        response = await http.get(HOLIDAYS_URL.format(year=year, country=country))
        response.raise_for_status()
        return response.json() if response.content else None
    except Exception:
        logger.exception("Holiday lookup failed for %s %s", country, year)
        return None


def busyness(day: date, place: dict, holidays: dict[date, str]) -> tuple[float, str | None]:
    if day in holidays:
        return HOLIDAY, holidays[day]
    name = school_break(day, place["country"], place["lat"] < 0)
    if name:
        return (HOLIDAY if name.startswith("Christmas") else SCHOOL_BREAK), name
    return (WEEKEND, None) if day.weekday() >= 5 else (0.0, None)


# ─── Ranking ─────────────────────────────────────────────────────────────────

def evaluate(
    request: BestTimeRequest,
    places: list[dict],
    climates: list[list[dict]],
    holidays: dict[str | None, dict[date, str]],
    start: date,
) -> dict:
    """Score one start date, weighing each day by the stop it is spent at."""
    stops = stop_per_day(request.days, len(places), request.destination_days or [])
    weather_weight = WEATHER_WEIGHT[request.priority]
    days, busy, reasons = [], [], []
    for offset, stop in enumerate(stops):
        day = start + timedelta(days=offset)
        days.append(climates[stop][_day_index(day)])
        level, reason = busyness(day, places[stop], holidays.get(places[stop]["country"], {}))
        busy.append(level)
        if reason and reason not in reasons:
            reasons.append(reason)
    by_stop = {i: [d for d, s in zip(days, stops) if s == i] for i in sorted(set(stops))}
    # One miserable stop spoils a trip, so the worst stop counts as much as the average.
    average = sum(d["quality"] for d in days) / len(days)
    worst = min(sum(d["quality"] for d in stay) / len(stay) for stay in by_stop.values())
    weather = 100 * (average + worst) / 2
    quiet = 100 * (1 - sum(busy) / len(busy))
    return {
        "start_date": start,
        "end_date": start + timedelta(days=request.days - 1),
        "score": weather_weight * weather + (1 - weather_weight) * quiet,
        "weather_score": round(weather),
        "quiet_score": round(quiet),
        "stops": [_describe_stop(request.destinations[i], stay) for i, stay in by_stop.items()],
        "busy_periods": reasons,
    }


def rank(
    request: BestTimeRequest,
    places: list[dict],
    climates: list[list[dict]],
    holidays: dict[str | None, dict[date, str]],
) -> list[dict]:
    """Best date ranges that don't overlap."""
    options = [
        evaluate(request, places, climates, holidays, request.earliest + timedelta(days=shift))
        for shift in range((request.latest - request.earliest).days - request.days + 2)
    ]
    options.sort(key=lambda o: (-o["score"], o["start_date"]))
    best: list[dict] = []
    for option in options:
        if all(abs((option["start_date"] - b["start_date"]).days) >= request.days for b in best):
            best.append({**option, "score": round(option["score"])})
        if len(best) == MAX_RESULTS:
            break
    return best


def _describe_stop(name: str, days: list[dict]) -> dict:
    def average(field: str) -> float:
        return sum(d[field] for d in days) / len(days)

    return {
        "name": name,
        "high_c": round(average("high")),
        "low_c": round(average("low")),
        "high_f": round(average("high") * 9 / 5 + 32),
        "low_f": round(average("low") * 9 / 5 + 32),
        "rain_chance": round(100 * average("rain_chance")),
        "extreme_heat": average("high") >= EXTREME_HEAT_C,
    }


async def load_conditions(gmaps: googlemaps.Client, request: BestTimeRequest) -> dict:
    """Look up everything needed to score any date in the range."""
    places = await asyncio.gather(*(asyncio.to_thread(_locate, gmaps, d) for d in request.destinations))
    countries = {p["country"] for p in places if p["country"]}
    years = range(request.earliest.year, request.latest.year + 1)
    async with httpx.AsyncClient(timeout=20) as http:
        lookups = [(country, year) for country in sorted(countries) for year in years]
        climates, found = await asyncio.gather(
            _climates(http, places),
            asyncio.gather(*(_holidays(http, year, country) for country, year in lookups)),
        )
    holidays: dict[str | None, dict[date, str]] = {country: {} for country in countries}
    missing = set()
    for (country, _), result in zip(lookups, found):
        if result is None:
            missing.add(country)
        else:
            holidays[country].update(holiday_dates(result, country))
    notes = [f"Public holidays for {c} were unavailable, so crowds may be underestimated." for c in sorted(missing)]
    return {"places": places, "climates": climates, "holidays": holidays, "notes": notes}


def pick_best(request: BestTimeRequest, conditions: dict) -> list[dict]:
    return rank(request, conditions["places"], conditions["climates"], conditions["holidays"])


async def find_best_time(gmaps: googlemaps.Client, request: BestTimeRequest) -> dict:
    conditions = await load_conditions(gmaps, request)
    return {"options": pick_best(request, conditions), "notes": conditions["notes"]}
