"""Real attractions, with ratings, from Google Places."""
import asyncio
import logging
import re
from collections import Counter

import googlemaps

logger = logging.getLogger(__name__)

SEARCHES = ("top tourist attractions in {stop}", "museums and parks in {stop}")
EVENING_SEARCH = "evening entertainment and viewpoints in {stop}"
FAMILY_EVENING_SEARCH = "family friendly evening activities and shows in {stop}"

NOT_ATTRACTIONS = {"lodging"}
NOT_FOR_FAMILIES = {"bar", "night_club", "casino", "liquor_store"}
ADULT_NAME = re.compile(r"\b(erotic|sex|strip club|burlesque|gentlemen'?s club)\b", re.IGNORECASE)

# A stop such as a hotel has few attractions of its own, so look around it as well.
FEW_PLACES = 20
NEARBY_RADIUS_METERS = 25_000


async def _search(gmaps: googlemaps.Client, query: str, **area) -> list[dict]:
    try:
        response = await asyncio.to_thread(gmaps.places, query=query, **area)
        return response.get("results", [])
    except Exception:
        logger.exception("Places search for attractions failed")
        return []


def _is_suitable(place: dict, traveler_type: str) -> bool:
    types = set(place.get("types", []))
    if types & NOT_ATTRACTIONS:
        return False
    if traveler_type != "family":
        return True
    return not types & NOT_FOR_FAMILIES and not ADULT_NAME.search(place["name"])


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

    def add(stop: str, found: list[dict]) -> None:
        for place in found:
            place_id = place.get("place_id")
            if not place_id or not place.get("name") or place_id in seen:
                continue
            if place.get("business_status", "OPERATIONAL") != "OPERATIONAL":
                continue
            if not _is_suitable(place, traveler_type):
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

    centers: dict[str, dict] = {}
    for (stop, _), found in zip(searches, results):
        add(stop, found)
        for place in found[:1]:
            centers.setdefault(stop, place.get("geometry", {}).get("location"))

    counts = Counter(place["stop"] for place in places.values())
    nearby = [
        (stop, search.replace(" in {stop}", ""), center)
        for stop, center in centers.items()
        if center and counts[stop] < FEW_PLACES
        for search in (*SEARCHES, evening)
    ]
    more = await asyncio.gather(
        *(
            _search(gmaps, query, location=(center["lat"], center["lng"]), radius=NEARBY_RADIUS_METERS)
            for _, query, center in nearby
        )
    )
    for (stop, _, _), found in zip(nearby, more):
        add(stop, found)
    return places


def describe_attractions(places: dict[str, dict]) -> str:
    lines: list[str] = []
    stop = None
    for ref, place in sorted(places.items(), key=lambda item: item[1]["stop"]):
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
