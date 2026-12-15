import tempfile
from dataclasses import replace
from pathlib import Path

import pytest
from fastapi.testclient import TestClient

from shifttwin_contracts import VideoMeasurement
from shifttwin_vision import service
from test_body import standing

client = TestClient(service.app)


def post(name, data=b"not really a video"):
    return client.post(
        "/vision/measure", files={"video": (name, data)}, data={"stature_cm": 170}
    )


def test_answers_with_the_agreed_shape(monkeypatch):
    still = [replace(standing(), seconds=n / 15) for n in range(30)]
    monkeypatch.setattr(service, "read_video", lambda path: still)
    response = post("lift.mp4")
    assert response.status_code == 200
    found = VideoMeasurement.model_validate(response.json())
    assert found.source == "video"
    assert found.lifts_seen == 0 and found.warnings


@pytest.mark.parametrize(("error", "status"), [(ImportError("cv2"), 503), (ValueError("no pose"), 422)])
def test_a_clip_it_cannot_measure_gets_a_sentence(monkeypatch, error, status):
    def fail(path):
        raise error

    monkeypatch.setattr(service, "read_video", fail)
    response = post("lift.mp4")
    assert response.status_code == status
    assert response.json()["detail"].endswith(".")


@pytest.mark.parametrize("name", ["cam3.avi", "cam3.MKV", "cam3.mp4"])
def test_takes_what_cctv_recorders_export(monkeypatch, name):
    monkeypatch.setattr(service, "read_video", lambda path: [])
    assert post(name).status_code == 422  # opened it, found nobody


def test_refuses_other_files():
    assert post("notes.pdf").status_code == 415


def test_the_video_is_deleted(monkeypatch, tmp_path):
    monkeypatch.setattr(tempfile, "tempdir", str(tmp_path))
    seen = []

    def spy(path: Path):
        assert path.exists()
        seen.append(path)
        return []

    monkeypatch.setattr(service, "read_video", spy)
    assert post("lift.mp4").status_code == 422
    assert seen and not seen[0].exists()
