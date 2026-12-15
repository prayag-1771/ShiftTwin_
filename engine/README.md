# engine

Scores a lifting station and finds a better layout. **Owner: Prayag.**

This is the heart of ShiftTwin. Every number on screen comes from here.

```bash
pip install -e contracts -e "engine[dev]"
pytest engine
uvicorn shifttwin_engine.service:app --port 8101 --reload   # localhost:8101/docs
```

```python
from shifttwin_engine import assess, optimise, replay
```

## How it works

| File | What it does |
|---|---|
| `posture.py` | Predicts how a person of any height stands to reach a point |
| `niosh.py` | The NIOSH lifting index at both ends of the lift |
| `lifft.py` | Daily back damage, and the risk that goes with it |
| `reba.py` | The REBA posture score, read off the body's joints |
| `score.py` | Puts those together for every body size |
| `simulation.py`, `replay.py` | Steps through the shift and finds when the limit is passed |
| `optimise.py` | Searches layouts for the smallest move that is enough |
| `examples.py` | Rebuilds `contracts/examples` after a change to any score |

**Posture** is what makes an untried layout possible to score. Move the bin, and
the body has to move with it. The model tries every mix of trunk and knee bend,
keeps the person balanced on their feet, and picks the least awkward pose that
reaches.

**The search** weighs back damage against how much has to move. It recommends the
smallest move that brings the lifting index to 1.0 or less and LiFFT risk to 50%
or less. Nobody's back load may rise, and nobody may end up in a high-risk
posture. If no layout gets there, it recommends the one that comes closest.

## Rules to keep

- **Score the worst-off worker,** not the average one.
- **A shift of equal lifts adds up in a straight line.** Don't bend the curve to
  make it look dramatic.
- **If something breaks, raise an error.** Never replace a bad value with 0,
  because 0 looks safe.
- **NIOSH and LiFFT measure different distances.** NIOSH measures from the
  ankles. LiFFT measures from the lower spine, which moves back as a person bends.

## What has been checked

- LiFFT matches the worked example and table in Zelik et al. (2022).
- The NIOSH and REBA tables match published copies, cell by cell.
- The search takes about 2 seconds for 3,000 layouts on a laptop.
- We compared it with brute force on the three sample stations, from 3.5 to 216
  million layouts each. On two, it came within 2% of the least possible effort.
  On the third, the only cheaper layout put a worker in a high-risk posture.

## What has not

- **Postures have not been compared with real people.** How awkward each joint
  feels is our own choice. Nobody has checked it against real people yet.
- **How much work it is to move something** is also our own scale. It isn't money
  or time.
- REBA leaves out side bending, raised shoulders and supported arms.
- NIOSH doesn't cover shifts over 8 hours, so those get no lifting index.

## References

- Waters et al. (1993), and the NIOSH *Applications Manual for the Revised NIOSH
  Lifting Equation* (94-110), which has the frequency table
- Hignett and McAtamney (2000), *Rapid Entire Body Assessment*
- Gallagher et al. (2017), LiFFT, doi:10.1016/j.apergo.2017.04.016
- Zelik et al. (2022), doi:10.1016/j.apergo.2021.103619, the source of the LiFFT
  equations and test values used here
- Drillis and Contini (1966) for segment lengths, and Dempster (1955) for segment
  masses
