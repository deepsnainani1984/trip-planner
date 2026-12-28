"""Driving distances and times from the Google Maps Routes API."""
import logging
import os

import httpx

logger = logging.getLogger(__name__)

ROUTES_URL = "https://routes.googleapis.com/directions/v2:computeRoutes"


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
