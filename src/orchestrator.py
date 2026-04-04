import json
import asyncio
import os
from typing import AsyncGenerator
import google.generativeai as genai
import googlemaps
from .models import TripRequest
from .agents.itinerary import plan_itinerary
from .agents.hotel import search_hotels
from .agents.car_rental import search_car_rentals
from .agents.restaurant import recommend_restaurants

SYNTHESIS_SYSTEM = """You are an expert travel planning orchestrator presenting a comprehensive trip plan.
Synthesize the data from all specialized agents into a clear, personalized, actionable itinerary.

Structure your response as:
1. A personalized trip overview (2-3 sentences)
2. Day-by-day itinerary with drives, locations, and activities
3. Hotel recommendations per destination (highlight star rating and value)
4. Car rental recommendation (top pick with details)
5. Restaurant highlights per destination (emphasize dietary accommodations)
6. 3-5 practical tips specific to this trip

Use markdown formatting with headers (##), bullet points, and bold text. Be warm, specific, and helpful."""


async def run_orchestrator_stream(request: TripRequest) -> AsyncGenerator[dict, None]:
    """Async generator that yields event dicts for SSE or CLI consumption."""
    from dotenv import load_dotenv
    from pathlib import Path
    load_dotenv(Path(__file__).parent.parent / ".env")
    genai.configure(api_key=os.environ["GOOGLE_API_KEY"])
    model = genai.GenerativeModel("gemini-2.0-flash")
    gmaps = googlemaps.Client(key=os.environ["GOOGLE_MAPS_API_KEY"])

    budget_info = ""
    if request.budget_min_per_night and request.budget_max_per_night:
        budget_info = f"\n- Hotel budget: ${request.budget_min_per_night}–${request.budget_max_per_night}/night"
    elif request.budget_max_per_night:
        budget_info = f"\n- Hotel budget: up to ${request.budget_max_per_night}/night"
    dietary_info = f"\n- Dietary preferences: {', '.join(request.dietary_preferences)}" if request.dietary_preferences else ""

    yield {"type": "progress", "message": "Dispatching 4 specialized agents in parallel..."}

    try:
        itinerary_result, hotel_result, rental_result, restaurant_result = await asyncio.gather(
            plan_itinerary(
                gmaps, model,
                starting_point=request.starting_point,
                destinations=request.destinations,
                start_date=request.start_date,
                end_date=request.end_date,
                num_travelers=request.num_travelers,
                traveler_type=request.traveler_type,
            ),
            search_hotels(
                gmaps, model,
                destinations=request.destinations,
                budget_min=request.budget_min_per_night,
                budget_max=request.budget_max_per_night,
                num_travelers=request.num_travelers,
                traveler_type=request.traveler_type,
            ),
            search_car_rentals(
                gmaps, model,
                pickup_location=request.starting_point,
                start_date=request.start_date,
                end_date=request.end_date,
                num_travelers=request.num_travelers,
                traveler_type=request.traveler_type,
            ),
            recommend_restaurants(
                gmaps, model,
                destinations=request.destinations,
                dietary_preferences=request.dietary_preferences,
                traveler_type=request.traveler_type,
            ),
        )
    except Exception as e:
        yield {"type": "error", "message": str(e)}
        return

    yield {"type": "agents_done", "message": "All agents complete. Synthesizing with Gemini..."}

    synthesis_prompt = f"""You are presenting a complete trip plan. The user's request:
- Starting point: {request.starting_point}
- Destinations: {', '.join(request.destinations)}
- Dates: {request.start_date} to {request.end_date}
- Travelers: {request.num_travelers} ({request.traveler_type}){budget_info}{dietary_info}

DATA FROM SPECIALIZED AGENTS:

=== ITINERARY AGENT (Google Maps Directions) ===
{json.dumps(itinerary_result, indent=2)}

=== HOTEL AGENT (Google Places) ===
{json.dumps(hotel_result, indent=2)}

=== CAR RENTAL AGENT (Google Places) ===
{json.dumps(rental_result, indent=2)}

=== RESTAURANT AGENT (Google Places) ===
{json.dumps(restaurant_result, indent=2)}

Present this as a clear, comprehensive, personalized trip plan using the real data above.
Use markdown formatting."""

    try:
        response = await model.generate_content_async(
            synthesis_prompt,
            generation_config=genai.types.GenerationConfig(max_output_tokens=4000),
            stream=True,
        )
        async for chunk in response:
            if chunk.text:
                yield {"type": "chunk", "text": chunk.text}
    except Exception as e:
        yield {"type": "error", "message": f"Synthesis error: {e}"}
        return

    yield {"type": "done"}


async def run_orchestrator(request: TripRequest) -> None:
    """CLI version: consumes the stream and prints with Rich."""
    from rich.console import Console
    from rich.panel import Panel
    console = Console()

    console.print(Panel(
        f"Planning: {request.starting_point} → {' → '.join(request.destinations)}",
        style="blue"
    ))

    async for event in run_orchestrator_stream(request):
        if event["type"] == "progress":
            console.print(f"[blue]⏳ {event['message']}[/blue]")
        elif event["type"] == "agents_done":
            console.print(f"[green]✅ {event['message']}[/green]")
        elif event["type"] == "chunk":
            print(event["text"], end="", flush=True)
        elif event["type"] == "error":
            console.print(f"[red]Error: {event['message']}[/red]")
        elif event["type"] == "done":
            console.print("\n\n[green]Trip plan complete![/green]")
