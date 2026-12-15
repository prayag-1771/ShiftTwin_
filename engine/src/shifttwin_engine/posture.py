"""Predicts how a person of a given size stands to reach a point.

This is what lets us score a layout nobody has tried yet: move the bin, and the
body has to move with it.

The body is a side-view chain with both feet flat on the floor. We try every mix
of trunk and knee bend. For each one, the ankles lean until the person is
balanced over the middle of the feet. A load may tip them forward onto the balls
of the feet, and past that the hips have to move back. The arms reach as a pair
of two-bone levers. The least awkward posture that gets there wins.
"""

import math
from dataclasses import dataclass

import numpy as np

from shifttwin_contracts import Joint, Joints, Keyframe, Layout, Worker

# Body segments as a share of standing height (Drillis and Contini, 1966)
ANKLE, SHANK, THIGH, TRUNK = 0.039, 0.246, 0.245, 0.288
UPPER_ARM, FOREARM, HAND = 0.186, 0.146, 0.054  # HAND is wrist to grip
ARM = UPPER_ARM + FOREARM + HAND
L5S1 = 0.05  # above the hips, along the trunk

# Segment mass as a share of body mass (Dempster, 1955, as given by Winter).
# The head and neck are counted with the trunk, which puts that centre higher.
_M_TRUNK, _M_ARMS, _M_THIGHS, _M_SHANKS, _M_FEET = 0.578, 0.100, 0.200, 0.093, 0.029
_TRUNK_CENTRE, _LEG_CENTRE = 0.61, 0.433

_MIDFOOT, _BALL_OF_FOOT = 0.038, 0.070  # ahead of the ankle, as a share of height
_LEAN = (math.radians(-15), math.radians(35))  # how far the shanks can tilt
_MOST_ARM = 0.985  # a locked-straight arm can't hold a load
_LEAST_ARM = 0.12  # share of height from shoulder to grip with the elbow fully bent

# How awkward each joint feels: cost is (angle / comfort)^2. Our own choice, set
# so that a low lift comes out as the half-squat, half-stoop people really use.
_COMFORT_TRUNK, _COMFORT_KNEE, _COMFORT_ARM = 55, 95, 90

_TRUNKS = np.radians(np.arange(0, 101, 4.0))
_KNEES = np.radians(np.arange(0, 121, 6.0))
_NEARBY = np.radians(np.linspace(-1, 1, 7))


class CannotReach(ValueError):
    """No balanced posture puts this person's hands on that point."""


@dataclass(frozen=True)
class Stance:
    """One posture per point, side on. Lengths in metres, angles in radians.
    `cost` is infinite where the person can't get there."""

    trunk: np.ndarray
    knee: np.ndarray
    lean: np.ndarray
    hip_x: np.ndarray
    hip_y: np.ndarray
    cost: np.ndarray


def _try(worker: Worker, load_kg: float, x, y, trunk, knee) -> Stance:
    s = worker.stature_cm / 100
    load = load_kg / worker.mass_kg
    rise = TRUNK * s * np.sin(trunk)

    # Balance: how far the shanks lean so that everything is over `centre`.
    # Horizontal positions are sums of sin(lean) and sin(lean - knee), so the
    # lean that balances them has an exact answer.
    centre = np.minimum((_MIDFOOT * s + load * x) / (1 + load), _BALL_OF_FOOT * s)
    on_hips = _M_TRUNK + _M_ARMS / 2 + _M_THIGHS * (1 - _LEG_CENTRE)
    on_knees = _M_THIGHS * _LEG_CENTRE + _M_SHANKS * (1 - _LEG_CENTRE)
    fixed = (_M_TRUNK * _TRUNK_CENTRE + _M_ARMS / 2) * rise + (_M_ARMS / 2 + load) * x
    needed = (1 + load) * centre - _M_FEET * _MIDFOOT * s - fixed
    p = (on_hips + on_knees) * SHANK * s + on_hips * THIGH * s * np.cos(knee)
    q = on_hips * THIGH * s * np.sin(knee)
    size = np.hypot(p, q)
    balanced = np.abs(needed) <= size
    lean = np.arctan2(q, p) + np.arcsin(np.clip(needed / size, -1, 1))
    balanced = balanced & (lean >= _LEAN[0]) & (lean <= _LEAN[1])

    hip_x = SHANK * s * np.sin(lean) + THIGH * s * np.sin(lean - knee)
    hip_y = ANKLE * s + SHANK * s * np.cos(lean) + THIGH * s * np.cos(lean - knee)
    dx = x - hip_x - rise
    dy = y - hip_y - TRUNK * s * np.cos(trunk)
    gap = np.hypot(dx, dy)
    reaches = (gap <= _MOST_ARM * ARM * s) & (gap >= _LEAST_ARM * s) & (dx >= 0)

    cost = (
        (np.degrees(trunk) / _COMFORT_TRUNK) ** 2
        + (np.degrees(knee) / _COMFORT_KNEE) ** 2
        + (np.degrees(np.arctan2(dx, -dy)) / _COMFORT_ARM) ** 2
    )
    return Stance(trunk, knee, lean, hip_x, hip_y, np.where(balanced & reaches, cost, np.inf))


def _best(stance: Stance) -> Stance:
    """The cheapest posture for each point."""
    shape = stance.cost.shape
    pick = stance.cost.reshape(shape[0], -1).argmin(axis=1)
    rows = np.arange(shape[0])
    return Stance(
        **{
            name: np.broadcast_to(value, shape).reshape(shape[0], -1)[rows, pick]
            for name, value in vars(stance).items()
        }
    )


def settle(worker: Worker, *, distance_cm, height_cm, load_kg: float = 0) -> Stance:
    """The posture for many points at once: a coarse pass, then two finer ones."""
    x = np.atleast_1d(np.asarray(distance_cm, float))[:, None, None] / 100
    y = np.atleast_1d(np.asarray(height_cm, float))[:, None, None] / 100
    best = _best(_try(worker, load_kg, x, y, _TRUNKS[None, :, None], _KNEES[None, None, :]))
    for trunk_step, knee_step in ((4, 6), (1.2, 1.8)):
        near = _try(
            worker,
            load_kg,
            x,
            y,
            np.maximum(0, best.trunk[:, None, None] + trunk_step * _NEARBY[None, :, None]),
            np.maximum(0, best.knee[:, None, None] + knee_step * _NEARBY[None, None, :]),
        )
        best = _best(near)
    return best


def lever_arms_m(worker: Worker, *, distance_cm, height_cm, load_kg: float = 0) -> np.ndarray:
    """`lever_arm_cm` for many points at once, in metres. Infinite where the
    person can't reach, so an impossible layout can never look like a good one."""
    stance = settle(worker, distance_cm=distance_cm, height_cm=height_cm, load_kg=load_kg)
    spine = stance.hip_x + L5S1 * worker.stature_cm / 100 * np.sin(stance.trunk)
    lever = np.abs(np.atleast_1d(np.asarray(distance_cm, float)) / 100 - spine)
    return np.where(np.isfinite(stance.cost), lever, np.inf)


def reach(
    worker: Worker,
    *,
    distance_cm: float,
    height_cm: float,
    turn_deg: float,
    load_kg: float = 0,
) -> Joints:
    """The least awkward balanced posture that puts both hands on the point.

    The upper body then turns about the hips by `turn_deg`."""
    stance = settle(worker, distance_cm=distance_cm, height_cm=height_cm, load_kg=load_kg)
    if not np.isfinite(stance.cost[0]):
        raise CannotReach(
            f"Someone {worker.stature_cm:.0f} cm tall can't reach a point {height_cm:.0f} cm "
            f"high and {distance_cm:.0f} cm away without stepping or losing balance."
        )
    trunk, lean, knee = float(stance.trunk[0]), float(stance.lean[0]), float(stance.knee[0])
    s = worker.stature_cm / 100
    hip = (float(stance.hip_x[0]), float(stance.hip_y[0]))

    def along(start, length, angle):
        return (start[0] + length * s * math.sin(angle), start[1] + length * s * math.cos(angle))

    ankle = (0.0, ANKLE * s)
    shoulder = along(hip, TRUNK, trunk)
    hand = (distance_cm / 100, height_cm / 100)
    upper, fore = UPPER_ARM * s, (FOREARM + HAND) * s
    gap = math.dist(shoulder, hand)
    aim = math.atan2(hand[1] - shoulder[1], hand[0] - shoulder[0])
    bend = math.acos(max(-1, min(1, (upper**2 + gap**2 - fore**2) / (2 * upper * gap))))
    elbow = (shoulder[0] + upper * math.cos(aim - bend), shoulder[1] + upper * math.sin(aim - bend))
    share = FOREARM / (FOREARM + HAND)
    wrist = tuple(e + (h - e) * share for e, h in zip(elbow, hand))
    neck = along(shoulder, 0.052, trunk * 0.8)

    turn = math.radians(turn_deg)

    def still(point, side=0.0):
        return (round(point[0], 4), round(point[1], 4), round(side, 4))

    def turned(point, side=0.0):
        ahead = point[0] - hip[0]
        return still(
            (hip[0] + ahead * math.cos(turn) - side * math.sin(turn), point[1]),
            ahead * math.sin(turn) + side * math.cos(turn),
        )

    joints = {
        # People look at what they are handling, so the head bends less than the back.
        Joint.HEAD: turned(along(neck, 0.115, trunk * 0.7 + 0.12)),
        Joint.NECK: turned(neck),
        Joint.PELVIS: still(hip),
        Joint.L5S1: turned(along(hip, L5S1, trunk)),
    }
    for name, side in (("l", -1), ("r", 1)):
        joints |= {
            Joint(f"shoulder_{name}"): turned(shoulder, side * 0.112 * s),
            Joint(f"elbow_{name}"): turned(elbow, side * (0.112 * s + 0.015)),
            Joint(f"wrist_{name}"): turned(wrist, side * 0.15),
            Joint(f"hand_{name}"): turned(hand, side * 0.15),
            Joint(f"hip_{name}"): still(hip, side * 0.06 * s),
            Joint(f"knee_{name}"): still(along(ankle, SHANK, lean), side * (0.06 * s + 0.02)),
            Joint(f"ankle_{name}"): still(ankle, side * (0.06 * s + 0.04)),
        }
    return joints


def lever_arm_cm(joints: Joints) -> float:
    """Horizontal distance from L5/S1 to the middle of the hands."""
    left, right, spine = (joints[j] for j in (Joint.HAND_L, Joint.HAND_R, Joint.L5S1))
    return 100 * math.hypot((left[0] + right[0]) / 2 - spine[0], (left[2] + right[2]) / 2 - spine[2])


def keyframes(worker: Worker, layout: Layout, load_kg: float = 0) -> list[Keyframe]:
    """One lift cycle for the 3D replay: stand, pick, lift, place, stand."""
    tall = worker.stature_cm
    stand = reach(worker, distance_cm=20, height_cm=0.45 * tall, turn_deg=0)
    carry = reach(worker, distance_cm=28, height_cm=0.56 * tall, turn_deg=0, load_kg=load_kg)
    pick = reach(
        worker,
        distance_cm=layout.pick_distance_cm,
        height_cm=layout.pick_height_cm,
        turn_deg=0,
        load_kg=load_kg,
    )
    place = reach(
        worker,
        distance_cm=layout.place_distance_cm,
        height_cm=layout.place_height_cm,
        turn_deg=layout.turn_deg,
        load_kg=load_kg,
    )
    return [
        Keyframe(phase="stand", at=0, holding=False, joints=stand),
        Keyframe(phase="pick", at=0.3, holding=True, joints=pick),
        Keyframe(phase="lift", at=0.5, holding=True, joints=carry),
        Keyframe(phase="place", at=0.75, holding=True, joints=place),
        Keyframe(phase="stand", at=1, holding=False, joints=stand),
    ]
