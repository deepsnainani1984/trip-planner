import json
import asyncio
from google import genai
import googlemaps

SYSTEM_PROMPT = """You are an expert travel route planner. Given real driving route data from Google Maps,
create optimized day-by-day itineraries with specific activities and alternatives at each stop.
Always return valid JSON only, no markdown, no explanation outside the JSON."""


async def _get_route_segment(gmaps: googlemaps.Client, origin: str, destination: str) -> dict:
    """Get driving directions between two stops."""
    try:
        result = await asyncio.to_thread(
            gmaps.directions, origin, destination, mode="driving"
        )
        if result:
            leg = result[0]["legs"][0]
            return {
                "origin": origin,
                "destination": destination,
                "distance": leg["distance"]["text"],
                "duration": leg["duration"]["text"],
                "distance_km": round(leg["distance"]["value"] / 1000, 1),
            }
    except Exception:
        pass
    return {"origin": origin, "destination": destination, "distance": "N/A", "duration": "N/A", "distance_km": None}


async def plan_itinerary(
    gmaps: googlemaps.Client,
    client: genai.Client,
    starting_point: str,
    destinations: list[str],
    start_date: str,
    end_date: str,
    num_travelers: int,
    traveler_type: str,
) -> dict:
    all_stops = [starting_point] + destinations

    segment_tasks = [
        _get_route_segment(gmaps, all_stops[i], all_stops[i + 1])
        for i in range(len(all_stops) - 1)
    ]
    segments = await asyncio.gather(*segment_tasks)

    route_info = "\n".join(
        f"  {s['origin']} → {s['destination']}: {s['distance']}, {s['duration']} drive"
        for s in segments
    )

    prompt = f"""Using the real Google Maps route data below, plan an optimized day-by-day itinerary.
For each day provide a PRIMARY activity and 2 ALTERNATIVE activities so travelers can choose.
Each activity should include realistic ratings, duration, and distance.

REAL ROUTE DATA:
{route_info}

TRIP DETAILS:
- Starting point: {starting_point}
- Destinations: {', '.join(destinations)}
- Travel dates: {start_date} to {end_date}
- Travelers: {num_travelers} ({traveler_type})

Return ONLY a JSON object matching this EXACT schema:
{{
    "route_summary": "Brief overview",
    "total_distance": "Sum of all segments",
    "days": [
        {{
            "day": 1,
            "date": "YYYY-MM-DD",
            "location": "City/Region name",
            "drive_from": "Previous stop or null",
            "drive_distance": "e.g. 45 miles or null",
            "drive_time": "e.g. 1h 20min or null",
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

    response = await client.aio.models.generate_content(
        model="gemini-2.5-flash",
        contents=prompt,
    )
    text = response.text.strip()
    if text.startswith("```"):
        text = text.split("```")[1]
        if text.startswith("json"):
            text = text[4:]
        text = text.strip()
    return json.loads(text)
