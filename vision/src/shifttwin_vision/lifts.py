"""Finds each lift in a clip."""

from dataclasses import dataclass

import numpy as np

from shifttwin_contracts import Joint, PoseFrame

from .body import _smooth


@dataclass(frozen=True)
class Lift:
    pick: int  # frame index where the hands take the load
    place: int  # frame index where they let it go


DIP_SECONDS = 0.5  # a pick is the lowest point within this long either side
MIN_DIP = 0.10  # m: the pick is at least this far below the clip's usual hand height
STOP_SPEED = 0.4  # m/s: slower than this, the hands have stopped
MIN_TRAVEL = 0.15  # m: the place is at least this far from the pick
HANGING = 0.18  # m: hands hanging by the sides are about this far from the ankles
CARRY_DEG = 20  # the elbows bend at least this much more with a load than without
SWING = 0.10  # m: hands go out to a surface and come back by at least this much


def hands(frames: list[PoseFrame]) -> np.ndarray:
    """(n, 3) midpoint of the two hands: they hold the load together."""
    return np.array([np.add(f.joints[Joint.HAND_L], f.joints[Joint.HAND_R]) / 2 for f in frames])


def reach(frames: list[PoseFrame], points: np.ndarray) -> np.ndarray:
    """(n,) horizontal distance from the midpoint of the ankles, as NIOSH measures it."""
    ankles = np.array([np.add(f.joints[Joint.ANKLE_L], f.joints[Joint.ANKLE_R]) / 2 for f in frames])
    return np.hypot(*(points - ankles)[:, [0, 2]].T)


def _first_lowest(t: np.ndarray, values: np.ndarray, half: float) -> np.ndarray:
    """True where a value is the first lowest within half seconds either side."""
    lo = np.searchsorted(t, t - half)
    hi = np.searchsorted(t, t + half, side="right")
    return np.array([lo[i] + np.argmin(values[lo[i]:hi[i]]) == i for i in range(len(t))])


def _elbow_bend(frames: list[PoseFrame]) -> np.ndarray:
    """(n,) degrees the elbows are bent, as the mean of both arms. 0 is a straight arm."""
    bends = []
    for s in ("l", "r"):
        shoulder, elbow, wrist = (
            np.array([f.joints[Joint(f"{name}_{s}")] for f in frames]) for name in ("shoulder", "elbow", "wrist")
        )
        upper, fore = elbow - shoulder, wrist - elbow
        size = np.linalg.norm(upper, axis=1) * np.linalg.norm(fore, axis=1)
        bends.append(np.degrees(np.arccos(np.clip((upper * fore).sum(axis=1) / np.maximum(size, 1e-6), -1, 1))))
    return np.mean(bends, axis=0)


def _turns(values: np.ndarray, swing: float) -> tuple[list[int], list[int]]:
    """Peaks that rise and fall by at least `swing`, and the lowest point after each."""
    peaks, valleys = [], []
    top = low = 0
    rising = False
    for i, value in enumerate(values):
        if rising:
            if value > values[top]:
                top = i
            elif values[top] - value >= swing:
                peaks.append(top)
                rising, low = False, i
        elif value < values[low]:
            low = i
        elif value - values[low] >= swing:
            valleys.append(low)
            rising, top = True, i
    if rising:  # the clip ends with the hands at a surface
        peaks.append(top)
    return peaks, [*valleys[1:], low][: len(peaks)]


def _between_surfaces(frames: list[PoseFrame], path: np.ndarray, out: np.ndarray) -> list[Lift]:
    """Each time the hands go out to a surface they either take the load or leave it.
    So surfaces pair up: pick, place, pick, place."""
    hips = float(np.quantile([f.joints[Joint.PELVIS][1] for f in frames], 0.75))
    away = np.hypot(path[:, 1] - hips, out - HANGING)  # from where empty hands hang
    touches, rests = _turns(away, SWING)
    if len(touches) < 2:
        return []
    # A clip can start halfway through a lift. Elbows bend to carry a load and
    # straighten when the hands are empty, so that says which pairs are carries.
    bend = _elbow_bend(frames)
    carried = [bend[rests[i]] for i in range(len(touches) - 1)]
    start = 0
    if len(touches) > 2 and np.mean(carried[1::2]) > np.mean(carried[0::2]) + CARRY_DEG:
        start = 1
    pairs = zip(touches[start::2], touches[start + 1 :: 2])
    return [Lift(int(a), int(b)) for a, b in pairs if np.linalg.norm(path[b] - path[a]) >= MIN_TRAVEL]


def find_lifts(frames: list[PoseFrame]) -> list[Lift]:
    """Lifts and lowerings, in the order they happen."""
    if len(frames) < 3:
        return []
    t = np.array([f.seconds for f in frames])
    path = _smooth(t, hands(frames)[:, None, :])[:, 0]
    # A surface at hip height, close to the body, is where hands hang anyway. The
    # dips still show those.
    return _between_surfaces(frames, path, reach(frames, path)) or _from_dips(frames)


def _from_dips(frames: list[PoseFrame]) -> list[Lift]:
    """The load is low at a dip in hand height. A lift stops there and then at a
    surface further on; a lowering stops at a surface first, then at the dip."""
    t = np.array([f.seconds for f in frames])
    path = _smooth(t, hands(frames)[:, None, :])[:, 0]
    height, out = path[:, 1], reach(frames, path)

    # Speed over 0.1 s either side, by time: jitter cancels and dropped frames don't matter.
    step = 0.1
    ahead = np.stack([np.interp(t + step, t, path[:, k]) for k in range(3)], axis=1)
    behind = np.stack([np.interp(t - step, t, path[:, k]) for k in range(3)], axis=1)
    speed = np.linalg.norm(ahead - behind, axis=1) / (2 * step)

    dips = np.flatnonzero(_first_lowest(t, height, DIP_SECONDS) & (height < np.median(height) - MIN_DIP))
    stops = np.flatnonzero(_first_lowest(t, speed, 0.15) & (speed < STOP_SPEED))

    # Between two dips the hands come back to the body: the stop with the least
    # reach. Stops before it belong to the first dip, stops after it to the second.
    # shortcut: with no rest between tasks a pause at the top of a lift can be
    # taken for the rest; time how long each stop lasts if real clips do that.
    bounds = [-1]
    for a, b in zip(dips, dips[1:]):
        between = stops[(stops > a) & (stops < b)]
        bounds.append(int(between[np.argmin(out[between])]) if len(between) else int(a + b) // 2)
    bounds.append(len(frames))

    lifts = []
    for k, dip in enumerate(dips):
        mine = stops[(stops > bounds[k]) & (stops < bounds[k + 1]) & (stops != dip)]
        candidates = mine[np.linalg.norm(path[mine] - path[dip], axis=1) >= MIN_TRAVEL]
        if len(candidates):
            # The stop where the hands reach furthest out: the load on a
            # surface, not the rest or a pause at the top of the lift.
            other = int(candidates[np.argmax(out[candidates])])
            lifts.append(Lift(int(dip), other) if other > dip else Lift(other, int(dip)))
    return lifts
