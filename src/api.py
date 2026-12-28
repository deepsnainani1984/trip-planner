import json
import os
import asyncio
import logging
from pathlib import Path
from dotenv import load_dotenv
from fastapi import FastAPI, HTTPException, Query, WebSocket, WebSocketDisconnect
from fastapi.responses import HTMLResponse, StreamingResponse, JSONResponse
from fastapi.encoders import jsonable_encoder
from google import genai
import googlemaps
from pydantic import BaseModel
from typing import Optional

from .agents.price_agent import PriceRequest, find_prices
from .best_time import BestTimeError, BestTimeRequest, find_best_time
from .prices import PriceError

logger = logging.getLogger(__name__)


# ─── WebSocket Connection Manager ────────────────────────────────────────────

class ConnectionManager:
    def __init__(self):
        # trip_id → set of (websocket, user_info) tuples
        self.rooms: dict[str, dict[str, WebSocket]] = {}

    async def connect(self, trip_id: str, client_id: str, ws: WebSocket):
        await ws.accept()
        if trip_id not in self.rooms:
            self.rooms[trip_id] = {}
        self.rooms[trip_id][client_id] = ws
        # Notify others that a new user joined
        await self.broadcast(trip_id, {
            "type": "presence",
            "action": "join",
            "client_id": client_id,
            "online_count": len(self.rooms[trip_id]),
        }, exclude=client_id)
        # Tell the joiner how many are currently online
        try:
            await ws.send_json({
                "type": "welcome",
                "client_id": client_id,
                "online_count": len(self.rooms[trip_id]),
            })
        except Exception:
            pass

    def disconnect(self, trip_id: str, client_id: str):
        if trip_id in self.rooms:
            self.rooms[trip_id].pop(client_id, None)
            if not self.rooms[trip_id]:
                del self.rooms[trip_id]

    async def broadcast(self, trip_id: str, message: dict, exclude: str | None = None):
        """Send message to all clients in the room except the excluded client_id."""
        if trip_id not in self.rooms:
            return
        dead = []
        for cid, ws in self.rooms[trip_id].items():
            if cid == exclude:
                continue
            try:
                await ws.send_json(message)
            except Exception:
                dead.append(cid)
        for cid in dead:
            self.rooms[trip_id].pop(cid, None)

    def online_count(self, trip_id: str) -> int:
        return len(self.rooms.get(trip_id, {}))


manager = ConnectionManager()

load_dotenv()

app = FastAPI(title="AI Trip Planner")

_HTML = (Path(__file__).parent / "static" / "index.html").read_text()


def _get_gmaps() -> googlemaps.Client:
    load_dotenv(Path(__file__).parent.parent / ".env", override=True)
    return googlemaps.Client(key=os.environ["GOOGLE_MAPS_API_KEY"])


class TripRequestBody(BaseModel):
    starting_point: str
    destinations: list[str]
    start_date: str
    end_date: str
    num_travelers: int = 1
    traveler_type: str = "solo"
    budget_min_per_night: Optional[int] = None
    budget_max_per_night: Optional[int] = None
    dietary_preferences: list[str] = []
    return_to_start: bool = True
    destination_days: Optional[list[Optional[int]]] = None


# ─── Legacy HTML fallback ────────────────────────────────────────────────────

@app.get("/", response_class=HTMLResponse)
async def index():
    return _HTML


# ─── Planning endpoint ───────────────────────────────────────────────────────

@app.post("/plan")
async def plan_trip(body: TripRequestBody):
    from .models import TripRequest
    from .orchestrator import run_orchestrator_stream

    request = TripRequest(**body.model_dump())

    async def event_stream():
        async for event in run_orchestrator_stream(request):
            yield f"data: {json.dumps(event)}\n\n"

    return StreamingResponse(
        event_stream(),
        media_type="text/event-stream",
        headers={"Cache-Control": "no-cache", "X-Accel-Buffering": "no"},
    )


# ─── Places Autocomplete proxy ───────────────────────────────────────────────

@app.get("/api/autocomplete")
async def autocomplete(
    input: str = Query(..., min_length=2),
    mode: str = Query(default="location"),  # "location" | "destination"
):
    """
    Proxy Google Places Autocomplete — keeps API key server-side.
    mode=location  → bias toward cities/addresses (starting points)
    mode=destination → no type filter so mountains, parks, landmarks all appear
    """
    try:
        gmaps = _get_gmaps()
        # For destinations we want natural features, parks, mountains etc.
        # '(regions)' covers administrative regions + natural features.
        # No type filter (None) gives the broadest coverage for destinations.
        types = ["geocode"] if mode == "location" else None
        kwargs: dict = {"input_text": input, "language": "en"}
        if types:
            kwargs["types"] = types
        result = await asyncio.to_thread(
            gmaps.places_autocomplete,
            **kwargs,
        )
        suggestions = [
            {
                "place_id": p["place_id"],
                "description": p["description"],
                "main_text": p["structured_formatting"]["main_text"],
                "secondary_text": p["structured_formatting"].get("secondary_text", ""),
            }
            for p in result[:7]
        ]
        return JSONResponse({"suggestions": suggestions})
    except Exception as e:
        return JSONResponse({"suggestions": [], "error": str(e)})


@app.get("/api/nearby-destinations")
async def nearby_destinations(location: str = Query(..., min_length=2)):
    """
    Suggest famous destinations near a starting point.
    Uses Google Places Text Search (no radius cap) with multiple category queries
    so national parks, mountains, cities, and landmarks all surface.
    """
    try:
        gmaps = _get_gmaps()

        # Run several parallel text-search queries to cover different destination types
        queries = [
            f"national parks near {location}",
            f"famous cities to visit near {location}",
            f"top tourist attractions near {location}",
            f"mountains and natural landmarks near {location}",
        ]

        async def _text_search(q: str) -> list[dict]:
            try:
                res = await asyncio.to_thread(gmaps.places, query=q)
                return res.get("results", [])[:5]
            except Exception:
                return []

        all_results = await asyncio.gather(*[_text_search(q) for q in queries])

        seen: set[str] = set()
        suggestions: list[dict] = []

        for results in all_results:
            for p in results:
                name: str = p.get("name", "")
                place_id: str = p.get("place_id", "")
                if not name or place_id in seen:
                    continue
                seen.add(place_id)
                address = p.get("formatted_address", p.get("vicinity", ""))
                # Build a clean description: "Name, City, State"
                addr_parts = address.split(",")
                short_addr = ", ".join(addr_parts[:3]).strip() if len(addr_parts) >= 2 else address
                suggestions.append({
                    "place_id": place_id,
                    "name": name,
                    "description": f"{name}, {short_addr}" if short_addr else name,
                    "rating": p.get("rating", None),
                    "types": p.get("types", []),
                })

        # Sort by rating descending, keep top 10
        suggestions.sort(key=lambda x: x["rating"] or 0, reverse=True)
        return JSONResponse({"suggestions": suggestions[:10]})
    except Exception as e:
        return JSONResponse({"suggestions": [], "error": str(e)})


# ─── Best time to go ─────────────────────────────────────────────────────────

@app.post("/api/best-time")
async def best_time(body: BestTimeRequest):
    try:
        return await find_best_time(_get_gmaps(), body)
    except BestTimeError as e:
        raise HTTPException(status_code=e.status, detail=str(e))
    except Exception:
        logger.exception("Best time search failed")
        raise HTTPException(status_code=502, detail="Could not compare dates right now. Please try again.")


# ─── Price-checking agent ────────────────────────────────────────────────────

@app.post("/api/best-prices")
async def best_prices(body: PriceRequest):
    gmaps = _get_gmaps()
    if not os.environ.get("SERPAPI_API_KEY"):
        raise HTTPException(status_code=503, detail="Price checking needs SERPAPI_API_KEY in .env.")

    async def event_stream():
        try:
            client = genai.Client(api_key=os.environ["GOOGLE_API_KEY"])
            async for event in find_prices(gmaps, client, body):
                yield f"data: {json.dumps(jsonable_encoder(event))}\n\n"
        except (BestTimeError, PriceError) as e:
            yield f"data: {json.dumps({'type': 'error', 'message': str(e)})}\n\n"
        except Exception:
            logger.exception("Price agent failed")
            yield f"data: {json.dumps({'type': 'error', 'message': 'Could not check prices. Please try again.'})}\n\n"

    return StreamingResponse(
        event_stream(),
        media_type="text/event-stream",
        headers={"Cache-Control": "no-cache", "X-Accel-Buffering": "no"},
    )


# ─── Real-time Collaboration WebSocket ───────────────────────────────────────

@app.websocket("/ws/{trip_id}")
async def websocket_endpoint(ws: WebSocket, trip_id: str, client_id: str = "anon"):
    """
    One room per trip_id. All messages received from a client are broadcast
    to every other connected client in the same room.

    Supported message types (sent by clients, relayed verbatim):
        tag_change      – { activity_id, tag }
        upvote          – { activity_id }
        select_activity – { slot_id, activity_id }
        select_rest     – { slot_id, restaurant_id }
        reorder_slots   – { day, new_order }
        reorder_rests   – { destination, new_order }
        restaurant_tag  – { restaurant_id, tag }
        restaurant_upvote – { restaurant_id }
        cursor          – { label } (lightweight presence indicator)
    """
    await manager.connect(trip_id, client_id, ws)
    try:
        # Keep-alive ping task
        async def ping():
            while True:
                await asyncio.sleep(25)
                try:
                    await ws.send_json({"type": "ping"})
                except Exception:
                    break

        ping_task = asyncio.create_task(ping())
        try:
            while True:
                data = await ws.receive_json()
                # Attach sender id so clients can skip their own echo
                data["from_client"] = client_id
                await manager.broadcast(trip_id, data, exclude=client_id)
        finally:
            ping_task.cancel()
    except WebSocketDisconnect:
        pass
    finally:
        manager.disconnect(trip_id, client_id)
        await manager.broadcast(trip_id, {
            "type": "presence",
            "action": "leave",
            "client_id": client_id,
            "online_count": manager.online_count(trip_id),
        })

