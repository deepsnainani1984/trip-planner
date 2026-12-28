import asyncio

import httpx
from google import genai

from ..routes import apply_legs, format_distance, format_duration, get_leg
from .llm import generate_json

SYSTEM_PROMPT = """You are an expert travel route planner. Given real driving route data from Google Maps,
create optimized day-by-day itineraries with specific activities and alternatives at each stop.
Always return valid JSON only, no markdown, no explanation outside the JSON."""


async def plan_itinerary(
    client: genai.Client,
    starting_point: str,
    destinations: list[str],
    start_date: str,
    end_date: str,
    num_travelers: int,
    traveler_type: str,
) -> dict:
    all_stops = [starting_point] + destinations

    async with httpx.AsyncClient(timeout=10) as http:
        legs = await asyncio.gather(
            *(get_leg(http, a, b) for a, b in zip(all_stops, all_stops[1:]))
        )

    route_info = "\n".join(
        f"  Leg {n}: {leg['origin']} → {leg['destination']}: "
        + (
            "drive time unavailable"
            if leg["minutes"] is None
            else f"{format_distance(leg['km'])}, {format_duration(leg['minutes'])} drive"
        )
        for n, leg in enumerate(legs, 1)
    )

    prompt = f"""Using the real Google Maps route data below, plan an optimized day-by-day itinerary.
For each day provide a PRIMARY activity and 2 ALTERNATIVE activities so travelers can choose.
Each activity should include realistic ratings, duration, and distance.
Visit the stops in the order of the legs below. In "drive_legs", list the leg numbers driven that day
([] if none). Every leg must appear on exactly one day.
Leave time for each drive when choosing that day's activities.
Do not state drive times or distances between stops in any text; they are added separately.

REAL ROUTE DATA:
{route_info}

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
                    "slot_id": "day1-slot1",
                    "time_of_day": "Morning",
                    "primary": {{
                        "id": "act-d1s1-primary",
                        "name": "Activity name",
                        "description": "1-2 sentence description",
                        "rating": 4.7,
                        "duration_hours": 2.5,
                        "distance_from_previous_km": 0.5,
                        "category": "Nature / Museum / Food / Adventure / Cultural",
                        "tips": "Practical tip"
                    }},
                    "alternatives": [
                        {{
                            "id": "act-d1s1-alt1",
                            "name": "Alternative activity name",
                            "description": "1-2 sentence description",
                            "rating": 4.4,
                            "duration_hours": 1.5,
                            "distance_from_previous_km": 2.0,
                            "category": "Nature",
                            "tips": "Practical tip"
                        }},
                        {{
                            "id": "act-d1s1-alt2",
                            "name": "Second alternative",
                            "description": "1-2 sentence description",
                            "rating": 4.2,
                            "duration_hours": 2.0,
                            "distance_from_previous_km": 1.2,
                            "category": "Cultural",
                            "tips": "Practical tip"
                        }}
                    ]
                }}
            ]
        }}
    ]
}}"""

    itinerary = await generate_json(client, SYSTEM_PROMPT, prompt, required_key="days")
    apply_legs(itinerary, legs)
    return itinerary
