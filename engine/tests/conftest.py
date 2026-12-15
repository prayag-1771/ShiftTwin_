import pytest


@pytest.fixture
def task():
    from shifttwin_contracts import LiftTask, sample

    return sample(LiftTask, "lift_task")


@pytest.fixture
def population():
    import json

    from shifttwin_contracts import Worker
    from shifttwin_contracts.samples import EXAMPLES

    rows = json.loads((EXAMPLES / "population.json").read_text("utf-8"))
    return [Worker.model_validate(row) for row in rows]
