import json
import asyncio
import google.generativeai as genai
import googlemaps

SYSTEM_PROMPT = """You are an expert travel route planner. Given real driving route data from Google Maps,
create optimized day-by-day itineraries with specific activities and attractions at each stop.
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
            }
    except Exception:
        pass
    return {"origin": origin, "destination": destination, "distance": "N/A", "duration": "N/A"}


async def plan_itinerary(
    gmaps: googlemaps.Client,
    model: genai.GenerativeModel,
    starting_point: str,
    destinations: list[str],
    start_date: str,
    end_date: str,
    num_travelers: int,
    traveler_type: str,
) -> dict:
    # Build all stops in order
    all_stops = [starting_point] + destinations

    # Fetch real driving segments in parallel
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

REAL ROUTE DATA:
{route_info}

TRIP DETAILS:
- Starting point: {starting_point}
- Destinations: {', '.join(destinations)}
- Travel dates: {start_date} to {end_date}
- Travelers: {num_travelers} ({traveler_type})

Return ONLY a JSON object:
{{
    "route_summary": "Brief overview of the route",
    "total_distance": "Sum of all segments",
    "days": [
        {{
            "day": 1,
            "date": "YYYY-MM-DD",
            "location": "City/Region name",
            "drive_from": "Previous stop or null",
            "drive_distance": "from route data or null",
            "drive_time": "from route data or null",
            "activities": ["Specific attraction 1", "Activity 2", "Local tip 3"]
        }}
    ]
}}"""

    response = await model.generate_content_async(prompt)
    text = response.text.strip()
    if text.startswith("```"):
        text = text.split("```")[1]
        if text.startswith("json"):
            text = text[4:]
        text = text.strip()
    return json.loads(text)
