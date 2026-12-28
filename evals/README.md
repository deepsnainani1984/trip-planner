# Itinerary evals

Eight family road trips, scored against facts the planner doesn't supply itself: the traveler's request, Google drive times and Google Places ratings.

## Results

Run on 27 December 2026, once per version, using `gemini-2.5-flash`.

| Check | Before | After |
|---|---|---|
| Days spent at the stop the traveler asked for | 33/44 (75%) | **44/44 (100%)** |
| Drive times within 15% of Google's | 10/16 (63%) | **16/16 (100%)** |
| Activity exists and its rating is right | 11/44 (25%) | **40/44 (91%)** |
| Drive home is planned | 4/6 | **6/6** |
| Main activities not repeated | **55/55** | 105/107 |
| Median time to plan the itinerary | **7 s** | 10 s |

*Before* is commit `032f003`, where Gemini wrote every detail. *After* is the current version, where code sets the days, drives and ratings.

## How to read this

- **Small sample.** Eight trips and one run each. Results vary between runs, so treat small differences as noise.
- **Some gains are by design.** The current version copies drive times and ratings from Google, so high scores there show the design works, not that the model improved.
- **The old version was never told the days.** It had no way to ask for them. That missing feature is part of what is measured.
- **What got worse:** two repeated activities on the longest stay, and about 3 seconds more waiting.
- **Not measured:** whether families like the plans, opening hours, or the price-checking agent.

## Run it

Needs `GOOGLE_API_KEY` and `GOOGLE_MAPS_API_KEY` in `.env`. Uses paid Google Maps calls.

```bash
python evals/run.py --label current

# Score an older version by the same rules
mkdir /tmp/before && git archive 032f003 src | tar -x -C /tmp/before
python evals/run.py --label baseline --project /tmp/before
```

Trips are in `cases.json`, scoring rules in `score.py`, and full output in `results/`.
