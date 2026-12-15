"""Fine-tunes the limits model on Adaption (adaptionlabs.ai) with AutoScientist.

    pip install "adaption>=0.21"                           # ADAPTION_API_KEY must be set
    python advisor/training/make_data.py                   # writes data/train.jsonl
    python advisor/training/adaption/tune.py prepare       # data/adaption_train.csv and sample.csv
    python advisor/training/adaption/tune.py upload        # sends the file, keeps its id in run.json
    python advisor/training/adaption/tune.py train         # starts a run. This spends credits.
    python advisor/training/adaption/tune.py status        # reads the run back into run.json
    python advisor/training/adaption/tune.py download      # data/limits-model.tgz, once it has succeeded

The held-out test sentences are never uploaded.
"""

import csv
import json
import sys
import time
from pathlib import Path

HERE = Path(__file__).parent
DATA = HERE.parent / "data"
TABLE, RECORD = DATA / "adaption_train.csv", HERE / "run.json"
NAME = "shifttwin-read-my-limits.csv"
MODEL = "Qwen/Qwen3.5-2B"  # the smallest one AutoScientist offers


def record() -> dict:
    return json.loads(RECORD.read_text(encoding="utf-8")) if RECORD.exists() else {}


def keep(**facts) -> None:
    RECORD.write_text(json.dumps(record() | facts, indent=2) + "\n", encoding="utf-8")


def client():
    from adaption import Adaption  # reads ADAPTION_API_KEY

    return Adaption()


def write(path: Path, rows: list[tuple[str, str]]) -> None:
    with open(path, "w", newline="", encoding="utf-8") as file:
        csv.writer(file).writerows([("prompt", "completion"), *rows])


def prepare() -> None:
    """One prompt and one answer per row. The instructions go in front of the manager's sentence."""
    rows = []
    for line in open(DATA / "train.jsonl", encoding="utf-8"):
        said = {m["role"]: m["content"] for m in json.loads(line)["messages"]}
        rows.append((f"{said['system']}\n\n{said['user']}", said["assistant"]))
    write(TABLE, rows)
    write(HERE / "sample.csv", rows[:10])
    print(f"{len(rows)} rows in {TABLE}")


def upload() -> None:
    adaption = client()
    named = TABLE.with_name(NAME)
    named.write_bytes(TABLE.read_bytes())
    sent = adaption.datasets.upload_file(
        str(named), processing_mode="raw", column_mapping={"prompt": "prompt", "completion": "completion"})
    while not (state := adaption.datasets.get_status(sent.dataset_id)).row_count:
        if state.status == "failed":
            sys.exit(f"Adaption could not read the file: {state.error_data}")
        time.sleep(5)
    keep(dataset_id=sent.dataset_id, dataset_rows=state.row_count)
    print(f"{state.row_count} rows uploaded")


def train() -> None:
    if record().get("run_id"):
        sys.exit("run.json already holds a run. Delete its run_id to pay for another one.")
    run = client().autoscientist.create(
        dataset_id=record()["dataset_id"], model=MODEL, augmentation_domain_rows=0, augmentation_general_rows=0)
    keep(run_id=run.id)
    status()


def status() -> None:
    run = client().autoscientist.get(record()["run_id"]).model_dump(mode="json")
    best = {k: v for k, v in (run["best_hyperparams"] or {}).items() if v is not None}
    keep(**{k: run[k] for k in ("model", "status", "created_at", "completed_at", "iterations_completed",
                                "max_iterations", "target_win_rate", "best_win_rate", "error")},
         best_hyperparams=best or None)
    print(RECORD.read_text(encoding="utf-8"))


def download() -> None:
    run_id, adaption = record()["run_id"], client()
    if not adaption.autoscientist.get(run_id).download_available:
        sys.exit("There is no trained model to download yet.")
    with adaption.autoscientist.with_streaming_response.download(run_id) as answer:
        answer.stream_to_file(DATA / "limits-model.tgz")
    print(DATA / "limits-model.tgz")


if __name__ == "__main__":
    steps = {step.__name__: step for step in (prepare, upload, train, status, download)}
    if len(sys.argv) != 2 or sys.argv[1] not in steps:
        sys.exit(__doc__)
    steps[sys.argv[1]]()
