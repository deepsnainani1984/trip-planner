import asyncio

import googlemaps
import httpx
from google import genai

from ..places import apply_attractions, describe_attractions, find_attractions
from ..routes import (
    apply_legs,
    format_distance,
    format_duration,
    free_slots,
    get_leg,
    is_heading_home,
    plan_stops,
)
from .llm import generate_json

SYSTEM_PROMPT = """You are an expert travel route planner. Given real driving route data from Google Maps,
create optimized day-by-day itineraries with specific activities and alternatives at each stop.
Always return valid JSON only, no markdown, no explanation outside the JSON."""


async def plan_itinerary(
    gmaps: googlemaps.Client,
    client: genai.Client,
    starting_point: str,
    destinations: list[str],
    start_date: str,
    end_date: str,
    num_travelers: int,
    traveler_type: str,
    return_to_start: bool,
) -> dict:
    all_stops = plan_stops(starting_point, destinations, return_to_start)

    async with httpx.AsyncClient(timeout=10) as http:
        places, *legs = await asyncio.gather(
            find_attractions(gmaps, destinations, traveler_type),
            *(get_leg(http, a, b) for a, b in zip(all_stops, all_stops[1:])),
        )

    route_info = "\n".join(
        f"  Leg {n}: {leg['origin']} → {leg['destination']}: "
        + (
            "drive time unavailable"
            if leg["minutes"] is None
            else f"{format_distance(leg['km'])}, {format_duration(leg['minutes'])} drive"
        )
        + (" (drive home, after that day's activities)" if is_heading_home(n, legs) else "")
        + f". Slots that day: {', '.join(free_slots(leg, is_heading_home(n, legs))) or 'none'}"
        for n, leg in enumerate(legs, 1)
    )

    prompt = f"""Using the real Google Maps route data below, plan an optimized day-by-day itinerary.
Give every day a Morning, an Afternoon and an Evening slot, except on driving days: there, use exactly the
slots listed for that leg. Long drives on the first and last day are normal; do not avoid or split them.
The travelers set off on day 1, so Leg 1 is always on day 1. Do not plan activities at the starting point.
A drive home is always on the last day, and that day's location is the last destination.
For each slot provide a PRIMARY activity and 2 ALTERNATIVE activities so travelers can choose.
Choose every activity from REAL PLACES, using places at that day's stop, and put its reference in "place_ref".
Do not repeat a place anywhere in the trip. Do not mention ratings in any text; they are added separately.
Pick places that suit the time of day (for example, no daytime museums in the evening) and the travelers.
For family trips never choose bars, nightclubs or adult shows.
Visit the stops in the order of the legs below. In "drive_legs", list the leg numbers driven that day
([] if none). Every leg must appear on exactly one day.
Leave time for each drive when choosing that day's activities.
Do not state drive times or distances between stops in any text; they are added separately.

REAL ROUTE DATA:
{route_info}

REAL PLACES (Google Places):
{describe_attractions(places)}

TRIP DETAILS:
- Starting point: {starting_point}
- Destinations: {'; '.join(destinations)}
- Travel dates: {start_date} to {end_date}
- Travelers: {num_travelers} ({traveler_type})

Return ONLY a JSON object matching this EXACT schema:
{{
    "route_summary": "Brief overview",
    "days": [
        {{
            "day": 1,
            "date": "YYYY-MM-DD",
            "location": "City/Region name",
            "drive_legs": [1],
            "slots": [
                {{
                    "time_of_day": "Morning",
                    "primary": {{
                        "place_ref": "P1",
                        "name": "Name of that place",
                        "description": "1 sentence description",
                        "duration_hours": 2.5,
                        "category": "Nature / Museum / Food / Adventure / Cultural",
                        "tips": "Short practical tip"
                    }},
                    "alternatives": [
                        {{ "place_ref": "P2", "...": "same fields as primary" }},
                        {{ "place_ref": "P3", "...": "same fields as primary" }}
                    ]
                }},
                {{ "time_of_day": "Afternoon", "...": "same fields as Morning" }},
                {{ "time_of_day": "Evening", "...": "same fields as Morning" }}
            ]
        }}
    ]
}}"""

    itinerary = await generate_json(client, SYSTEM_PROMPT, prompt, required_key="days")
    apply_legs(itinerary, legs)
    apply_attractions(itinerary, places)
    return itinerary
