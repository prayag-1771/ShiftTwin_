from fastapi.testclient import TestClient

from shifttwin_advisor.service import app
from shifttwin_contracts import Advice, ParsedLimits

client = TestClient(app)


def test_every_route_answers_with_the_agreed_shape(task, result):
    task_json = task.model_dump(mode="json")
    response = client.post(
        "/advisor/limits", json={"text": "We can't move the conveyor", "task": task_json}
    )
    ParsedLimits.model_validate(response.json())
    response = client.post(
        "/advisor/explain",
        json={"task": task_json, "result": result.model_dump(mode="json"), "language": "en"},
    )
    Advice.model_validate(response.json())
