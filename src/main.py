import anyio
import sys
from dotenv import load_dotenv
from rich.console import Console
from rich.panel import Panel
from rich.prompt import Prompt, IntPrompt, Confirm
from rich.table import Table
from .models import TripRequest
from .orchestrator import run_orchestrator

load_dotenv()
console = Console()


def collect_trip_details() -> TripRequest:
    console.print(Panel.fit(
        "[bold blue]AI-Powered Trip Planner[/bold blue]\n"
        "[dim]Multi-agent system: Gemini AI + Google Maps[/dim]",
        border_style="blue",
    ))
    console.print()

    starting_point = Prompt.ask("Starting point (city or location)")

    destinations_raw = Prompt.ask("Destinations (comma-separated, e.g. Portland, San Francisco)")
    destinations = [d.strip() for d in destinations_raw.split(",") if d.strip()]
    while not destinations:
        console.print("[yellow]Please enter at least one destination.[/yellow]")
        destinations_raw = Prompt.ask("Destinations")
        destinations = [d.strip() for d in destinations_raw.split(",") if d.strip()]

    return_to_start = Confirm.ask("Drive back to the starting point at the end?", default=True)

    start_date = Prompt.ask("\nStart date", default="2025-06-01")
    end_date = Prompt.ask("End date", default="2025-06-07")
    num_travelers = IntPrompt.ask("\nNumber of travelers", default=1)
    traveler_type_input = Prompt.ask("Traveler type", choices=["solo", "family"], default="solo")

    console.print("\n[bold]Hotel budget per night[/bold] (press Enter to skip)")
    budget_min_str = Prompt.ask("  Minimum (USD)", default="")
    budget_max_str = Prompt.ask("  Maximum (USD)", default="")
    budget_min = int(budget_min_str) if budget_min_str.strip() else None
    budget_max = int(budget_max_str) if budget_max_str.strip() else None

    dietary_str = Prompt.ask("\nDietary preferences (comma-separated, or Enter to skip)", default="")
    dietary_preferences = [d.strip() for d in dietary_str.split(",") if d.strip()]

    console.print()
    table = Table(title="Trip Summary", border_style="blue")
    table.add_column("Field", style="bold")
    table.add_column("Value")
    table.add_row("Starting Point", starting_point)
    table.add_row("Destinations", " → ".join(destinations))
    table.add_row("Dates", f"{start_date} to {end_date}")
    table.add_row("Travelers", f"{num_travelers} ({traveler_type_input})")
    if budget_min or budget_max:
        table.add_row("Hotel Budget", f"${budget_min or '?'} – ${budget_max or '?'}/night")
    if dietary_preferences:
        table.add_row("Dietary", ", ".join(dietary_preferences))
    console.print(table)
    console.print()

    if not Confirm.ask("Proceed with these details?", default=True):
        console.print("Cancelled.")
        sys.exit(0)

    return TripRequest(
        starting_point=starting_point,
        destinations=destinations,
        start_date=start_date,
        end_date=end_date,
        num_travelers=num_travelers,
        traveler_type=traveler_type_input,
        budget_min_per_night=budget_min,
        budget_max_per_night=budget_max,
        dietary_preferences=dietary_preferences,
        return_to_start=return_to_start,
    )


async def async_main():
    request = collect_trip_details()
    console.print()
    await run_orchestrator(request)


def main():
    anyio.run(async_main)


if __name__ == "__main__":
    main()
