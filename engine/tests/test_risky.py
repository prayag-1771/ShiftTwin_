import pytest
from fastapi.testclient import TestClient

from shifttwin_contracts import PostureRequest, PostureTime, VideoMeasurement, sample
from shifttwin_engine.risky import posture_time
from shifttwin_engine.service import app


def held(frame, seconds=3.0, fps=30, visibility=None):
    """The same posture held still, as a clip."""
    return [
        frame.model_copy(update={"seconds": i / fps, "visibility": visibility or frame.visibility})
        for i in range(int(seconds * fps))
    ]


@pytest.fixture
def clip():
    return sample(VideoMeasurement, "video_measurement").frames


@pytest.fixture
def bent():
    return sample(PostureTime, "posture_time").worst


def total(found):
    return found.low_seconds + found.medium_seconds + found.high_seconds


def test_standing_still_is_all_low_risk(clip):
    found = posture_time(PostureRequest(frames=held(clip[0])))
    assert found.low_seconds == pytest.approx(3.0, abs=0.05)
    assert found.medium_seconds == found.high_seconds == found.bent_seconds == 0


def test_bent_right_over_is_not_low_risk(bent):
    found = posture_time(PostureRequest(frames=held(bent)))
    assert found.low_seconds == 0
    assert found.bent_seconds == pytest.approx(3.0, abs=0.05)


def test_the_seconds_add_up_to_the_time_we_could_see(clip):
    found = posture_time(PostureRequest(frames=clip))
    assert total(found) == pytest.approx(clip[-1].seconds, abs=0.25)
    assert found.medium_seconds > 0  # the pick is a deep bend

    # Hide the middle second: it is left out, not counted as low risk.
    hidden = [f.model_copy(update={"visibility": 0.2}) if 1 <= f.seconds < 2 else f for f in clip]
    assert total(posture_time(PostureRequest(frames=hidden))) == pytest.approx(total(found) - 1, abs=0.3)


def test_one_shaky_frame_does_not_count(clip, bent):
    frames = held(clip[0])
    frames[45] = bent.model_copy(update={"seconds": frames[45].seconds})
    assert posture_time(PostureRequest(frames=frames)).medium_seconds == 0


def test_nothing_clear_answers_422_in_words(clip):
    body = PostureRequest(frames=held(clip[0], visibility=0.2)).model_dump(mode="json")
    response = TestClient(app).post("/engine/posture", json=body)
    assert response.status_code == 422
    assert "clearly enough" in response.json()["detail"]


def test_the_route_answers_with_the_agreed_shape(clip):
    response = TestClient(app).post("/engine/posture", json=PostureRequest(frames=clip).model_dump(mode="json"))
    assert response.status_code == 200, response.text
    PostureTime.model_validate(response.json())
