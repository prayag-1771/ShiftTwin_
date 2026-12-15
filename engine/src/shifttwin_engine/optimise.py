"""Searches layouts for the least work that makes the station safe.

Two goals pull against each other: less back damage for the worst-off worker,
and less of the station to move. Optuna's NSGA-II searches both to find the
trade-off front, and a quick local search then sharpens it.

The layout we recommend is the one that moves least and still gets under two
limits: a lifting index of 1.0, and 50% LiFFT risk. If no layout gets there, we
recommend the one that comes closest. A fix never trades one worker for another:
nobody's back load may rise, and nobody's posture may become high-risk.
"""

import math
import random
import time
from collections.abc import Iterator
from dataclasses import dataclass
from itertools import chain

import optuna

from shifttwin_contracts import (
    Assessment,
    Candidate,
    Layout,
    LayoutChange,
    OptimiseRequest,
    OptimiseResult,
    SearchUpdate,
    TriedLayout,
)

from .lifft import limit_damage
from .niosh import niosh
from .score import Bench, assess

FIELDS = tuple(Layout.model_fields)

# Searched when the site sets no limit. 25 cm is as close as a load can come to
# the body in the NIOSH equation. What the station does today is always allowed.
RANGES = {
    "pick_height_cm": (20, 130),
    "pick_distance_cm": (25, 65),
    "place_height_cm": (20, 130),
    "place_distance_cm": (25, 65),
    "turn_deg": (0, 90),
}
KNUCKLE_CM = 75  # where the NIOSH equation allows the most weight
TURN_STEP = 5  # degrees. Nobody can set a body twist more finely than that.
START_COST = 0.3  # of one field's effort, spent as soon as it moves at all

OPTUNA_SHARE = 1 / 3  # of the trials. Its bookkeeping costs more than our scoring.
GENERATION = 50
DRAWN = 400  # layouts sent back for the chart
SHOWN = 32  # layouts sent out from each round while the search runs
CLOSE_ENOUGH = 1.02
HIGH_POSTURE = 8  # where REBA says "high risk"

optuna.logging.set_verbosity(optuna.logging.WARNING)


class NoLayout(ValueError):
    """The limits leave nothing that every worker can do."""


def effort(before: Layout, after: Layout) -> float:
    """0 when nothing moves, 100 when everything moves as far as it can.

    Starting to move something costs more than moving it a bit further, so two
    clear changes beat five small ones."""
    total = 0.0
    for field in FIELDS:
        low, high = RANGES[field]
        share = min(1, abs(getattr(after, field) - getattr(before, field)) / (high - low))
        if share > 0:
            total += START_COST + (1 - START_COST) * share
    return 100 * total / len(FIELDS)


@dataclass(frozen=True)
class Tried:
    layout: Layout
    damages: tuple[float, ...]  # one per worker
    lifting_index: float | None
    effort: float

    @property
    def damage(self) -> float:
        return max(self.damages)

    @property
    def over(self) -> tuple[bool, float]:
        """How far this layout is past its worse limit, where 1 is the limit. One
        that the NIOSH equation can't cover ranks after every one that it can."""
        share = max(self.lifting_index or 0, self.damage / limit_damage())
        return self.lifting_index is None, share

    @property
    def safe(self) -> bool:
        return self.over <= (False, 1)


def _bounds(field: str) -> tuple[float, float]:
    """The lowest and highest value that a layout can hold at all."""
    rules = Layout.model_fields[field].metadata
    return (
        next(rule.ge for rule in rules if hasattr(rule, "ge")),
        next(rule.le for rule in rules if hasattr(rule, "le")),
    )


def _choices(request: OptimiseRequest) -> dict[str, list[float]]:
    """Every value to try for each field."""
    choices = {}
    for field in FIELDS:
        now = getattr(request.task.layout, field)
        limit = getattr(request.limits, field)
        low, high = (limit.min, limit.max) if limit else RANGES[field]
        if not limit:
            low, high = min(low, now), max(high, now)
        least, most = _bounds(field)
        low, high = max(low, least), min(high, most)
        if low > high:
            raise NoLayout(f"No station has a {field.rsplit('_', 1)[0].replace('_', ' ')} like that.")
        whole = range(math.ceil(low), math.floor(high) + 1)
        if field == "turn_deg":
            whole = [v for v in whole if v % TURN_STEP == 0]
        steps = {low, high, *whole}
        steps = {float(v) for v in steps if abs(v - now) >= 1}  # too small to bother with
        if low <= now <= high:
            steps.add(now)
        # A limit within 1 cm of today, but not including it
        choices[field] = sorted(steps) or [float(low)]
    return choices


class _Search:
    def __init__(self, request: OptimiseRequest):
        self.request = request
        self.now = request.task.layout
        self.choices = _choices(request)
        self.bench = Bench(request.task, request.population)
        self.dice = random.Random(request.seed)
        self.tried: dict[tuple[float, ...], Tried] = {}
        self.best: Tried | None = None

    def score(self, layouts: list[Layout]) -> list[Tried]:
        keys = [tuple(getattr(layout, f) for f in FIELDS) for layout in layouts]
        new = {k: v for k, v in zip(keys, layouts) if k not in self.tried}
        if new:
            for (key, layout), row in zip(new.items(), self.bench.damages(list(new.values()))):
                task = self.request.task.model_copy(update={"layout": layout})
                self.tried[key] = Tried(
                    layout, tuple(row.tolist()), niosh(task).lifting_index, effort(self.now, layout)
                )
        return [self.tried[k] for k in keys]

    def nearest(self, field: str, wanted: float) -> float:
        return min(self.choices[field], key=lambda v: abs(v - wanted))

    # These three pause after every round, so that someone can watch.

    def explore(self) -> Iterator[None]:
        """NSGA-II over both goals. Each field is first asked whether to move at
        all, because the cheapest fixes leave most of the station alone."""
        free = [f for f in FIELDS if len(self.choices[f]) > 1]
        stay = {f: self.nearest(f, getattr(self.now, f)) for f in FIELDS}
        ideal = {
            "pick_height_cm": self.nearest("pick_height_cm", KNUCKLE_CM),
            "pick_distance_cm": self.choices["pick_distance_cm"][0],
            "place_height_cm": self.nearest("place_height_cm", KNUCKLE_CM),
            "place_distance_cm": self.choices["place_distance_cm"][0],
            "turn_deg": self.choices["turn_deg"][0],
        }
        self.score([Layout(**stay), Layout(**ideal)])
        yield
        if not free:
            return

        space = {f"move {f}": optuna.distributions.IntDistribution(0, 1) for f in free}
        space |= {
            f: optuna.distributions.IntDistribution(0, len(self.choices[f]) - 1) for f in free
        }
        study = optuna.create_study(
            directions=["minimize", "minimize"],
            sampler=optuna.samplers.NSGAIISampler(
                population_size=GENERATION, seed=self.request.seed
            ),
        )
        for start in (stay, ideal):
            study.enqueue_trial(
                {f"move {f}": 1 for f in free}
                | {f: self.choices[f].index(start[f]) for f in free}
            )
        left = max(GENERATION, round(self.request.trials * OPTUNA_SHARE))
        while left > 0:
            trials = [study.ask(space) for _ in range(min(left, GENERATION))]
            layouts = [
                Layout(
                    **stay
                    | {f: self.choices[f][t.params[f]] for f in free if t.params[f"move {f}"]}
                )
                for t in trials
            ]
            for trial, found in zip(trials, self.score(layouts)):
                if math.isfinite(found.damage):
                    study.tell(trial, (found.damage, found.effort))
                else:
                    study.tell(trial, state=optuna.trial.TrialState.FAIL)
            left -= len(trials)
            yield

    def sharpen(self) -> Iterator[None]:
        """Try small changes to the best layouts until the trials are used up."""
        for _ in range(100):
            missing = self.request.trials - len(self.tried)
            if missing <= 0:
                return
            tried = self.reachable()
            front = [tried[i] for i in sorted(_front(tried))]
            if not front:
                return
            self.score([self._nudged(self.dice.choice(front).layout) for _ in range(min(300, missing))])
            yield

    def _nudged(self, layout: Layout) -> Layout:
        values = {}
        for field in FIELDS:
            options = self.choices[field]
            at = options.index(getattr(layout, field))
            home = options.index(self.nearest(field, getattr(self.now, field)))
            roll = self.dice.random()
            if roll < 0.35:
                at += round(self.dice.gauss(0, 5))
            elif roll < 0.55:
                at = round(at + (home - at) * self.dice.random())
            elif roll < 0.65:
                at = home
            values[field] = options[max(0, min(len(options) - 1, at))]
        return Layout(**values)

    def reachable(self) -> list[Tried]:
        return [t for t in self.tried.values() if math.isfinite(t.damage)]

    def recommend(self, before: Assessment) -> Iterator[None]:
        """Find `best`, the least work that is enough for every worker."""
        today = self.bench.damages([before.layout])[0]
        allowed = [max(w.reba.score, HIGH_POSTURE - 1) for w in before.workers]

        def kind(t: Tried) -> bool:
            """Nobody ends up worse off."""
            return all(a <= b for a, b in zip(t.damages, today)) and all(
                a <= b for a, b in zip(self.bench.postures(t.layout), allowed)
            )

        options = self.reachable()
        if not options:
            raise NoLayout("Inside these limits, there is no layout that every worker can reach.")
        # Today's layout is always kind, so this is only empty when the limits
        # rule out today's layout and everything left is worse for someone.
        closest = next((t for t in sorted(options, key=lambda t: t.over) if kind(t)), None)
        if closest is None:
            self.best = min(options, key=lambda t: t.over)
            return
        uncovered, share = closest.over
        enough = (uncovered, 1 if share <= 1 else share * CLOSE_ENOUGH)

        def first_good(found: list[Tried]) -> Tried | None:
            by_effort = sorted(found, key=lambda t: (t.effort, t.damage))
            return next((t for t in by_effort if t.over <= enough and kind(t)), None)

        self.best = first_good(options) or closest
        # The search is random, so it can move things further than it needs to.
        # Walk each field back towards today for as long as the layout stays good.
        while True:
            nearer = []
            for field in FIELDS:
                now, there = getattr(self.now, field), getattr(self.best.layout, field)
                steps = [v for v in self.choices[field] if abs(v - now) < abs(there - now)]
                nearer += [self.best.layout.model_copy(update={field: v}) for v in steps]
            better = first_good(self.score(nearer))
            yield
            if better is None:
                return
            self.best = better


def _front(tried: list[Tried]) -> set[int]:
    """Places in the list where nothing else is both safer and less effort."""
    order = sorted(range(len(tried)), key=lambda i: (tried[i].effort, tried[i].damage))
    front, lowest = set(), math.inf
    for i in order:
        if tried[i].damage < lowest:
            front.add(i)
            lowest = tried[i].damage
    return front


def _spread(items: list, room: int) -> list:
    """At most `room` of them, evenly spaced and still in order."""
    step = max(1, len(items) / room) if room else len(items) + 1
    return [items[int(i * step)] for i in range(min(room, len(items)))]


def optimise(request: OptimiseRequest) -> OptimiseResult:
    *_, last = live_search(request)
    return last.result


def live_search(request: OptimiseRequest) -> Iterator[SearchUpdate]:
    """The same search, told round by round. The last update has the result."""
    started = time.perf_counter()
    before = assess(request.task, request.population)
    yield SearchUpdate(today=before)
    search = _Search(request)

    def tell(new: list[Tried]) -> SearchUpdate:
        """Safe layouts are rare, so a round that found one always shows one."""
        found = [t for t in new if math.isfinite(t.damage)]
        safe = [i for i, t in enumerate(found) if t.safe]
        rest = [i for i, t in enumerate(found) if not t.safe]
        room = math.ceil(SHOWN * len(safe) / len(found)) if found else 0
        shown = sorted(_spread(safe, room) + _spread(rest, SHOWN - room))
        return SearchUpdate(
            tested=len(search.tried),
            under_limits=sum(t.safe for t in search.tried.values()),
            tried=[
                TriedLayout(
                    layout=found[i].layout,
                    worker=request.population[found[i].damages.index(found[i].damage)].label,
                    lifting_index=found[i].lifting_index,
                    damage=found[i].damage,
                )
                for i in shown
            ],
        )

    told = 0
    for _ in chain(search.explore(), search.sharpen(), search.recommend(before)):
        yield tell(list(search.tried.values())[told:])
        told = len(search.tried)
    best = search.best
    after = assess(
        request.task.model_copy(update={"layout": best.layout}), request.population
    )

    tried = search.reachable()
    front = _front(tried)
    rest = [i for i, t in enumerate(tried) if i not in front and t is not best]
    room = max(0, DRAWN - len(front) - 1)
    drawn = front | {tried.index(best)}
    drawn |= set(search.dice.sample(rest, min(room, len(rest))))

    def worst(assessment):
        return max(w.shift.damage for w in assessment.workers)

    result = OptimiseResult(
        before=before,
        after=after,
        changes=[
            LayoutChange(
                field=f, before=getattr(before.layout, f), after=getattr(after.layout, f)
            )
            for f in FIELDS
            if getattr(before.layout, f) != getattr(after.layout, f)
        ],
        candidates=[
            Candidate(
                layout=tried[i].layout,
                lifting_index=tried[i].lifting_index,
                damage=tried[i].damage,
                effort=tried[i].effort,
                on_front=i in front,
            )
            for i in sorted(drawn)
        ],
        layouts_tested=len(search.tried),
        damage_cut_pct=100 * (1 - worst(after) / worst(before)),
        seconds=time.perf_counter() - started,
        source="engine",
    )
    yield SearchUpdate(
        tested=len(search.tried),
        under_limits=sum(t.safe for t in search.tried.values()),
        result=result,
    )
