"""Action type for the bowler (mixed / not mixed, Portus 2001 criteria) instead of degrees."""
import pytest

from c4_recommend.action_type import MIXED_AT, classify


def _row(vid="V1", scr=None, sep=None):
    f = {}
    if scr is not None:
        f["shoulder_counter_rotation_deg"] = {"value": scr, "threshold": 30.0, "breach": scr > 30}
    if sep is not None:
        f["hip_shoulder_separation_bfc_deg"] = {"value": sep, "threshold": 30.0, "breach": sep > 30}
    return {"video_id": vid, "bowler_id": "B01", "events": {}, "features": f}


@pytest.mark.parametrize("scr,sep,kind", [
    (34, 10, "mixed"),          # shoulder counter-rotation over
    (12, 31, "mixed"),          # hip-shoulder separation over
    (30, 0, "mixed"),           # "30 degrees or more" (Portus): exactly 30 is mixed
    (29.9, 29.9, "not_mixed"),
    (20, None, "not_mixed"),    # one angle is enough to say "not mixed" for that delivery
    (None, None, "unknown"),
])
def test_portus_mixed_rule(scr, sep, kind):
    r = classify([_row(scr=scr, sep=sep)])
    assert r["type"] == kind
    assert MIXED_AT == 30.0


def test_mixed_gives_plain_words_one_cue_one_drill_and_the_angles():
    r = classify([_row(scr=34, sep=12)])
    assert r["title"] == "Mixed action" and "same way" in r["target"]
    assert r["cue"] and r["drill"]["name"] and r["drill"]["dose"]
    by = {b["feature"]: b for b in r["because"]}
    assert by["shoulder_counter_rotation_deg"]["over"] and not by["hip_shoulder_separation_bfc_deg"]["over"]
    assert "°" not in r["summary"] and "°" not in r["target"]          # no degrees in the bowler's words


def test_always_low_confidence_and_honest_about_subtypes():
    r = classify([_row(scr=34)])
    assert r["confidence"] == "low" and "estimate" in r["confidence_note"]
    assert "not told apart" in r["subtype_note"] and "Portus" in r["source"]
    assert classify([])["confidence"] == "unknown"


def test_the_delivery_with_most_twist_decides():
    r = classify([_row("A", scr=20, sep=5), _row("B", scr=36, sep=8), _row("C", scr=25, sep=28)])
    assert r["type"] == "mixed" and r["video_id"] == "B"


def test_not_mixed_has_no_drill():
    r = classify([_row(scr=15, sep=10)])
    assert r["cue"] is None and r["drill"] is None and "Keep" in r["target"]


def test_why_says_link_not_cause():
    for scr in (34, 10):
        why = classify([_row(scr=scr)])["why"].lower()
        assert "cause" not in why and "prevent" not in why and "lowers" not in why
    assert "link" in classify([_row(scr=34)])["why"].lower()
    assert "film again" in classify([_row(scr=34)])["recheck"].lower()


@pytest.mark.parametrize("scr,kind", [(34, "mixed"), (10, "not_mixed"), (None, "unknown")])
def test_bowler_guide_uses_back_foot_and_chest_not_jargon(scr, kind):
    r = classify([_row(scr=scr)])
    assert r["type"] == kind and r["one_thing"] and r["steps"]
    words = " ".join([r["one_thing"], *r["steps"], r["check"] or ""]).lower()
    for jargon in ("°", "hip", "shoulder", "twist", "counter-rotation", "transverse"):
        assert jargon not in words
    if kind != "unknown":
        assert "back foot" in words and "chest" in words and "film" in words


def test_bowler_guide_comes_from_the_knowledge_base():
    """A coach can change the wording in knowledge_base.json without touching code."""
    kb = {"action_type_guide": {"mixed": {"one_thing": "COACH WORDS", "steps": ["a"], "check": "b"}}, "rules": []}
    r = classify([_row(scr=40)], kb=kb)
    assert r["one_thing"] == "COACH WORDS" and r["steps"] == ["a"] and r["check"] == "b"
