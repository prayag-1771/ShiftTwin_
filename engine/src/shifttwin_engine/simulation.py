"""Steps a shift through time and records what builds up.

Adapted from the simulation engine in Anukriti, an earlier project of ours: run a
model over a time axis, record each quantity as a named channel with its unit,
and check it against a limit. See THIRD_PARTY_NOTICES.md.

One thing is different on purpose. Anukriti turns a broken number into 0 so that
a chart can still be drawn. Here 0 would mean "no load on the back", so a broken
number stops the run.
"""

from collections.abc import Callable
from dataclasses import dataclass, field

import numpy as np

Model = Callable[[np.ndarray], np.ndarray]


@dataclass(frozen=True)
class Channel:
    values: np.ndarray
    unit: str
    limit: float | None = None
    crosses_limit_at: float | None = None  # hours


@dataclass
class Run:
    hours: np.ndarray
    channels: dict[str, Channel] = field(default_factory=dict)

    def record(self, name: str, model: Model, unit: str, limit: float | None = None) -> None:
        values = np.asarray(model(self.hours), float)
        if values.shape != self.hours.shape or not np.isfinite(values).all():
            raise ValueError(f"The {name} model gave a broken result")
        self.channels[name] = Channel(values, unit, limit, self._crossing(values, limit))

    def _crossing(self, values: np.ndarray, limit: float | None) -> float | None:
        """When the channel first goes over its limit, between steps if need be."""
        if limit is None or values.max() <= limit:
            return None
        after = int(np.argmax(values > limit))
        if after == 0:
            return float(self.hours[0])
        low, high = values[after - 1], values[after]
        share = (limit - low) / (high - low)
        return float(self.hours[after - 1] + share * (self.hours[after] - self.hours[after - 1]))


def start(hours: float, steps_per_hour: int = 4) -> Run:
    return Run(np.linspace(0, hours, max(2, round(hours * steps_per_hour) + 1)))
