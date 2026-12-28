"""Run every case through the planner and save the scores.

    python evals/run.py --label current
    python evals/run.py --label baseline --project /path/to/older/checkout

`--project` lets an older version of the planner be scored by today's rules.
Uses live Gemini and Google Maps calls.
"""
import argparse
import asyncio
import inspect
import json
import os
import re
import sys
import time
from datetime import date, timedelta
from pathlib import Path

HERE = Path(__file__).resolve().parent
sys.path.insert(0, str(HERE))
from score import score_plan, words  # noqa: E402

START = date(2027, 4, 12)
AT_ONCE = 4


def place_checker(gmaps):
    def check(activity: dict, stop: str) -> bool:
        rating = activity.get("rating")
        if not rating or not activity.get("name"):
            return False
        for place in gmaps.places(query=f"{activity['name']}, {stop}").get("results", [])[:3]:
            mine, theirs = words(activity["name"]), words(place.get("name", ""))
            similar = len(mine & theirs) >= 0.5 * min(len(mine), len(theirs)) and mine & theirs
            if similar and abs(place.get("rating", 0) - rating) <= 0.05:
                return True
        return False
    return check


async def true_minutes(http, stops: list[str]) -> list[int]:
    """Drive times straight from Google, independent of the planner's own code."""
    async def one(a: str, b: str) -> int:
        response = await http.post(
            "https://routes.googleapis.com/directions/v2:computeRoutes",
            headers={"X-Goog-Api-Key": os.environ["GOOGLE_MAPS_API_KEY"], "X-Goog-FieldMask": "routes.duration"},
            json={"origin": {"address": a}, "destination": {"address": b}, "travelMode": "DRIVE"},
        )
        response.raise_for_status()
        return round(float(re.sub("s$", "", response.json()["routes"][0].get("duration", "0s"))) / 60)
    return await asyncio.gather(*(one(a, b) for a, b in zip(stops, stops[1:])))


async def run_case(case: dict, plan_itinerary, gmaps, client, http, gate) -> dict:
    async with gate:
        options = {
            "gmaps": gmaps, "client": client,
            "starting_point": case["start"], "destinations": case["stops"],
            "start_date": START.isoformat(),
            "end_date": (START + timedelta(days=sum(case["days"]) - 1)).isoformat(),
            "num_travelers": 4, "traveler_type": "family",
            "return_to_start": case["return"], "destination_days": case["days"],
        }
        # Older planners accept fewer options.
        accepted = inspect.signature(plan_itinerary).parameters
        started = time.time()
        try:
            plan = await plan_itinerary(**{k: v for k, v in options.items() if k in accepted})
            seconds = time.time() - started
            truth = await true_minutes(http, [case["start"], *case["stops"], case["start"]])
            checks = await asyncio.to_thread(score_plan, case, plan, truth, place_checker(gmaps))
        except Exception as e:
            print(f"  {case['id']}: failed ({type(e).__name__})")
            return {"id": case["id"], "error": type(e).__name__}
        print(f"  {case['id']}: {seconds:.0f}s")
        days = [f"{d.get('location')} [{d.get('drive_time') or '-'}]" for d in plan["days"]]
        return {"id": case["id"], "seconds": round(seconds, 1), "checks": checks, "days": days}


async def main() -> None:
    parser = argparse.ArgumentParser()
    parser.add_argument("--label", required=True)
    parser.add_argument("--project", type=Path, default=HERE.parent)
    args = parser.parse_args()
    sys.path.insert(0, str(args.project.resolve()))

    import googlemaps
    import httpx
    from dotenv import load_dotenv
    from google import genai
    from src.agents.itinerary import plan_itinerary

    load_dotenv(HERE.parent / ".env", override=True)
    cases = json.loads((HERE / "cases.json").read_text())
    gmaps = googlemaps.Client(key=os.environ["GOOGLE_MAPS_API_KEY"], timeout=20)
    client = genai.Client(api_key=os.environ["GOOGLE_API_KEY"])
    gate = asyncio.Semaphore(AT_ONCE)
    async with httpx.AsyncClient(timeout=20) as http:
        results = await asyncio.gather(*(run_case(c, plan_itinerary, gmaps, client, http, gate) for c in cases))

    totals: dict[str, list[int]] = {}
    for result in results:
        for check, (passed, total) in result.get("checks", {}).items():
            row = totals.setdefault(check, [0, 0])
            row[0] += passed
            row[1] += total
    summary = {"cases": len(cases), "plans_completed": sum("checks" in r for r in results), "totals": totals}
    out = HERE / "results" / f"{args.label}.json"
    out.parent.mkdir(exist_ok=True)
    out.write_text(json.dumps({"label": args.label, "run_on": date.today().isoformat(), **summary, "results": results}, indent=2, ensure_ascii=False) + "\n")
    print(f"{args.label}: {summary['plans_completed']}/{len(cases)} plans completed")
    for check, (passed, total) in totals.items():
        print(f"  {check}: {passed}/{total}")


if __name__ == "__main__":
    asyncio.run(main())
