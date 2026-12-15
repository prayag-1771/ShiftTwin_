"""The one place that talks to a language model.

Any OpenAI-compatible chat API works, including a fine-tuned model:

    MODEL_URL=https://api.example.com/v1   (the part before /chat/completions)
    MODEL_NAME=the-model-id
    MODEL_KEY=...                          (optional for a local server)
"""

import json
import os

import httpx


class ModelUnavailable(Exception):
    """No key, no network, a timeout, or an answer that is not valid JSON."""


def ask_json(system: str, user: str) -> dict:
    """Call the chat model set by MODEL_URL, MODEL_NAME and MODEL_KEY and return
    its JSON answer. Raise ModelUnavailable for every kind of failure, so that
    callers have one thing to catch before they use the rules instead."""
    url, name = os.getenv("MODEL_URL"), os.getenv("MODEL_NAME")
    if not url or not name:
        raise ModelUnavailable("MODEL_URL and MODEL_NAME are not set")
    key = os.getenv("MODEL_KEY")
    try:
        response = httpx.post(
            url.rstrip("/") + "/chat/completions",
            headers={"Authorization": f"Bearer {key}"} if key else {},
            json={
                "model": name,
                "temperature": 0,
                "messages": [{"role": "system", "content": system}, {"role": "user", "content": user}],
            },
            timeout=20,
        )
        response.raise_for_status()
        text = response.json()["choices"][0]["message"]["content"]
        # Models often wrap JSON in a code fence; keep only the object itself.
        answer = json.loads(text[text.index("{") : text.rindex("}") + 1])
    except (httpx.HTTPError, KeyError, IndexError, TypeError, ValueError) as error:
        raise ModelUnavailable(str(error)) from error
    if not isinstance(answer, dict):
        raise ModelUnavailable("the answer is not a JSON object")
    return answer
