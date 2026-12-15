"""Revised NIOSH lifting equation (Waters et al., 1993), metric form.

RWL = 23 kg x HM x VM x DM x AM x FM x CM
Lifting index = load / RWL, taking the lower RWL of the origin and destination.
"""

from shifttwin_contracts import Grip, LiftTask, Niosh, NioshPoint

LOAD_CONSTANT_KG = 23

# Applications Manual, Table 5. Each row: lifts a minute, then the multiplier for
# up to 1, 2 and 8 hours, as (hands below 75 cm, hands at 75 cm or above).
_FREQUENCY = [
    (0.2, (1.00, 1.00), (0.95, 0.95), (0.85, 0.85)),
    (0.5, (0.97, 0.97), (0.92, 0.92), (0.81, 0.81)),
    (1, (0.94, 0.94), (0.88, 0.88), (0.75, 0.75)),
    (2, (0.91, 0.91), (0.84, 0.84), (0.65, 0.65)),
    (3, (0.88, 0.88), (0.79, 0.79), (0.55, 0.55)),
    (4, (0.84, 0.84), (0.72, 0.72), (0.45, 0.45)),
    (5, (0.80, 0.80), (0.60, 0.60), (0.35, 0.35)),
    (6, (0.75, 0.75), (0.50, 0.50), (0.27, 0.27)),
    (7, (0.70, 0.70), (0.42, 0.42), (0.22, 0.22)),
    (8, (0.60, 0.60), (0.35, 0.35), (0.18, 0.18)),
    (9, (0.52, 0.52), (0.30, 0.30), (0.00, 0.15)),
    (10, (0.45, 0.45), (0.26, 0.26), (0.00, 0.13)),
    (11, (0.41, 0.41), (0.00, 0.23), (0.00, 0.00)),
    (12, (0.37, 0.37), (0.00, 0.21), (0.00, 0.00)),
    (13, (0.00, 0.34), (0.00, 0.00), (0.00, 0.00)),
    (14, (0.00, 0.31), (0.00, 0.00), (0.00, 0.00)),
    (15, (0.00, 0.28), (0.00, 0.00), (0.00, 0.00)),
]


def _frequency(lifts_per_min: float, hours: float, high: bool) -> float:
    """Straight line between two rows. Past the last row that allows any lifting,
    the answer is 0. The equation does not cover shifts over 8 hours."""
    if hours > 8:
        return 0.0
    column = 1 if hours <= 1 else 2 if hours <= 2 else 3
    rows = [(row[0], row[column][high]) for row in _FREQUENCY if row[column][high] > 0]
    if lifts_per_min <= rows[0][0]:
        return rows[0][1]
    for (slow, more), (fast, less) in zip(rows, rows[1:]):
        if lifts_per_min <= fast:
            return more + (less - more) * (lifts_per_min - slow) / (fast - slow)
    return 0.0


def point(
    *,
    horizontal_cm: float,
    vertical_cm: float,
    travel_cm: float,
    turn_deg: float,
    lifts_per_min: float,
    hours: float,
    grip: Grip,
) -> NioshPoint:
    """The six multipliers and the weight limit at one end of the lift."""
    high = vertical_cm >= 75
    hm = 0.0 if horizontal_cm > 63 else 25 / max(25, horizontal_cm)
    vm = 0.0 if vertical_cm > 175 else 1 - 0.003 * abs(vertical_cm - 75)
    dm = 0.0 if travel_cm > 175 else min(1, 0.82 + 4.5 / max(25, travel_cm))
    am = 0.0 if turn_deg > 135 else 1 - 0.0032 * turn_deg
    fm = _frequency(lifts_per_min, hours, high)
    cm = {Grip.GOOD: 1.0, Grip.FAIR: 1.0 if high else 0.95, Grip.POOR: 0.9}[grip]
    return NioshPoint(
        hm=hm, vm=vm, dm=dm, am=am, fm=fm, cm=cm, rwl_kg=LOAD_CONSTANT_KG * hm * vm * dm * am * fm * cm
    )


def niosh(task: LiftTask) -> Niosh:
    """Both ends of the lift, and the index of the worse one."""
    layout = task.layout
    shared = dict(
        travel_cm=abs(layout.place_height_cm - layout.pick_height_cm),
        lifts_per_min=task.lifts_per_hour / 60,
        hours=task.shift_hours,
        grip=task.grip,
    )
    origin = point(
        horizontal_cm=layout.pick_distance_cm,
        vertical_cm=layout.pick_height_cm,
        turn_deg=0,
        **shared,
    )
    destination = point(
        horizontal_cm=layout.place_distance_cm,
        vertical_cm=layout.place_height_cm,
        turn_deg=layout.turn_deg,
        **shared,
    )
    limit = min(origin.rwl_kg, destination.rwl_kg)
    return Niosh(
        origin=origin,
        destination=destination,
        lifting_index=task.load_kg / limit if limit > 0 else None,
    )
