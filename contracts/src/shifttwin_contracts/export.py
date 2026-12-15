"""Writes schema.json from the models: python -m shifttwin_contracts.export"""

import json
from pathlib import Path

from pydantic.json_schema import models_json_schema

from . import models

SCHEMA = Path(__file__).resolve().parents[2] / "schema.json"


def build() -> str:
    shapes = [
        value
        for value in vars(models).values()
        if isinstance(value, type)
        and issubclass(value, models.Model)
        and value is not models.Model
    ]
    _, schema = models_json_schema(
        [(shape, "serialization") for shape in shapes], title="ShiftTwin"
    )
    return json.dumps(schema, indent=2, ensure_ascii=False) + "\n"


if __name__ == "__main__":
    SCHEMA.write_text(build(), encoding="utf-8", newline="\n")
    print(f"wrote {SCHEMA}")
