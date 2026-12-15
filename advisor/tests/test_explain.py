import re

import pytest

from shifttwin_advisor.explain import explain
from shifttwin_contracts import Language


def numbers(text: str) -> set[float]:
    return {float(n) for n in re.findall(r"\d+(?:\.\d+)?", text)}


def close_to_any(value: float, known: set[float]) -> bool:
    return any(abs(value - k) <= 0.5 for k in known)


@pytest.mark.parametrize("language", list(Language))
def test_every_number_comes_from_the_result(task, result, language):
    advice = explain(task, result, language)
    known = numbers(result.model_dump_json(exclude={"candidates"})) | numbers(task.model_dump_json())
    for change in result.changes:
        known.add(abs(change.after - change.before))
    said = numbers(" ".join([advice.headline, *advice.steps, advice.why]))
    assert said
    assert [n for n in said if not close_to_any(n, known)] == []


def test_every_change_gets_a_step(task, result):
    assert len(explain(task, result, Language.ENGLISH).steps) == len(result.changes)


def test_never_promises_that_nobody_gets_hurt(task, result):
    advice = explain(task, result, Language.ENGLISH)
    text = " ".join([advice.headline, *advice.steps, advice.why]).lower()
    for claim in ("prevent", "guarantee", "eliminate", "no injuries"):
        assert claim not in text


def test_hindi_is_in_hindi(task, result):
    advice = explain(task, result, Language.HINDI)
    assert re.search(r"[ऀ-ॿ]", advice.headline)
    assert advice.language == Language.HINDI


def test_works_without_a_model(task, result):
    assert explain(task, result, Language.ENGLISH).written_by == "rules"
