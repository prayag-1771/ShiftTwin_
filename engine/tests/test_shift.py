import pytest

from shifttwin_contracts import Layout
from shifttwin_engine import assess, replay
from shifttwin_engine.lifft import damage, limit_damage
from shifttwin_engine.score import GRAVITY, Bench
from shifttwin_engine.simulation import start


def test_the_moment_is_load_times_lever_arm(task, population):
    """The load sits ahead of the ankles, and the spine sits behind them."""
    result = assess(task, population)
    shortest = task.load_kg * GRAVITY * task.layout.pick_distance_cm / 100
    for person in result.workers:
        assert shortest < person.shift.moment_nm < 2 * shortest
        assert person.shift.lifts == 760
        assert person.shift.damage == pytest.approx(damage(person.shift.moment_nm, 760))


def test_scoring_many_layouts_matches_scoring_one(task, population):
    layouts = [(35, 50, 80, 44, 60), (70, 30, 80, 30, 0), (100, 40, 25, 55, 75)]
    layouts = [Layout(**dict(zip(Layout.model_fields, row))) for row in layouts]
    table = Bench(task, population).damages(layouts)
    for layout, row in zip(layouts, table):
        alone = assess(task.model_copy(update={"layout": layout}), population)
        for person, dose in zip(alone.workers, row):
            assert person.shift.damage == pytest.approx(dose, rel=0.01)


def test_the_replay_crosses_the_limit_when_the_damage_does(task, population):
    task.load_kg = 16
    result = replay(task, population)
    hour = result.crosses_limit_at_hour
    assert 0 < hour < task.shift_hours
    assert result.samples[-1].damage * hour / task.shift_hours == pytest.approx(limit_damage())


def test_a_light_job_never_crosses_the_limit(task, population):
    task.load_kg = 3
    assert replay(task, population).crosses_limit_at_hour is None


def test_half_a_shift_is_half_the_damage(task, population):
    samples = replay(task, population).samples
    assert samples[len(samples) // 2].damage == pytest.approx(samples[-1].damage / 2)


def test_a_broken_model_stops_the_run():
    run = start(8)
    with pytest.raises(ValueError):
        run.record("damage", lambda hours: hours / 0 * 0, "dose")
    assert run.channels == {}


def test_a_limit_is_found_between_two_steps():
    run = start(8, steps_per_hour=1)
    run.record("load", lambda hours: hours**2, "kg", limit=6.5)
    assert run.channels["load"].crosses_limit_at == pytest.approx(2.5)
