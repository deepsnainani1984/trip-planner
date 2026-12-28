"""Live flight and hotel prices from SerpApi, cached on disk to save searches."""
import hashlib
import json
import logging
import os
import time
from pathlib import Path

import httpx

from .best_time import distance_km

logger = logging.getLogger(__name__)
# httpx logs full URLs at INFO level, and SerpApi takes its key in the URL.
logging.getLogger("httpx").setLevel(logging.WARNING)

SEARCH_URL = "https://serpapi.com/search.json"
ACCOUNT_URL = "https://serpapi.com/account.json"
CACHE_DIR = Path(__file__).parent.parent / ".cache" / "prices"
CACHE_SECONDS = 12 * 3600
MIN_REVIEWS = 50
MAX_HOTEL_KM = 40


class PriceError(Exception):
    """A price lookup failed. The message is safe to show and never contains the API key."""


async def _get(http: httpx.AsyncClient, url: str, params: dict) -> dict:
    try:
        response = await http.get(url, params={**params, "api_key": os.environ["SERPAPI_API_KEY"]})
    except httpx.HTTPError as e:
        logger.error("Price service request failed: %s", type(e).__name__)
        raise PriceError("The price service did not respond.") from None
    if response.is_error:
        logger.error("Price service returned %s", response.status_code)
        raise PriceError("The price service refused the search.")
    return response.json()


async def searches_left(http: httpx.AsyncClient) -> int:
    """Checking the account is free."""
    return int((await _get(http, ACCOUNT_URL, {})).get("total_searches_left") or 0)


def _cache_file(params: dict) -> Path:
    digest = hashlib.sha256(json.dumps(params, sort_keys=True).encode()).hexdigest()[:24]
    return CACHE_DIR / f"{digest}.json"


def read_cache(params: dict) -> dict | None:
    path = _cache_file(params)
    try:
        if time.time() - path.stat().st_mtime < CACHE_SECONDS:
            return json.loads(path.read_text())
    except (OSError, ValueError):
        pass
    return None


async def live_search(http: httpx.AsyncClient, params: dict) -> dict:
    """Returns {} if nothing was found. Empty replies are free, and often temporary, so they aren't saved."""
    data = await _get(http, SEARCH_URL, params)
    kept = {k: data[k] for k in KEPT_FIELDS if data.get(k)}
    if not any(k in kept for k in ("best_flights", "other_flights", "properties", "total_rate")):
        logger.warning("Price service found nothing: %s", str(data.get("error"))[:200])
        return {}
    try:
        CACHE_DIR.mkdir(parents=True, exist_ok=True)
        _cache_file(params).write_text(json.dumps(kept))
    except OSError:
        logger.exception("Could not save prices")
    return kept


KEPT_FIELDS = (
    "best_flights", "other_flights", "price_insights",
    "properties", "name", "type", "overall_rating", "reviews", "rate_per_night", "total_rate", "gps_coordinates",
)
LOCALE = {"currency": "USD", "hl": "en", "gl": "us"}


def flight_params(origins: list[str], destinations: list[str], depart: str, back: str, travelers: int) -> dict:
    return {
        "engine": "google_flights",
        "departure_id": ",".join(sorted(origins)),
        "arrival_id": ",".join(sorted(destinations)),
        "outbound_date": depart,
        "return_date": back,
        "adults": travelers,
        **LOCALE,
    }


def hotel_params(query: str, check_in: str, check_out: str, travelers: int) -> dict:
    return {
        "engine": "google_hotels",
        "q": query,
        "check_in_date": check_in,
        "check_out_date": check_out,
        "adults": travelers,
        **LOCALE,
    }


def read_flights(data: dict) -> dict | None:
    """Cheapest round trip, plus the cheapest nonstop. Prices are for the whole group."""
    flights = []
    for option in (data.get("best_flights") or []) + (data.get("other_flights") or []):
        if not option.get("price") or not option.get("flights"):
            continue
        first, last = option["flights"][0], option["flights"][-1]
        flights.append(
            {
                "price": option["price"],
                "airline": first.get("airline"),
                "from": first["departure_airport"]["id"],
                "to": last["arrival_airport"]["id"],
                "stops": len(option["flights"]) - 1,
                "minutes": option.get("total_duration"),
            }
        )
    if not flights:
        return None
    flights.sort(key=lambda f: f["price"])
    nonstop = next((f for f in flights if f["stops"] == 0), None)
    return {
        **flights[0],
        "nonstop_price": nonstop["price"] if nonstop else None,
        "price_level": (data.get("price_insights") or {}).get("price_level"),
    }


def _is_near(hotel: dict, near: dict) -> bool:
    """Guards against a hotel of the same name in another city."""
    point = hotel.get("gps_coordinates") or {}
    if "latitude" not in point or "longitude" not in point:
        return False
    return distance_km(near, {"lat": point["latitude"], "lng": point["longitude"]}) <= MAX_HOTEL_KM


def read_hotel(data: dict, min_rating: float, exact: bool, near: dict) -> dict | None:
    """Cheapest well-reviewed hotel close to the stop, or the named one if `exact`."""
    properties = data.get("properties") or ([data] if data.get("name") else [])
    hotels = [
        {
            "name": p["name"],
            "total": p["total_rate"]["extracted_lowest"],
            "nightly": (p.get("rate_per_night") or {}).get("extracted_lowest"),
            "rating": p.get("overall_rating"),
            "reviews": p.get("reviews") or 0,
        }
        for p in properties
        if p.get("name") and (p.get("total_rate") or {}).get("extracted_lowest") and _is_near(p, near)
    ]
    if exact:
        return hotels[0] if hotels else None
    good = [h for h in hotels if (h["rating"] or 0) >= min_rating and h["reviews"] >= MIN_REVIEWS]
    return min(good, key=lambda h: h["total"], default=None)
