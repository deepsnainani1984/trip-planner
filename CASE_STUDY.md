# Case study: an AI road-trip planner families can trust

**Role:** Product and design decisions, built with an AI coding assistant (Claude Code)
**Status:** Working prototype. Not yet tested with users.

## Problem

AI trip planners write convincing plans that fall apart on the road: drives that take twice as long as stated, or a week that ignores how long you wanted to stay. For a family with several stops, one bad day affects everyone.

**Who it's for:** parents planning a driving trip with two or more overnight stops. I chose this group because their trips combine what general AI planners handle worst: drive times, uneven stays and children.

## What I learned by using it

I planned my own trips and found three failures:

- **It ignored intent.** On a 7-day Miami trip, it gave Key West 6 days. I wanted 2 at most.
- **It invented facts.** When the maps lookup failed, the AI made up drive times without saying so.
- **It could have been unsafe.** While I was building date suggestions, Death Valley in September looked like a pleasant 80°F, because the park's map pin sits on a mountain.

All three looked equally confident on screen. **The problem wasn't writing a plan. It was making one people could rely on.**

## Key decisions

| Decision | Why | What it cost |
|---|---|---|
| **Code owns facts, AI owns judgment.** Code sets days, drives and ratings; AI picks activities | A wrong fact breaks trust in the whole plan | More to build, less flexible |
| **Use an agent only where the path is unknown.** Trip planning is a fixed workflow; the price finder is an agent | Finding affordable dates means adapting to each result | Slower and harder to test, so it's capped at 20 searches |
| **Show gaps instead of guessing.** A missing drive time is shown as unavailable | An honest gap is better than a confident error | Some plans look less complete |

## Results

Eight test trips, before and after moving facts out of the AI's hands:

| | Before | After |
|---|---|---|
| Days match the traveler's request | 75% | **100%** |
| Drive times within 15% of Google's | 63% | **100%** |
| Activity is real, with the right rating | 25% | **91%** |

This is a small test with one run per version, and it measures accuracy, not whether families like the plans. It also got about 3 seconds slower and repeated two activities. [Method and limits](evals/README.md)

## What I'd do next

1. **Test with 5 to 8 parents** planning a real trip. [The kit is ready](docs/user-testing-kit.md). My riskiest assumption is that accuracy, not inspiration, is what stops them using AI plans.
2. **Save trips on a server**, so families can plan together. Shared links don't work yet.
3. **Check opening hours**, the most likely remaining cause of a ruined day.

**How I'd measure success:** the share of planned trips that families actually take, and how much of each plan they keep.
