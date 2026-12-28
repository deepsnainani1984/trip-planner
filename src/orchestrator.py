import json
import asyncio
import logging
import os
from typing import AsyncGenerator
from google import genai
from google.genai import types
import googlemaps
from .models import TripRequest
from .agents.itinerary import plan_itinerary
from .agents.hotel import search_hotels
from .agents.car_rental import search_car_rentals
from .agents.restaurant import recommend_restaurants

logger = logging.getLogger(__name__)

SYNTHESIS_SYSTEM = """You are an expert travel planning orchestrator presenting a comprehensive trip plan.
Synthesize the data from all specialized agents into a clear, personalized, actionable itinerary.

Structure your response as:
1. A personalized trip overview (2-3 sentences)
2. Day-by-day itinerary with drives, locations, and activities
3. Hotel recommendations per destination (highlight star rating and value)
4. Car rental recommendation (top pick with details)
5. Restaurant highlights per destination (emphasize dietary accommodations)
6. 3-5 practical tips specific to this trip

Use markdown formatting with headers (##), bullet points, and bold text. Be warm, specific, and helpful."""


def _section_error(section_id: str) -> dict:
    label = section_id.replace("_", " ")
    return {
        "type": "section_error",
        "section": section_id,
        "message": f"The {label} section could not be completed.",
    }


async def run_orchestrator_stream(request: TripRequest) -> AsyncGenerator[dict, None]:
    """Async generator that yields event dicts for SSE or CLI consumption."""
    from dotenv import load_dotenv
    from pathlib import Path
    load_dotenv(Path(__file__).parent.parent / ".env", override=True)

    client = genai.Client(api_key=os.environ["GOOGLE_API_KEY"])
    gmaps = googlemaps.Client(key=os.environ["GOOGLE_MAPS_API_KEY"])

    budget_info = ""
    if request.budget_min_per_night and request.budget_max_per_night:
        budget_info = f"\n- Hotel budget: ${request.budget_min_per_night}–${request.budget_max_per_night}/night"
    elif request.budget_max_per_night:
        budget_info = f"\n- Hotel budget: up to ${request.budget_max_per_night}/night"
    dietary_info = f"\n- Dietary preferences: {', '.join(request.dietary_preferences)}" if request.dietary_preferences else ""

    yield {"type": "progress", "message": "Dispatching 4 specialized agents in parallel..."}

    try:
        results = await asyncio.gather(
            plan_itinerary(
                gmaps, client,
                starting_point=request.starting_point,
                destinations=request.destinations,
                start_date=request.start_date,
                end_date=request.end_date,
                num_travelers=request.num_travelers,
                traveler_type=request.traveler_type,
                return_to_start=request.return_to_start,
                destination_days=request.destination_days,
            ),
            search_hotels(
                gmaps, client,
                destinations=request.destinations,
                budget_min=request.budget_min_per_night,
                budget_max=request.budget_max_per_night,
                num_travelers=request.num_travelers,
                traveler_type=request.traveler_type,
            ),
            search_car_rentals(
                gmaps, client,
                pickup_location=request.starting_point,
                start_date=request.start_date,
                end_date=request.end_date,
                num_travelers=request.num_travelers,
                traveler_type=request.traveler_type,
            ),
            recommend_restaurants(
                gmaps, client,
                destinations=request.destinations,
                dietary_preferences=request.dietary_preferences,
                traveler_type=request.traveler_type,
            ),
            return_exceptions=True,
        )
    except Exception:
        logger.exception("Could not start the agents")
        yield {"type": "error", "message": "Could not start planning. Please try again."}
        return

    # One failed agent must not sink the others: keep what worked.
    failed: set[str] = set()
    data: dict[str, dict | None] = {}
    for section_id, result in zip(("itinerary", "hotels", "car_rental", "restaurants"), results):
        if isinstance(result, BaseException):
            logger.error("Agent %s failed", section_id, exc_info=result)
            failed.add(section_id)
            data[section_id] = None
        else:
            data[section_id] = result

    # A trip plan is meaningless without its itinerary, so that one is fatal.
    if "itinerary" in failed:
        yield {"type": "error", "message": "The itinerary could not be generated. Please try again."}
        return

    itinerary_result = data["itinerary"]
    hotel_result = data["hotels"]
    rental_result = data["car_rental"]
    restaurant_result = data["restaurants"]

    yield {"type": "agents_done", "message": "Agents finished. Writing up your plan..."}

    # Emit raw structured JSON for interactive UI (itinerary + restaurants)
    yield {
        "type": "structured_data",
        "itinerary": itinerary_result,
        "restaurants": restaurant_result,
    }

    trip_context = f"""The user's trip:
- Starting point: {request.starting_point}
- Destinations: {'; '.join(request.destinations)}
- Drives home at the end: {'yes' if request.return_to_start else 'no'}
- Dates: {request.start_date} to {request.end_date}
- Travelers: {request.num_travelers} ({request.traveler_type}){budget_info}{dietary_info}"""

    sections = [
        (
            "itinerary",
            f"""{trip_context}

DATA:
{json.dumps(itinerary_result, indent=2)}

Present a day-by-day itinerary using the real route and directions data above.
Include drive times, distances between stops, and the activities for each part of the day.
For each slot, describe the primary activity with its rating, then list the alternatives by name on one line.
Copy ratings exactly. If a rating is null, leave it out.
Copy drive times and distances exactly, and include any drive_warning. Never estimate them.
If drive_from is null there is no drive that day: leave out drive details entirely.
If drive_from is set but drive_time is null, say the drive time is unavailable.
Use markdown with ## Day headings and bullet points.""",
        ),
        (
            "hotels",
            f"""{trip_context}

DATA:
{json.dumps(hotel_result, indent=2)}

Present hotel recommendations for each destination using the real data above.
For each hotel include name, rating, price range, and a brief reason to choose it.
Use markdown with ## destination headings.""",
        ),
        (
            "car_rental",
            f"""{trip_context}

DATA:
{json.dumps(rental_result, indent=2)}

Present car rental options using the real data above.
Include company names, locations, and practical tips for picking up/returning the car.
Use markdown formatting.""",
        ),
        (
            "restaurants",
            f"""{trip_context}

DATA:
{json.dumps(restaurant_result, indent=2)}

Present restaurant recommendations for each destination using the real data above.
For each restaurant include name, cuisine type, rating, and a brief highlight.
Use markdown with ## destination headings.""",
        ),
    ]

    for section_id, prompt in sections:
        if section_id in failed:
            yield _section_error(section_id)
            continue
        yield {"type": "section_start", "section": section_id}
        try:
            stream = await client.aio.models.generate_content_stream(
                model="gemini-2.5-flash",
                contents=prompt,
                config=types.GenerateContentConfig(
                    # The itinerary grows with the number of days; the others stay short.
                    max_output_tokens=8000 if section_id == "itinerary" else 2000,
                ),
            )
            async for chunk in stream:
                if chunk.text:
                    yield {"type": "chunk", "section": section_id, "text": chunk.text}
        except Exception:
            logger.exception("Writing section %s failed", section_id)
            yield _section_error(section_id)
            continue
        yield {"type": "section_done", "section": section_id}

    yield {"type": "done"}


async def run_orchestrator(request: TripRequest) -> None:
    """CLI version: consumes the stream and prints with Rich."""
    from rich.console import Console
    from rich.panel import Panel
    console = Console()

    console.print(Panel(
        f"Planning: {request.starting_point} → {' → '.join(request.destinations)}",
        style="blue"
    ))

    section_labels = {
        "itinerary": "🗺️  Itinerary",
        "hotels": "🏨  Hotels",
        "car_rental": "🚗  Car Rental",
        "restaurants": "🍽️  Restaurants",
    }

    async for event in run_orchestrator_stream(request):
        if event["type"] == "progress":
            console.print(f"[blue]⏳ {event['message']}[/blue]")
        elif event["type"] == "agents_done":
            console.print(f"[green]✅ {event['message']}[/green]")
        elif event["type"] == "section_start":
            label = section_labels.get(event["section"], event["section"])
            console.print(f"\n[bold blue]── {label} ──[/bold blue]")
        elif event["type"] == "chunk":
            print(event["text"], end="", flush=True)
        elif event["type"] == "section_done":
            print()
        elif event["type"] == "section_error":
            console.print(f"\n[yellow]{event['message']}[/yellow]")
        elif event["type"] == "error":
            console.print(f"[red]Error: {event['message']}[/red]")
        elif event["type"] == "done":
            console.print("\n[green]Trip plan complete![/green]")
