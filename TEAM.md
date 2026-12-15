# Who does what

Four people, four areas, no waiting. Each folder runs and tests on its own,
because unfinished parts answer with sample data.

| Person | Area | Folders | Start here |
|---|---|---|---|
| **Prayag** | The digital twin: scoring, shift replay and layout search. Also the website. | `engine/`, `contracts/`, `web/` | [engine/README.md](engine/README.md) |
| **Rishabh** | Computer vision: from CCTV footage to measurements | `vision/` | [vision/README.md](vision/README.md) |
| **Arnav** | Language AI, the API and putting it all online | `advisor/`, `api/` | [advisor/README.md](advisor/README.md), [api/README.md](api/README.md) |
| **Veer** | Everything that isn't code | `docs/` | [docs/README.md](docs/README.md) |

The first version is written and works together. Next come the two new parts
below, then putting it online (steps in [api/README.md](api/README.md)) and
everything in `docs/`.

## Now: two new parts

Today we follow one person who picks something up from low down. We are adding
**several people in one clip**, and **lowering and risky postures**.

| Person | Job | Files |
|---|---|---|
| **Rishabh** | Follow up to 3 people and measure each one | `vision/`: `landmarks.py`, `service.py` |
| **Arnav** | Find lowering as well as lifting. Add up the time spent in risky postures. | `vision/`: `lifts.py`. `engine/`: new `risky.py`, and one route in `service.py` |
| **Prayag** | The shapes both parts use, the screens for both, and the live view of the search | `contracts/`, `web/` |

The shapes are ready in [models.py](contracts/src/shifttwin_contracts/models.py),
so nobody waits for anybody. The website uses each new route as soon as it exists.

### Rishabh: several people

`POST /vision/people` takes the same form as `/vision/measure` and returns
`PeopleMeasurement`. Keep `/vision/measure` working as it is.

1. In `landmarks.py`, keep up to 3 people from the first look instead of only the
   biggest one. Follow each one in their own crop, the way `read_video` does now.
   Read the clip once, not once per person.
2. Two crops can land on the same person. When their boxes overlap for most of the
   clip, keep the bigger one.
3. Skip anyone seen for less than 3 seconds. They are walking past.
4. Measure each person with the existing `to_station_axes` and `measure`. Use the
   typed height for everyone. The website corrects each person's distances when the
   user types in their real height.
5. Label them `Worker 1`, `Worker 2`, `Worker 3` from left to right.
6. Fill `boxes` with two boxes a second, as fractions of the whole picture.

Done when one person gives the same numbers as `/vision/measure`, a clip with two
people gives two measurements, and 30 seconds of video takes under 2 minutes.

### Arnav: lowering and risky postures

**Lowering**, in `lifts.py`. A pick is found as a dip in hand height, so a high
pick with a low place is missed. Find those too, and return the same `Lift` with
`pick` before `place`. Nothing else has to change. Add a test that plays the
synthetic lift backwards.

**Risky postures**, in a new `engine/src/shifttwin_engine/risky.py`.
`POST /engine/posture` takes a `PostureRequest` and returns `PostureTime`.

1. Score about 5 frames a second with `angles` and `reba`, which already exist. Use
   `repetitive=False`.
2. Leave out frames with visibility under 0.5, and gaps longer than half a second.
   What we can't see is never counted as low risk.
3. Smooth the scores over about half a second, so one shaky frame doesn't count.
4. Add up the seconds at each level, with the back bent past 60 degrees, and with an
   upper arm above 90 degrees.
5. If no frame is clear enough, answer 422 with a plain sentence saying why.

Done when a person standing still is all low risk, a person bent right over is
not, and the seconds add up to the time we could see.

### Merging

Arnav first, then Rishabh, then the screens. Run the whole app after each one. A
part that isn't ready is left out, and the site works without it.

**What we promise on the site stays true:** we never say who someone is, and we
never rank workers. For a posture that isn't a lift we show the risk and do not
suggest a layout, because the search only understands lifts.

## Three rules

1. **Stay in your folders.** If no two people edit the same file, nobody gets a
   merge conflict.
2. **Modules talk only through `contracts/`.** The engine never imports from
   vision, and the website never imports from either.
3. **Changing a contract needs a message to the group first.** It affects
   everyone, so Prayag makes the change.

The website's design is final. Your live results will show up in it without any
changes to `web/`.

## Order of work

Everyone works on the same step at the same time.

| Step | Prayag | Rishabh | Arnav | Veer |
|---|---|---|---|---|
| **1. Basics** | LiFFT and NIOSH (done) | Read a CCTV clip, level and scale the body (done) | Turn site limits into ranges (done) | Update the deck, find internet clips |
| **2. Core** | Posture, REBA, replay (done) | Find lifts, measure the station (done) | Explain the fix in English (done) | Body sizes, competitor check |
| **3. Join** | Layout search, live scores on the site (done) | Confidence and warnings, test on internet clips (done) | Put the API and site online | Ergonomist check, demo script |
| **4. Polish** | Check the demo from start to finish | Awkward footage: dark, crowded, blocked view | Hindi (done), fine-tune on Adaption (done) | Rehearse, record a backup demo |

At the end of each step, everyone opens a pull request and we run the whole app
together once.

**If time runs short, cut in this order:** fine-tuning, Hindi, the report, turn
angle from CCTV. Never cut the replay or the optimiser. They are the demo.

## Who is waiting on whom

| From | To | What | Until it arrives |
|---|---|---|---|
| Veer | Rishabh | 2 or 3 internet clips | Use the synthetic lift in the tests |
| Veer | Prayag | Body sizes with a source | Use `contracts/examples/population.json` |
| Rishabh | Prayag | Measured layouts | Use `contracts/examples/lift_task.json` |
| Prayag | Arnav | Real results to explain | Use `contracts/examples/optimise_result.json` |
| Arnav | Veer | A live link | Run the site locally |

## Decisions still open

| Question | Who decides | Current default |
|---|---|---|
| What counts as "too much" in one shift? | Prayag and Veer | 50% LiFFT risk |
| Which three body sizes do we design for? | Veer | 150, 164 and 180 cm. Placeholders with no source yet. |
| What does the fine-tuned model do? | Arnav and Prayag | Turns site limits into ranges and explains the fix. Ranking stays with the optimiser. |
