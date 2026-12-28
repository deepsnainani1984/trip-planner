"""Decide which day is spent where, so the model never has to guess."""
import logging
from datetime import date, timedelta

from .routes import format_distance, format_duration

logger = logging.getLogger(__name__)

# Long first and last drives are normal on a road trip, so they get a much higher limit
# than drives between stops.
MAX_BETWEEN_STOPS_MINUTES = 240
MAX_FIRST_OR_LAST_MINUTES = 600

ALL_SLOTS = ("Morning", "Afternoon", "Evening")


def plan_stops(starting_point: str, destinations: list[str], return_to_start: bool) -> list[str]:
    stops = [starting_point, *destinations]
    if return_to_start and stops[-1] != starting_point:
        stops.append(starting_point)
    return stops


def trip_length(start_date: str, end_date: str) -> int:
    return max(1, (date.fromisoformat(end_date) - date.fromisoformat(start_date)).days + 1)


def allocate_days(total: int, wanted: list[int | None]) -> list[int]:
    """Split the trip between stops: honour requested days, share the rest evenly.

    Expects at least one day per stop.
    """
    days = [max(1, w) if w else 0 for w in wanted]
    flexible = [i for i, d in enumerate(days) if not d]
    # Requests that don't fit are trimmed, longest stay first.
    while sum(days) > total - len(flexible):
        days[days.index(max(days))] -= 1
    left = total - sum(days)
    if flexible:
        share, extra = divmod(left, len(flexible))
        for position, i in enumerate(flexible):
            days[i] = share + (position < extra)
    else:
        days[days.index(max(days))] += left
    return days


def arrival_days(total: int, count: int, wanted: list[int | None]) -> list[int]:
    """The day (from 0) on which each stop is reached."""
    if total < count:
        return [i * total // count for i in range(count)]  # several stops share a day
    stays = allocate_days(total, (list(wanted) + [None] * count)[:count])
    return [sum(stays[:i]) for i in range(count)]


def stop_per_day(total: int, count: int, wanted: list[int | None]) -> list[int]:
    """Which stop each day is spent at; the first one if several share a day."""
    arrivals = arrival_days(total, count, wanted)
    current, stops = 0, []
    for day in range(total):
        current = arrivals.index(day) if day in arrivals else current
        stops.append(current)
    return stops


def free_slots(leg: dict, heading_home: bool) -> tuple[str, ...]:
    """Parts of the day left for activities, leaving in the morning or heading home after them."""
    minutes = leg["minutes"]
    if minutes is None or minutes <= 90:
        return ALL_SLOTS
    if minutes <= 300:
        return ("Morning", "Afternoon") if heading_home else ("Afternoon", "Evening")
    if minutes <= 600:
        return ("Morning",) if heading_home else ("Evening",)
    return ()


def build_schedule(
    start_date: str,
    end_date: str,
    destinations: list[str],
    wanted: list[int | None],
    legs: list[dict],
) -> list[dict]:
    """One entry per day: where it is spent, what is driven, and which slots are free."""
    total = trip_length(start_date, end_date)
    count = len(destinations)
    arrivals = arrival_days(total, count, wanted)

    schedule = []
    for index in range(total):
        # Leg n arrives at stop n; one extra leg, if present, is the drive home on the last day.
        numbers = [i + 1 for i in range(count) if arrivals[i] == index]
        location = " & ".join(destinations[n - 1] for n in numbers) or schedule[-1]["location"]
        if index == total - 1 and len(legs) > count:
            numbers.append(len(legs))
        day = {
            "day": index + 1,
            "date": (date.fromisoformat(start_date) + timedelta(days=index)).isoformat(),
            "location": location,
        }
        day.update(_describe_drives(numbers, legs, count))
        schedule.append(day)
    return schedule


def _describe_drives(numbers: list[int], legs: list[dict], count: int) -> dict:
    info = dict.fromkeys(("drive_from", "drive_to", "drive_distance", "drive_time", "drive_warning"))
    info["free_slots"] = list(ALL_SLOTS)
    # Staying at the starting point is not a drive.
    numbers = [n for n in numbers if legs[n - 1]["origin"] != legs[n - 1]["destination"]]
    if not numbers:
        return info
    drives = [legs[n - 1] for n in numbers]
    info["free_slots"] = [
        slot for slot in ALL_SLOTS if all(slot in free_slots(legs[n - 1], n > count) for n in numbers)
    ]
    info["drive_from"] = drives[0]["origin"]
    info["drive_to"] = drives[-1]["destination"]
    if any(leg["minutes"] is None for leg in drives):
        info["drive_warning"] = "Drive time unavailable. Check this route before you travel."
        return info
    minutes = sum(leg["minutes"] for leg in drives)
    info["drive_distance"] = format_distance(sum(leg["km"] for leg in drives))
    info["drive_time"] = format_duration(minutes)
    if minutes > MAX_FIRST_OR_LAST_MINUTES:
        info["drive_warning"] = "Over 10 hours of driving. Consider an overnight stop on the way."
    elif any(
        legs[n - 1]["minutes"] > MAX_BETWEEN_STOPS_MINUTES for n in numbers if 1 < n < len(legs)
    ):
        info["drive_warning"] = "Over 4 hours between stops. Consider splitting this drive."
    return info


def describe_schedule(schedule: list[dict]) -> str:
    return "\n".join(
        f"  Day {day['day']} ({day['date']}): {day['location']}. "
        f"Slots: {', '.join(day['free_slots']) or 'none (driving day, return an empty list)'}"
        + (f". Drives: {day['drive_from']} → {day['drive_to']}" if day["drive_from"] else "")
        for day in schedule
    )


def apply_schedule(itinerary: dict, schedule: list[dict], legs: list[dict]) -> None:
    """Make the plan follow the schedule exactly; only the activities come from the model."""
    planned = [day if isinstance(day, dict) else {} for day in itinerary["days"]]
    if len(planned) != len(schedule):
        logger.warning("Model planned %d days instead of %d", len(planned), len(schedule))
    planned += [{} for _ in schedule[len(planned):]]
    itinerary["days"] = []
    for entry, plan in zip(schedule, planned):
        day = {key: value for key, value in entry.items() if key != "free_slots"}
        day["slots"] = [
            slot
            for slot in plan.get("slots") or []
            if isinstance(slot, dict) and slot.get("time_of_day") in entry["free_slots"]
        ]
        itinerary["days"].append(day)

    if any(leg["km"] is None for leg in legs):
        itinerary["total_distance"] = "Total distance unavailable"
    else:
        itinerary["total_distance"] = format_distance(sum(leg["km"] for leg in legs))
