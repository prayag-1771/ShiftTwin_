# advisor

Reads site limits in plain language, then explains the fix. **Owner: Arnav.**

```bash
pip install -e contracts -e "advisor[dev]"
pytest advisor
uvicorn shifttwin_advisor.service:app --port 8103 --reload   # localhost:8103/docs
```

## Tasks, in order

| # | File | What to write | Tests |
|---|---|---|---|
| 1 | `explain.py` | Clear steps in English and Hindi, from templates | `test_explain.py` |
| 2 | `limits.py` | Common phrases to ranges, with rules | `test_limits.py` |
| 3 | `model.py` | Call a chat model that answers in JSON | Your own |
| 4 | `training/` (new) | Training data, then a LoRA fine-tune on Adaption | Accuracy on held-out phrases |

## What the fine-tuned model is for

The optimiser already finds the best layout, so a model that ranks layouts could
only match it or be worse. Understanding people is the part formulas can't do:

> "We can't move the conveyor, and the bin can't go above 90 cm."
> becomes `place_height_cm` fixed at 80 and `pick_height_cm` at most 90.

Generate thousands of these pairs by picking random limits and writing each one
in many ways. Keep some sentence patterns only for testing. Report how often the
model gets every limit right, next to the same score for the rules.

## Using a model

The rules answer by default. To try a model first, set `MODEL_URL` (an
OpenAI-compatible API, the part before `/chat/completions`), `MODEL_NAME` and,
if it needs one, `MODEL_KEY`. Any failure, or advice with a number that is not in
the result, falls back to the rules.

## Training the limits model

```bash
python advisor/training/make_data.py   # data/train.jsonl (chat format) and data/test.jsonl
python advisor/training/evaluate.py    # scores the rules, and the model when MODEL_URL is set
```

The LoRA fine-tune runs on Adaption. [`training/adaption/`](training/adaption) has
the script, a sample of the data and the record of our run. To score the result,
serve the trained model, point `MODEL_URL` and `MODEL_NAME` at it and run
`evaluate.py` again. Test sentences use patterns that never appear in training.
The rules score 90.0% on them.

## Rules

- **The app must work with no key and no internet.** Write the rules first.
- **The model never calculates.** A test checks that every number in the advice
  comes from the result.
- **Never promise that nobody will get hurt.** A test checks for that too.
- **Report every phrase you couldn't read** in `not_understood`.

## Done when

- No test in `advisor/` is `xfailed` or `failed`.
- You have the model's accuracy and the rules' accuracy on the same test set.
- A Hindi speaker has read the Hindi text out loud and it sounds natural.
