"""Raw landmarks in, a person standing in our coordinates out."""

import numpy as np

from shifttwin_contracts import Joint, PoseFrame

from .landmarks import RawFrame


def _to_arrays(frames: list[RawFrame]) -> tuple[np.ndarray, np.ndarray, np.ndarray]:
    """Times (n,), positions (n, 33, 3) with y pointing up, visibility (n, 33).

    MediaPipe's y points down. Flipping y and z together is a 180 degree turn
    about x, so left and right stay the right way round."""
    seconds = np.array([f.seconds for f in frames], dtype=float)
    raw = np.array([f.landmarks for f in frames], dtype=float)  # (n, 33, 4)
    xyz = raw[:, :, :3] * np.array([1.0, -1.0, -1.0])
    return seconds, xyz, raw[:, :, 3]


# MediaPipe Pose landmark numbers. Odd is the person's left.
SHOULDERS, HIPS, ANKLES = (11, 12), (23, 24), (27, 28)


def _mid(xyz: np.ndarray, pair: tuple[int, int]) -> np.ndarray:
    return xyz[:, pair, :].mean(axis=1)


def _upright(xyz: np.ndarray, share: float = 0.25) -> np.ndarray:
    """The frames where ankles-to-shoulders is longest: the worker stands straight."""
    length = np.linalg.norm(_mid(xyz, SHOULDERS) - _mid(xyz, ANKLES), axis=1)
    return length >= np.quantile(length, 1 - share)


def _rotation_onto(a: np.ndarray, b: np.ndarray) -> np.ndarray:
    """The 3x3 rotation that turns unit vector a onto unit vector b (Rodrigues)."""
    v, c = np.cross(a, b), float(a @ b)
    if c < -0.999999:  # opposite: half a turn about any axis at right angles
        axis = np.cross(a, [1.0, 0.0, 0.0] if abs(a[0]) < 0.9 else [0.0, 0.0, 1.0])
        axis /= np.linalg.norm(axis)
        return 2 * np.outer(axis, axis) - np.eye(3)
    k = np.array([[0, -v[2], v[1]], [v[2], 0, -v[0]], [-v[1], v[0], 0]])
    return np.eye(3) + k + k @ k / (1 + c)


def _up(xyz: np.ndarray) -> np.ndarray:
    """The real up, as a unit vector: the upright worker's ankles-to-shoulders."""
    up = (_mid(xyz, SHOULDERS) - _mid(xyz, ANKLES))[_upright(xyz)].mean(axis=0)
    return up / np.linalg.norm(up)


def _level(xyz: np.ndarray) -> np.ndarray:
    """Turn the whole clip so the upright worker's ankles-to-shoulders points up.

    One rotation for every frame: the camera doesn't move, and a forward bend
    during a lift is real posture the engine has to score."""
    return xyz @ _rotation_onto(_up(xyz), np.array([0.0, 1.0, 0.0])).T


def camera_tilt_deg(frames: list[RawFrame]) -> float:
    """How far the camera looks down (or up): the angle between its up and the real one."""
    return float(np.degrees(np.arccos(np.clip(_up(_to_arrays(frames)[1])[1], -1, 1))))


def _face_forward(xyz: np.ndarray) -> np.ndarray:
    """Turn the levelled clip about y so the upright worker faces +x.

    Then z points to the worker's right, as the contract asks. Turning x
    towards the pick needs the lifts, so measure.py does that later."""
    left = (xyz[:, HIPS[0]] - xyz[:, HIPS[1]])[_upright(xyz)].mean(axis=0)
    forward = np.cross(left, [0.0, 1.0, 0.0])
    forward[1] = 0.0
    angle = np.arctan2(forward[2], forward[0])  # +x is angle 0
    cos, sin = np.cos(angle), np.sin(angle)
    rotation = np.array([[cos, 0, sin], [0, 1, 0], [-sin, 0, cos]])  # turns forward onto +x
    return xyz @ rotation.T


FEET = (29, 30, 31, 32)  # heels and toes
SHOULDER_TO_STATURE = 0.818  # shoulder height / standing height, adult average


def _floor(xyz: np.ndarray) -> float:
    """Floor height: the median lowest heel or toe over the upright frames."""
    return float(np.median(xyz[:, FEET, 1].min(axis=1)[_upright(xyz)]))


def _scale(xyz: np.ndarray, stature_cm: float) -> np.ndarray:
    """MediaPipe is only roughly in metres. Scale so the upright shoulders sit at
    the height they would on a worker of the height the user typed in."""
    shoulders = float(np.median(_mid(xyz, SHOULDERS)[_upright(xyz), 1])) - _floor(xyz)
    if shoulders <= 0:
        raise ValueError("Shoulders are not above the feet: the pose is unusable")
    return xyz * (SHOULDER_TO_STATURE * stature_cm / 100 / shoulders)


PLANT_SECONDS = 0.3  # feet are steadier than one frame's guess of them


def _to_origin(seconds: np.ndarray, xyz: np.ndarray) -> np.ndarray:
    """Floor at y = 0, and x = z = 0 midway between the ankles, in every frame.

    MediaPipe measures everything from the hips, as if they never moved. When
    someone bends their knees it is the feet that seem to rise, and the hands
    would read up to 30 cm too high. Nobody jumps during a lift, so the lowest
    heel or toe is put back on the floor."""
    ankles = _mid(xyz, ANKLES)
    feet = np.stack([ankles[:, 0], xyz[:, FEET, 1].min(axis=1), ankles[:, 2]], axis=1)
    near = np.abs(seconds[:, None] - seconds[None, :]) <= PLANT_SECONDS / 2
    feet = np.array([np.median(feet[row], axis=0) for row in near])
    return xyz - feet[:, None, :]


SMOOTHING_SECONDS = 0.15  # long enough to calm jitter, short enough to keep a lift


def _smooth(seconds: np.ndarray, xyz: np.ndarray) -> np.ndarray:
    """Average each frame with the frames within half the window either side.

    Uses each frame's time, not its number: CCTV drops frames unevenly.
    ponytail: n x n time mask, fine for a 40 s clip (~1,200 frames); switch to
    a sliding window with np.searchsorted if clips get much longer."""
    near = np.abs(seconds[:, None] - seconds[None, :]) <= SMOOTHING_SECONDS / 2
    weights = near / near.sum(axis=1, keepdims=True)
    return np.einsum("ij,jkd->ikd", weights, xyz)


# Wrist, pinky, index and thumb, as (left, right) landmark numbers.
HAND_PAIRS = ((15, 16), (17, 18), (19, 20), (21, 22))
HIDDEN, SEEN = 0.2, 0.5  # below the first a hand is a guess, above the second it is real


def _mirror_hidden_hand(xyz: np.ndarray, visibility: np.ndarray) -> np.ndarray:
    """When the body hides one hand, copy the other hand to that side.

    From the side, MediaPipe guesses the far hand and can put it 30 cm too high.
    Two hands hold a load level, so the near hand, mirrored across the middle of
    the chest, is the better guess. In between, the two guesses are blended."""
    across = xyz[:, SHOULDERS[1]] - xyz[:, SHOULDERS[0]]
    across[:, 1] = 0.0
    across /= np.maximum(np.linalg.norm(across, axis=1, keepdims=True), 1e-6)
    middle = _mid(xyz, SHOULDERS)

    seen = np.stack([visibility[:, [pair[side] for pair in HAND_PAIRS[:3]]].mean(axis=1) for side in (0, 1)])
    trust = np.clip((seen - HIDDEN) / (SEEN - HIDDEN), 0, 1)
    out = xyz.copy()
    for side, other in ((0, 1), (1, 0)):
        # Keep the guess when the other hand is no better.
        keep = np.where(seen[side] < seen[other], np.maximum(trust[side], 1 - trust[other]), 1.0)[:, None]
        for pair in HAND_PAIRS:
            near = xyz[:, pair[other]]
            mirrored = near - 2 * np.sum((near - middle) * across, axis=1, keepdims=True) * across
            out[:, pair[side]] = keep * xyz[:, pair[side]] + (1 - keep) * mirrored
    return out


# Each joint is the average of these MediaPipe landmarks.
LANDMARKS = {
    Joint.HEAD: (7, 8),  # between the ears
    Joint.NECK: SHOULDERS,
    Joint.PELVIS: HIPS,
    Joint.SHOULDER_L: (11,), Joint.SHOULDER_R: (12,),
    Joint.ELBOW_L: (13,), Joint.ELBOW_R: (14,),
    Joint.WRIST_L: (15,), Joint.WRIST_R: (16,),
    Joint.HAND_L: (17, 19), Joint.HAND_R: (18, 20),  # between pinky and index knuckles
    Joint.HIP_L: (23,), Joint.HIP_R: (24,),
    Joint.KNEE_L: (25,), Joint.KNEE_R: (26,),
    Joint.ANKLE_L: (27,), Joint.ANKLE_R: (28,),
}
# ponytail: L5/S1 is a fixed share of the way from the hip joints to the neck,
# an estimate; swap for a proper pelvis model if the low-back scores look off.
L5S1_UP_THE_TRUNK = 0.2


def _joints(xyz: np.ndarray) -> dict[Joint, np.ndarray]:
    """Every Joint, each an (n, 3) array: MediaPipe has no neck, l5s1 or hand."""
    joints = {joint: xyz[:, list(ids)].mean(axis=1) for joint, ids in LANDMARKS.items()}
    pelvis, neck = joints[Joint.PELVIS], joints[Joint.NECK]
    joints[Joint.L5S1] = pelvis + L5S1_UP_THE_TRUNK * (neck - pelvis)
    return joints


def to_station_axes(frames: list[RawFrame], *, stature_cm: float, as_seen: bool = False) -> list[PoseFrame]:
    """Level the body first: a CCTV camera looks down, so its "up" is not ours.
    Then scale to the worker's real height, put the floor at y = 0 and the origin
    between the ankles, turn x towards the pick, and smooth out the jitter.

    MediaPipe has no l5s1, neck or hand joints. Derive them.

    `as_seen` leaves them facing the way the camera saw them: x to the right of
    the picture and z towards the camera.
    """
    if not frames:
        raise ValueError("No body was found in the clip")
    seconds, xyz, visibility = _to_arrays(frames)
    level = _level(xyz)
    xyz = _to_origin(seconds, _scale(level if as_seen else _face_forward(level), stature_cm))
    xyz = _mirror_hidden_hand(xyz, visibility)
    joints = _joints(_smooth(seconds, xyz))
    return [
        PoseFrame(
            seconds=float(seconds[i]),
            joints={joint: tuple(float(v) for v in at[i]) for joint, at in joints.items()},
            visibility=float(np.clip(visibility[i].mean(), 0, 1)),
        )
        for i in range(len(frames))
    ]
