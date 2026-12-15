"""The parts of reading a clip that need no video: cropping and following the worker."""

import pytest
from pytest import approx

from shifttwin_vision.landmarks import _at_most, _inside, _nearest, _widen


def test_the_crop_stays_inside_the_picture():
    assert _widen((0.1, 0.2, 0.2, 0.6), 0.75) == approx((0.0, 0.0, 0.5, 0.9))


def test_a_box_inside_the_crop():
    assert _inside((0.4, 0.4, 0.6, 0.6), (0.2, 0.2, 0.8, 0.8)) == approx((1 / 3, 1 / 3, 2 / 3, 2 / 3))


def test_follows_the_same_worker_when_someone_bigger_walks_past():
    worker = (0.40, 0.30, 0.50, 0.80)
    passer_by = (0.05, 0.00, 0.35, 1.00)  # closer to the camera, so bigger
    assert _nearest([passer_by, (0.41, 0.31, 0.51, 0.81)], worker) == 1


def test_tiles_cover_the_picture_and_include_the_whole_of_it():
    from shifttwin_vision.landmarks import _tiles

    tiles = _tiles()
    assert tiles[0] == (0.0, 0.0, 1.0, 1.0)  # a worker close to the camera spans tiles
    assert len(tiles) == 1 + 3 * 2
    assert all(0 <= left < right <= 1 and 0 <= top < bottom <= 1 for left, top, right, bottom in tiles)


@pytest.mark.parametrize("recorded, used", [(60, 15), (30, 15), (25, 15), (12, 12), (8, 8)])
def test_reads_at_most_15_frames_a_second(recorded, used):
    wanted = _at_most(15)
    kept = sum(wanted(int(n * 1000 / recorded)) for n in range(recorded * 10))
    assert kept == approx(used * 10, abs=2)


def test_a_gap_in_the_recording_is_not_followed_by_a_rush_of_frames():
    wanted = _at_most(10)
    assert wanted(0)
    assert [wanted(ms) for ms in (5000, 5033, 5066, 5100)] == [True, False, False, True]
