import pytest

from shifttwin_contracts import LayoutLimits, OptimiseRequest, Range
from shifttwin_engine import assess, lifft, live_search, optimise, replay
from shifttwin_engine.lifft import limit_damage
from shifttwin_engine.optimise import FIELDS, NoLayout, effort


def test_assessment_names_the_worst_off_worker(task, population):
    result = assess(task, population)
    worst = max(result.workers, key=lambda w: w.shift.damage)
    assert result.worst_worker == worst.worker.label
    assert result.source == "engine"


def test_replay_ends_where_the_assessment_does(task, population):
    end = replay(task, population).samples[-1]
    worst = max(w.shift.damage for w in assess(task, population).workers)
    assert end.hour == pytest.approx(task.shift_hours)
    assert end.damage == pytest.approx(worst, rel=0.02)


def test_the_fix_is_safer_for_every_worker(task, population):
    result = optimise(OptimiseRequest(task=task, population=population, trials=400))
    for before, after in zip(result.before.workers, result.after.workers):
        assert after.shift.damage <= before.shift.damage
    assert result.damage_cut_pct > 0


def test_limits_are_never_broken(task, population):
    limits = LayoutLimits(
        place_height_cm=Range(min=80, max=80), pick_height_cm=Range(min=35, max=60)
    )
    result = optimise(
        OptimiseRequest(task=task, population=population, limits=limits, trials=400)
    )
    for layout in [c.layout for c in result.candidates] + [result.after.layout]:
        assert layout.place_height_cm == 80
        assert 35 <= layout.pick_height_cm <= 60


def test_same_seed_same_answer(task, population):
    request = OptimiseRequest(task=task, population=population, trials=200)
    assert optimise(request).after.layout == optimise(request).after.layout


def test_nothing_beats_a_layout_on_the_front(task, population):
    found = optimise(OptimiseRequest(task=task, population=population, trials=400)).candidates
    for front in (c for c in found if c.on_front):
        assert not any(c.damage < front.damage and c.effort < front.effort for c in found)


def test_the_fix_gets_under_both_limits(task, population):
    after = optimise(OptimiseRequest(task=task, population=population)).after
    assert after.niosh.lifting_index <= 1
    assert max(w.shift.damage for w in after.workers) <= limit_damage()


def test_the_fix_moves_no_more_than_it_has_to(task, population):
    """Put any one field back by a step and the station is over a limit again."""
    result = optimise(OptimiseRequest(task=task, population=population))
    for change in result.changes:
        step = 5 if change.field == "turn_deg" else 1
        step = step if change.before > change.after else -step
        if abs(change.before - change.after) <= abs(step):
            continue
        layout = result.after.layout.model_copy(update={change.field: change.after + step})
        back = assess(task.model_copy(update={"layout": layout}), population)
        index = back.niosh.lifting_index
        postures = [w.reba.score for w in back.workers]
        assert index is None or index > 1 or max(postures) >= 8


def test_nobody_is_moved_into_a_high_risk_posture(population):
    """On this shelf, the cheapest fix for the back used to strain the tallest."""
    from shifttwin_contracts import LiftTask

    task = LiftTask(
        name="Crate to high shelf",
        load_kg=8,
        lifts_per_hour=60,
        shift_hours=6,
        grip="poor",
        layout=dict(
            pick_height_cm=60, pick_distance_cm=45, place_height_cm=150, place_distance_cm=50, turn_deg=0
        ),
    )
    limits = LayoutLimits(place_height_cm=Range(min=90, max=150))
    result = optimise(OptimiseRequest(task=task, population=population, limits=limits))
    assert max(w.reba.score for w in result.after.workers) < 8


def test_a_station_that_is_already_fine_is_left_alone(task, population):
    task.load_kg = 3
    result = optimise(OptimiseRequest(task=task, population=population, trials=200))
    assert result.changes == []
    assert result.after.layout == task.layout
    assert result.damage_cut_pct == 0


def test_when_nothing_is_enough_it_still_gets_as_close_as_it_can(task, population):
    task.load_kg = 25
    result = optimise(OptimiseRequest(task=task, population=population))
    assert 1 < result.after.niosh.lifting_index < 0.6 * result.before.niosh.lifting_index


def test_a_twelve_hour_shift_is_outside_niosh_but_still_gets_a_fix(task, population):
    task.shift_hours = 12
    result = optimise(OptimiseRequest(task=task, population=population, trials=600))
    assert result.after.niosh.lifting_index is None
    assert max(w.shift.damage for w in result.after.workers) <= limit_damage()


def test_limits_that_leave_one_layout_return_it(task, population):
    layout = dict(pick_height_cm=70, pick_distance_cm=30, place_height_cm=80, place_distance_cm=30, turn_deg=0)
    limits = LayoutLimits(**{f: Range(min=v, max=v) for f, v in layout.items()})
    result = optimise(OptimiseRequest(task=task, population=population, limits=limits, trials=50))
    assert result.after.layout.model_dump() == layout


@pytest.mark.parametrize(
    "limit", [{"place_height_cm": Range(min=210, max=220)}, {"pick_distance_cm": Range(min=0, max=5)}]
)
def test_impossible_limits_are_an_error(task, population, limit):
    with pytest.raises(NoLayout):
        optimise(
            OptimiseRequest(
                task=task, population=population, limits=LayoutLimits(**limit), trials=50
            )
        )


def test_effort_counts_how_much_of_the_station_moves(task):
    now = task.layout
    assert effort(now, now) == 0
    # Half of one field's range, out of five fields: (0.3 + 0.7 x 0.5) / 5
    assert effort(now, now.model_copy(update={"turn_deg": 15})) == pytest.approx(13)
    one_big = now.model_copy(update={"pick_height_cm": 55})
    two_small = now.model_copy(update={"pick_height_cm": 45, "place_height_cm": 90})
    assert effort(now, one_big) < effort(now, two_small)
    assert set(FIELDS) == set(type(now).model_fields)


def test_it_tests_as_many_layouts_as_it_was_asked_to(task, population):
    assert optimise(OptimiseRequest(task=task, population=population)).layouts_tested >= 3000


def test_the_live_search_tells_the_same_story(task, population):
    request = OptimiseRequest(task=task, population=population, trials=400)
    first, *rounds, last = live_search(request)
    answer = optimise(request)
    assert first.today == answer.before
    assert last.result.model_dump(exclude={"seconds"}) == answer.model_dump(exclude={"seconds"})
    assert not any(r.today or r.result or r.problem for r in rounds)
    tested = [r.tested for r in (*rounds, last)]
    assert tested == sorted(tested) and tested[-1] == answer.layouts_tested


def test_the_live_search_counts_every_safe_layout_and_shows_some(task, population):
    _, *rounds, _ = live_search(OptimiseRequest(task=task, population=population, trials=400))
    limit = lifft.limit_damage()
    seen = 0
    for now in rounds:
        safe = [t for t in now.tried if (t.lifting_index or 9) <= 1 and t.damage <= limit]
        assert len(now.tried) <= 32
        assert len(safe) <= now.under_limits
        if now.under_limits > seen:
            assert safe, "a round that found a safe layout has to show one"
        seen = now.under_limits
    assert seen
    assert {t.worker for r in rounds for t in r.tried} <= {w.label for w in population}
