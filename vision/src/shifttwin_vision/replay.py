"""Everyone's movement in one room, so the website can replay the clip in 3D.

The five station numbers look at one person from their own feet. This puts people
back where the camera saw them: the right way round, and the right way apart."""

import math

import numpy as np

from shifttwin_contracts import Carry, Joint, Movement

from .body import _to_arrays, _upright, camera_tilt_deg, to_station_axes
from .landmarks import Track, _at_most
from .lifts import find_lifts

PER_SECOND = 10  # enough for smooth movement once the website fills in between
LENS = 0.785  # focal length over picture width: a 65 degree lens, common for CCTV
EYES, ANKLES = 0.94, 0.05  # heights as a share of stature: the top of a box, and the feet point
LEAST_DOWN = 0.12  # looking flatter than this, the floor says little about distance
STEADY_SECONDS = 0.5  # feet stay put through a lift, so calm their position


def _ray(u, v, shape: float, tilt: float):
    """Where a point in the picture leads: (right, down, ahead) of a level camera."""
    x, y = (np.asarray(u) - 0.5) / LENS, (np.asarray(v) - 0.5) / (LENS * shape)
    return x, math.sin(tilt) + y * math.cos(tilt), math.cos(tilt) - y * math.sin(tilt)


def _camera_height(track: Track, stature: float, tilt: float) -> float:
    """How high the camera must be for this person to look as tall as they do."""
    up = _upright(_to_arrays(track.frames)[1])
    feet = float(np.median([f.feet[1] for f, ok in zip(track.frames, up) if ok]))
    top = float(np.median([box[1] for (_, box), ok in zip(track.boxes, up) if ok]))
    (_, low, near), (_, high, far) = (_ray(0.5, v, track.shape, tilt) for v in (feet, top))
    gap = low / near - high / far  # how much steeper we look at the feet than at the eyes
    if gap <= 0.05:
        raise ValueError("The body is too small in the picture to place it in the room")
    return float((EYES - ANKLES) * stature / gap * low / near)


def _places(track: Track, stature: float, tilt: float, height: float) -> np.ndarray:
    """(n, 2) where the feet are on the floor: metres right of the camera, and ahead of it."""
    t = np.array([f.seconds for f in track.frames])
    x, down, ahead = _ray(*np.array([f.feet for f in track.frames]).T, track.shape, tilt)
    scale = height / np.maximum(down, LEAST_DOWN)
    spots = np.stack([x * scale, ahead * scale], axis=1)
    near = np.abs(t[:, None] - t[None, :]) <= STEADY_SECONDS / 2
    calm = np.array([np.median(spots[row], axis=0) for row in near])
    return (near / near.sum(axis=1, keepdims=True)) @ calm


def movements(tracks: list[Track], labels: list[str], *, stature_cm: float) -> list[Movement]:
    """One Movement for each track, in the same room, with the group in the middle."""
    if any(f.feet is None for track in tracks for f in track.frames):
        return []
    stature = stature_cm / 100
    tilt = math.radians(float(np.mean([camera_tilt_deg(track.frames) for track in tracks])))
    height = float(np.median([_camera_height(track, stature, tilt) for track in tracks]))
    places = [_places(track, stature, tilt, height) for track in tracks]
    middle = np.mean([p.mean(axis=0) for p in places], axis=0)

    found = []
    for track, spots, label in zip(tracks, places, labels):
        frames = to_station_axes(track.frames, stature_cm=stature_cm)
        seen = to_station_axes(track.frames, stature_cm=stature_cm, as_seen=True)
        # Someone off to one side is seen at an angle, so turn them to match the room.
        right, ahead = np.median(spots, axis=0)
        angle = math.atan2(right, ahead)
        cos, sin = math.cos(angle), math.sin(angle)
        turn = np.array([[cos, 0, -sin], [0, 1, 0], [sin, 0, cos]])
        wanted = _at_most(PER_SECOND)
        kept = [i for i, f in enumerate(seen) if wanted(round(f.seconds * 1000))]
        points = []
        for i in kept:
            at = np.array([seen[i].joints[joint] for joint in Joint]) @ turn.T
            at += [spots[i][0] - middle[0], 0, middle[1] - spots[i][1]]
            points.append([round(float(v) * 100) for v in at.ravel()])
        found.append(Movement(
            label=label,
            stature_cm=stature_cm,
            seconds=[round(seen[i].seconds, 2) for i in kept],
            points=points,
            carries=[
                Carry(pick=round(frames[lift.pick].seconds, 2), place=round(frames[lift.place].seconds, 2))
                for lift in find_lifts(frames)
            ],
        ))
    return found
