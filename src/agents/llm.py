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
        # Gemini sometimes wraps the object in a one-item list.
        if isinstance(data, list) and len(data) == 1:
            data = data[0]
        if isinstance(data, dict) and data.get(required_key):
            return data
        logger.warning(
            "Unusable reply from Gemini for %s (attempt %d/%d): got %s",
            required_key, attempt, MAX_ATTEMPTS, list(data) if isinstance(data, dict) else type(data).__name__,
        )
    raise ValueError(f"Gemini returned no usable '{required_key}' data")
