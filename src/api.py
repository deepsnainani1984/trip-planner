import json
import os
from pathlib import Path
from dotenv import load_dotenv
from fastapi import FastAPI
from fastapi.responses import HTMLResponse, StreamingResponse
from pydantic import BaseModel
from typing import Optional

load_dotenv()

app = FastAPI(title="AI Trip Planner")

_HTML = (Path(__file__).parent / "static" / "index.html").read_text()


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


@app.get("/", response_class=HTMLResponse)
async def index():
    return _HTML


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
