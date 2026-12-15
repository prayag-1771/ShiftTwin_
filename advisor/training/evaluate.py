"""Scores the rules and the model on the same held-out sentences.

    python advisor/training/make_data.py     # once
    python advisor/training/evaluate.py      # set MODEL_URL and MODEL_NAME to score the model too

A sentence counts as right only when every limit in it is right and nothing
else was limited. Only the stated end of a range is checked: "at most 90 cm"
is right with any minimum.
"""

import json
import os
from pathlib import Path

from shifttwin_advisor.limits import _from_model, _rules
from shifttwin_contracts import LiftTask, ParsedLimits, sample


def right(parsed: ParsedLimits | None, stated: dict) -> bool:
    if parsed is None:
        return False
    for field, span in parsed.limits:
        bounds = stated.get(field)
        if (span is None) != (bounds is None):
            return False
        if span is not None:
            low, high = bounds
            if (low is not None and abs(span.min - low) > 0.5) or (high is not None and abs(span.max - high) > 0.5):
                return False
    return True


def main() -> None:
    rows = [json.loads(line) for line in open(Path(__file__).parent / "data" / "test.jsonl", encoding="utf-8")]
    task = sample(LiftTask, "lift_task")
    readers = {"rules": _rules}
    if os.getenv("MODEL_URL") and os.getenv("MODEL_NAME"):
        readers["model"] = _from_model
    for name, read in readers.items():
        wrong = []
        for row in rows:
            here = task.model_copy(update={"layout": task.layout.model_validate(row["layout"])})
            if not right(read(row["text"], here), row["stated"]):
                wrong.append(row["text"])
        print(f"{name}: {len(rows) - len(wrong)}/{len(rows)} sentences fully right "
              f"({100 * (len(rows) - len(wrong)) / len(rows):.1f}%)")
        for text in wrong[:5]:
            print("   missed:", text)
    if "model" not in readers:
        print("model: not scored. Set MODEL_URL and MODEL_NAME to the fine-tuned model.")


if __name__ == "__main__":
    main()
