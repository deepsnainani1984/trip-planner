import json
import asyncio
import google.generativeai as genai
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
        places = result.get("results", [])[:8]
        return [
            {
                "name": p.get("name", ""),
                "rating": p.get("rating", "N/A"),
                "address": p.get("formatted_address", p.get("vicinity", "")),
                "price_level": p.get("price_level", "N/A"),
                "user_ratings_total": p.get("user_ratings_total", 0),
                "types": p.get("types", []),
            }
            for p in places
        ]
    except Exception:
        return []


async def recommend_restaurants(
    gmaps: googlemaps.Client,
    model: genai.GenerativeModel,
    destinations: list[str],
    dietary_preferences: list[str],
    traveler_type: str,
) -> dict:
    # Fetch real restaurant data for all destinations in parallel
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

    prompt = f"""Using the real Google Places restaurant data below, recommend 2-3 restaurants per destination.

REAL GOOGLE PLACES DATA:
{places_data}

REQUIREMENTS:
- Dietary preferences: {dietary_str}
- Traveler type: {traveler_type}
- Mix breakfast, lunch, and dinner options where possible
- Prioritize highest rated with most reviews
- Flag which options are most likely to accommodate dietary needs

Return ONLY a JSON object:
{{
    "restaurants_by_destination": {{
        "City Name": [
            {{
                "name": "Exact name from Places data",
                "cuisine_type": "Cuisine description",
                "meal_type": "Breakfast / Lunch / Dinner / All-day",
                "dietary_options": ["vegan", "vegetarian"],
                "price_range": "$ / $$ / $$$",
                "location_note": "Brief location context",
                "highlights": ["Known for X", "Great Y"],
                "dietary_note": "How it accommodates {dietary_str}"
            }}
        ]
    }},
    "general_tips": "General dining tips for {dietary_str} travelers in this region"
}}"""

    response = await model.generate_content_async(prompt)
    text = response.text.strip()
    if text.startswith("```"):
        text = text.split("```")[1]
        if text.startswith("json"):
            text = text[4:]
        text = text.strip()
    return json.loads(text)
