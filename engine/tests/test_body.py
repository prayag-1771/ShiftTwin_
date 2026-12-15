import math

import numpy as np
import pytest

from shifttwin_contracts import Grip, Joint, Worker
from shifttwin_engine.posture import CannotReach, keyframes, lever_arm_cm, lever_arms_m, reach
from shifttwin_engine.reba import Angles, angles, reba


def test_standing_relaxed_is_the_lowest_score():
    result = reba(Angles(), load_kg=1, grip=Grip.GOOD, repetitive=False)
    assert (result.score, result.level) == (1, "negligible")


def test_each_strain_makes_reba_worse():
    easy = dict(load_kg=1, grip=Grip.GOOD, repetitive=False)
    base = reba(Angles(trunk=30), **easy).score
    assert reba(Angles(trunk=70), **easy).score > base
    assert reba(Angles(trunk=30, trunk_twist=30), **easy).score > base
    assert reba(Angles(trunk=30), **{**easy, "load_kg": 15}).score > base


@pytest.mark.parametrize(
    ("score", "level"), [(1, "negligible"), (3, "low"), (4, "medium"), (8, "high"), (11, "very high")]
)
def test_levels_start_where_reba_says(score, level):
    from shifttwin_engine.reba import _level

    assert _level(score) == level


def test_a_worked_reba_example():
    """Trunk 70 and twisted (5), neck 25 (2), knee 45 (2): A is 7, plus 2 for 12 kg.
    Arm 50 (3), elbow 30 (2), wrist 0 (1): B is 4, plus 1 for a fair grip.
    Row 9, column 5 of table C is 10, plus 1 for a repeated action."""
    result = reba(
        Angles(trunk=70, trunk_twist=40, neck=25, knee=45, upper_arm=50, elbow=30),
        load_kg=12,
        grip=Grip.FAIR,
        repetitive=True,
    )
    assert (result.trunk, result.neck, result.legs) == (5, 2, 2)
    assert (result.upper_arm, result.lower_arm, result.wrist) == (3, 2, 1)
    assert (result.score, result.level) == (11, "very high")


def test_the_twist_is_read_back_from_the_joints(population):
    posture = reach(population[1], distance_cm=40, height_cm=80, turn_deg=60)
    assert angles(posture).trunk_twist == pytest.approx(60, abs=1)


def test_hands_reach_the_point_for_every_body(population):
    for worker in population:
        joints = reach(worker, distance_cm=45, height_cm=40, turn_deg=0)
        x = (joints[Joint.HAND_L][0] + joints[Joint.HAND_R][0]) / 2
        y = (joints[Joint.HAND_L][1] + joints[Joint.HAND_R][1]) / 2
        assert x == pytest.approx(0.45, abs=0.02)
        assert y == pytest.approx(0.40, abs=0.02)


def test_bones_keep_their_length(population):
    """A body that stretches to reach would make a bad layout look fine."""

    def length(joints, a, b):
        return sum((p - q) ** 2 for p, q in zip(joints[a], joints[b])) ** 0.5

    worker = population[0]
    low = reach(worker, distance_cm=50, height_cm=20, turn_deg=0)
    high = reach(worker, distance_cm=30, height_cm=100, turn_deg=0)
    for a, b in [("hip_l", "knee_l"), ("knee_l", "ankle_l"), ("shoulder_l", "elbow_l"), ("elbow_l", "wrist_l")]:
        assert length(low, a, b) == pytest.approx(length(high, a, b), abs=0.005)


def test_a_low_bin_bends_the_back_more(population):
    low = angles(reach(population[1], distance_cm=40, height_cm=25, turn_deg=0))
    high = angles(reach(population[1], distance_cm=40, height_cm=85, turn_deg=0))
    assert low.trunk + low.knee > high.trunk + high.knee


def test_a_closer_bin_shortens_the_lever_arm(population):
    far = lever_arm_cm(reach(population[1], distance_cm=60, height_cm=80, turn_deg=0))
    near = lever_arm_cm(reach(population[1], distance_cm=30, height_cm=80, turn_deg=0))
    assert near < far


@pytest.mark.parametrize("load_kg", [0, 13])
@pytest.mark.parametrize("point", [(50, 35), (30, 20), (45, 80), (30, 150)])
def test_nobody_falls_over(population, point, load_kg):
    """Adds up the body again from the joints, apart from how the posture was found."""
    for worker in population:
        joints = reach(
            worker, distance_cm=point[0], height_cm=point[1], turn_deg=0, load_kg=load_kg
        )
        x = {name: joints[f"{name}_l"][0] for name in ("hip", "knee", "ankle", "shoulder", "hand")}
        parts = [
            (0.578, x["hip"] + 0.61 * (x["shoulder"] - x["hip"])),
            (0.100, (x["shoulder"] + x["hand"]) / 2),
            (0.200, x["hip"] + 0.433 * (x["knee"] - x["hip"])),
            (0.093, x["knee"] + 0.433 * (x["ankle"] - x["knee"])),
            (0.029, 0.04 * worker.stature_cm / 100),
            (load_kg / worker.mass_kg, x["hand"]),
        ]
        centre = sum(share * at for share, at in parts) / sum(share for share, _ in parts)
        heel, toes = -0.04 * worker.stature_cm / 100, 0.11 * worker.stature_cm / 100
        assert heel < centre < toes


def test_a_heavy_box_pushes_the_hips_back(population):
    light = reach(population[0], distance_cm=50, height_cm=60, turn_deg=0)
    heavy = reach(population[0], distance_cm=50, height_cm=60, turn_deg=0, load_kg=20)
    assert heavy[Joint.PELVIS][0] < light[Joint.PELVIS][0] - 0.02


def test_a_point_out_of_reach_is_an_error():
    worker = Worker(label="Shorter", stature_cm=150, mass_kg=48)
    with pytest.raises(CannotReach):
        reach(worker, distance_cm=110, height_cm=80, turn_deg=0)
    assert math.isinf(lever_arms_m(worker, distance_cm=110, height_cm=80)[0])


def test_many_points_at_once_give_the_same_answer(population):
    distance, height = np.array([30.0, 45, 60]), np.array([20.0, 70, 120])
    together = lever_arms_m(population[1], distance_cm=distance, height_cm=height, load_kg=10)
    for d, h, lever in zip(distance, height, together):
        alone = reach(population[1], distance_cm=d, height_cm=h, turn_deg=45, load_kg=10)
        assert lever_arm_cm(alone) == pytest.approx(100 * lever, abs=0.05)


def test_replay_starts_and_ends_standing(population, task):
    frames = keyframes(population[1], task.layout)
    assert [f.phase for f in frames] == ["stand", "pick", "lift", "place", "stand"]
    assert (frames[0].at, frames[-1].at) == (0, 1)
    assert all(set(f.joints) == set(Joint) for f in frames)
