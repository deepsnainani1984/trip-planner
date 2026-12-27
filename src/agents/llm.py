import json
import logging

from google import genai
from google.genai import types

logger = logging.getLogger(__name__)

MODEL = "gemini-2.5-flash"
MAX_ATTEMPTS = 2


async def generate_json(
    client: genai.Client, system_prompt: str, prompt: str, required_key: str
) -> dict:
    """Ask Gemini for a JSON object, retrying once if the reply is unusable."""
    for attempt in range(1, MAX_ATTEMPTS + 1):
        response = await client.aio.models.generate_content(
            model=MODEL,
            contents=prompt,
            config=types.GenerateContentConfig(
                system_instruction=system_prompt,
                response_mime_type="application/json",
            ),
        )
        try:
            data = json.loads(response.text or "")
        except json.JSONDecodeError:
            data = None
        if isinstance(data, dict) and data.get(required_key):
            return data
        logger.warning("Unusable JSON from Gemini (attempt %d/%d)", attempt, MAX_ATTEMPTS)
    raise ValueError(f"Gemini returned no usable '{required_key}' data")
