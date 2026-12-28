"""Score one itinerary against facts the planner did not supply itself."""
import re

FACTOR = {"h": 60, "m": 1}
STOP_WORDS = {"national", "park", "the", "usa"}


def parse_minutes(text: object) -> int | None:
    """"4h 45min", "3 hours 40 minutes" or "36 min" in minutes."""
    found = re.findall(r"(\d+(?:\.\d+)?)\s*(h|m)", str(text or "").lower())
    return round(sum(float(n) * FACTOR[unit] for n, unit in found)) if found else None


def words(name: str) -> set[str]:
    return set(re.findall(r"\w+", name.lower())) - STOP_WORDS


def stop_of(location: object, stops: list[str]) -> int | None:
    """Which stop a day's free-text location refers to, by the stop's place name."""
    text = str(location or "")
    spoken = words(text.split(" to ")[-1])  # "Las Vegas to Zion" is a day spent at Zion
    matches = [i for i, stop in enumerate(stops) if words(stop.split(",")[0]) <= spoken]
    return matches[0] if len(matches) == 1 else None


def score_plan(case: dict, plan: dict, true_minutes: list[int], check_place) -> dict:
    """Return {check: (passed, total)}. `check_place(activity, stop)` says if name and rating are real."""
    days = plan["days"]
    where = [stop_of(day.get("location"), case["stops"]) for day in days]
    start = words(case["start"].split(",")[0])
    last = days[-1]
    ends_at_start = any(
        start <= words(str(last.get(field) or "").split(" to ")[-1]) for field in ("drive_to", "location")
    )
    drives_home = ends_at_start and parse_minutes(last.get("drive_time")) is not None
    # Labelling the last day with the town you drive home to is fine; it still belongs to the last stop.
    if case["return"] and drives_home and where[-1] is None:
        where[-1] = len(case["stops"]) - 1
    wanted = [i for i, n in enumerate(case["days"]) for _ in range(n)]

    # Drive into each stop: the first day there should state the real time, within 15%.
    drives_right = 0
    needed = 0
    for stop, truth in enumerate(true_minutes[: len(case["stops"])]):
        if case["start"] == case["stops"][0] and stop == 0:
            continue  # staying at the start is not a drive
        needed += 1
        day = days[where.index(stop)] if stop in where else {}
        if day is last and drives_home and case["return"]:
            truth += true_minutes[-1]  # arriving and heading home on the same day
        stated = parse_minutes(day.get("drive_time"))
        drives_right += stated is not None and abs(stated - truth) <= 0.15 * truth

    main = [(slot["primary"], where[i]) for i, day in enumerate(days)
            for slot in day.get("slots") or [] if slot.get("primary")]
    names = [activity.get("name", "").strip().lower() for activity, _ in main]
    # Check one activity a day to limit paid lookups.
    sample = [(day["slots"][0]["primary"], where[i]) for i, day in enumerate(days)
              if day.get("slots") and day["slots"][0].get("primary")]
    real = sum(bool(check_place(a, case["stops"][s] if s is not None else case["start"])) for a, s in sample)

    checks = {
        "Days spent at the stop the traveler asked for": (
            sum(a == b for a, b in zip(where, wanted)), len(wanted)),
        "Drive times within 15% of Google's": (drives_right, needed),
        "Activity exists and its rating is right": (real, len(sample)),
        "Main activities not repeated": (len(set(names)), len(names)),
    }
    if case["return"]:
        checks["Drive home is planned"] = (int(drives_home), 1)
    return checks
