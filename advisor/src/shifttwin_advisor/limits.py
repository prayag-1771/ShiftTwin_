"""Plain language in, hard limits for the optimiser out.

"We can't move the conveyor, and nothing above 110 cm" becomes ranges the
optimiser is never allowed to leave. This is the job we fine-tune a model for:
it is the part formulas cannot do.
"""

import re

from pydantic import ValidationError

from shifttwin_contracts import Layout, LayoutLimits, LiftTask, ParsedLimits, Range, Understood

from .model import ModelUnavailable, ask_json

# The engine's search range when the site sets none (engine/optimise.py RANGES).
# A one-sided limit such as "at most 90 cm" keeps the engine's other end.
DEFAULT = {
    "pick_height_cm": (20, 130),
    "pick_distance_cm": (25, 65),
    "place_height_cm": (20, 130),
    "place_distance_cm": (25, 65),
    "turn_deg": (0, 90),
}
NAMES = {
    "pick_height_cm": "Pick height",
    "pick_distance_cm": "Pick distance",
    "place_height_cm": "Place height",
    "place_distance_cm": "Place distance",
    "turn_deg": "Twist",
}

_SPLIT = re.compile(r"[;,]|\.(?!\d)|\b(?:and|but|also)\b(?!\s*\d)")
_PICK = re.compile(r"\b(bins?|totes?|pallets?|shelf|shelves|racks?|pick(?:-up| up)?|picking)\b")
_PLACE = re.compile(r"\b(conveyors?|belts?|tables?|trolleys?|carts?|place|put[- ]down|placing|destination)\b")
_EVERY = re.compile(r"\b(nothing|anything|everything|loads?|lifts?|lifting|reach|reaching)\b")
_TURN = re.compile(r"twist|turn|rotat|degree|°|\bdeg\b")
_DISTANCE = re.compile(r"\baway\b|distance|reach|\bfar\b|\bclose|from the (?:worker|body|feet)|within")
_FIXED = re.compile(r"(?:can'?t|cannot|can not|won'?t|not) (?:be )?(?:mov|chang)|bolted|\bfixed\b|stays? (?:put|where it is)")
_NUMBER = re.compile(r"(\d+(?:\.\d+)?)\s*(mm|cm|centimet(?:er|re)s?|met(?:er|re)s?|m|feet|foot|ft|inch(?:es)?|°|deg(?:ree)?s?)?\b")
_BETWEEN = re.compile(r"between|from \S+ (?:\w+ )?to")
_AT_MOST = re.compile(r"at most|\bmax(?:imum)?\b|up to|within|or less|or lower")
_AT_LEAST = re.compile(r"at least|\bmin(?:imum)?\b|or more|or higher")
_UPPER = re.compile(r"above|higher than|taller than|\bover\b|more than|further than|farther than|beyond|exceed")
_LOWER = re.compile(r"below|beneath|under|lower than|less than|closer than")
# Any "n't" word (isn't, doesn't, aren't...), plus the common ones typed without the apostrophe.
_NOT = re.compile(r"n't\b|\b(?:not|never|nothing|nobody|no|avoid|cannot|cant|dont|wont|isnt|doesnt|arent|shouldnt|mustnt)\b")


def _cm(value: str, unit: str | None) -> float:
    unit = unit or ""
    if unit == "mm":
        return float(value) / 10
    if unit == "m" or unit.startswith("met"):
        return float(value) * 100
    if unit in ("feet", "foot", "ft"):
        return round(float(value) * 30.48)
    if unit.startswith("inch"):
        return round(float(value) * 2.54)
    return float(value)


def _lengths(text: str) -> list[float]:
    """Every number in cm. In "between 2 and 3 feet" the 2 is in feet as well."""
    found = _NUMBER.findall(text)
    return [_cm(value, unit or next((u for _, u in found[i:] if u), "")) for i, (value, unit) in enumerate(found)]


def _fields(clause: str) -> list[str]:
    if _TURN.search(clause):
        return ["turn_deg"]
    size = "distance_cm" if _DISTANCE.search(clause) else "height_cm"
    sides = [side for side, word in (("pick", _PICK), ("place", _PLACE)) if word.search(clause)]
    if not sides and _EVERY.search(clause):
        sides = ["pick", "place"]
    return [f"{side}_{size}" for side in sides]


def _bounds(clause: str) -> tuple[float | None, float | None] | str | None:
    """(low, high) with None for an open end, "fixed" for today's value, or None
    when the clause sets no limit we can read."""
    numbers = _lengths(clause)
    if _FIXED.search(clause):
        return (numbers[0], numbers[0]) if len(numbers) == 1 else "fixed" if not numbers else None
    if len(numbers) == 2 and _BETWEEN.search(clause):
        return min(numbers), max(numbers)
    if len(numbers) != 1:
        return None
    (n,) = numbers
    if _AT_MOST.search(clause):
        return None, n
    if _AT_LEAST.search(clause):
        return n, None
    negated = bool(_NOT.search(clause))
    if _UPPER.search(clause):
        return (None, n) if negated else (n, None)
    if _LOWER.search(clause):
        return (n, None) if negated else (None, n)
    return None


def _close(field: str, low: float | None, high: float | None, now: float) -> Range:
    """Fills an open end with the engine's own search range, or with what a
    layout can hold at all when the engine's range would leave nothing."""
    rules = Layout.model_fields[field].metadata
    least = next(r.ge for r in rules if hasattr(r, "ge"))
    most = next(r.le for r in rules if hasattr(r, "le"))
    if low is None:
        low = min(DEFAULT[field][0], now)
        low = low if low <= high else least
    if high is None:
        high = max(DEFAULT[field][1], now)
        high = high if high >= low else most
    return Range(min=low, max=high)


def _effect(field: str, low: float | None, high: float | None) -> str:
    unit = "°" if field == "turn_deg" else " cm"
    name = NAMES[field]
    if low is not None and low == high:
        return f"{name} stays at {low:g}{unit}"
    if low is None:
        return f"{name} is at most {high:g}{unit}"
    if high is None:
        return f"{name} is at least {low:g}{unit}"
    return f"{name} is between {low:g} and {high:g}{unit}"


def _rules(text: str, task: LiftTask) -> ParsedLimits:
    limits: dict[str, Range] = {}
    understood, not_understood = [], []
    for phrase in (p.strip() for p in _SPLIT.split(text)):
        if not phrase:
            continue
        clause = phrase.lower().replace("’", "'")
        fields, bounds = _fields(clause), _bounds(clause)
        if not fields or bounds is None:
            not_understood.append(phrase)
            continue
        new = {}
        for field in fields:
            now = getattr(task.layout, field)
            low, high = (now, now) if bounds == "fixed" else bounds
            if low is not None and high is not None and low > high:
                break
            try:
                span = _close(field, low, high, now)
            except ValueError:  # beyond what any station can hold
                break
            if field in limits:  # a second limit on the same field: keep what both allow
                span = Range.model_construct(min=max(span.min, limits[field].min), max=min(span.max, limits[field].max))
                if span.min > span.max:
                    break
            new[field] = (span, _effect(field, low, high))
        else:
            for field, (span, effect) in new.items():
                limits[field] = Range(min=span.min, max=span.max)
                understood.append(Understood(phrase=phrase, effect=effect))
            continue
        not_understood.append(f"{phrase} (out of range, or clashes with another limit)")
    return ParsedLimits(
        limits=LayoutLimits(**limits), understood=understood,
        not_understood=not_understood, written_by="rules",
    )


_SYSTEM = (
    "Turn a site manager's limits for a lifting station into JSON ranges. Fields: "
    "pick_height_cm, pick_distance_cm, place_height_cm, place_distance_cm, turn_deg. "
    "Answer with keys limits (field -> {{\"min\": number, \"max\": number}}; set min equal "
    "to max to fix a value), understood (list of {{\"phrase\", \"effect\"}}) and "
    "not_understood (every phrase you could not turn into a limit, word for word). "
    "Something that cannot move stays at today's value. Today's layout: {layout}."
)


def _grounded(parsed: ParsedLimits, text: str, task: LiftTask) -> bool:
    """Every number in the limits was said, is today's layout, or ends a default
    range. The optimiser treats these as walls, so a guessed one is never used."""
    known = {_cm(value, unit) for value, unit in _NUMBER.findall(text.lower())} | set(_lengths(text.lower()))
    known |= set(task.layout.model_dump().values()) | {end for span in DEFAULT.values() for end in span}
    known |= {getattr(r, k) for f in Layout.model_fields.values() for r in f.metadata for k in ("ge", "le") if hasattr(r, k)}
    spans = [span for _, span in parsed.limits if span is not None]
    return all(any(abs(n - k) <= 0.5 for k in known) for s in spans for n in (s.min, s.max))


def _from_model(text: str, task: LiftTask) -> ParsedLimits | None:
    try:
        answer = ask_json(_SYSTEM.format(layout=task.layout.model_dump_json()), text)
        parsed = ParsedLimits.model_validate(answer | {"written_by": "model"})
    except (ModelUnavailable, ValidationError, TypeError):
        return None
    return parsed if _grounded(parsed, text, task) else None


def parse_limits(text: str, task: LiftTask) -> ParsedLimits:
    """Try the model first and fall back to rules. Anything you are not sure of
    goes into `not_understood`. Never drop a phrase silently."""
    return _from_model(text, task) or _rules(text, task)
