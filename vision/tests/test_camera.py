"""Warnings that only the raw clip can give: how the camera sees the worker."""

from dataclasses import replace

import pytest

from shifttwin_vision.body import camera_tilt_deg
from shifttwin_vision.landmarks import _near_edge
from shifttwin_vision.measure import measure, with_camera_checks
from test_body import standing


def test_tilt_is_how_far_the_camera_looks_down():
    assert camera_tilt_deg([standing()] * 10) == pytest.approx(0, abs=1)
    assert camera_tilt_deg([standing(looking_down=0.8)] * 10) == pytest.approx(45.8, abs=1)


def test_a_box_touching_the_border_is_near_the_edge():
    assert _near_edge((0.02, 0.3, 0.2, 0.9))
    assert not _near_edge((0.3, 0.2, 0.5, 0.8))


def test_steep_cameras_and_edges_warn(frames):
    found = measure(frames, fps=30)
    raw = [replace(standing(looking_down=0.8), near_edge=True)] * 10
    checked = with_camera_checks(found, raw)
    assert len(checked.warnings) == len(found.warnings) + 2
    assert checked.turn_deg.confidence == pytest.approx(found.turn_deg.confidence / 2, abs=0.01)


def test_a_level_camera_in_the_middle_adds_nothing(frames):
    found = measure(frames, fps=30)
    assert with_camera_checks(found, [standing()] * 10) == found


def test_a_dark_clip_warns(frames):
    found = measure(frames, fps=30)
    dark = [replace(standing(), dark=True)] * 10
    assert len(with_camera_checks(found, dark).warnings) == len(found.warnings) + 1


def test_only_dark_pictures_are_brightened():
    np = pytest.importorskip("numpy")
    pytest.importorskip("cv2")  # vision[video]; CI installs without it
    from shifttwin_vision.landmarks import _brighten

    daylight = np.full((90, 160, 3), 120, np.uint8)
    assert _brighten(daylight) is daylight  # normal clips give the same numbers as before
    night = np.random.default_rng(0).integers(5, 40, (90, 160, 3)).astype(np.uint8)
    assert _brighten(night).mean() > 3 * night.mean()
