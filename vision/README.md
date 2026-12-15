# vision

Turns one CCTV clip into five station measurements. **Owner: Rishabh.**

The next job, following several people, is described in [TEAM.md](../TEAM.md).

```bash
pip install -e contracts -e "vision[dev,video]"
pytest vision
uvicorn shifttwin_vision.service:app --port 8102 --reload   # localhost:8102/docs
```

You can start without a video or MediaPipe. The tests use a synthetic lift.

## Tasks, in order

| # | File | What to write | Tests |
|---|---|---|---|
| 1 | `landmarks.py` | CCTV clip to MediaPipe Pose world landmarks | Try it on an internet clip |
| 2 | `body.py` | Level the body, scale it to the worker's height, put the floor at 0, smooth the jitter | `test_body.py` |
| 3 | `lifts.py` | Find where each lift starts and ends | `test_measure.py` |
| 4 | `measure.py` | Median over all lifts, with a confidence for each number | `test_measure.py` |

## What CCTV changes

- **The camera looks down.** MediaPipe's "up" follows the camera, so a person
  standing straight looks like they are leaning. Use frames where the worker
  stands upright to find which way is really up, then turn every frame to match.
- **Other people walk through.** MediaPipe follows one person and may pick the
  wrong one. Crop to the station first, then keep following the same worker.
- **Frames are fewer and uneven.** Many systems record 15 a second or less. Use
  each frame's time, never its number.
- **The worker is small in the picture.** Crop before you run MediaPipe, not after.
- **Wide lenses bend the edges.** Say so in `warnings` when the worker is near one.

## Notes that will save you time

- **MediaPipe doesn't know real sizes.** Its output is roughly in metres, so
  scale it with the height the user types in.
- **MediaPipe's y axis points down.** Ours points up.
- **Find lifts from hand height and speed.** The hands stop at the pick, travel,
  then stop at the place.
- **Say when you aren't sure.** A low confidence with a clear warning is a good
  answer, because the user checks every number before we use it.
- **Don't estimate the load's weight.** A camera can't see it, so the user types
  it in.
- **Never save the footage.** `service.py` already deletes it. Keep it that way,
  and never try to work out who someone is.

## Done when

- No test in `vision/` is `xfailed` or `failed`.
- On the internet clips for the demo, it finds the right number of lifts and warns
  when it isn't sure.
- A 30-second clip takes under 60 seconds on a laptop.
