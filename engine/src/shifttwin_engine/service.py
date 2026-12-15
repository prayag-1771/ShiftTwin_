"""HTTP routes. Run this module alone with:

    uvicorn shifttwin_engine.service:app --port 8101 --reload

A station that nobody can work at gets a 422 and a sentence saying why.
"""

from collections.abc import Iterator
from contextlib import contextmanager

from fastapi import APIRouter, FastAPI, HTTPException

from shifttwin_contracts import (
    Assessment,
    AssessRequest,
    OptimiseRequest,
    OptimiseResult,
    PostureRequest,
    PostureTime,
    ShiftReplay,
)

from .optimise import NoLayout, optimise
from .posture import CannotReach
from .replay import replay
from .risky import NothingVisible, posture_time
from .score import assess

router = APIRouter(prefix="/engine", tags=["engine"])


@contextmanager
def explained() -> Iterator[None]:
    try:
        yield
    except (CannotReach, NoLayout, NothingVisible) as problem:
        raise HTTPException(422, str(problem)) from problem


@router.post("/assess")
def post_assess(request: AssessRequest) -> Assessment:
    with explained():
        return assess(request.task, request.population)


@router.post("/replay")
def post_replay(request: AssessRequest) -> ShiftReplay:
    with explained():
        return replay(request.task, request.population)


@router.post("/optimise")
def post_optimise(request: OptimiseRequest) -> OptimiseResult:
    with explained():
        return optimise(request)


@router.post("/posture")
def post_posture(request: PostureRequest) -> PostureTime:
    with explained():
        return posture_time(request)


app = FastAPI(title="ShiftTwin engine")
app.include_router(router)
