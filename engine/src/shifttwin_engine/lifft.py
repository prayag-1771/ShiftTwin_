"""LiFFT: how lifting adds up over a shift (Gallagher et al., 2017).

    D = n / 902416 x exp(0.038 x M + 0.32)
    R = e^Y / (1 + e^Y),  Y = 1.72 + 1.03 x log10(D)

M is the peak load moment in Nm: load weight in newtons times the horizontal
distance from the lumbar spine to the load, in metres. n is lifts per shift.
R is the probability that the job would be classed as high-risk. The equation
was validated for moments from 1.3 to 271 Nm.

Equations as restated in Zelik et al. (2022), doi:10.1016/j.apergo.2021.103619.
"""

import math

VALID_MOMENT_NM = (1.3, 271.0)


def damage(moment_nm: float, lifts: float) -> float:
    """A moment below the validated range counts as its lowest value. Above the
    range the curve keeps climbing, so a very heavy lift can never look safe."""
    if not (0 <= moment_nm < math.inf and 0 <= lifts < math.inf):
        raise ValueError(f"LiFFT can't use a moment of {moment_nm} Nm and {lifts} lifts")
    return lifts / 902416 * math.exp(0.038 * max(moment_nm, VALID_MOMENT_NM[0]) + 0.32)


def risk(damage: float) -> float:
    if not 0 <= damage < math.inf:
        raise ValueError(f"LiFFT can't use a damage of {damage}")
    if damage == 0:
        return 0.0
    return 1 / (1 + math.exp(-(1.72 + 1.03 * math.log10(damage))))


def limit_damage() -> float:
    """The damage at which risk reaches 50%."""
    return 10 ** (-1.72 / 1.03)
