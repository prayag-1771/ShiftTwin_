"""Check the vision module against the tape measure, on real clips.

    python -m shifttwin_vision.validate tape.csv docs/validation/vision.md

tape.csv sits next to the clips (keep both on the shared drive, never in git):

    clip,stature_cm,pick_height_cm,pick_distance_cm,place_height_cm,place_distance_cm,turn_deg
    cam1.mp4,172,35,50,80,47,60

Leave turn_deg empty if nobody measured it.
"""

import csv
import sys
import time
from pathlib import Path

from shifttwin_contracts import VideoMeasurement

from .body import to_station_axes
from .landmarks import read_video
from .measure import measure, with_camera_checks

# The promise in vision/README.md: (column, allowed error, unit)
CHECKS = [
    ("pick_height_cm", 8, "cm"), ("pick_distance_cm", 10, "cm"),
    ("place_height_cm", 8, "cm"), ("place_distance_cm", 10, "cm"),
    ("turn_deg", 15, "°"),
]
SPEED = 2  # a clip may take at most this many times its own length (30 s clip, 60 s)


def run(clip: Path, stature_cm: float) -> tuple[VideoMeasurement | None, float, float]:
    """The same steps as service.py. Returns the result, seconds taken, clip length."""
    start = time.perf_counter()
    raw = read_video(clip)
    if len(raw) < 2:
        return None, time.perf_counter() - start, 0.0
    length = raw[-1].seconds - raw[0].seconds
    found = measure(to_station_axes(raw, stature_cm=stature_cm), fps=(len(raw) - 1) / max(length, 1e-6))
    return with_camera_checks(found, raw), time.perf_counter() - start, length


def row(name: str, tape: dict[str, str], found: VideoMeasurement | None, took: float, length: float) -> list[str]:
    """One line of the table: each number's error, and whether the clip met every promise."""
    if found is None:
        return [name, *["no person found"] * len(CHECKS), f"{took:.0f} s", "FAIL", ""]
    cells, ok = [], found.lifts_seen > 0
    for column, allowed, unit in CHECKS:
        if not tape.get(column, "").strip():
            cells.append("not measured")
            continue
        got = getattr(found, column)
        error = got.value - float(tape[column])
        ok &= abs(error) <= allowed
        cells.append(f"{error:+.1f} {unit} ({got.confidence:.2f}){'' if abs(error) <= allowed else ' FAIL'}")
    fast = took <= SPEED * max(length, 1)
    ok &= fast
    notes = "; ".join([f"{found.lifts_seen} lifts", *found.warnings])
    return [name, *cells, f"{took:.0f} s for {length:.0f} s{'' if fast else ' FAIL'}", "PASS" if ok else "FAIL", notes]


def table(rows: list[list[str]]) -> str:
    head = ["Clip", *[column.removesuffix("_cm").removesuffix("_deg").replace("_", " ") for column, _, _ in CHECKS],
            "Time", "Pass", "Notes"]
    lines = [head, ["---"] * len(head), *rows]
    return "\n".join("| " + " | ".join(cells) + " |" for cells in lines)


def main(tape_csv: str, out: str) -> None:
    folder = Path(tape_csv).parent
    with open(tape_csv, newline="", encoding="utf-8") as f:
        clips = list(csv.DictReader(f))
    rows = []
    for tape in clips:
        print(f"Measuring {tape['clip']}...", file=sys.stderr)
        rows.append(row(tape["clip"], tape, *run(folder / tape["clip"], float(tape["stature_cm"]))))
    passed = sum(r[-2] == "PASS" for r in rows)
    Path(out).write_text(
        "# Vision against the tape measure\n\n"
        "Each cell is measured minus taped, with the confidence we gave in brackets. "
        "Allowed: heights ±8 cm, distances ±10 cm, turn ±15°, "
        f"and at most {SPEED} s of work per second of clip.\n\n"
        f"{table(rows)}\n\n**{passed} of {len(rows)} clips pass.**\n",
        encoding="utf-8",  # PowerShell's > would write UTF-16
    )
    print(f"{passed} of {len(rows)} clips pass. Written to {out}", file=sys.stderr)


if __name__ == "__main__":
    if len(sys.argv) != 3:
        sys.exit(__doc__)
    main(sys.argv[1], sys.argv[2])
