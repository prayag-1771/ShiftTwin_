"""Loads examples/*.json as typed models, so a module that is not finished yet
can answer with realistic data and the rest of the app keeps working."""

from pathlib import Path
from typing import TypeVar

from pydantic import BaseModel

EXAMPLES = Path(__file__).resolve().parents[2] / "examples"
M = TypeVar("M", bound=BaseModel)


def sample(model: type[M], name: str) -> M:
    return model.model_validate_json((EXAMPLES / f"{name}.json").read_text("utf-8"))
