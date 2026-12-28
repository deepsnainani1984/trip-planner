# AI Trip Planner: family road trips

Plan a driving trip with several stops. Choose how long to stay at each one, and get a day-by-day plan built around real drive times.

**[Read the one-page case study](CASE_STUDY.md)** for the problem, key decisions and results.

![Home page with sample road trips](docs/images/home.png)

## Why it's different

AI planners often state wrong facts with confidence. Here, **code owns the facts and AI makes the judgment calls**: code sets the days, drive times and ratings, and Gemini chooses the activities.

| Eight test trips | Before | After |
|---|---|---|
| Days match the traveler's request | 75% | **100%** |
| Drive times within 15% of Google's | 63% | **100%** |
| Activity is real, with the right rating | 25% | **91%** |

This is a small test with one run per version. [Method, limits and what got worse](evals/README.md)

## What it does

- **Day-by-day plans** with morning, afternoon and evening activities, fitted around each day's driving
- **Hotels, car rental and restaurants** for each trip
- **Best dates to go**, ranked by typical weather and expected crowds
- **Price-checking agent** that searches live flight and hotel prices and adapts to your budget

## How it works

```mermaid
flowchart LR
    T[Trip request] --> S[Schedule: code sets days and drives]
    G[Google Routes and Places] --> S
    S --> I[Gemini picks activities]
    I --> C[Code fills in names, ratings and drives]
    T --> O[Hotel, car and restaurant steps]
    C --> P[Plan]
    O --> P
```

Trip planning is a fixed workflow. Only the price finder is an agent: Gemini decides what to search next, up to 20 searches, while code works out the totals and rejects incomplete answers.

**Built with:** Python, FastAPI, Gemini 2.5 Flash, React, TypeScript, Google Maps, SerpApi, Open-Meteo and Nager.Date. Developed with Claude Code.

## Run it

You need Python 3.11+, Node 18+, a [Gemini API key](https://aistudio.google.com/apikey), and a Google Maps key with **Places API** and **Routes API** enabled. A [SerpApi](https://serpapi.com/) key is needed only for price checks.

```bash
cp .env.example .env          # then add your keys
python3 -m venv .venv
.venv/bin/pip install -e .
.venv/bin/trip-planner-web    # API on port 8000
```

In a second terminal:

```bash
cd frontend
npm ci
npm run dev                   # open http://localhost:5173
```

Planning a trip uses paid Google APIs. The server has no login and accepts connections from your network, so don't run it on public Wi-Fi.

## Current limits

- It's a prototype and hasn't been tested with users yet. [The testing kit](docs/user-testing-kit.md) is ready.
- Trips are saved only in your browser, so shared links don't open them yet.
- Opening hours aren't checked.
- Crowd levels are estimates, and weather is a 5-year average rather than a forecast.
- Open-Meteo's free service is for non-commercial use only.
