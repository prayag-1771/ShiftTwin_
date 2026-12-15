"""REBA, Rapid Entire Body Assessment (Hignett and McAtamney, 2000).

Side bending, raised shoulders and a supported arm are not scored. Neither a
CCTV clip nor the body model shows them reliably.
"""

import math
from dataclasses import dataclass

from shifttwin_contracts import Grip, Joint, Joints, Reba

# REBA adds a point for twisting without saying how much counts. This is ours.
TWIST_DEG = 10
# A straight back or neck is never exactly 0 degrees.
UPRIGHT_DEG = 5

# A[neck][trunk][legs]
_A = [
    [[1, 2, 3, 4], [2, 3, 4, 5], [2, 4, 5, 6], [3, 5, 6, 7], [4, 6, 7, 8]],
    [[1, 2, 3, 4], [3, 4, 5, 6], [4, 5, 6, 7], [5, 6, 7, 8], [6, 7, 8, 9]],
    [[3, 3, 5, 6], [4, 5, 6, 7], [5, 6, 7, 8], [6, 7, 8, 9], [7, 8, 9, 9]],
]
# B[lower arm][upper arm][wrist]
_B = [
    [[1, 2, 2], [1, 2, 3], [3, 4, 5], [4, 5, 5], [6, 7, 8], [7, 8, 8]],
    [[1, 2, 3], [2, 3, 4], [4, 5, 5], [5, 6, 7], [7, 8, 8], [8, 9, 9]],
]
# C[score A][score B]
_C = [
    [1, 1, 1, 2, 3, 3, 4, 5, 6, 7, 7, 7],
    [1, 2, 2, 3, 4, 4, 5, 6, 6, 7, 7, 8],
    [2, 3, 3, 3, 4, 5, 6, 7, 7, 8, 8, 8],
    [3, 4, 4, 4, 5, 6, 7, 8, 8, 9, 9, 9],
    [4, 4, 4, 5, 6, 7, 8, 8, 9, 9, 9, 9],
    [6, 6, 6, 7, 8, 8, 9, 9, 10, 10, 10, 10],
    [7, 7, 7, 8, 9, 9, 9, 10, 10, 11, 11, 11],
    [8, 8, 8, 9, 10, 10, 10, 10, 10, 11, 11, 11],
    [9, 9, 9, 10, 10, 10, 11, 11, 11, 12, 12, 12],
    [10, 10, 10, 11, 11, 11, 11, 12, 12, 12, 12, 12],
    [11, 11, 11, 11, 12, 12, 12, 12, 12, 12, 12, 12],
    [12, 12, 12, 12, 12, 12, 12, 12, 12, 12, 12, 12],
]
_GRIP = {Grip.GOOD: 0, Grip.FAIR: 1, Grip.POOR: 2}


@dataclass(frozen=True)
class Angles:
    """Degrees. Positive is forward flexion. The trunk is measured from upright,
    and every other joint from the part of the body it is attached to."""

    trunk: float = 0
    trunk_twist: float = 0
    neck: float = 0
    knee: float = 0
    upper_arm: float = 0
    elbow: float = 80  # 0 is a straight arm
    wrist: float = 0


def _minus(a, b):
    return tuple(p - q for p, q in zip(a, b))


def _middle(a, b):
    return tuple((p + q) / 2 for p, q in zip(a, b))


def _between(a, b) -> float:
    size = math.hypot(*a) * math.hypot(*b)
    if size == 0:
        raise ValueError("Two joints are in the same place, so there is no angle to read")
    return math.degrees(math.acos(max(-1, min(1, sum(p * q for p, q in zip(a, b)) / size))))


def angles(joints: Joints) -> Angles:
    """Read the joint angles off a posture. Where left and right differ, the
    worse side counts."""
    at = joints.__getitem__
    pelvis = _middle(at(Joint.HIP_L), at(Joint.HIP_R))
    shoulders = _middle(at(Joint.SHOULDER_L), at(Joint.SHOULDER_R))
    trunk = _minus(shoulders, pelvis)

    across = _minus(at(Joint.SHOULDER_R), at(Joint.SHOULDER_L))
    hips = _minus(at(Joint.HIP_R), at(Joint.HIP_L))
    forward = (across[2], 0, -across[0])  # level, and square to the shoulders

    def flexion(part) -> float:
        """How far `part` leans forward of upright, seen from the side."""
        ahead = sum(p * q for p, q in zip(part, forward)) / math.hypot(*forward)
        return math.degrees(math.atan2(ahead, part[1]))

    def arm(side: str) -> tuple[float, float, float]:
        shoulder, elbow = at(Joint(f"shoulder_{side}")), at(Joint(f"elbow_{side}"))
        wrist, hand = at(Joint(f"wrist_{side}")), at(Joint(f"hand_{side}"))
        upper, fore = _minus(elbow, shoulder), _minus(wrist, elbow)
        raised = flexion(trunk) - flexion(tuple(-v for v in upper))
        return (raised + 180) % 360 - 180, _between(upper, fore), _between(fore, _minus(hand, wrist))

    def knee(side: str) -> float:
        hip, mid, ankle = (at(Joint(f"{name}_{side}")) for name in ("hip", "knee", "ankle"))
        return _between(_minus(mid, hip), _minus(ankle, mid))

    raised, elbow, wrist = max(arm("l"), arm("r"), key=lambda a: abs(a[0]))
    twist = abs(math.degrees(math.atan2(across[0], across[2]) - math.atan2(hips[0], hips[2])))
    return Angles(
        trunk=flexion(trunk),
        trunk_twist=min(twist, 360 - twist),
        neck=flexion(_minus(at(Joint.HEAD), at(Joint.NECK))) - flexion(trunk),
        knee=max(knee("l"), knee("r")),
        upper_arm=raised,
        elbow=elbow,
        wrist=wrist,
    )


def _level(score: int) -> str:
    for top, name in ((1, "negligible"), (3, "low"), (7, "medium"), (10, "high")):
        if score <= top:
            return name
    return "very high"


def reba(angles: Angles, *, load_kg: float, grip: Grip, repetitive: bool) -> Reba:
    bend = angles.trunk
    if abs(bend) <= UPRIGHT_DEG:
        trunk = 1
    elif -20 <= bend <= 20:
        trunk = 2
    else:
        trunk = 4 if bend > 60 else 3
    trunk += abs(angles.trunk_twist) > TWIST_DEG

    neck = 1 if -UPRIGHT_DEG <= angles.neck <= 20 else 2
    legs = 1 + (angles.knee >= 30) + (angles.knee > 60)  # both feet on the floor

    arm = angles.upper_arm
    if abs(arm) <= 20:
        upper_arm = 1
    elif arm <= 45:
        upper_arm = 2
    else:
        upper_arm = 4 if arm > 90 else 3
    lower_arm = 1 if 60 <= angles.elbow <= 100 else 2
    wrist = 1 if abs(angles.wrist) <= 15 else 2

    load = 2 if load_kg > 10 else 1 if load_kg >= 5 else 0
    score_a = _A[neck - 1][trunk - 1][legs - 1] + load
    score_b = _B[lower_arm - 1][upper_arm - 1][wrist - 1] + _GRIP[grip]
    score = _C[score_a - 1][score_b - 1] + repetitive
    return Reba(
        score=score,
        level=_level(score),
        neck=neck,
        trunk=trunk,
        legs=legs,
        upper_arm=upper_arm,
        lower_arm=lower_arm,
        wrist=wrist,
    )
