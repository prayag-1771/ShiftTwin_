"""Makes training and test sentences for the limits model.

    python advisor/training/make_data.py

Writes data/train.jsonl (chat format, for the LoRA fine-tune) and data/test.jsonl
(sentences and the limits they state, for evaluate.py). Test sentences use only
patterns that never appear in training, so the score shows whether the model
understands people or just remembers our wording.
"""

import json
import random
from pathlib import Path

from shifttwin_advisor.limits import _SYSTEM, _close, _effect
from shifttwin_contracts import Layout

# (field kind, how the limit is stated): patterns. {o} object, {n} {a} {b} lengths, {d} degrees.
TRAIN = {
    ("height", "max"): ["the {o} can't go higher than {n}", "the {o} can't go above {n}",
                        "keep the {o} no higher than {n}", "the {o} must be at most {n} high"],
    ("height", "min"): ["keep the {o} at least {n} off the floor", "the {o} can't go below {n}",
                        "the {o} must be no lower than {n}"],
    ("height", "between"): ["{o} height must stay between {a} and {b}", "keep the {o} between {a} and {b} high"],
    ("height", "fixed"): ["we can't move the {o}", "the {o} is bolted down", "the {o} is fixed"],
    ("distance", "max"): ["keep the {o} within {n} of the worker", "the {o} can't be further than {n} away"],
    ("turn", "max"): ["no more than {d} degrees of twist", "the twist can't go above {d} degrees"],
    ("noise", None): ["the night manager hates yellow paint", "we have 3 forklifts", "the floor is concrete"],
}
TEST = {
    ("height", "max"): ["{o} height should never exceed {n}", "don't put the {o} over {n}"],
    ("height", "min"): ["the {o} has to sit {n} or higher", "never put the {o} under {n}"],
    ("height", "between"): ["the {o} can be anywhere from {a} to {b}"],
    ("height", "fixed"): ["the {o} stays where it is", "there's no way to shift the {o}"],
    ("distance", "max"): ["the {o} has to stay no more than {n} from the worker's feet"],
    ("turn", "max"): ["workers shouldn't turn more than {d}°"],
    ("noise", None): ["the canteen opens at 12", "our supervisor is new"],
}
OBJECTS = {"pick": ["bin", "tote", "pallet"], "place": ["conveyor", "belt", "table"]}
JOINS = [", ", " and ", ". ", "; "]


def length(cm: int, rng: random.Random) -> str:
    return rng.choice([f"{cm} cm", f"{cm}cm", f"{cm / 100:g} m", f"{cm * 10} mm"])


def clause(patterns: dict, layout: Layout, rng: random.Random) -> tuple[str, str | None, tuple]:
    """One stated limit: its words, the field and (low, high) with None for an open end."""
    kind, how = rng.choice(list(patterns))
    pattern = rng.choice(patterns[(kind, how)])
    if kind == "noise":
        return pattern, None, ()
    if kind == "turn":
        d = rng.randrange(10, 90, 5)
        return pattern.format(d=d), "turn_deg", (None, d)
    side = rng.choice(["pick", "place"]) if kind == "height" else "pick"
    field = f"{side}_{kind}_cm"
    n, a = rng.randrange(30, 130, 5), rng.randrange(20, 80, 5)
    b = a + rng.randrange(10, 50, 5)
    words = pattern.format(o=rng.choice(OBJECTS[side]), n=length(n, rng), a=length(a, rng), b=length(b, rng))
    now = getattr(layout, field)
    bounds = {"max": (None, n), "min": (n, None), "between": (a, b), "fixed": (now, now)}[how]
    return words, field, bounds


def sentence(patterns: dict, rng: random.Random) -> dict:
    layout = Layout(
        pick_height_cm=rng.randrange(10, 120, 5), pick_distance_cm=rng.randrange(25, 70, 5),
        place_height_cm=rng.randrange(40, 120, 5), place_distance_cm=rng.randrange(25, 70, 5),
        turn_deg=rng.randrange(0, 90, 15),
    )
    parts, limits, understood, not_understood = [], {}, [], []
    for _ in range(rng.choice([1, 1, 2, 2, 3])):
        words, field, bounds = clause(patterns, layout, rng)
        if field in limits:  # one limit per field keeps the answer unambiguous
            continue
        parts.append(words)
        if field is None:
            not_understood.append(words)
            continue
        limits[field] = bounds
        understood.append({"phrase": words, "effect": _effect(field, *bounds)})
    text = parts[0]
    for part in parts[1:]:
        text += rng.choice(JOINS) + part
    text = text[0].upper() + text[1:]
    ranges = {f: _close(f, lo, hi, getattr(layout, f)).model_dump() for f, (lo, hi) in limits.items()}
    answer = {"limits": ranges, "understood": understood, "not_understood": not_understood}
    return {"text": text, "layout": layout.model_dump(), "stated": limits, "answer": answer}


def main() -> None:
    rng = random.Random(7)
    out = Path(__file__).parent / "data"
    out.mkdir(exist_ok=True)
    with open(out / "train.jsonl", "w", encoding="utf-8") as f:
        for _ in range(3000):
            row = sentence(TRAIN, rng)
            system = _SYSTEM.format(layout=json.dumps(row["layout"]))
            messages = [
                {"role": "system", "content": system},
                {"role": "user", "content": row["text"]},
                {"role": "assistant", "content": json.dumps(row["answer"], ensure_ascii=False)},
            ]
            f.write(json.dumps({"messages": messages}, ensure_ascii=False) + "\n")
    with open(out / "test.jsonl", "w", encoding="utf-8") as f:
        for _ in range(500):
            row = sentence(TEST, rng)
            f.write(json.dumps({k: row[k] for k in ("text", "layout", "stated")}, ensure_ascii=False) + "\n")
    print(f"Wrote 3000 training and 500 test sentences to {out}")


if __name__ == "__main__":
    main()
