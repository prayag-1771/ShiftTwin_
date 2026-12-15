# contracts

The data shapes that cross from one module to another. **Owner: Prayag.**

- [`models.py`](src/shifttwin_contracts/models.py) is the source of truth.
- `schema.json` is generated from it, and the website's types come from that.
- `examples/` holds realistic data for every shape.

```python
from shifttwin_contracts import LiftTask, sample

task = sample(LiftTask, "lift_task")
```

## Units

| Thing | Unit |
|---|---|
| Station distances and heights | centimetres |
| Body joints | metres: x towards the pick, y up, z to the worker's right, origin on the floor between the ankles |
| Load | kilograms |
| Angles | degrees |

## Two rules built into the shapes

- **NaN and infinity are refused.** A solver that breaks must raise an error. It
  must never be turned into a zero, because zero looks safe.
- **`lifting_index` is `null` when NIOSH doesn't cover the lift.** Show that as
  "outside the equation", never as a pass.

## About the examples

The stations are made up, and their scores come from the real engine. After a
change to the engine, rebuild them with `python -m shifttwin_engine.examples`,
then run `npm run contracts` in `web/`. The body sizes are placeholders until Veer
finds a source.

After editing `models.py`, run:

```bash
python -m shifttwin_contracts.export
pytest contracts
```
