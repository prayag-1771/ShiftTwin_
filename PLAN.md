# Plan: from hackathon prototype to the strongest entry

This plan covers the brief "take ShiftTwin from hackathon prototype to the strongest entry
in the room". It is based on an audit of the whole repo at `upstream/main` 1d3ac24 and on the
baseline in [docs/baseline.md](docs/baseline.md). No feature code is written until this plan
is approved.

## 1. Where the brief is wrong about the repo

The brief describes an older state of the repo. These claims are wrong, so the plan below
does not follow them.

| The brief says | What is actually there |
|---|---|
| Vision is stubs | All four files are written and run. `landmarks.py` crops around the worker, tracks the nearest box, uses frame timestamps and flags `near_edge`. `body.py` levels the body using upright frames, scales it to stature (shoulder height = 0.818 × stature) and puts the floor at 0. `lifts.py` finds lifts from dips in hand height. `measure.py` takes medians, gives each value a confidence and adds plain warnings. The weak spots are listed in section 2. |
| Add `vision/scripts/validate.py` | It already exists at `vision/src/shifttwin_vision/validate.py`. We keep it there and run it as `python -m shifttwin_vision.validate`. |
| The advisor is stubs | It is done and merged (PRs #4 and #6): rules-first limits, a model client, a check that rejects ungrounded model answers, English and Hindi explanations, a test that the text never promises safety, and a training pipeline. The rules score 450 of 500 (90.0%) on the held-out phrasings. |
| The API is "95 lines of CRUD" | It also mounts the engine, vision and advisor routes, has CORS from `WEB_ORIGINS`, a reset command, and returns 409 when a station is edited during a search. It has no jobs, rate limit, request IDs, JSON logs or database health check. |
| Deploy to Cloud Run in `asia-south1` | The team deployed to Render (free, Singapore), Neon and Vercel, because Cloud Run needs a billing card. Moving to Cloud Run would cost money, which the brief says to stop for. **We stay on Render.** Render has no min-instances setting, so demo day uses a wake-up call to `/health` instead. |
| Golden tests for LiFFT against Gallagher 2017 | Already there: `engine/tests/test_lifft.py` checks LiFFT against the worked example in Zelik 2022, Table 1. The REBA worked example is tested as well. **NIOSH has no golden test against the Applications Manual.** That is the real gap. |

These claims in the brief were checked and are correct:
- The Shoulder Tool: Bani Hani, Huangfu, Sesek, Schall, Davis and Gallagher, *Ergonomics*,
  doi:10.1080/00140139.2020.1811399. It was published online in August 2020 and appears in
  the 2021 volume.
- Ready Player Me shut down on 31 Jan 2026 after Netflix bought it.

The other licence claims (SMPL, Depth Anything V2 sizes, the SAM licence, MPFB 2, 3DSSPP)
are checked against each project's own page in the workstream that first uses them. Any
that turn out wrong are reported back, not worked around.

## 2. Module by module

"Stub" means `NotImplementedError`, `xfail`, or `"source": "sample"` served as if it were real.

| Module | Works | Stub | Weak | What will change |
|---|---|---|---|---|
| **contracts** | Pydantic models; NaN and infinity rejected; drift check in CI | none | No `schema_version`. `population` has no upper limit, so one request can tie the server up for minutes. Search ranges are copied in the engine and the advisor. | All changes are listed in section 4, in one PR. |
| **engine** | NIOSH, LiFFT, REBA, side-view posture model, NSGA-II search plus local search, replay. 88 tests. 1.6 to 3.15 s on 1 CPU. | none | No property tests. No NIOSH golden test. Only the back is modelled, and a station has only one task. No measure of uncertainty. | P0-5: Hypothesis property tests, NIOSH Applications Manual golden tests, profiling. P1: Monte Carlo bands, multiple tasks per station, The Shoulder Tool, a rotation planner. |
| **vision** | Crop, track, level, scale, find lifts, measure, warn, check the camera | `service.py` still returns sample data on `NotImplementedError`, and `tests/conftest.py` still marks tests xfail. Both are dead code now. | Smoothing is a moving-average filter, not One-Euro. No Kalman filter through occlusion. Visibility is per frame, not per joint. Lifts are found from dips only, so lowering tasks are missed, and rejected lifts are not listed. No camera parameters are returned. Timing on a 30-second clip is **not measured yet**. The pose model downloads on the first request, and two first uploads can race. | P0-1 upgrades the existing files (no rewrite), deletes the dead fallback, adds a synthetic clip with known answers, bakes the pose model into the Docker image, and adds an optional `accurate` extra. |
| **advisor** | Rules-first limits, the model client, the grounding check, EN and HI templates, the no-promise test, training data and scoring | none | Model output is not schema-constrained. The rules miss "there's no way to shift …" (the 10% they get wrong). Fine-tuned on Adaption, but the trained model is not connected. | Small: use `response_format` JSON schema where the provider supports it, fix the missed phrasing, read ranges from contracts. Tamil is dropped (no native speaker to check it). |
| **api** | CRUD, mounted module routes, CORS list, reset command, 409 on edits during a search | none | Video is processed inside the request (up to 180 s). No rate limit, request IDs, JSON logs or database health check. No HTTP reset route. | P0-3: video jobs, upload limits with a no-footage-left test, request IDs, JSON logs, a rate limit, `/health` that checks the database, a guarded reset route, and a deploy script for Render. |
| **web** | Every page from the design at commit `deb5907`, live API with an offline fallback, upload (synchronous), limits panel, reduced motion, pausing offscreen, aria labels | none | Upload has no progress bar. The pixel ratio is capped at 2 on every screen, and shadows stay on for phones. The colour-blind safety of the orange-to-teal gauge is not checked. `npm run types` is not in CI. | P0-4: job progress, the "check the numbers" step, lighter rendering on small screens, a colour-blind check. P1: bands, segment colours, the CCTV overlay, AR, ghost replay, the report. Every visual change ships with before and after screenshots. |
| **infra** | CI: Python tests per module, a container job at 1 CPU and 2 GB, a web job with lint, build and contract drift | none | No ruff, mypy, pre-commit, type check in CI or end-to-end test. The Dockerfile has a single stage. | P0-6: ruff, `mypy --strict` on contracts, engine and vision, types in CI, a Playwright end-to-end test of the demo script, a recorded backup video, and a multi-stage Docker build. |
| **docs** | Demo script, competitors, body sizes (placeholders), validation pages ("not measured yet") | none | The validation numbers are empty. | Fill in real numbers as they are measured, cite the related repos, keep "not measured yet" wherever it is true. |

## 3. Order of work

```
ws/infra (e2e test of today's demo, types in CI)   ← first, so "never break the demo" can be checked
   └─ ws/contracts (one PR, every change in section 4)
        ├─ ws/engine   (P0-5, then bands, tasks, shoulder, rotation)
        ├─ ws/vision   (P0-1, then camera output)
        └─ ws/advisor  (small; only needs the shared ranges)
             └─ ws/api (jobs need vision; rotation route needs engine)
                  └─ ws/web (needs the API jobs and the new fields)
ws/docs runs alongside, and is updated as each number is measured.
```

P0 is finished, and reported, before any P1 work starts. P2 is planned only if time is
left after P1.

## 4. Every contract change, in one place

All of them go in `ws/contracts` as one PR, made by Prayag or with his approval. Every new
field is optional or has a default, so stored stations and the files in
`contracts/examples/` still load. The PR regenerates `schema.json`, `contracts/examples/*`
and `web/src/contracts`.

| # | Change | Why | Needed by |
|---|---|---|---|
| C1 | `schema_version: int = 2` on `Station`, `OptimiseResult` and `VideoMeasurement` | The brief asks for it, and it lets old data be told apart | all |
| C2 | `population` gets `max_length=10` on `StationInput`, `AssessRequest` and `OptimiseRequest` | Audit finding 2: 90 workers take 32 s. About 0.35 s per worker puts 10 workers near 6 s, which is re-checked on 1 CPU before merging. | api |
| C3 | `SEARCH_RANGES` constant, moved from engine `RANGES` | Audit finding 8: the advisor copies it by hand | engine, advisor |
| C4 | `Measured.error: NonNegative \| None` (± in the same unit) | Monte Carlo bands need the size of the error, not only a confidence | vision, engine |
| C5 | `VideoMeasurement.visibility: dict[Joint, Fraction] \| None` | Per-joint visibility | vision, web |
| C6 | `VideoMeasurement.rejected: list[RejectedLift] = []`, where `RejectedLift` is `{seconds, reason}` | The brief asks for a list of rejected lifts with reasons | vision, web |
| C7 | `VideoMeasurement.camera: Camera \| None`, where `Camera` holds the intrinsics (`fx, fy, cx, cy, width, height`) and the extrinsics (`height_cm, tilt_deg`) | The CCTV overlay (P1-4) | vision, web |
| C8 | `VideoMeasurement.trajectory: list[PoseFrame] \| None` | Ghost replay (P1-7). These are joint positions only, never footage. | vision, web |
| C9 | `Job` = `{id, status: queued\|running\|done\|failed, progress: Fraction, result: VideoMeasurement \| None, error: str \| None}` | Video becomes a job | api, web |
| C10 | `Band` = `{low, mid, high}` (5th, 50th and 95th percentile). Added as `OptimiseResult.band_today` and `band_after: Band \| None`, and `ReplaySample.low` and `high: Fraction \| None` | Uncertainty bands | engine, web |
| C11 | `StationInput.extra_tasks: list[ExtraTask] = []`, where `ExtraTask` is `{name, task: LiftTask, layout: Layout}` | Multi-task jobs. `task` and `layout` stay the main task, so nothing old breaks. | engine, api, web |
| C12 | `WorkerAssessment.shoulder: ShiftLoad \| None` | The Shoulder Tool's daily dose, next to the back | engine, web |
| C13 | `RotationRequest` = `{station_ids, workers, hours}` and `RotationPlan` = `{slots: [{hour, worker, station_id}], max_risk}` | The rotation planner | engine, api, web |

Not in contracts, on purpose:
- The face-blurred still stays in the browser and is never sent to or stored by the API
  (see section 6).
- Segment colours need nothing new: `Reba` already carries the sub-scores.
- The AR model needs nothing new: it is a GLB file route, not a JSON model.

## 5. Branches and reviewers

Every branch starts from `upstream/main`. Each opens a PR to `prayag-1771/ShiftTwin` with
before and after screenshots for any visual change, and is merged only after its reviewer
approves. The Playwright end-to-end test is run before every push.

| Branch | Holds | Reviewer |
|---|---|---|
| `ws/infra` | ruff, mypy, pre-commit, types in CI, Playwright end-to-end test and recorded video, multi-stage Dockerfile with the pose model baked in | Prayag (CI touches everyone) |
| `ws/contracts` | Section 4, regenerated files | Prayag |
| `ws/engine` | P0-5, P1-1 bands, P1-2 tasks and shoulder, P1-3 rotation | Prayag |
| `ws/vision` | P0-1, `accurate` extra, camera output, dead fallback removed | Rishabh |
| `ws/advisor` | Schema-constrained output, missed phrasing, shared ranges | Arnav |
| `ws/api` | P0-3 | Arnav |
| `ws/web` | P0-4, P1-4 to P1-8 | Prayag |
| `ws/docs` | Validation numbers, related work, `THIRD_PARTY_NOTICES.md` | Veer |

`ws/contracts` is not in the brief's list. It is added so that the brief's own rule,
"change `contracts/` first, in one PR", can be followed.

## 6. Readings of the brief, recorded instead of asked

1. **Hosting stays on Render.** Section 1 explains why. The demo-day step is: run
   `python -m shifttwin_api.reset`, then call `/health` 2 minutes before the demo.
   `make deploy` becomes `scripts/deploy.sh`, which pushes and then waits until Render's
   `/health` answers. Render deploys on push, so the script never handles keys.
2. **Video jobs run in the API process.** A thread runs one job at a time, because pose
   detection peaks at about 240 MB and the server has 512 MB. Job state is a database row,
   so a restart marks jobs as failed instead of losing them. No Redis or Celery.
   Shortcut, noted in the code: this works for one instance only.
3. **The rate limit is in memory, per IP,** and applies to the write and compute routes.
   Shortcut, noted in the code: this works for one instance only.
4. **The reset route** is `POST /demo/reset`. It only works when the `DEMO_RESET_KEY`
   environment variable is set and the request sends the same key. The API has no logins,
   so an open reset route would let anyone wipe it.
5. **The face-blurred still is never stored.** The vision job returns it once, the browser
   keeps it in memory for the overlay and the printed report, and the API forgets it. Storing
   it would break "footage is never stored".
6. **Monte Carlo** runs on today's layout, the recommended layout and the drawn front
   (about 400 layouts), not on all 3,000. That keeps the optimiser inside 10 s. The
   recommended layout is the one that stays under the limit in at least 90% of the samples.
7. **The Shoulder Tool** is built only from the equations in the original paper. If the full
   text cannot be read (it is paywalled), it is dropped and reported, not guessed.
8. **The rotation planner** uses `scipy.optimize.milp`. That adds SciPy (BSD-3) to the engine.
   OR-Tools would be a much bigger install for a problem this small.
9. **NIOSH golden tests** use the worked examples in the Applications Manual (DHHS (NIOSH)
   94-110). They are typed in from the manual, with page numbers in the test.
10. **`mypy --strict`** treats the untyped OpenCV and MediaPipe imports as unknown, instead
    of writing stubs for them.
11. **The 30-second clip budget** is first measured on the synthetic clip, and then on a real
    clip once Rishabh records one. Until then it is "not measured yet".
12. **Fine-tuning** runs on Adaption: Qwen3.5-2B, 3,000 generated sentences, trained on
    15 December 2026 (56% wins against the base model). The script and
    the run record are in `advisor/training/adaption/`. The model got 5 of 100 held-out sentences fully right and the rules got 89 of the same 100, so the
    app uses the rules (90.0% on all 500).

## 7. Dropped or deferred

| Item | Decision | Why |
|---|---|---|
| Tamil | Dropped | No native speaker to check it, which the brief requires |
| DUET | Dropped | It needs a perceived-exertion rating typed in by a person, and we can't justify that input from CCTV |
| Cloud Run | Dropped | It costs money. Render already works. |
| Kalman gap-filling | Kept, but last in P0-1 | A One-Euro filter plus marking gaps as low confidence covers most of the value |
| `vision[accurate]` with Depth Anything V2 Small | Deferred to the end of P0 | The ArUco scale check comes first, because it is cheap and exact. Depth Anything is only added once its Small model card is confirmed as Apache-2.0. |
| All of P2 | Deferred | Only after P0 and P1 are done and tested, as the brief says |
| GVHMR, WHAM, 4D-Humans, OpenCap Monocular, SAM 3D Body | Research scripts only, if used at all | Their licences are SMPL or SAM, which can't ship |

## 8. Licences to confirm before first use

Each one is checked on its own repo or model card, then recorded in
`THIRD_PARTY_NOTICES.md`, in the branch that first adds it.

| Dependency | Licence we expect | Branch |
|---|---|---|
| Hypothesis | MPL-2.0 (test-only) | ws/engine |
| SciPy | BSD-3 | ws/engine |
| ruff, mypy | MIT | ws/infra |
| Playwright | Apache-2.0 | ws/infra |
| OpenCV ArUco (in `opencv-python-headless`) | Apache-2.0 | ws/vision |
| Depth Anything V2 **Small** only | Apache-2.0 (Base, Large and Giant are CC-BY-NC) | ws/vision |
| `@google/model-viewer` | Apache-2.0 | ws/web |
| three.js `GLTFExporter` and `USDZExporter` | MIT (already a dependency) | ws/web |
| A QR code library | to choose: MIT or similar | ws/web |
| The Shoulder Tool | The equations come from a paper. We cite it and do not copy code. | ws/engine |

## 9. What gets reported at the P0 stop

As section 7 of the brief asks:
- the PR text for each branch
- pasted test, lint and build output
- timing against every budget
- the real validation table, with "not measured yet" where that is true
- before and after screenshots
- the end-to-end video
- what was dropped, and why
