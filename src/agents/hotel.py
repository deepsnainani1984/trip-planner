import json
import asyncio
from google import genai
import googlemaps

SYSTEM_PROMPT = """You are a hotel recommendation expert. Given real hotel data from Google Places,
identify the best 4+ star, cost-effective options within 30-45 minutes of each destination.
Focus on safety, cleanliness, staff quality, and value for money.
Always return valid JSON only, no markdown, no explanation outside the JSON."""


async def _search_hotels_for_destination(
    gmaps: googlemaps.Client, destination: str
) -> list[dict]:
    """Search Google Places for hotels near a destination."""
    try:
        result = await asyncio.to_thread(
            gmaps.places,
            query=f"4 star hotel near {destination}",
            type="lodging",
        )
        places = result.get("results", [])[:6]
        return [
            {
                "name": p.get("name", ""),
                "rating": p.get("rating", "N/A"),
                "address": p.get("formatted_address", p.get("vicinity", "")),
                "price_level": p.get("price_level", "N/A"),
                "user_ratings_total": p.get("user_ratings_total", 0),
            }
            for p in places
        ]
    except Exception:
        return []


async def search_hotels(
    gmaps: googlemaps.Client,
    client: genai.Client,
    destinations: list[str],
    budget_min: int | None,
    budget_max: int | None,
    num_travelers: int,
    traveler_type: str,
) -> dict:
    # Fetch real hotel data for all destinations in parallel
    hotel_tasks = [_search_hotels_for_destination(gmaps, dest) for dest in destinations]
    all_hotel_data = await asyncio.gather(*hotel_tasks)

    places_data = "\n\n".join(
        f"{dest}:\n" + "\n".join(
            f"  - {h['name']} (Rating: {h['rating']}/5, {h['user_ratings_total']} reviews, "
            f"Price level: {h['price_level']}/4, Address: {h['address']})"
            for h in hotels
        ) if hotels else f"{dest}:\n  No Places API results found"
        for dest, hotels in zip(destinations, all_hotel_data)
    )

    budget_str = ""
    if budget_min and budget_max:
        budget_str = f"Budget: ${budget_min}–${budget_max}/night"
    elif budget_max:
        budget_str = f"Budget: up to ${budget_max}/night"

    prompt = f"""Using the real Google Places hotel data below, recommend the 2 best hotels per destination.

REAL GOOGLE PLACES DATA:
{places_data}

REQUIREMENTS:
- Travelers: {num_travelers} ({traveler_type})
{budget_str if budget_str else '- No strict budget limit'}
- Prefer 4+ star, high review count, safe neighborhoods
- Within 30-45 minutes of main attractions

Return ONLY a JSON object:
{{
    "hotels_by_destination": {{
        "City Name": [
            {{
                "name": "Exact hotel name from Places data",
                "star_rating": 4.5,
                "nightly_rate": "Estimated $X–$Y based on price level",
                "neighborhood": "Area description",
                "distance_from_center": "Estimated X min drive",
                "safety_rating": "Excellent / Good",
                "highlights": ["Feature 1", "Feature 2", "Feature 3"],
                "best_for": "solo travelers / families"
            }}
        ]
    }}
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
