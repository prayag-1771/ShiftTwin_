"""HTTP routes. Run this module alone with:

    uvicorn shifttwin_advisor.service:app --port 8103 --reload
"""

from fastapi import APIRouter, FastAPI

from shifttwin_contracts import Advice, AdviceRequest, LimitsRequest, ParsedLimits

from .explain import explain
from .limits import parse_limits

router = APIRouter(prefix="/advisor", tags=["advisor"])


@router.post("/limits")
def post_limits(request: LimitsRequest) -> ParsedLimits:
    return parse_limits(request.text, request.task)


@router.post("/explain")
def post_explain(request: AdviceRequest) -> Advice:
    return explain(request.task, request.result, request.language)


app = FastAPI(title="ShiftTwin advisor")
app.include_router(router)
