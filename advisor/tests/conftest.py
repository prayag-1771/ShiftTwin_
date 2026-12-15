import pytest

from shifttwin_contracts import LiftTask, OptimiseResult, sample


@pytest.fixture(autouse=True)
def no_model(monkeypatch):
    """Tests never call a real model. The rules must be good enough alone."""
    for name in ("MODEL_URL", "MODEL_NAME", "MODEL_KEY"):
        monkeypatch.delenv(name, raising=False)


@pytest.fixture
def task():
    return sample(LiftTask, "lift_task")


@pytest.fixture
def result():
    return sample(OptimiseResult, "optimise_result")
