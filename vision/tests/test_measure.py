"""These use a synthetic lift, so nobody needs a video or MediaPipe to start."""

import random

import pytest

from shifttwin_vision.lifts import _turns, find_lifts
from shifttwin_vision.measure import measure


def shaken(frames, metres, seed=1):
    noise = random.Random(seed)
    return [
        frame.model_copy(
            update={
                "joints": {
                    name: tuple(v + noise.gauss(0, metres) for v in point)
                    for name, point in frame.joints.items()
                }
            }
        )
        for frame in frames
    ]


def repeated(frames, times):
    step = frames[-1].seconds + 1 / 30
    return [
        frame.model_copy(update={"seconds": frame.seconds + i * step})
        for i in range(times)
        for frame in frames
    ]


def test_finds_one_lift(frames):
    (lift,) = find_lifts(frames)
    assert frames[lift.pick].seconds == pytest.approx(0.9, abs=0.15)
    assert frames[lift.place].seconds == pytest.approx(2.25, abs=0.25)


def test_counts_repeated_lifts(frames):
    assert len(find_lifts(repeated(frames, 4))) == 4


def test_standing_still_is_not_a_lift(frames):
    assert find_lifts([frames[0]] * 90) == []


@pytest.mark.parametrize("jitter", [0, 0.01])
def test_measures_the_station(frames, jitter):
    found = measure(shaken(repeated(frames, 3), jitter), fps=30)
    assert found.pick_height_cm.value == pytest.approx(35, abs=4)
    assert found.pick_distance_cm.value == pytest.approx(50, abs=5)
    assert found.place_height_cm.value == pytest.approx(80, abs=4)
    assert found.place_distance_cm.value == pytest.approx(47, abs=5)
    assert found.turn_deg.value == pytest.approx(60, abs=10)
    assert found.lifts_seen == 3
    assert found.source == "video"


def test_a_clip_with_no_lift_warns_instead_of_guessing(frames):
    found = measure([frames[0]] * 90, fps=30)
    assert found.lifts_seen == 0
    assert found.warnings
    assert found.pick_height_cm.confidence == 0


def test_hands_go_out_to_a_surface_and_come_back():
    out_and_back = [0, 0.2, 0.4, 0.2, 0.05, 0.3, 0.5, 0.48, 0.1, 0.12]
    assert _turns(out_and_back, 0.1) == ([2, 6], [4, 8])
    assert _turns([0, 0.05, 0.02, 0.06], 0.1) == ([], [])


def backwards(frames):
    end = frames[-1].seconds
    return [frame.model_copy(update={"seconds": end - frame.seconds}) for frame in reversed(frames)]


def test_finds_a_lowering_as_the_lift_played_backwards(frames):
    (lift,) = find_lifts(frames)
    (lowering,) = find_lifts(backwards(frames))
    last = len(frames) - 1
    assert lowering.pick == pytest.approx(last - lift.place, abs=3)
    assert lowering.place == pytest.approx(last - lift.pick, abs=3)


def test_measures_a_lowering_station(frames):
    found = measure(backwards(repeated(frames, 3)), fps=30)
    assert found.lifts_seen == 3
    assert found.pick_height_cm.value == pytest.approx(80, abs=4)
    assert found.place_height_cm.value == pytest.approx(35, abs=4)
