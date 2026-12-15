"""Expected values are published in Zelik et al. (2022), Example 1 and Table 1.
Each case is 2,000 lifts with the load 50 cm from the spine. The published
change comes from an exoskeleton that takes a fixed moment off the back."""

import pytest

from shifttwin_engine.lifft import damage, limit_damage, risk

LIFTS = 2000


def moment(load_kg: float, support_nm: float = 0) -> float:
    return load_kg * 9.81 * 0.5 - support_nm


def drop(before: float, after: float) -> float:
    return 100 * (1 - after / before)


def test_published_worked_example():
    before, after = damage(moment(15), LIFTS), damage(moment(15, 30), LIFTS)
    assert drop(before, after) == pytest.approx(68, abs=0.5)
    assert drop(risk(before), risk(after)) == pytest.approx(21, abs=0.5)


@pytest.mark.parametrize(
    ("load_kg", "support_nm", "published"),
    [(5, 15, 15.1), (12, 15, 12.0), (12, 25, 19.9), (12, 35, 27.6), (19, 15, 8.7), (19, 35, 21.1)],
)
def test_published_table(load_kg, support_nm, published):
    before = risk(damage(moment(load_kg), LIFTS))
    after = risk(damage(moment(load_kg, support_nm), LIFTS))
    assert drop(before, after) == pytest.approx(published, abs=0.2)


def test_damage_grows_in_step_with_lifts():
    assert damage(60, 800) == pytest.approx(2 * damage(60, 400))


def test_risk_is_half_at_the_limit():
    assert risk(limit_damage()) == pytest.approx(0.5)


def test_no_lifts_means_no_risk():
    assert risk(0) == 0


def test_a_very_heavy_lift_never_looks_safe():
    assert damage(400, LIFTS) > damage(271, LIFTS)


@pytest.mark.parametrize("broken", [float("nan"), float("inf"), -1])
def test_a_broken_number_is_an_error_and_not_a_zero(broken):
    with pytest.raises(ValueError):
        damage(broken, LIFTS)
    with pytest.raises(ValueError):
        risk(broken)
