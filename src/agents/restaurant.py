import json
import asyncio
from google import genai
import googlemaps

SYSTEM_PROMPT = """You are a dining expert. Given real restaurant data from Google Places,
curate the best options that reliably accommodate the traveler's dietary preferences.
Always return valid JSON only, no markdown, no explanation outside the JSON."""


async def _search_restaurants_for_destination(
    gmaps: googlemaps.Client,
    destination: str,
    dietary_preferences: list[str],
) -> list[dict]:
    """Search Google Places for restaurants matching dietary preferences."""
    query_parts = dietary_preferences + ["restaurant", "in", destination]
    query = " ".join(query_parts) if dietary_preferences else f"restaurant in {destination}"
    try:
        result = await asyncio.to_thread(
            gmaps.places,
            query=query,
            type="restaurant",
        )
        places = result.get("results", [])[:10]
        return [
            {
                "name": p.get("name", ""),
                "rating": p.get("rating", "N/A"),
                "address": p.get("formatted_address", p.get("vicinity", "")),
                "price_level": p.get("price_level", "N/A"),
                "user_ratings_total": p.get("user_ratings_total", 0),
                "types": p.get("types", []),
                "place_id": p.get("place_id", ""),
            }
            for p in places
        ]
    except Exception:
        return []


async def recommend_restaurants(
    gmaps: googlemaps.Client,
    client: genai.Client,
    destinations: list[str],
    dietary_preferences: list[str],
    traveler_type: str,
) -> dict:
    restaurant_tasks = [
        _search_restaurants_for_destination(gmaps, dest, dietary_preferences)
        for dest in destinations
    ]
    all_restaurant_data = await asyncio.gather(*restaurant_tasks)

    dietary_str = ", ".join(dietary_preferences) if dietary_preferences else "no specific restrictions"

    places_data = "\n\n".join(
        f"{dest}:\n" + "\n".join(
            f"  - {r['name']} (Rating: {r['rating']}/5, {r['user_ratings_total']} reviews, "
            f"Price: {'$' * r['price_level'] if isinstance(r['price_level'], int) else 'N/A'}, "
            f"Address: {r['address']})"
            for r in restaurants
        ) if restaurants else f"{dest}:\n  No Places API results found"
        for dest, restaurants in zip(destinations, all_restaurant_data)
    )

    prompt = f"""Using the real Google Places restaurant data below, recommend restaurants per destination.
For each meal slot (Breakfast, Lunch, Dinner) provide ONE primary recommendation and 2 alternatives.
Include realistic ratings and estimated dining time.

REAL GOOGLE PLACES DATA:
{places_data}

REQUIREMENTS:
- Dietary preferences: {dietary_str}
- Traveler type: {traveler_type}
- Cover Breakfast, Lunch, and Dinner meal slots per destination
- Prioritize highest rated with most reviews

Return ONLY a JSON object with this EXACT schema:
{{
    "restaurants_by_destination": {{
        "City Name": [
            {{
                "slot_id": "city-breakfast",
                "meal_type": "Breakfast",
                "primary": {{
                    "id": "rest-city-breakfast-primary",
                    "name": "Exact name from Places data",
                    "cuisine_type": "Cuisine description",
                    "dietary_options": ["vegan", "vegetarian"],
                    "price_range": "$ / $$ / $$$",
                    "rating": 4.5,
                    "estimated_time_min": 45,
                    "distance_from_hotel_km": 0.8,
                    "highlights": ["Known for X", "Great Y"],
                    "dietary_note": "How it accommodates dietary needs"
                }},
                "alternatives": [
                    {{
                        "id": "rest-city-breakfast-alt1",
                        "name": "Alternative restaurant",
                        "cuisine_type": "Cuisine",
                        "dietary_options": [],
                        "price_range": "$$",
                        "rating": 4.2,
                        "estimated_time_min": 30,
                        "distance_from_hotel_km": 1.2,
                        "highlights": ["Feature 1"],
                        "dietary_note": "Notes"
                    }},
                    {{
                        "id": "rest-city-breakfast-alt2",
                        "name": "Second alternative",
                        "cuisine_type": "Cuisine",
                        "dietary_options": [],
                        "price_range": "$",
                        "rating": 4.0,
                        "estimated_time_min": 20,
                        "distance_from_hotel_km": 0.3,
                        "highlights": ["Quick option"],
                        "dietary_note": "Notes"
                    }}
                ]
            }}
        ]
    }},
    "general_tips": "General dining tips for {dietary_str} travelers in this region"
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
