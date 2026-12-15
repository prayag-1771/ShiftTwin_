import json

import pytest
from pydantic import ValidationError

import shifttwin_contracts as c
from shifttwin_contracts.export import SCHEMA, build
from shifttwin_contracts.samples import EXAMPLES

SHAPES = {
    "lift_task": c.LiftTask,
    "assessment": c.Assessment,
    "optimise_result": c.OptimiseResult,
    "shift_replay": c.ShiftReplay,
    "video_measurement": c.VideoMeasurement,
    "people_measurement": c.PeopleMeasurement,
    "posture_time": c.PostureTime,
    "parsed_limits": c.ParsedLimits,
    "advice": c.Advice,
}


@pytest.mark.parametrize("name", SHAPES)
def test_example_matches_its_model(name):
    c.sample(SHAPES[name], name)


def test_station_examples_match():
    for row in json.loads((EXAMPLES / "stations.json").read_text("utf-8")):
        c.Station.model_validate(row)


def test_every_keyframe_has_every_joint():
    for worker in c.sample(c.Assessment, "assessment").workers:
        for frame in worker.keyframes:
            assert set(frame.joints) == set(c.Joint)


def test_schema_file_is_up_to_date():
    # Fix a failure with: python -m shifttwin_contracts.export
    assert SCHEMA.read_text("utf-8") == build()


@pytest.mark.parametrize("bad", [float("nan"), float("inf"), -1.0])
def test_a_broken_solver_cannot_look_like_a_result(bad):
    with pytest.raises(ValidationError):
        c.ShiftLoad(moment_nm=bad, lifts=1, damage=0.1, risk=0.5)
