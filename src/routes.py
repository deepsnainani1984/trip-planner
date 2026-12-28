"""Driving distances and times from the Google Maps Routes API."""
import logging
import os

import httpx

logger = logging.getLogger(__name__)

ROUTES_URL = "https://routes.googleapis.com/directions/v2:computeRoutes"
MAX_DRIVE_MINUTES = 240


def format_distance(km: float) -> str:
    return f"{km:.0f} km" if km >= 10 else f"{km:.1f} km"


def format_duration(minutes: int) -> str:
    hours, mins = divmod(minutes, 60)
    if not hours:
        return f"{mins} min"
    return f"{hours}h {mins}min" if mins else f"{hours}h"


async def get_leg(http: httpx.AsyncClient, origin: str, destination: str) -> dict:
    """Look up one drive. `km` and `minutes` are None if no route is available."""
    leg = {"origin": origin, "destination": destination, "km": None, "minutes": None}
    try:
        response = await http.post(
            ROUTES_URL,
            headers={
                "X-Goog-Api-Key": os.environ["GOOGLE_MAPS_API_KEY"],
                "X-Goog-FieldMask": "routes.duration,routes.distanceMeters",
            },
            json={
                "origin": {"address": origin},
                "destination": {"address": destination},
                "travelMode": "DRIVE",
            },
        )
        if response.is_error:
            logger.error("Routes API returned %s: %s", response.status_code, response.text[:500])
            return leg
        routes = response.json().get("routes")
        if not routes:
            logger.warning("Routes API found no drive for one leg of the trip")
            return leg
        # Zero values are omitted from the response, e.g. when both stops are the same place.
        km = routes[0].get("distanceMeters", 0) / 1000
        minutes = round(float(routes[0].get("duration", "0s").rstrip("s")) / 60)
        leg.update(km=km, minutes=minutes)
    except Exception:
        logger.exception("Routes API lookup failed")
    return leg


def apply_legs(itinerary: dict, legs: list[dict]) -> None:
    """Write the looked-up drives into the plan, replacing anything the model wrote.

    The model only chooses which day each leg falls on (`drive_legs`, numbered from 1).
    """
    days = itinerary["days"]
    day_of_leg: dict[int, int] = {}
    for index, day in enumerate(days):
        chosen = day.pop("drive_legs", None)
        for number in chosen if isinstance(chosen, list) else []:
            if isinstance(number, int) and 1 <= number <= len(legs):
                day_of_leg.setdefault(number, index)
    # Never lose a drive the model forgot: put it on the day of the next leg, or the last day.
    following = len(days) - 1
    for number in range(len(legs), 0, -1):
        if number not in day_of_leg:
            logger.warning("Model did not schedule leg %d", number)
            day_of_leg[number] = following
        following = day_of_leg[number]

    for index, day in enumerate(days):
        todays = [leg for n, leg in enumerate(legs, 1) if day_of_leg[n] == index]
        day.update(drive_from=None, drive_distance=None, drive_time=None, drive_warning=None)
        if not todays:
            continue
        day["drive_from"] = todays[0]["origin"]
        if any(leg["minutes"] is None for leg in todays):
            day["drive_warning"] = "Drive time unavailable. Check this route before you travel."
            continue
        minutes = sum(leg["minutes"] for leg in todays)
        day["drive_distance"] = format_distance(sum(leg["km"] for leg in todays))
        day["drive_time"] = format_duration(minutes)
        if minutes > MAX_DRIVE_MINUTES:
            day["drive_warning"] = "Over 4 hours of driving. Consider splitting this drive."

    if any(leg["km"] is None for leg in legs):
        itinerary["total_distance"] = "Total distance unavailable"
    else:
        itinerary["total_distance"] = format_distance(sum(leg["km"] for leg in legs))
