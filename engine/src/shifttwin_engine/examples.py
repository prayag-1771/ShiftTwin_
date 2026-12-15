"""Rebuilds the sample results in contracts/examples from the sample stations.

    python -m shifttwin_engine.examples

Run it after changing how anything is scored. The stations are made up, so the
results stay marked "sample" even though the numbers are real.
"""

import json
from typing import Any

from shifttwin_contracts import Advice, OptimiseRequest, OptimiseResult, Station
from shifttwin_contracts.samples import EXAMPLES

from .optimise import optimise
from .replay import replay

_STEP = {
    "pick_height_cm": "Raise the bin from {before:.0f} cm to {after:.0f} cm. A fixed stand is enough.",
    "pick_distance_cm": "Bring the bin closer: {after:.0f} cm from the worker's ankles, not {before:.0f} cm.",
    "place_height_cm": "Set the place height to {after:.0f} cm.",
    "place_distance_cm": "Let the worker step in to the conveyor, so the load is placed {after:.0f} cm away.",
    "turn_deg": "Cut the twist from {before:.0f}° to {after:.0f}° by moving the bin beside the conveyor.",
}


def _short(value: Any) -> Any:
    """Five significant digits are plenty, and keep the files small."""
    if isinstance(value, float):
        return float(f"{value:.5g}")
    if isinstance(value, dict):
        return {k: _short(v) for k, v in value.items()}
    return [_short(v) for v in value] if isinstance(value, list) else value


def _as_sample(result: Any) -> dict:
    data = _short(result.model_dump(mode="json")) | {"source": "sample"}
    for side in ("before", "after"):
        if side in data:
            data[side]["source"] = "sample"
    return data


def _advice(result: OptimiseResult) -> Advice:
    before, after = result.before.niosh.lifting_index, result.after.niosh.lifting_index
    return Advice(
        headline="Raise the bin and bring it closer",
        steps=[_STEP[c.field].format(before=c.before, after=c.after) for c in result.changes],
        why=f"The lifting index falls from {before:.2f} to {after:.2f}, and daily back loading "
        f"drops by {result.damage_cut_pct:.0f}% for the worst-off worker.",
        caveats=["Sample data. Check the measurements at the station before changing anything."],
        language="en",
        written_by="sample",
    )


def _write(name: str, data: Any, indent: int | None = 1) -> None:
    text = json.dumps(data, indent=indent, ensure_ascii=False)
    (EXAMPLES / f"{name}.json").write_text(text + "\n", "utf-8", newline="\n")


def main() -> None:
    rows = json.loads((EXAMPLES / "stations.json").read_text("utf-8"))
    stations = [Station.model_validate(row) for row in rows]
    for row, station in zip(rows, stations):
        result = optimise(
            OptimiseRequest(
                task=station.task, population=station.population, limits=station.limits
            )
        )
        result.seconds = round(result.seconds)
        row["result"] = _as_sample(result)
        if station is stations[0]:
            _write("assessment", row["result"]["before"])
            _write("optimise_result", row["result"])
            _write("shift_replay", _as_sample(replay(station.task, station.population)))
            _write("advice", _advice(result).model_dump(mode="json"))
    _write("stations", rows, indent=None)


if __name__ == "__main__":
    main()
