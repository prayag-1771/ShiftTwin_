"""The validation table, without a video: errors, limits and the pass mark."""

from shifttwin_vision.measure import measure
from shifttwin_vision.validate import row, table
from test_measure import repeated

TAPE = {"pick_height_cm": "35", "pick_distance_cm": "50", "place_height_cm": "80",
        "place_distance_cm": "47", "turn_deg": ""}


def test_a_good_clip_passes(frames):
    cells = row("cam1.mp4", TAPE, measure(repeated(frames, 3), fps=30), took=15, length=9)
    assert cells[-2] == "PASS"
    assert cells[1].startswith("+0.5 cm") and cells[5] == "not measured"


def test_a_wrong_number_fails_and_is_marked(frames):
    cells = row("cam2.mp4", {**TAPE, "place_height_cm": "100"}, measure(repeated(frames, 3), fps=30), 20, 9)
    assert cells[-2] == "FAIL" and cells[3].startswith("-20.0 cm") and cells[3].endswith("FAIL")


def test_too_slow_fails(frames):
    assert row("cam3.mp4", TAPE, measure(repeated(frames, 3), fps=30), took=70, length=30)[-2] == "FAIL"


def test_no_person_is_a_fail():
    cells = row("dark.mp4", TAPE, None, took=5, length=0)
    assert cells[-2] == "FAIL"
    assert table([cells]).count("\n") == 2
