"""The shift, hour by hour, for the worst-off worker."""

import numpy as np

from shifttwin_contracts import LiftTask, ReplaySample, ShiftReplay, Worker

from .lifft import damage, limit_damage, risk
from .score import assess
from .simulation import start


def replay(task: LiftTask, population: list[Worker]) -> ShiftReplay:
    """Every lift does the same damage, so the total climbs in a straight line."""
    scored = assess(task, population)
    worst = next(w for w in scored.workers if w.worker.label == scored.worst_worker)
    moment, total = worst.shift.moment_nm, worst.shift.lifts

    run = start(task.shift_hours)
    run.record("lifts", lambda hours: total * hours / task.shift_hours, "lifts")
    lifts = run.channels["lifts"].values
    run.record(
        "damage", lambda _: np.array([damage(moment, n) for n in lifts]), "dose", limit_damage()
    )
    dose = run.channels["damage"]
    run.record("risk", lambda _: np.array([risk(d) for d in dose.values]), "share")

    return ShiftReplay(
        worker=worst.worker,
        samples=[
            ReplaySample(hour=h, lifts=round(n), damage=d, risk=r)
            for h, n, d, r in zip(run.hours, lifts, dose.values, run.channels["risk"].values)
        ],
        limit_damage=limit_damage(),
        crosses_limit_at_hour=dose.crosses_limit_at,
        source="engine",
    )
