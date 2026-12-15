import pytest

from shifttwin_contracts import Grip
from shifttwin_engine.niosh import niosh, point

IDEAL = dict(
    horizontal_cm=25,
    vertical_cm=75,
    travel_cm=25,
    turn_deg=0,
    lifts_per_min=0.2,
    hours=1,
    grip=Grip.GOOD,
)


def test_an_ideal_lift_allows_the_full_23_kg():
    assert point(**IDEAL).rwl_kg == pytest.approx(23, abs=0.05)


@pytest.mark.parametrize(
    ("change", "field", "expected"),
    [
        ({"horizontal_cm": 50}, "hm", 0.50),
        ({"horizontal_cm": 20}, "hm", 1.00),
        ({"vertical_cm": 0}, "vm", 0.775),
        ({"vertical_cm": 175}, "vm", 0.70),
        ({"travel_cm": 100}, "dm", 0.865),
        ({"turn_deg": 90}, "am", 0.712),
        ({"lifts_per_min": 1, "hours": 8}, "fm", 0.75),
        ({"lifts_per_min": 4, "hours": 2}, "fm", 0.72),
        ({"lifts_per_min": 1.5, "hours": 8}, "fm", 0.70),
        ({"lifts_per_min": 10, "hours": 8, "vertical_cm": 80}, "fm", 0.13),
        ({"grip": Grip.POOR}, "cm", 0.90),
        ({"grip": Grip.FAIR, "vertical_cm": 40}, "cm", 0.95),
        ({"grip": Grip.FAIR, "vertical_cm": 80}, "cm", 1.00),
    ],
)
def test_multipliers(change, field, expected):
    assert getattr(point(**{**IDEAL, **change}), field) == pytest.approx(expected, abs=0.005)


@pytest.mark.parametrize(
    "change",
    [
        {"horizontal_cm": 64},
        {"vertical_cm": 176},
        {"travel_cm": 176},
        {"turn_deg": 136},
        {"lifts_per_min": 16},
        {"lifts_per_min": 8.5, "hours": 8, "vertical_cm": 40},
        {"hours": 8.5},
    ],
)
def test_outside_the_equation_means_no_safe_weight(change):
    assert point(**{**IDEAL, **change}).rwl_kg == 0


def test_a_lift_the_equation_cannot_cover_has_no_index(task):
    task.layout.pick_distance_cm = 80
    assert niosh(task).lifting_index is None


def test_index_uses_the_worse_end(task):
    result = niosh(task)
    worst = min(result.origin.rwl_kg, result.destination.rwl_kg)
    assert result.lifting_index == pytest.approx(task.load_kg / worst, abs=0.02)
