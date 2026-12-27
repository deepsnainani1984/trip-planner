import json
import asyncio
from google import genai
import googlemaps

SYSTEM_PROMPT = """You are a car rental expert. Given real car rental location data from Google Places,
recommend the best options from reputable providers matching traveler needs.
Always return valid JSON only, no markdown, no explanation outside the JSON."""


async def search_car_rentals(
    gmaps: googlemaps.Client,
    client: genai.Client,
    pickup_location: str,
    start_date: str,
    end_date: str,
    num_travelers: int,
    traveler_type: str,
) -> dict:
    # Find real car rental locations
    try:
        result = await asyncio.to_thread(
            gmaps.places,
            query=f"car rental agency in {pickup_location}",
            type="car_rental",
        )
        places = result.get("results", [])[:8]
        places_data = "\n".join(
            f"  - {p.get('name', '')} (Rating: {p.get('rating', 'N/A')}/5, "
            f"Address: {p.get('formatted_address', p.get('vicinity', ''))})"
            for p in places
        )
    except Exception:
        places_data = "  No Places API results — recommend major providers at airport/city center"

    prompt = f"""Using the real Google Places car rental data below, recommend 3 options for this trip.

REAL GOOGLE PLACES DATA FOR {pickup_location}:
{places_data}

TRIP DETAILS:
- Pickup location: {pickup_location}
- Rental period: {start_date} to {end_date}
- Travelers: {num_travelers} ({traveler_type})

Recommend options from reputable providers (Enterprise, Hertz, Budget, Avis, National, or those in the data).
Match vehicle size to traveler count. Prioritize value and convenience.

Return ONLY a JSON object:
{{
    "recommendations": [
        {{
            "provider": "Provider name",
            "vehicle_type": "e.g. Compact SUV",
            "vehicle_example": "e.g. Toyota RAV4 or similar",
            "pickup_location": "Specific address in {pickup_location}",
            "daily_rate": "Estimated $X–$Y",
            "total_estimate": "Estimated $X–$Y for full trip",
            "capacity": "X passengers, Y bags",
            "highlights": ["Benefit 1", "Benefit 2"],
            "best_for": "Why this suits the trip"
        }}
    ],
    "pickup_tips": "Practical tips for renting in {pickup_location}"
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
