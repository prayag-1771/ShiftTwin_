import math

import pytest

from shifttwin_contracts import Joint
from shifttwin_vision.body import to_station_axes
from shifttwin_vision.landmarks import RawFrame

# MediaPipe world landmarks: y points DOWN and the origin is between the hips.
NOSE, L_EYE, R_EYE, L_EAR, R_EAR = 0, 2, 5, 7, 8
PAIRS = {
    (11, 12): (0.18, -0.48),
    (13, 14): (0.20, -0.20),
    (15, 16): (0.20, 0.05),
    (17, 18): (0.20, 0.13),
    (19, 20): (0.20, 0.14),
    (21, 22): (0.18, 0.10),
    (23, 24): (0.10, 0.0),
    (25, 26): (0.10, 0.40),
    (27, 28): (0.10, 0.80),
    (29, 30): (0.10, 0.86),
    (31, 32): (0.10, 0.87),
}


def standing(scale=1.0, yaw=0.0, looking_down=0.0):
    points = [(0.0, -0.68, -0.08, 0.95)] * 33
    for (left, right), (half_width, y) in PAIRS.items():
        depth = -0.12 if left == 31 else 0.0  # toes point at the camera
        points[left] = (half_width, y, depth, 0.95)
        points[right] = (-half_width, y, depth, 0.95)
    cos, sin = math.cos(yaw), math.sin(yaw)
    points = [(x * cos + z * sin, y, z * cos - x * sin, v) for x, y, z, v in points]
    cos, sin = math.cos(looking_down), math.sin(looking_down)
    points = [(x, y * cos - z * sin, y * sin + z * cos, v) for x, y, z, v in points]
    return RawFrame(seconds=0, landmarks=[(scale * x, scale * y, scale * z, v) for x, y, z, v in points])


@pytest.mark.parametrize("scale", [0.8, 1.0, 1.3])
def test_body_is_scaled_to_the_real_height(scale):
    frame = to_station_axes([standing(scale)] * 10, stature_cm=170)[5]
    shoulder = (frame.joints[Joint.SHOULDER_L][1] + frame.joints[Joint.SHOULDER_R][1]) / 2
    assert shoulder == pytest.approx(0.818 * 1.70, abs=0.10)


def test_origin_is_on_the_floor_between_the_ankles():
    joints = to_station_axes([standing()] * 10, stature_cm=170)[5].joints
    assert (joints[Joint.ANKLE_L][0] + joints[Joint.ANKLE_R][0]) / 2 == pytest.approx(0, abs=0.02)
    assert 0 < joints[Joint.ANKLE_L][1] < 0.15
    assert joints[Joint.HEAD][1] > joints[Joint.PELVIS][1] > joints[Joint.KNEE_L][1]


def test_the_feet_stay_on_the_floor_when_the_knees_bend():
    """MediaPipe keeps the hips still, so a squat looks like the feet coming up."""
    squat = standing()
    for i in range(25, 33):
        x, y, z, v = squat.landmarks[i]
        squat.landmarks[i] = (x, y - 0.3, z, v)
    frames = [RawFrame(i / 15, (squat if i >= 15 else standing()).landmarks) for i in range(30)]
    found = to_station_axes(frames, stature_cm=170)
    up, down = found[5].joints, found[25].joints
    assert down[Joint.ANKLE_L][1] == pytest.approx(up[Joint.ANKLE_L][1], abs=0.02)
    assert up[Joint.HAND_L][1] - down[Joint.HAND_L][1] > 0.2


def test_camera_angle_does_not_change_the_body():
    front = to_station_axes([standing()] * 10, stature_cm=170)[5].joints
    side = to_station_axes([standing(yaw=1.2)] * 10, stature_cm=170)[5].joints
    for joint in (Joint.SHOULDER_L, Joint.KNEE_R, Joint.HAND_L):
        assert side[joint] == pytest.approx(front[joint], abs=0.03)


def test_a_high_camera_does_not_tilt_the_body():
    """CCTV looks down at people. They are still standing up straight."""
    level = to_station_axes([standing()] * 10, stature_cm=170)[5].joints
    high = to_station_axes([standing(looking_down=0.5)] * 10, stature_cm=170)[5].joints
    for joint in (Joint.SHOULDER_L, Joint.KNEE_R, Joint.HAND_L):
        assert high[joint] == pytest.approx(level[joint], abs=0.05)


def test_every_joint_is_filled_in():
    assert set(to_station_axes([standing()] * 10, stature_cm=170)[0].joints) == set(Joint)


def with_left_hand(frame, dy, visibility):
    """Moves the left hand down by dy metres and sets how well it can be seen."""
    points = list(frame.landmarks)
    for i in (15, 17, 19, 21):
        x, y, z, _ = points[i]
        points[i] = (x, y + dy, z, visibility)
    return RawFrame(seconds=frame.seconds, landmarks=points)


def hands_after(dy, visibility):
    frames = [with_left_hand(standing(), dy, visibility)] * 10
    joints = to_station_axes(frames, stature_cm=170)[5].joints
    return joints[Joint.HAND_L], joints[Joint.HAND_R]


def test_a_hidden_hand_copies_the_one_we_can_see():
    """A side view hides the far hand, and MediaPipe guesses it 30 cm too high."""
    left, right = hands_after(dy=-0.30, visibility=0.05)
    assert left[1] == pytest.approx(right[1], abs=0.01)
    assert left[0] == pytest.approx(right[0], abs=0.01)
    assert left[2] == pytest.approx(-right[2], abs=0.01)  # on its own side of the body


def test_two_hands_we_can_see_are_left_alone():
    left, right = hands_after(dy=-0.30, visibility=0.95)
    assert left[1] - right[1] > 0.25
