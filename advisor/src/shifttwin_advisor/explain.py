"""Explains a fix to the person who has to carry it out.

Every number in the text must come from the result it is given. The model never
calculates and never invents one.
"""

import json
import re

from pydantic import ValidationError

from shifttwin_contracts import Advice, Language, LayoutChange, LiftTask, OptimiseResult

from .model import ModelUnavailable, ask_json

# Words that promise nobody gets hurt. Lower risk is never no risk.
PROMISES = ("prevent", "guarantee", "eliminate", "no injur", "100% safe", "completely safe")

# (headline phrase, step) for each field, when the value goes up and when it goes down.
# {b} is before, {a} is after.
_EN = {
    ("pick_height_cm", "up"): ("raise the pick-up point", "Raise the pick-up point from {b} cm to {a} cm above the floor. A fixed stand under the load is enough."),
    ("pick_height_cm", "down"): ("lower the pick-up point", "Lower the pick-up point from {b} cm to {a} cm above the floor."),
    ("pick_distance_cm", "down"): ("bring the load closer", "Bring the load closer: {a} cm in front of the worker's feet, not {b} cm."),
    ("pick_distance_cm", "up"): ("move the load further out", "Move the load out to {a} cm in front of the worker's feet, from {b} cm."),
    ("place_height_cm", "up"): ("raise the put-down point", "Raise the put-down point from {b} cm to {a} cm above the floor."),
    ("place_height_cm", "down"): ("lower the put-down point", "Lower the put-down point from {b} cm to {a} cm above the floor."),
    ("place_distance_cm", "down"): ("step in to put the load down", "Let the worker step in, so the load is put down {a} cm in front of the feet, not {b} cm."),
    ("place_distance_cm", "up"): ("put the load down further out", "Put the load down {a} cm in front of the feet, not {b} cm."),
    ("turn_deg", "down"): ("cut the twist", "Cut the body twist from {b}° to {a}°: put the pick-up and put-down points closer together, or let the worker step round instead of twisting."),
    ("turn_deg", "up"): ("allow a little more twist", "The new layout has the worker twist {a}° instead of {b}°."),
}
_HI = {
    ("pick_height_cm", "up"): ("सामान उठाने की जगह ऊँची करें", "सामान उठाने की जगह की ऊँचाई {b} सेमी से बढ़ाकर {a} सेमी करें। नीचे एक पक्का स्टैंड रखना काफ़ी है।"),
    ("pick_height_cm", "down"): ("सामान उठाने की जगह नीची करें", "सामान उठाने की जगह की ऊँचाई {b} सेमी से घटाकर {a} सेमी करें।"),
    ("pick_distance_cm", "down"): ("सामान पास लाएँ", "सामान को पास लाएँ: कामगार के पैरों से {b} सेमी की जगह {a} सेमी दूर रखें।"),
    ("pick_distance_cm", "up"): ("सामान थोड़ा दूर रखें", "सामान को कामगार के पैरों से {b} सेमी की जगह {a} सेमी दूर रखें।"),
    ("place_height_cm", "up"): ("सामान रखने की जगह ऊँची करें", "सामान रखने की जगह की ऊँचाई {b} सेमी से बढ़ाकर {a} सेमी करें।"),
    ("place_height_cm", "down"): ("सामान रखने की जगह नीची करें", "सामान रखने की जगह की ऊँचाई {b} सेमी से घटाकर {a} सेमी करें।"),
    ("place_distance_cm", "down"): ("आगे बढ़कर सामान रखें", "कामगार एक कदम आगे बढ़कर सामान रखे, ताकि सामान पैरों से {b} सेमी की जगह {a} सेमी दूर रखा जाए।"),
    ("place_distance_cm", "up"): ("सामान थोड़ा दूर रखें", "सामान पैरों से {b} सेमी की जगह {a} सेमी दूर रखा जाए।"),
    ("turn_deg", "down"): ("कमर का मुड़ना कम करें", "कमर का मुड़ना {b}° से घटाकर {a}° करें: उठाने और रखने की जगह पास-पास रखें, या कामगार कमर मोड़ने की जगह पैरों से घूमे।"),
    ("turn_deg", "up"): ("कमर थोड़ी ज़्यादा मुड़ेगी", "नई व्यवस्था में कमर {b}° की जगह {a}° मुड़ेगी।"),
}
_TEXT = {
    Language.ENGLISH: {
        "and": " and ",
        "same_headline": "Keep the station as it is",
        "same_step": "Inside these limits, no other layout scored better than today's.",
        "li": "The lifting index goes from {b} to {a}",
        "li_unknown": "The lift is outside what the NIOSH equation covers, so it has no lifting index",
        "cut": ", and daily load on the lower back {dir} by {pct}% for the worst-off worker.",
        "down": "drops",
        "up": "rises",
        "sample": "Sample data.",
        "check": "Check the measurements at the station before changing anything.",
        "risk": "Lower risk is not zero risk. Keep asking workers about pain or strain.",
        "still_high": "Even after this change the load is above the NIOSH guideline. Look at a lighter load, a lifting aid or job rotation.",
    },
    Language.HINDI: {
        "and": " और ",
        "same_headline": "स्टेशन जैसा है वैसा ही रखें",
        "same_step": "इन सीमाओं के अंदर आज की व्यवस्था से बेहतर कोई व्यवस्था नहीं मिली।",
        "li": "लिफ़्टिंग इंडेक्स {b} से बदलकर {a} हो जाता है",
        "li_unknown": "यह उठाना NIOSH समीकरण के दायरे से बाहर है, इसलिए इसका लिफ़्टिंग इंडेक्स नहीं निकलता",
        "cut": ", और सबसे ज़्यादा प्रभावित कामगार की कमर पर रोज़ का बोझ {pct}% {dir}।",
        "down": "कम होता है",
        "up": "बढ़ता है",
        "sample": "यह नमूना डेटा है।",
        "check": "कुछ भी बदलने से पहले स्टेशन पर माप दोबारा जाँचें।",
        "risk": "जोखिम कम होने का मतलब जोखिम ख़त्म होना नहीं है। कामगारों से दर्द या खिंचाव के बारे में पूछते रहें।",
        "still_high": "इस बदलाव के बाद भी वज़न NIOSH की सीमा से ज़्यादा है। हल्का सामान, उठाने में मदद करने वाला उपकरण या काम की अदला-बदली पर विचार करें।",
    },
}


def _way(change: LayoutChange) -> str:
    return "up" if change.after > change.before else "down"


def _rules(task: LiftTask, result: OptimiseResult, language: Language) -> Advice:
    templates = _EN if language == Language.ENGLISH else _HI
    text = _TEXT[language]
    phrases, steps = [], []
    for change in result.changes:
        phrase, step = templates[(change.field, _way(change))]
        phrases.append(phrase)
        steps.append(step.format(b=f"{change.before:.0f}", a=f"{change.after:.0f}"))
    if phrases:
        headline = text["and"].join(phrases[:2])
        headline = headline[0].upper() + headline[1:]
    else:
        headline, steps = text["same_headline"], [text["same_step"]]

    before, after = result.before.niosh.lifting_index, result.after.niosh.lifting_index
    if before is None or after is None:
        why = text["li_unknown"]
    else:
        why = text["li"].format(b=f"{before:.2f}", a=f"{after:.2f}")
    cut = result.damage_cut_pct
    why += text["cut"].format(dir=text["down" if cut >= 0 else "up"], pct=f"{abs(cut):.0f}")

    caveats = [text["check"], text["risk"]]
    if result.source == "sample":
        caveats.insert(0, text["sample"])
    if after is None or after > 1:
        caveats.append(text["still_high"])
    return Advice(
        headline=headline, steps=steps, why=why, caveats=caveats,
        language=language, written_by="rules",
    )


def _numbers(text: str) -> set[float]:
    return {float(n) for n in re.findall(r"\d+(?:\.\d+)?", text)}


def _honest(advice: Advice, task: LiftTask, result: OptimiseResult) -> bool:
    """True when every number comes from the result or the task, and nothing
    promises that nobody gets hurt. The same checks the tests make."""
    known = _numbers(result.model_dump_json(exclude={"candidates"})) | _numbers(task.model_dump_json())
    known |= {abs(c.after - c.before) for c in result.changes}
    text = " ".join([advice.headline, *advice.steps, advice.why, *advice.caveats])
    return (
        len(advice.steps) == max(len(result.changes), 1)
        and all(any(abs(n - k) <= 0.5 for k in known) for n in _numbers(text))
        and not any(p in text.lower() for p in PROMISES)
    )


_SYSTEM = (
    "You explain a workstation change to a supervisor in short, plain sentences. "
    "Answer in JSON with keys headline (string), steps (one string per change, in order), "
    "why (string) and caveats (list of strings). Use only numbers that appear in the input. "
    "Never calculate a new number. Never promise that nobody will get hurt. "
    "Write in {language}."
)


def _from_model(task: LiftTask, result: OptimiseResult, language: Language) -> Advice | None:
    facts = {
        "changes": [c.model_dump() for c in result.changes],
        "lifting_index_before": result.before.niosh.lifting_index,
        "lifting_index_after": result.after.niosh.lifting_index,
        "damage_cut_pct": result.damage_cut_pct,
        "load_kg": task.load_kg,
        "sample_data": result.source == "sample",
    }
    name = "English" if language == Language.ENGLISH else "Hindi, in Devanagari script"
    try:
        answer = ask_json(_SYSTEM.format(language=name), json.dumps(facts))
        advice = Advice.model_validate(answer | {"language": language, "written_by": "model"})
    except (ModelUnavailable, ValidationError, TypeError):
        return None
    return advice if _honest(advice, task, result) else None


def explain(task: LiftTask, result: OptimiseResult, language: Language) -> Advice:
    """The model's wording when it is set up and passes every check, else the rules'."""
    return _from_model(task, result, language) or _rules(task, result, language)
