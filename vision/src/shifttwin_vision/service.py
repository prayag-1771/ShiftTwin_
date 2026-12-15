"""HTTP routes. Run this module alone with:

    uvicorn shifttwin_vision.service:app --port 8102 --reload
"""

import tempfile
from collections.abc import Iterator
from contextlib import contextmanager
from pathlib import Path
from typing import Annotated

from fastapi import APIRouter, FastAPI, File, Form, HTTPException, UploadFile

from shifttwin_contracts import PeopleMeasurement, PersonBox, PersonSeen, VideoMeasurement

from .body import to_station_axes
from .landmarks import RawFrame, Track, _at_most, read_people, read_video
from .measure import measure, with_camera_checks
from .replay import movements

MAX_BYTES = 30 * 1024 * 1024  # Cloud Run refuses anything over 32 MB
# CCTV recorders often export AVI or MKV
ALLOWED = {".mp4", ".mov", ".webm", ".avi", ".mkv"}
BOXES_PER_SECOND = 2

router = APIRouter(prefix="/vision", tags=["vision"])


@contextmanager
def _clip(video: UploadFile) -> Iterator[Path]:
    """The upload as a file that exists only inside this block. We keep joint
    positions, never the footage."""
    suffix = Path(video.filename or "").suffix.lower()
    if suffix not in ALLOWED:
        raise HTTPException(415, "Upload an MP4, AVI, MKV, MOV or WebM clip.")
    data = video.file.read(MAX_BYTES + 1)
    if len(data) > MAX_BYTES:
        raise HTTPException(413, "That clip is over 30 MB. Trim it to 30 seconds.")
    with tempfile.TemporaryDirectory() as folder:
        path = Path(folder) / f"clip{suffix}"
        path.write_bytes(data)
        try:
            yield path
        except ImportError:  # installed without vision[video]
            raise HTTPException(503, "Measuring clips isn't set up on this server. Please type the numbers in.")
        except ValueError:  # body.py could not make sense of the pose
            raise HTTPException(422, "We could not follow the worker in that clip. Try one that shows the whole body.")


def _measured(raw: list[RawFrame], stature_cm: float) -> VideoMeasurement:
    """One person's frames to the five station numbers. Raises ValueError if the
    pose makes no sense."""
    fps = (len(raw) - 1) / (raw[-1].seconds - raw[0].seconds)
    return with_camera_checks(measure(to_station_axes(raw, stature_cm=stature_cm), fps=fps), raw)


def _boxes(track: Track) -> list[PersonBox]:
    """Where they are, two a second. Landmarks can reach past the picture, so clamp."""
    wanted = _at_most(BOXES_PER_SECOND)
    clamp = lambda v: min(1.0, max(0.0, v))  # noqa: E731
    return [
        PersonBox(seconds=t, left=clamp(b[0]), top=clamp(b[1]), right=clamp(b[2]), bottom=clamp(b[3]))
        for t, b in track.boxes
        if wanted(round(t * 1000))
    ]


def _people(n: int) -> str:
    return "1 person" if n == 1 else f"{n} people"


@router.post("/measure")
def post_measure(
    video: Annotated[UploadFile, File()],
    stature_cm: Annotated[float, Form(ge=120, le=220)],
) -> VideoMeasurement:
    with _clip(video) as path:
        raw = read_video(path)
        if len(raw) < 2:
            raise HTTPException(422, "We could not see a person in that clip.")
        return _measured(raw, stature_cm)


@router.post("/people")
def post_people(
    video: Annotated[UploadFile, File()],
    stature_cm: Annotated[float, Form(ge=120, le=220)],
) -> PeopleMeasurement:
    """Up to 3 people, each measured as /vision/measure would, with the typed
    height for everyone. Labelled left to right: never a name, never a ranking."""
    with _clip(video) as path:
        tracks, passed = read_people(path)
    people, kept, unclear = [], [], 0
    for track in tracks:
        try:
            measurement = _measured(track.frames, stature_cm)
        except ValueError:
            unclear += 1
            continue
        kept.append(track)
        people.append(PersonSeen(
            label=f"Worker {len(people) + 1}", stature_cm=stature_cm,
            boxes=_boxes(track), measurement=measurement,
        ))
    if not people:
        raise HTTPException(422, "We could not see a person in that clip for long enough to measure them.")
    try:
        for person, movement in zip(people, movements(kept, [p.label for p in people], stature_cm=stature_cm)):
            person.movement = movement
    except ValueError:
        pass  # the numbers are still good without a replay
    warnings = []
    if passed:
        warnings.append(f"{_people(passed)} walked past and {'was' if passed == 1 else 'were'} left out.")
    if unclear:
        warnings.append(f"We could not follow {_people(unclear)} well enough to measure them.")
    return PeopleMeasurement(people=people, warnings=warnings)


app = FastAPI(title="ShiftTwin vision")
app.include_router(router)
