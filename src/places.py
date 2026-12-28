"""Real attractions, with ratings, from Google Places."""
import asyncio
import logging

import googlemaps

logger = logging.getLogger(__name__)

SEARCHES = ("top tourist attractions in {stop}", "museums and parks in {stop}")
EVENING_SEARCH = "evening entertainment and viewpoints in {stop}"
FAMILY_EVENING_SEARCH = "family friendly evening activities and shows in {stop}"


async def _search(gmaps: googlemaps.Client, query: str) -> list[dict]:
    try:
        response = await asyncio.to_thread(gmaps.places, query=query)
        return response.get("results", [])
    except Exception:
        logger.exception("Places search for attractions failed")
        return []


async def find_attractions(
    gmaps: googlemaps.Client, stops: list[str], traveler_type: str
) -> dict[str, dict]:
    """Return attractions for all stops, keyed by a short reference such as "P12"."""
    evening = FAMILY_EVENING_SEARCH if traveler_type == "family" else EVENING_SEARCH
    searches = [
        (stop, search.format(stop=stop))
        for stop in dict.fromkeys(stops)
        for search in (*SEARCHES, evening)
    ]
    results = await asyncio.gather(*(_search(gmaps, query) for _, query in searches))

    places: dict[str, dict] = {}
    seen: set[str] = set()
    for (stop, _), found in zip(searches, results):
        for place in found:
            place_id = place.get("place_id")
            if not place_id or not place.get("name") or place_id in seen:
                continue
            if place.get("business_status", "OPERATIONAL") != "OPERATIONAL":
                continue
            seen.add(place_id)
            places[f"P{len(places) + 1}"] = {
                "stop": stop,
                "place_id": place_id,
                "name": place["name"],
                "rating": place.get("rating") or None,
                "review_count": place.get("user_ratings_total") or 0,
                "types": place.get("types", [])[:3],
            }
    return places


def describe_attractions(places: dict[str, dict]) -> str:
    lines: list[str] = []
    stop = None
    for ref, place in places.items():
        if place["stop"] != stop:
            stop = place["stop"]
            lines.append(f"{stop}:")
        rating = f"{place['rating']}/5, {place['review_count']} reviews" if place["rating"] else "no rating"
        lines.append(f"  {ref}: {place['name']} ({rating}; {', '.join(place['types'])})")
    return "\n".join(lines) or "None found. Suggest well-known places and set place_ref to null."


def apply_attractions(itinerary: dict, places: dict[str, dict]) -> None:
    """Fill in names, ratings and ids from Google, never from the model.

    An activity that matches no listed place keeps its name but gets no rating.
    """
    used: set[str] = set()

    def clean(activity: object, drop_repeats: bool) -> dict | None:
        if not isinstance(activity, dict):
            return None
        ref = activity.pop("place_ref", None)
        place = places.get(ref) if isinstance(ref, str) else None
        if place is None and not activity.get("name"):
            return None
        if place and ref in used and drop_repeats:
            return None
        activity.update(rating=None, review_count=None, place_id=None)
        activity.pop("distance_from_previous_km", None)
        if place:
            used.add(ref)
            for field in ("name", "rating", "review_count", "place_id"):
                activity[field] = place[field]
        return activity

    slots = []
    for number, day in enumerate(itinerary["days"], 1):
        day["day"] = number
        day["slots"] = [s for s in day.get("slots") or [] if isinstance(s, dict)]
        slots.extend((day, slot) for slot in day["slots"])

    # Main picks first, so an alternative never repeats a place that is already planned.
    for _, slot in slots:
        slot["primary"] = clean(slot.get("primary"), drop_repeats=False)
    for _, slot in slots:
        options = [clean(a, drop_repeats=True) for a in slot.get("alternatives") or []]
        options = [a for a in [slot["primary"], *options] if a]
        slot["primary"], slot["alternatives"] = (options[0], options[1:]) if options else (None, [])

    # Votes and selections are stored by id, so ids must be unique across the trip.
    for day in itinerary["days"]:
        day["slots"] = [s for s in day["slots"] if s["primary"]]
        for number, slot in enumerate(day["slots"], 1):
            prefix = f"d{day['day']}s{number}"
            slot["slot_id"] = f"slot-{prefix}"
            slot["primary"]["id"] = f"act-{prefix}-primary"
            for alt_number, alternative in enumerate(slot["alternatives"], 1):
                alternative["id"] = f"act-{prefix}-alt{alt_number}"
