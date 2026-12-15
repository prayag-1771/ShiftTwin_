"""A model's answer is used only when it passes the same checks as the rules.
These fake the model, so no key or network is needed."""

from importlib import import_module

import pytest

from shifttwin_advisor.explain import explain
from shifttwin_advisor.limits import parse_limits
from shifttwin_contracts import Language

# import_module, because the package names a function "explain" too
explain_module = import_module("shifttwin_advisor.explain")
limits_module = import_module("shifttwin_advisor.limits")

GOOD = {
    "headline": "Raise the bin",
    "steps": ["Raise it to 50 cm.", "Bring it to 26 cm.", "Place at 25 cm.", "Twist 45°."],
    "why": "The lifting index goes from 2.12 to 1.00.",
    "caveats": [],
}


def fake_model(monkeypatch, module, answer):
    monkeypatch.setattr(module, "ask_json", lambda system, user: answer)


def test_good_model_advice_is_used(monkeypatch, task, result):
    fake_model(monkeypatch, explain_module, GOOD)
    assert explain(task, result, Language.ENGLISH).written_by == "model"


@pytest.mark.parametrize("why", ["Injuries fall by 37%.", "This will prevent injuries."])
def test_invented_numbers_and_promises_fall_back_to_rules(monkeypatch, task, result, why):
    fake_model(monkeypatch, explain_module, GOOD | {"why": why})
    assert explain(task, result, Language.ENGLISH).written_by == "rules"


def test_model_limits_with_a_guessed_number_fall_back_to_rules(monkeypatch, task):
    guessed = {"limits": {"place_height_cm": {"min": 63, "max": 63}}, "understood": [], "not_understood": []}
    fake_model(monkeypatch, limits_module, guessed)
    parsed = parse_limits("We can't move the conveyor", task)
    assert parsed.written_by == "rules"
    assert parsed.limits.place_height_cm.max == 80


def test_model_limits_from_the_text_are_used(monkeypatch, task):
    said = {"limits": {"pick_height_cm": {"min": 0, "max": 90}}, "understood": [], "not_understood": []}
    fake_model(monkeypatch, limits_module, said)
    assert parse_limits("there's no way the bin goes past 0.9 m", task).written_by == "model"
