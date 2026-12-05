"""Technique view: the what-if technique change drawn on the bowler's own 2-D skeleton."""
import json
import math
import sys
from datetime import date
from pathlib import Path

import pytest

from c4_recommend import technique_view as tv
from c4_recommend.whatif import ANGLE_LIMITS, candidate_actions, simulate, technique_target


# ---------------------------------------------------------------------------
# hand-made skeleton (image x right, y DOWN) - right-arm bowler, front leg = LEFT
# ---------------------------------------------------------------------------
def _pose(tilt_deg=45.0, knee_flex_deg=20.0):
    """A skeleton with a known trunk tilt and a known left-knee flexion."""
    p = [None] * 33
    p[tv.L_HIP], p[tv.R_HIP] = (-0.5, 0.0), (0.5, 0.0)
    t = math.radians(tilt_deg)
    mid_sh = (2.0 * math.sin(t), -2.0 * math.cos(t))                  # trunk 2 units long, leaning right
    p[tv.L_SHOULDER] = (mid_sh[0] - 0.6, mid_sh[1])
    p[tv.R_SHOULDER] = (mid_sh[0] + 0.6, mid_sh[1])
    p[13], p[15] = (p[11][0] - 0.3, p[11][1] + 0.8), (p[11][0] - 0.3, p[11][1] + 1.6)
    p[14], p[16] = (p[12][0] + 0.3, p[12][1] - 0.8), (p[12][0] + 0.3, p[12][1] - 1.6)
    p[tv.NOSE] = (mid_sh[0], mid_sh[1] - 0.5)
    p[tv.L_KNEE] = (-0.5, 1.8)                                         # thigh straight down
    k = math.radians(knee_flex_deg)                                    # shank bent forward by the flexion
    p[tv.L_ANKLE] = (-0.5 + 1.8 * math.sin(k), 1.8 + 1.8 * math.cos(k))
    p[tv.L_HEEL] = (p[tv.L_ANKLE][0] - 0.1, p[tv.L_ANKLE][1] + 0.1)
    p[tv.L_FOOT] = (p[tv.L_ANKLE][0] + 0.3, p[tv.L_ANKLE][1] + 0.1)
    p[tv.R_KNEE], p[tv.R_ANKLE] = (0.5, 1.8), (0.5, 3.6)
    return p


def _c1(pose, view, frame=5, n=10, video_id="CLIP_1", arm="right"):
    frames = []
    for i in range(n):
        lms = [None if q is None else [q[0], q[1], 0.0, 0.9] for q in pose] if i == frame else [None] * 33
        frames.append({"t": i / 60, "landmarks": lms})
    return {"video_id": video_id, "fps": 60, "bowling_arm": arm, "conditions": {"angle": view}, "frames": frames}


def _c2(video_id="CLIP_1", tlf=45.0, knee=20.0, tlf_method="2d", knee_method="2d", scr=None):
    feats = {
        "trunk_lateral_flexion_deg": {"value": tlf, "threshold": 40.0, "rule": "above", "breach": tlf > 40,
                                      "event": "release", "method": tlf_method},
        "front_knee_flexion_release_deg": {"value": knee, "threshold": 30.0, "rule": "below", "breach": knee < 30,
                                           "event": "release", "method": knee_method},
    }
    if scr is not None:
        feats["shoulder_counter_rotation_deg"] = {"value": scr, "threshold": 30.0, "breach": scr > 30,
                                                  "event": "bfc_to_ffc", "method": "3d"}
    return {"video_id": video_id, "bowler_id": "B01",
            "events": {"bfc_frame": 2, "ffc_frame": 4, "release_frame": 5}, "features": feats}


def _dist(a, b):
    return math.hypot(a[0] - b[0], a[1] - b[1])


def _item(view, feature):
    return next(i for i in view["items"] if i["feature"] == feature)


# ---------------------------------------------------------------------------
# geometry
# ---------------------------------------------------------------------------
def test_measures_match_the_constructed_pose():
    p = _pose(tilt_deg=45, knee_flex_deg=20)
    assert tv.trunk_tilt(p) == pytest.approx(45, abs=1e-6)
    assert tv.knee_flexion(p, tv.L_HIP, tv.L_KNEE, tv.L_ANKLE) == pytest.approx(20, abs=1e-6)


def test_trunk_change_is_drawn_from_a_front_camera():
    v = tv.build_view(_c1(_pose(45), "front"), _c2(tlf=45, knee=35))
    it = _item(v, "trunk_lateral_flexion_deg")
    assert it["drawable"] and it["reason"] is None
    assert it["target"] == technique_target("trunk_lateral_flexion_deg", 40.0, "above") == 35.0
    assert it["drawn_before"] == pytest.approx(45, abs=0.1)
    assert it["drawn_after"] == pytest.approx(35, abs=0.1)              # 45 -> 35, the what-if change
    assert it["frame"] == 5 and it["event"] == "release"


def test_only_the_upper_body_moves_and_bones_keep_their_length():
    v = tv.build_view(_c1(_pose(45), "front"), _c2(tlf=45, knee=35))
    it = _item(v, "trunk_lateral_flexion_deg")
    a, s = it["actual"], it["suggested"]
    for k in (tv.L_HIP, tv.R_HIP, tv.L_KNEE, tv.L_ANKLE, tv.R_KNEE, tv.R_ANKLE):
        assert a[k] == s[k]                                             # hips and legs untouched
    assert set(it["moved"]) <= set(tv.UPPER_BODY)
    moved = set(it["moved"])
    for i, j in v["bones"]:                                             # rigid parts keep their length
        if a[i] and a[j] and ((i in moved) == (j in moved)):
            assert _dist(a[i], a[j]) == pytest.approx(_dist(s[i], s[j]), abs=1e-3)


def test_knee_change_is_drawn_from_a_side_camera():
    v = tv.build_view(_c1(_pose(30, knee_flex_deg=20), "side"), _c2(tlf=30, knee=20, tlf_method="3d"))
    it = _item(v, "front_knee_flexion_release_deg")
    assert it["drawable"]
    assert it["target"] == 32.0                                         # 30 deg limit + 2 deg margin
    assert it["drawn_after"] == pytest.approx(32, abs=0.1)
    assert set(it["moved"]) == {tv.L_ANKLE, tv.L_HEEL, tv.L_FOOT}       # only the front shank + foot
    assert it["actual"][tv.L_KNEE] == it["suggested"][tv.L_KNEE]


def test_left_arm_bowler_moves_the_right_leg():
    p = _pose(30)
    p[tv.R_ANKLE] = (0.5 + 1.8 * math.sin(math.radians(20)), 1.8 + 1.8 * math.cos(math.radians(20)))
    p[tv.R_HEEL], p[tv.R_FOOT] = (p[tv.R_ANKLE][0], p[tv.R_ANKLE][1] + 0.1), (p[tv.R_ANKLE][0] + 0.3, p[tv.R_ANKLE][1])
    v = tv.build_view(_c1(p, "side", arm="left"), _c2(tlf=30, knee=20, tlf_method="3d"))
    it = _item(v, "front_knee_flexion_release_deg")
    assert it["drawable"] and set(it["moved"]) == {tv.R_ANKLE, tv.R_HEEL, tv.R_FOOT}
    assert it["drawn_after"] == pytest.approx(32, abs=0.1)


def test_change_size_comes_from_c2_not_the_raw_frame():
    """C2's value is filtered; the raw frame can differ. The drawing applies C2's change size (value -> target)."""
    v = tv.build_view(_c1(_pose(47), "front"), _c2(tlf=45, knee=35))   # frame 47, C2 says 45 -> 35 (-10)
    it = _item(v, "trunk_lateral_flexion_deg")
    assert it["drawn_before"] == pytest.approx(47, abs=0.1)
    assert it["drawn_after"] == pytest.approx(37, abs=0.1)


# ---------------------------------------------------------------------------
# honest limits: what is NOT drawn, and why
# ---------------------------------------------------------------------------
def test_angle_from_the_wrong_camera_is_not_drawn():
    v = tv.build_view(_c1(_pose(45), "side"), _c2(tlf=45, knee=35, tlf_method="3d"))
    it = _item(v, "trunk_lateral_flexion_deg")
    assert not it["drawable"] and "front or rear camera" in it["reason"]
    assert it["actual"] is None and it["value"] == 45 and it["target"] == 35   # numbers still given


def test_missing_method_falls_back_to_the_camera_view():
    c2 = _c2(tlf=45, knee=35)
    del c2["features"]["trunk_lateral_flexion_deg"]["method"]
    assert _item(tv.build_view(_c1(_pose(45), "front"), c2), "trunk_lateral_flexion_deg")["drawable"]
    assert not _item(tv.build_view(_c1(_pose(45), "side"), c2), "trunk_lateral_flexion_deg")["drawable"]


def test_twist_about_the_vertical_axis_is_listed_with_a_reason():
    v = tv.build_view(_c1(_pose(45), "front"), _c2(tlf=45, knee=35, scr=36))
    it = _item(v, "shoulder_counter_rotation_deg")
    assert not it["drawable"] and "twist" in it["reason"]
    assert it["target"] == 28.0


def test_missing_keypoints_at_the_event_are_reported_not_guessed():
    c1 = _c1(_pose(45), "front", frame=0)                               # body only on frame 0, event at 5
    it = _item(tv.build_view(c1, _c2(tlf=45, knee=35)), "trunk_lateral_flexion_deg")
    assert not it["drawable"] and "missing" in it["reason"]


def test_neighbouring_frame_is_used_when_the_event_frame_is_empty():
    c1 = _c1(_pose(45), "front", frame=6)                               # event 5, body on 6 (+1 tolerance)
    it = _item(tv.build_view(c1, _c2(tlf=45, knee=35)), "trunk_lateral_flexion_deg")
    assert it["drawable"] and it["frame"] == 6


def test_no_breach_means_nothing_to_draw():
    v = tv.build_view(_c1(_pose(35), "front"), _c2(tlf=35, knee=35))
    assert v["items"] == []


@pytest.mark.parametrize("c1,c2", [
    ("not json", {"features": {}}),
    ({"frames": "x"}, {"features": {}}),
    ({"frames": []}, None),
    ({"frames": []}, {"features": []}),
])
def test_bad_input_is_rejected(c1, c2):
    with pytest.raises(ValueError):
        tv.build_view(c1, c2)


def test_c1_and_c2_of_different_videos_are_rejected():
    with pytest.raises(ValueError, match="not the same delivery"):
        tv.build_view(_c1(_pose(45), "front", video_id="A"), _c2(video_id="B"))


def test_garbage_landmarks_do_not_crash():
    c1 = _c1(_pose(45), "front")
    c1["frames"][5]["landmarks"][tv.L_SHOULDER] = ["a", None]
    c1["frames"][5]["landmarks"][20] = [float("nan"), 1.0]
    it = _item(tv.build_view(c1, _c2(tlf=45, knee=35)), "trunk_lateral_flexion_deg")
    assert not it["drawable"]                                           # shoulder missing -> no guess


def test_same_input_same_output():
    a = tv.build_view(_c1(_pose(45), "front"), _c2(tlf=45, knee=35))
    b = tv.build_view(_c1(_pose(45), "front"), _c2(tlf=45, knee=35))
    assert json.dumps(a, sort_keys=True) == json.dumps(b, sort_keys=True)


# ---------------------------------------------------------------------------
# consistent with the what-if check
# ---------------------------------------------------------------------------
def test_targets_are_the_what_if_targets():
    row = _c2(tlf=52, knee=22, scr=36)
    drawn = {c["feature"]: c["target"] for c in tv.changes_from_breaches(row)}
    acts = {a.id: a for a in candidate_actions([], [row], None, date(2026, 12, 1))}
    for feat in ANGLE_LIMITS:
        assert acts[f"tech_{feat}"].detail["target"] == drawn[feat]


def test_what_if_scenarios_carry_the_technique_detail():
    row = _c2(tlf=52, knee=35)
    r = simulate({"bowler_id": "B01"}, [], [row], lambda a, w, c: 0.5, today=date(2026, 12, 1))
    tech = next(s for s in r["scenarios"] if s["id"] == "tech_trunk_lateral_flexion_deg")
    assert tech["technique"] == {"feature": "trunk_lateral_flexion_deg", "value": 52.0, "target": 35.0,
                                 "limit": 40.0, "rule": "above", "confidence": "good"}


def test_worst_row_is_chosen_like_the_what_if_check():
    rows = [_c2("V1", tlf=44, knee=35), _c2("V2", tlf=52, knee=35), _c2("V3", tlf=46, knee=22)]
    w = tv.worst_rows(rows)
    assert w["trunk_lateral_flexion_deg"]["video_id"] == "V2"
    assert w["front_knee_flexion_release_deg"]["video_id"] == "V3"


# ---------------------------------------------------------------------------
# against C2's own angle code on a synthetic delivery (skipped if C2 is not installed)
# ---------------------------------------------------------------------------
C2_SRC = Path(__file__).resolve().parents[2] / "c2_biomech" / "src"


def _c2_modules():
    if str(C2_SRC) not in sys.path:
        sys.path.insert(0, str(C2_SRC))
    pytest.importorskip("numpy")
    pytest.importorskip("scipy")
    pytest.importorskip("pandas")
    from c2_biomech import angles
    from c2_biomech.features import compute_features
    from c2_biomech.loader import from_c1_json
    from c2_biomech.synthetic import make_delivery
    return angles, compute_features, from_c1_json, make_delivery


def test_drawn_angles_agree_with_c2_angle_code():
    angles, compute_features, from_c1_json, make_delivery = _c2_modules()
    import numpy as np

    c1 = make_delivery(video_id="SYN_D01_front_10m")
    c1.pop("_truth")
    row, _ = compute_features(from_c1_json(c1), {})
    it = _item(tv.build_view(c1, row), "trunk_lateral_flexion_deg")
    assert it["drawable"]
    s = np.array([[p[0], p[1], 0.0] for p in it["suggested"]])
    c2_after = float(angles.trunk_tilt_2d(s[23], s[24], s[11], s[12]))
    assert c2_after == pytest.approx(it["drawn_after"], abs=0.2)
    assert c2_after == pytest.approx(it["drawn_before"] + it["target"] - it["value"], abs=0.2)


# ---------------------------------------------------------------------------
# animation: the app rotates `moved` about `pivot` by t * turn_deg (same formula as _rotate)
# ---------------------------------------------------------------------------
def _app_rotate(p, c, deg):
    t = math.radians(deg)
    dx, dy = p[0] - c[0], p[1] - c[1]
    return [c[0] + dx * math.cos(t) - dy * math.sin(t), c[1] + dx * math.sin(t) + dy * math.cos(t)]


@pytest.mark.parametrize("view,c2,feature,measure", [
    ("front", _c2(tlf=45, knee=35), "trunk_lateral_flexion_deg", lambda p: tv.trunk_tilt(p)),
    ("side", _c2(tlf=30, knee=20, tlf_method="3d"), "front_knee_flexion_release_deg",
     lambda p: tv.knee_flexion(p, tv.L_HIP, tv.L_KNEE, tv.L_ANKLE)),
])
def test_pivot_and_turn_reproduce_the_suggested_skeleton(view, c2, feature, measure):
    it = _item(tv.build_view(_c1(_pose(45 if view == "front" else 30), view), c2), feature)
    assert it["pivot"] is not None and it["turn_deg"] != 0
    end = [(_app_rotate(p, it["pivot"], it["turn_deg"]) if i in it["moved"] else p) for i, p in enumerate(it["actual"])]
    for a, b in zip(end, it["suggested"]):
        assert (a is None) == (b is None)
        if a is not None:
            assert a == pytest.approx(b, abs=2e-4)
    half = [(_app_rotate(p, it["pivot"], it["turn_deg"] / 2) if i in it["moved"] else p) for i, p in enumerate(it["actual"])]
    assert measure(half) == pytest.approx((it["drawn_before"] + it["drawn_after"]) / 2, abs=0.2)   # angle moves evenly


def test_not_drawn_items_have_no_animation_data():
    it = _item(tv.build_view(_c1(_pose(45), "side"), _c2(tlf=45, knee=35, tlf_method="3d")), "trunk_lateral_flexion_deg")
    assert it["pivot"] is None and it["turn_deg"] is None


# ---------------------------------------------------------------------------
# coaching cue, drills and angle guide
# ---------------------------------------------------------------------------
@pytest.mark.parametrize("feature", ["trunk_lateral_flexion_deg", "front_knee_flexion_release_deg",
                                     "front_knee_flexion_ffc_deg", "shoulder_counter_rotation_deg"])
def test_every_technique_feature_has_a_cue_drills_and_exercises(feature):
    c = tv.coaching(feature)
    assert c["cue"] and all(c["cue"].get(k) for k in ("do", "avoid", "feel"))
    assert c["bowler_title"] and "deg" not in c["bowler_title"] and "flexion" not in c["bowler_title"].lower()
    assert c["practice"] and all(p.get("name") and p.get("dose") for p in c["practice"])
    assert c["exercises"] and all(e["name"] and e["dose"] for e in c["exercises"])
    assert c["rule_id"] in {"BM-TLF", "BM-KNEE", "BM-SCR"} and c["coach_note"]


def test_unknown_feature_has_no_cue_but_does_not_crash():
    c = tv.coaching("not_a_feature")
    assert c["cue"] is None and c["practice"] == [] and c["exercises"] == []


def test_cue_is_given_even_when_the_angle_cannot_be_drawn():
    it = _item(tv.build_view(_c1(_pose(45), "front"), _c2(tlf=45, knee=35, scr=36)), "shoulder_counter_rotation_deg")
    assert not it["drawable"] and it["cue"]["do"] and it["practice"]
    assert it["guide"] is None


@pytest.mark.parametrize("view,c2,feature", [
    ("front", _c2(tlf=45, knee=35), "trunk_lateral_flexion_deg"),
    ("side", _c2(tlf=30, knee=20, tlf_method="3d"), "front_knee_flexion_release_deg"),
])
def test_angle_guide_measures_the_same_angle(view, c2, feature):
    """The arc the app draws (reference line vs ray) must show the drawn angle, before and after."""
    it = _item(tv.build_view(_c1(_pose(45 if view == "front" else 30), view), c2), feature)
    g = it["guide"]
    assert g and g["vertex"] == it["pivot"] and g["reference_label"]
    assert tv.guide_angle(g, it["actual"]) == pytest.approx(it["drawn_before"], abs=0.1)
    assert tv.guide_angle(g, it["suggested"]) == pytest.approx(it["drawn_after"], abs=0.1)
    assert math.hypot(*g["reference_dir"]) == pytest.approx(1.0, abs=1e-5)


def test_notes_say_the_injury_benefit_is_not_proven():
    notes = " ".join(tv.build_view(_c1(_pose(45), "front"), _c2(tlf=45, knee=35))["notes"]).lower()
    assert "not proven" in notes and "coach" in notes


def test_cues_do_not_claim_to_protect_the_back():
    """Cues describe the movement; the injury link is in the rule's evidence, not promised in a cue."""
    for feat in ("trunk_lateral_flexion_deg", "front_knee_flexion_release_deg", "front_knee_flexion_ffc_deg",
                 "shoulder_counter_rotation_deg"):
        text = " ".join(tv.coaching(feat)["cue"].values()).lower()
        assert "lower back" not in text and "spine" not in text and "injur" not in text and "prevent" not in text


# ---------------------------------------------------------------------------
# confidence, evidence frames and the top-view diagram (twists cannot be drawn from one camera)
# ---------------------------------------------------------------------------
from c4_recommend.whatif import feature_confidence  # noqa: E402


@pytest.mark.parametrize("feature,f,expected", [
    ("trunk_lateral_flexion_deg", {"method": "2d", "view_suitability": "good"}, "good"),
    ("trunk_lateral_flexion_deg", {"method": "3d", "view_suitability": "limited"}, "limited"),
    ("trunk_lateral_flexion_deg", {"method": "3d", "view_suitability": "poor"}, "low"),
    ("front_knee_flexion_release_deg", {"method": "2d", "reliable": False}, "low"),
    ("front_knee_flexion_release_deg", {}, "unknown"),
    ("shoulder_counter_rotation_deg", {"method": "2d", "view_suitability": "good"}, "low"),   # twist: always low
    ("hip_shoulder_separation_bfc_deg", {}, "low"),
])
def test_confidence_follows_c2_reliability(feature, f, expected):
    assert feature_confidence(feature, f) == expected


def _scr_c1_and_row(view="front"):
    c1 = _c1(_pose(30), view)
    for i in (2, 4):                                                    # body at BFC (2) and FFC (4) too
        c1["frames"][i] = {**c1["frames"][5]}
    return c1, _c2(tlf=30, knee=35, tlf_method="3d", scr=36)


def test_twist_gets_low_confidence_real_frames_and_a_schematic():
    c1, row = _scr_c1_and_row()
    it = _item(tv.build_view(c1, row), "shoulder_counter_rotation_deg")
    assert not it["drawable"] and it["confidence"] == "low" and "can't measure" in it["confidence_note"]
    assert [e["event"] for e in it["evidence"]] == ["bfc", "ffc"]
    assert [e["frame"] for e in it["evidence"]] == [2, 4]
    for e in it["evidence"]:                                            # the real keypoints, unchanged
        src = c1["frames"][e["frame"]]["landmarks"]
        for k in (tv.L_SHOULDER, tv.R_SHOULDER, tv.L_HIP, tv.R_HIP):
            assert e["points"][k] == pytest.approx(src[k][:2], abs=1e-4)
    tvw = it["top_view"]
    assert tvw["schematic"] is True and tvw["now_deg"] == 36 and tvw["target_deg"] == 28 and tvw["limit_deg"] == 30


def test_no_frames_means_no_evidence_but_still_a_schematic():
    c1, row = _scr_c1_and_row()
    for i in (1, 2, 3, 4, 5):
        c1["frames"][i] = {"t": 0, "landmarks": [None] * 33}
    it = _item(tv.build_view(c1, row), "shoulder_counter_rotation_deg")
    assert it["evidence"] == [] and it["top_view"] is not None


def test_drawn_angles_carry_their_confidence_and_no_schematic():
    v = tv.build_view(_c1(_pose(45), "front"), _c2(tlf=45, knee=35))
    it = _item(v, "trunk_lateral_flexion_deg")
    assert it["drawable"] and it["confidence"] == "good" and it["top_view"] is None and it["evidence"] == []


def test_item_without_keypoints_keeps_advice_and_schematic():
    row = _c2(tlf=50, knee=35, scr=36)
    ch = next(c for c in tv.changes_from_breaches(row) if c["feature"] == "shoulder_counter_rotation_deg")
    it = tv.item_without_keypoints("shoulder_counter_rotation_deg", row, ch, "not on server")
    assert "twist" in it["reason"]                              # the twist reason, not the server one
    assert it["top_view"] and it["cue"] and it["confidence"] == "low" and it["evidence"] == []
    ch = next(c for c in tv.changes_from_breaches(row) if c["feature"] == "trunk_lateral_flexion_deg")
    assert tv.item_without_keypoints("trunk_lateral_flexion_deg", row, ch, "not on server")["reason"] == "not on server"


def test_what_if_marks_twist_actions_low_confidence():
    row = _c2(tlf=30, knee=35, scr=36)
    r = simulate({"bowler_id": "B01"}, [], [row], lambda a, w, c: 0.5, today=date(2026, 12, 1))
    scr = next(s for s in r["scenarios"] if s["id"] == "tech_shoulder_counter_rotation_deg")
    assert scr["technique"]["confidence"] == "low"


def test_side_view_gives_no_evidence_frames():
    """From the side the shoulder and hip lines overlap, so the frames would show nothing of the twist."""
    c1, row = _scr_c1_and_row("side")
    it = _item(tv.build_view(c1, row), "shoulder_counter_rotation_deg")
    assert it["evidence"] == [] and it["top_view"] is not None



# ---------------------------------------------------------------------------
# bowler Fix-it plan: body part, plain why, self-check question; protect / pain text
# ---------------------------------------------------------------------------
@pytest.mark.parametrize("feature,part", [
    ("trunk_lateral_flexion_deg", "lower_back_lean"), ("front_knee_flexion_release_deg", "front_knee"),
    ("front_knee_flexion_ffc_deg", "front_knee"), ("shoulder_counter_rotation_deg", "lower_back_twist"),
    ("hip_shoulder_separation_bfc_deg", "lower_back_twist"),
])
def test_every_technique_feature_maps_to_a_body_part_in_plain_words(feature, part):
    c = tv.coaching(feature)
    assert c["body_part"] == part and c["body_label"]
    words = (c["why_plain"] + " " + c["check_question"]).lower()
    assert c["check_question"].endswith("?")
    for jargon in ("°", "flexion", "counter-rotation", "lateral"):
        assert jargon not in words


def test_fix_plan_says_stop_and_see_a_physio_if_it_hurts():
    fp = tv.build_view(_c1(_pose(45), "front"), _c2(tlf=45, knee=35))["fix_plan"]
    assert "physio" in fp["pain"].lower() and "stop" in fp["pain"].lower()
    assert fp["protect"] and fp["check_after"]
