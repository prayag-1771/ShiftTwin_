"""The shapes that cross a module boundary. Nothing else belongs here.

Units: centimetres for the workstation, metres for body joints, kilograms,
degrees, hours. Body coordinates have their origin on the floor midway between
the ankles: x points at the pick, y points up, z points to the worker's right.
"""

from __future__ import annotations

from enum import StrEnum
from typing import Annotated, Literal

from pydantic import BaseModel, ConfigDict, Field, model_validator

# Results must be real numbers. NaN and infinity are rejected here so that a
# solver that fails cannot be mistaken for a station that is safe.
Finite = Annotated[float, Field(allow_inf_nan=False)]
Positive = Annotated[float, Field(gt=0, allow_inf_nan=False)]
NonNegative = Annotated[float, Field(ge=0, allow_inf_nan=False)]
Fraction = Annotated[float, Field(ge=0, le=1, allow_inf_nan=False)]

# "sample" marks data from examples/. The website badges it so that nobody
# mistakes it for a calculated result.
Source = Literal["sample", "engine"]


class Model(BaseModel):
    model_config = ConfigDict(extra="forbid")


# ---------------------------------------------------------------- the station


class Layout(Model):
    """The five numbers that describe a lifting station. The optimiser may
    change these and nothing else.

    turn_deg is how far the trunk twists away from the hips while placing. It is
    not the angle between the two surfaces: a worker who steps round to face the
    place point has almost none."""

    pick_height_cm: Annotated[float, Field(ge=0, le=220)]
    pick_distance_cm: Annotated[float, Field(ge=15, le=120)]
    place_height_cm: Annotated[float, Field(ge=0, le=220)]
    place_distance_cm: Annotated[float, Field(ge=15, le=120)]
    turn_deg: Annotated[float, Field(ge=0, le=180)]


class Grip(StrEnum):
    GOOD = "good"
    FAIR = "fair"
    POOR = "poor"


class LiftTask(Model):
    name: str
    load_kg: Positive
    lifts_per_hour: Positive
    shift_hours: Annotated[float, Field(gt=0, le=12)]
    grip: Grip = Grip.FAIR
    layout: Layout


class Worker(Model):
    label: str
    stature_cm: Annotated[float, Field(ge=120, le=220)]
    mass_kg: Annotated[float, Field(ge=30, le=200)]


class Range(Model):
    min: NonNegative
    max: NonNegative

    @model_validator(mode="after")
    def ordered(self) -> Range:
        if self.min > self.max:
            raise ValueError("min must not be greater than max")
        return self


class LayoutLimits(Model):
    """What the site allows. A missing field means the engine's default range.
    To fix a value in place, set min equal to max."""

    pick_height_cm: Range | None = None
    pick_distance_cm: Range | None = None
    place_height_cm: Range | None = None
    place_distance_cm: Range | None = None
    turn_deg: Range | None = None


# ------------------------------------------------------------------- the body


class Joint(StrEnum):
    HEAD = "head"
    NECK = "neck"
    PELVIS = "pelvis"
    L5S1 = "l5s1"
    SHOULDER_L = "shoulder_l"
    SHOULDER_R = "shoulder_r"
    ELBOW_L = "elbow_l"
    ELBOW_R = "elbow_r"
    WRIST_L = "wrist_l"
    WRIST_R = "wrist_r"
    HAND_L = "hand_l"
    HAND_R = "hand_r"
    HIP_L = "hip_l"
    HIP_R = "hip_r"
    KNEE_L = "knee_l"
    KNEE_R = "knee_r"
    ANKLE_L = "ankle_l"
    ANKLE_R = "ankle_r"


Point = tuple[Finite, Finite, Finite]
Joints = dict[Joint, Point]


class Keyframe(Model):
    phase: Literal["stand", "pick", "lift", "place"]
    at: Fraction = Field(description="Position in one lift cycle, 0 to 1")
    holding: bool
    joints: Joints


class PoseFrame(Model):
    seconds: NonNegative
    joints: Joints
    visibility: Fraction


# ----------------------------------------------------------------- the scores


class NioshPoint(Model):
    """The revised NIOSH lifting equation at one end of the lift."""

    hm: Fraction
    vm: Fraction
    dm: Fraction
    am: Fraction
    fm: Fraction
    cm: Fraction
    rwl_kg: NonNegative


class Niosh(Model):
    origin: NioshPoint
    destination: NioshPoint
    lifting_index: Positive | None = Field(
        description="Load over the lower of the two weight limits. None when the "
        "lift is outside what the equation covers, which is never a pass."
    )


class Reba(Model):
    score: Annotated[int, Field(ge=1, le=15)]
    level: Literal["negligible", "low", "medium", "high", "very high"]
    neck: Annotated[int, Field(ge=1, le=3)]
    trunk: Annotated[int, Field(ge=1, le=5)]
    legs: Annotated[int, Field(ge=1, le=4)]
    upper_arm: Annotated[int, Field(ge=1, le=6)]
    lower_arm: Annotated[int, Field(ge=1, le=2)]
    wrist: Annotated[int, Field(ge=1, le=3)]


class ShiftLoad(Model):
    """LiFFT over a whole shift."""

    moment_nm: NonNegative = Field(description="Peak load moment about L5/S1")
    lifts: Annotated[int, Field(gt=0)]
    damage: NonNegative = Field(description="Cumulative damage, the daily dose")
    risk: Fraction = Field(
        description="Probability that the job would be classed as high-risk. "
        "It is not the probability that a worker gets hurt."
    )


class WorkerAssessment(Model):
    worker: Worker
    reba: Reba
    shift: ShiftLoad
    keyframes: Annotated[list[Keyframe], Field(min_length=2)]


class Assessment(Model):
    layout: Layout
    niosh: Niosh
    workers: Annotated[list[WorkerAssessment], Field(min_length=1)]
    worst_worker: str = Field(description="Label of the worker with the most damage")
    source: Source


# ---------------------------------------------------------- engine, in and out


class AssessRequest(Model):
    task: LiftTask
    population: Annotated[list[Worker], Field(min_length=1)]


class ReplaySample(Model):
    hour: NonNegative
    lifts: Annotated[int, Field(ge=0)]
    damage: NonNegative
    risk: Fraction


class ShiftReplay(Model):
    worker: Worker
    samples: Annotated[list[ReplaySample], Field(min_length=2)]
    limit_damage: Positive = Field(description="Damage at which risk reaches 50%")
    crosses_limit_at_hour: NonNegative | None
    source: Source


class OptimiseRequest(Model):
    task: LiftTask
    population: Annotated[list[Worker], Field(min_length=1)]
    limits: LayoutLimits = LayoutLimits()
    trials: Annotated[int, Field(ge=50, le=10_000)] = 3000
    seed: int = 7


class Candidate(Model):
    layout: Layout
    lifting_index: Positive | None
    damage: NonNegative = Field(description="For the worst-off worker")
    effort: Annotated[float, Field(ge=0, le=100)] = Field(
        description="How much of the station has to move. 0 changes nothing."
    )
    on_front: bool = Field(
        description="True when no other layout is both safer and less effort"
    )


class LayoutChange(Model):
    field: Literal[
        "pick_height_cm",
        "pick_distance_cm",
        "place_height_cm",
        "place_distance_cm",
        "turn_deg",
    ]
    before: Finite
    after: Finite


class OptimiseResult(Model):
    before: Assessment
    after: Assessment
    changes: list[LayoutChange]
    candidates: list[Candidate]
    layouts_tested: Annotated[int, Field(ge=0)]
    damage_cut_pct: Annotated[float, Field(le=100, allow_inf_nan=False)]
    seconds: NonNegative
    source: Source


class TriedLayout(Model):
    """One layout from the search, with the worker who has it worst."""

    layout: Layout
    worker: str = Field(description="Label of the worker with the most damage")
    lifting_index: Positive | None
    damage: NonNegative = Field(description="For that worker")


class SearchUpdate(Model):
    """What the search says while it runs. The first update has today's layout,
    the last has the result, and the rest have one round of layouts each."""

    today: Assessment | None = None
    tested: Annotated[int, Field(ge=0)] = 0
    under_limits: Annotated[int, Field(ge=0)] = Field(
        default=0, description="How many of those tested are under both limits"
    )
    tried: list[TriedLayout] = Field(
        default=[], description="Some of this round's layouts, in the order they were tried"
    )
    result: OptimiseResult | None = None
    problem: str | None = Field(
        default=None, description="Why the search stopped. Nothing comes after this."
    )


# ---------------------------------------------------------- vision, out


class Measured(Model):
    value: Finite
    confidence: Fraction


class VideoMeasurement(Model):
    """What one CCTV clip says about a task. Load, rate and shift length are
    not here: a camera cannot weigh a box, and a short clip does not show a
    normal hour. The user types those in."""

    pick_height_cm: Measured
    pick_distance_cm: Measured
    place_height_cm: Measured
    place_distance_cm: Measured
    turn_deg: Measured
    lifts_seen: Annotated[int, Field(ge=0)]
    fps: Positive
    frames: list[PoseFrame]
    warnings: list[str]
    source: Literal["sample", "video"]


class PersonBox(Model):
    """Where someone is in the picture, as fractions of its width and height, so
    the website can mark them on the user's own copy of the clip."""

    seconds: NonNegative
    left: Fraction
    top: Fraction
    right: Fraction
    bottom: Fraction


class Carry(Model):
    """A load in someone's hands, between two moments in a clip."""

    pick: NonNegative
    place: NonNegative


class Movement(Model):
    """How one person moved, to replay a clip in 3D. Everyone from one clip shares
    one room: x to the right of the picture, y up from the floor, z towards the
    camera, all in whole centimetres."""

    label: str
    stature_cm: float
    seconds: list[NonNegative]
    points: list[list[int]] = Field(
        description="For each moment, x, y, z of every joint in the order of `Joint`"
    )
    carries: list[Carry]


class PersonSeen(Model):
    label: str = Field(
        description="Worker 1, 2, 3 from left to right. Never a name and never a ranking."
    )
    stature_cm: float = Field(description="The height that their distances were scaled to")
    boxes: list[PersonBox] = Field(description="Two a second is plenty")
    measurement: VideoMeasurement
    movement: Movement | None = None


class PeopleMeasurement(Model):
    """Everyone we could follow in one clip. Nobody is identified."""

    people: Annotated[list[PersonSeen], Field(min_length=1, max_length=3)]
    warnings: list[str] = Field(description="About the whole clip, not one person")


# ------------------------------------------------- time in risky postures


class PostureRequest(Model):
    """One person's frames from a clip. They don't have to be lifting."""

    frames: Annotated[list[PoseFrame], Field(min_length=2)]
    load_kg: NonNegative = 0
    grip: Grip = Grip.GOOD


class PostureSample(Model):
    seconds: NonNegative
    score: Annotated[int, Field(ge=1, le=15)]


class PostureTime(Model):
    """How long someone spent at each REBA risk level. Seconds with no clear view
    are left out, and never counted as low risk."""

    samples: Annotated[list[PostureSample], Field(min_length=1)]
    low_seconds: NonNegative = Field(description="REBA 1 to 3")
    medium_seconds: NonNegative = Field(description="REBA 4 to 7")
    high_seconds: NonNegative = Field(description="REBA 8 and above")
    bent_seconds: NonNegative = Field(description="Back bent forward more than 60 degrees")
    arms_up_seconds: NonNegative = Field(description="An upper arm raised above 90 degrees")
    worst: PoseFrame
    worst_reba: Reba


# --------------------------------------------------------- advisor, in and out


class LimitsRequest(Model):
    text: Annotated[str, Field(min_length=1, max_length=1000)]
    task: LiftTask


class Understood(Model):
    phrase: str
    effect: str


class ParsedLimits(Model):
    limits: LayoutLimits
    understood: list[Understood]
    not_understood: list[str]
    written_by: Literal["sample", "rules", "model"]


class Language(StrEnum):
    ENGLISH = "en"
    HINDI = "hi"


class AdviceRequest(Model):
    task: LiftTask
    result: OptimiseResult
    language: Language = Language.ENGLISH


class Advice(Model):
    headline: str
    steps: Annotated[list[str], Field(min_length=1)]
    why: str
    caveats: list[str]
    language: Language
    written_by: Literal["sample", "rules", "model"]


# ------------------------------------------------------------- api, in and out


class Clip(Model):
    """What we keep of a CCTV clip: how the joints moved, and never the footage."""

    people: Annotated[list[Movement], Field(min_length=1, max_length=3)]
    lift_by: str = Field(description="Label of the person whose lift the station's own `task` is")


class PersonLift(Model):
    """Someone else's lift at the same station, from the same clip. It is searched
    and scored on its own, like the station's `task`."""

    label: str = Field(description="Who it is in the clip, such as Worker 2")
    task: LiftTask
    limits: LayoutLimits = LayoutLimits()
    result: OptimiseResult | None = None


class StationInput(Model):
    name: Annotated[str, Field(min_length=1, max_length=80)]
    site: Annotated[str, Field(max_length=80)] = ""
    task: LiftTask
    population: Annotated[list[Worker], Field(min_length=1)]
    limits: LayoutLimits = LayoutLimits()
    clip: Clip | None = None
    others: Annotated[list[PersonLift], Field(max_length=2)] = []


class Station(StationInput):
    id: str
    created_at: str
    result: OptimiseResult | None = None
