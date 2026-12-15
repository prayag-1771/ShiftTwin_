"""How long someone spends in risky postures, from the frames of a clip."""

import math

import numpy as np

from shifttwin_contracts import PostureRequest, PostureSample, PostureTime

from .reba import angles, reba

STEP_SECONDS = 0.2  # score about 5 frames a second
CLEAR = 0.5  # frames seen less clearly than this are left out
GAP_SECONDS = 0.5  # time between clear frames longer than this is not counted
SMOOTH_SECONDS = 0.5  # one shaky frame shouldn't count
BENT_DEG = 60
ARM_UP_DEG = 90


class NothingVisible(ValueError):
    pass


def posture_time(request: PostureRequest) -> PostureTime:
    kept = []
    for frame in sorted(request.frames, key=lambda f: f.seconds):
        if frame.visibility >= CLEAR and (not kept or frame.seconds - kept[-1].seconds >= STEP_SECONDS * 0.9):
            kept.append(frame)
    if not kept:
        raise NothingVisible("No frame shows the worker clearly enough to score. "
                             "Film them from closer, with the whole body in view.")

    t = np.array([f.seconds for f in kept])
    read = [angles(f.joints) for f in kept]
    raw = [reba(a, load_kg=request.load_kg, grip=request.grip, repetitive=False) for a in read]

    def smooth(values) -> np.ndarray:
        """The median over half a second, rounded up: never call it safer than it was."""
        values = np.asarray(values, dtype=float)
        return np.array([math.ceil(np.median(values[abs(t - s) <= SMOOTH_SECONDS / 2])) for s in t])

    score = smooth([r.score for r in raw]).astype(int)
    bent = smooth([a.trunk > BENT_DEG for a in read]).astype(bool)
    arms_up = smooth([abs(a.upper_arm) > ARM_UP_DEG for a in read]).astype(bool)

    # Each frame stands for the time until the next one, unless we lost sight of them.
    step = np.diff(t)
    seen = np.append(step, np.median(step) if len(step) else STEP_SECONDS)
    seen[seen > GAP_SECONDS] = 0

    def seconds(where) -> float:
        return round(float(seen[where].sum()), 2)

    worst = max(range(len(kept)), key=lambda i: (score[i], raw[i].score))
    return PostureTime(
        samples=[PostureSample(seconds=s, score=int(v)) for s, v in zip(t, score)],
        low_seconds=seconds(score <= 3),
        medium_seconds=seconds((score >= 4) & (score <= 7)),
        high_seconds=seconds(score >= 8),
        bent_seconds=seconds(bent),
        arms_up_seconds=seconds(arms_up),
        worst=kept[worst],
        worst_reba=raw[worst],
    )
