"""Everything we know about one layout, for every body size."""

import math

import numpy as np

from shifttwin_contracts import (
    Assessment,
    Joints,
    Layout,
    LiftTask,
    Reba,
    ShiftLoad,
    Worker,
    WorkerAssessment,
)

from .lifft import damage, risk
from .niosh import niosh
from .posture import keyframes, lever_arm_cm, lever_arms_m, reach
from .reba import angles, reba

GRAVITY = 9.81


def total_lifts(task: LiftTask) -> int:
    return max(1, round(task.lifts_per_hour * task.shift_hours))


def posture_score(task: LiftTask, joints: Joints) -> Reba:
    return reba(
        angles(joints),
        load_kg=task.load_kg,
        grip=task.grip,
        repetitive=task.lifts_per_hour > 4 * 60,
    )


def assess_worker(task: LiftTask, worker: Worker) -> WorkerAssessment:
    """The harder end of the lift decides both scores."""
    frames = keyframes(worker, task.layout, load_kg=task.load_kg)
    ends = [frame.joints for frame in frames if frame.phase in ("pick", "place")]
    lifts = total_lifts(task)
    moment = task.load_kg * GRAVITY * max(lever_arm_cm(joints) for joints in ends) / 100
    dose = damage(moment, lifts)
    return WorkerAssessment(
        worker=worker,
        reba=max((posture_score(task, joints) for joints in ends), key=lambda r: r.score),
        shift=ShiftLoad(moment_nm=moment, lifts=lifts, damage=dose, risk=risk(dose)),
        keyframes=frames,
    )


def assess(task: LiftTask, population: list[Worker]) -> Assessment:
    workers = [assess_worker(task, worker) for worker in population]
    return Assessment(
        layout=task.layout,
        niosh=niosh(task),
        workers=workers,
        worst_worker=max(workers, key=lambda w: w.shift.damage).worker.label,
        source="engine",
    )


class Bench:
    """Scores many layouts quickly, and never solves the same point twice."""

    def __init__(self, task: LiftTask, population: list[Worker]):
        self.task = task
        self.population = population
        self._levers: list[dict[tuple[float, float], float]] = [{} for _ in population]
        self._postures: dict[tuple[int, float, float, float], int] = {}

    def damages(self, layouts: list[Layout]) -> np.ndarray:
        """Daily damage, one row per layout and one column per worker. Infinite
        where the worker can't reach, because that layout is not an option."""
        picks = [(a.pick_distance_cm, a.pick_height_cm) for a in layouts]
        places = [(a.place_distance_cm, a.place_height_cm) for a in layouts]
        lifts = total_lifts(self.task)
        table = np.empty((len(layouts), len(self.population)))
        for column, (worker, known) in enumerate(zip(self.population, self._levers)):
            new = list({*picks, *places} - known.keys())
            if new:
                distance, height = np.array(new).T
                levers = lever_arms_m(
                    worker, distance_cm=distance, height_cm=height, load_kg=self.task.load_kg
                )
                known.update(zip(new, levers.tolist()))
            for row, (pick, place) in enumerate(zip(picks, places)):
                lever = max(known[pick], known[place])
                moment = self.task.load_kg * GRAVITY * lever
                table[row, column] = damage(moment, lifts) if math.isfinite(lever) else math.inf
        return table

    def postures(self, layout: Layout) -> list[int]:
        """The REBA score of each worker at the harder end. Slower than
        `damages`, so ask only about layouts worth recommending."""
        ends = [
            (layout.pick_distance_cm, layout.pick_height_cm, 0.0),
            (layout.place_distance_cm, layout.place_height_cm, layout.turn_deg),
        ]
        scores = []
        for i, worker in enumerate(self.population):
            for distance, height, turn in ends:
                if (i, distance, height, turn) not in self._postures:
                    joints = reach(
                        worker,
                        distance_cm=distance,
                        height_cm=height,
                        turn_deg=turn,
                        load_kg=self.task.load_kg,
                    )
                    score = posture_score(self.task, joints).score
                    self._postures[i, distance, height, turn] = score
            scores.append(max(self._postures[(i, *end)] for end in ends))
        return scores
