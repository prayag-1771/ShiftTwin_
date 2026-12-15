"""CCTV clip in, raw MediaPipe landmarks out. The only file that sees footage."""

import os
import urllib.request
from concurrent.futures import ThreadPoolExecutor
from dataclasses import dataclass
from pathlib import Path
from statistics import median


@dataclass(frozen=True)
class RawFrame:
    seconds: float
    # 33 MediaPipe world landmarks: (x, y, z, visibility), metres, hip-centred
    landmarks: list[tuple[float, float, float, float]]
    # The worker touches the picture's border, where wide lenses bend it
    near_edge: bool = False
    # The picture was too dark to use as it was, so we brightened it
    dark: bool = False
    # Midway between the ankles, as fractions of the whole picture
    feet: tuple[float, float] | None = None


# The model is not in git (.gitignore has *.task). It downloads once, on first use.
MODEL_URL = (
    "https://storage.googleapis.com/mediapipe-models/pose_landmarker/"
    "pose_landmarker_full/float16/latest/pose_landmarker_full.task"
)
MODEL_PATH = Path(
    os.environ.get("SHIFTTWIN_POSE_MODEL", Path.home() / ".cache" / "shifttwin" / "pose_landmarker_full.task")
)
FIND_SECONDS = 15  # how long to look for the worker before giving up
FIND_PER_SECOND = 2  # looking is slow: it searches the whole picture and every tile
FOLLOW_PER_SECOND = 15  # on our test clips, 30 a second gave the same heights in twice the time
MARGIN = 0.75  # the crop reaches this many body heights beyond the worker on each side
EDGE = 0.05  # this close to the picture's border counts as near the edge
DARK = 60  # average brightness (0 to 255) below which a picture counts as dark
PEOPLE = 3  # the most people we follow in one clip
PASSING_SECONDS = 3  # anyone seen for less than this is walking past
POOL_SECONDS = 3  # with several people, keep looking this long after the first sighting
SAME_PERSON = 0.5  # boxes overlapping this much (shared area / total area) are one person
INSIDE = 0.6  # or with this much of the smaller box inside the bigger one: bending changes the box
LOST_SECONDS = 0.5  # a longer gap between sightings doesn't count as time seen

Box = tuple[float, float, float, float]  # left, top, right, bottom as fractions of the picture


@dataclass(frozen=True)
class Track:
    """One person followed through the clip."""

    frames: list[RawFrame]
    boxes: list[tuple[float, Box]]  # (seconds, where they are in the whole picture), each frame
    shape: float = 16 / 9  # the picture's width over its height


def _box(points) -> Box:
    xs, ys = [p.x for p in points], [p.y for p in points]
    return min(xs), min(ys), max(xs), max(ys)


def _widen(box: Box, margin: float) -> Box:
    """The station: the worker's box grown by margin x their height, kept in the picture."""
    left, top, right, bottom = box
    pad = margin * (bottom - top)
    return max(0.0, left - pad), max(0.0, top - pad), min(1.0, right + pad), min(1.0, bottom + pad)


def _inside(box: Box, crop: Box) -> Box:
    """A box in whole-picture fractions, as fractions of the crop instead."""
    left, top, right, bottom = crop
    w, h = right - left, bottom - top
    return (box[0] - left) / w, (box[1] - top) / h, (box[2] - left) / w, (box[3] - top) / h


def _outside(box: Box, crop: Box) -> Box:
    """A box in crop fractions, as whole-picture fractions again."""
    left, top, right, bottom = crop
    w, h = right - left, bottom - top
    return left + box[0] * w, top + box[1] * h, left + box[2] * w, top + box[3] * h


def _tiles(cols: int = 3, rows: int = 2) -> list[Box]:
    """The whole picture, then a grid of tiles that overlap by half a tile, so
    a small worker fills enough of one for MediaPipe to see them."""
    w, h = 1 / cols, 1 / rows
    return [(0.0, 0.0, 1.0, 1.0)] + [
        (max(0.0, (c - 0.25) * w), max(0.0, (r - 0.25) * h), min(1.0, (c + 1.25) * w), min(1.0, (r + 1.25) * h))
        for c in range(cols) for r in range(rows)
    ]


def _is_dark(bgr) -> bool:
    import cv2

    return cv2.cvtColor(bgr, cv2.COLOR_BGR2GRAY).mean() < DARK


def _brighten(bgr):
    """Dark CCTV: smooth the grain first, then stretch the contrast. Brightening
    alone made the grain louder, and MediaPipe then found fewer people, not more.
    Pictures that aren't dark are left exactly as they are."""
    import cv2
    import numpy as np

    if not _is_dark(bgr):
        return bgr
    calm = cv2.GaussianBlur(bgr, (5, 5), 0)
    low, high = np.percentile(calm, (1, 99.5))
    return np.clip((calm.astype(np.float32) - low) * (200 / max(high - low, 1)), 0, 255).astype(np.uint8)


def _near_edge(box: Box) -> bool:
    return min(box[0], box[1], 1 - box[2], 1 - box[3]) < EDGE


def _area(box: Box) -> float:
    return max(0.0, box[2] - box[0]) * max(0.0, box[3] - box[1])


def _overlap(a: Box, b: Box) -> float:
    """Shared area over total area: 1 for the same box, 0 for boxes apart."""
    shared = _area((max(a[0], b[0]), max(a[1], b[1]), min(a[2], b[2]), min(a[3], b[3])))
    total = _area(a) + _area(b) - shared
    return shared / total if total else 0.0


def _same_box(a: Box, b: Box) -> bool:
    """One person seen twice: by the whole picture and a tile, or standing and then bent over."""
    shared = _area((max(a[0], b[0]), max(a[1], b[1]), min(a[2], b[2]), min(a[3], b[3])))
    smaller = min(_area(a), _area(b))
    return _overlap(a, b) >= SAME_PERSON or (smaller > 0 and shared / smaller >= INSIDE)


def _distinct(boxes: list[Box], most: int) -> list[Box]:
    """The biggest boxes, one per person."""
    kept: list[Box] = []
    for box in sorted(boxes, key=_area, reverse=True):
        if len(kept) < most and not any(_same_box(box, other) for other in kept):
            kept.append(box)
    return kept


def _seen_seconds(track: Track) -> float:
    times = [frame.seconds for frame in track.frames]
    return sum(min(b - a, LOST_SECONDS) for a, b in zip(times, times[1:]))


def _same_person(a: Track, b: Track) -> bool:
    """Two crops followed one person when their boxes overlap for most of the clip."""
    theirs = dict(b.boxes)
    shared = [(box, theirs[t]) for t, box in a.boxes if t in theirs]
    return bool(shared) and sum(_overlap(x, y) >= SAME_PERSON for x, y in shared) > len(shared) / 2


def _keep(tracks: list[Track]) -> tuple[list[Track], int]:
    """Drop passers-by and doubles, then sort left to right. Also says how many passed by."""
    staying = [t for t in tracks if _seen_seconds(t) >= PASSING_SECONDS]
    staying.sort(key=lambda t: median(_area(box) for _, box in t.boxes), reverse=True)
    kept: list[Track] = []
    for track in staying:  # biggest first, so the bigger of two doubles stays
        if not any(_same_person(track, other) for other in kept):
            kept.append(track)
    kept.sort(key=lambda t: median((box[0] + box[2]) / 2 for _, box in t.boxes))
    return kept, len(tracks) - len(staying)


def _nearest(boxes: list[Box], previous: Box) -> int:
    """The box whose centre is closest to the last one: the same worker."""
    px, py = (previous[0] + previous[2]) / 2, (previous[1] + previous[3]) / 2
    return min(range(len(boxes)), key=lambda i: ((boxes[i][0] + boxes[i][2]) / 2 - px) ** 2
               + ((boxes[i][1] + boxes[i][3]) / 2 - py) ** 2)


def _model() -> str:
    if not MODEL_PATH.exists():
        MODEL_PATH.parent.mkdir(parents=True, exist_ok=True)
        part = MODEL_PATH.with_suffix(".part")
        urllib.request.urlretrieve(MODEL_URL, part)
        part.replace(MODEL_PATH)  # never leave half a model behind
    return str(MODEL_PATH)


def _at_most(per_second: float):
    """A test for each frame's time that passes about this many a second, evenly."""
    step, due = 1000 / per_second, 0.0

    def wanted(ms: int) -> bool:
        nonlocal due
        if ms + 2 < due:  # times are whole milliseconds, so allow for rounding
            return False
        due = due + step if ms < due + step else ms + step  # start again after a gap
        return True

    return wanted


def _frames(cv2, path: Path, max_seconds: float, per_second: float):
    """(milliseconds, BGR picture) for the frames we use, by the frame's own time."""
    wanted = _at_most(per_second)
    video = cv2.VideoCapture(str(path))
    step = 1000 / (video.get(cv2.CAP_PROP_FPS) or 30)
    last = -1
    try:
        while True:
            if not video.grab():
                break
            ms = int(video.get(cv2.CAP_PROP_POS_MSEC))
            if ms <= last:
                # ponytail: some recorders write no times; guess from the frame rate.
                ms = int(last + step)
            if ms > max_seconds * 1000:
                break
            last = ms
            if not wanted(ms):
                continue
            ok, picture = video.retrieve()
            if ok:
                yield ms, picture
    finally:
        video.release()


def read_video(path: Path, *, max_seconds: float = 40) -> list[RawFrame]:
    """Follow the one worker doing the lifting, even if others walk past."""
    tracks = _follow(path, max_seconds, people=1)
    return tracks[0].frames if tracks else []


def read_people(path: Path, *, max_seconds: float = 40) -> tuple[list[Track], int]:
    """Follow up to 3 people, left to right. Also says how many walked past and were left out."""
    return _keep(_follow(path, max_seconds, people=PEOPLE))


def _follow(path: Path, max_seconds: float, people: int) -> list[Track]:
    """Find up to `people` people, then follow each in their own crop, reading the clip once.

    Import mediapipe and cv2 inside this function, so the rest of the module
    works on a machine that does not have them installed."""
    import cv2
    import mediapipe as mp
    import numpy as np
    from mediapipe.tasks.python import vision
    from mediapipe.tasks.python.core.base_options import BaseOptions

    def landmarker(poses: int, mode=vision.RunningMode.VIDEO):
        return vision.PoseLandmarker.create_from_options(vision.PoseLandmarkerOptions(
            base_options=BaseOptions(model_asset_path=_model()),
            running_mode=mode,
            num_poses=poses,
        ))

    def image(bgr):
        return mp.Image(image_format=mp.ImageFormat.SRGB,
                        data=np.ascontiguousarray(cv2.cvtColor(bgr, cv2.COLOR_BGR2RGB)))

    def cut(picture, box: Box):
        h, w = picture.shape[:2]
        return picture[int(box[1] * h):int(box[3] * h), int(box[0] * w):int(box[2] * w)]

    # 1. Find the people. MediaPipe shrinks the picture to about 256 pixels, so
    # on a wide CCTV view people vanish: look in overlapping tiles as well.
    # ponytail: only people in view at the first look are followed, biggest
    # first; someone who arrives later is missed.
    # One look rarely sees every small person, so with several people we pool
    # the looks for POOL_SECONDS after the first sighting.
    pool: list[Box] = []
    first = None
    with landmarker(3, vision.RunningMode.IMAGE) as find:
        for ms, picture in _frames(cv2, path, min(max_seconds, FIND_SECONDS), FIND_PER_SECOND):
            picture = _brighten(picture)
            pool += [_outside(_box(pose), tile)
                     for tile in _tiles() for pose in find.detect(image(cut(picture, tile))).pose_landmarks]
            if pool and first is None:
                first = len(pool), ms
            if pool and (people == 1 or ms - first[1] >= POOL_SECONDS * 1000):
                break
    # The biggest person at the first sighting always comes first: it is who
    # read_video follows, so one person gets the same numbers from both routes.
    found = _distinct(pool[:first[0]], 1) if pool else []
    found += [box for box in _distinct(pool, people)
              if not any(_same_box(box, other) for other in found)][:people - 1]
    if not found:
        return []

    # 2. Crop to the station around each person, then follow them through the
    # clip. A crop never moves, so MediaPipe's tracking stays valid, and world
    # landmarks are in metres whatever the crop. Each person has their own
    # landmarker, because each one remembers where its person was.
    crops = [_widen(box, MARGIN) for box in found]
    previous = [_inside(box, crop) for box, crop in zip(found, crops)]
    seen: list[tuple[list[RawFrame], list[tuple[float, Box]]]] = [([], []) for _ in found]
    followers = [landmarker(2) for _ in found]
    workers = ThreadPoolExecutor(len(found))
    shape = 16 / 9
    try:
        for ms, picture in _frames(cv2, path, max_seconds, FOLLOW_PER_SECOND):
            dark = _is_dark(picture)  # decided on the whole picture: a shadowy crop isn't a dark clip
            picture = _brighten(picture)
            shape = picture.shape[1] / picture.shape[0]
            # MediaPipe lets go of Python while it works, so people are followed side by side.
            jobs = [workers.submit(follow.detect_for_video, image(cut(picture, crop)), ms)
                    for follow, crop in zip(followers, crops)]
            for k, (job, crop) in enumerate(zip(jobs, crops)):
                result = job.result()
                if not result.pose_landmarks:
                    continue  # body.py works from each frame's time, so a gap is fine
                boxes = [_box(pose) for pose in result.pose_landmarks]
                i = _nearest(boxes, previous[k])
                previous[k] = boxes[i]
                where = _outside(previous[k], crop)
                left, right = (result.pose_landmarks[i][n] for n in (27, 28))
                ankles = ((left.x + right.x) / 2, (left.y + right.y) / 2)
                seen[k][0].append(RawFrame(
                    seconds=ms / 1000,
                    landmarks=[(p.x, p.y, p.z, p.visibility or 0.0) for p in result.pose_world_landmarks[i]],
                    near_edge=_near_edge(where),
                    dark=dark,
                    feet=_outside((*ankles, *ankles), crop)[:2],
                ))
                seen[k][1].append((ms / 1000, where))
    finally:
        workers.shutdown()
        for follow in followers:
            follow.close()
    return [Track(frames, boxes, shape) for frames, boxes in seen if frames]
