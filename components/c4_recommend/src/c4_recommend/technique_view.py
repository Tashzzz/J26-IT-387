"""
Technique view: draw the what-if technique change on the bowler's own skeleton (2-D).

The what-if check (whatif.py) says WHAT to change and HOW MUCH it lowers the risk, e.g.
"trunk side-bend 52 deg -> 35 deg: risk 63 -> 47". A coach or a school bowler cannot picture
"35 deg of trunk lateral flexion". This module takes the bowler's C1 keypoints at the moment the
angle was measured (release or front-foot contact), and returns two skeletons:

    actual     the bowler as recorded
    suggested  the same frame with ONE joint rotated by the what-if change (value -> target)

Only the body part that the angle is about is moved, about its own joint, so bone lengths stay the
same and the rest of the body is untouched:

    trunk_lateral_flexion_deg       upper body (head, shoulders, arms) about the mid-hip
    front_knee_flexion_*_deg        front shank + foot about the front knee

What is drawn and what is not (honest limits)
  * Only angles that lie in the image plane are drawn, i.e. only when C2 measured the feature in
    2-D from a suitable camera view (C2's `method` = "2d"): trunk side-bend from a front/rear camera,
    knee bend from a side camera. A 3-D (depth) estimate from one phone camera is too noisy to draw
    (C2 decisions, 21 Oct 2026: 2-D 14-28 deg vs 3-D 49-112 deg on the same clips).
  * Shoulder counter-rotation and hip-shoulder separation are rotations about the vertical axis
    (mostly depth). They cannot be drawn from one camera, so they are listed with a reason instead.
  * The change size is C2's (value -> target). It is applied to the raw frame, whose own angle can
    differ a little from C2's filtered value; both are returned.
  * `pivot` + `turn_deg` let the app animate the change (actual -> suggested) as the same rotation
    in small steps, so the animation shows nothing that the static drawing does not.
  * The suggested skeleton is a TARGET for coach review, not an instruction: technique changes are
    made gradually with a coach (see notes).

Pure geometry, no model and no randomness: same input -> same output.
"""
from __future__ import annotations

import math
from typing import Optional

from .whatif import ANGLE_LIMITS, ANGLE_TEXT, TWISTS, feature_confidence, technique_target

_KB: Optional[dict] = None


def classify(c2_rows: list) -> dict:
    from .action_type import classify as _classify   # local import: action_type uses coaching() from here
    return _classify(c2_rows)


def _kb() -> dict:
    global _KB
    if _KB is None:
        from .engine import load_kb
        _KB = load_kb()
    return _KB


def fix_plan_text(kb: Optional[dict] = None) -> dict:
    """Common Fix-it text (protect while changing, pain = stop and see a physio, when to check)."""
    fp = (kb or _kb()).get("fix_plan") or {}
    return {k: fp.get(k) for k in ("protect", "pain", "check_after")}


def coaching(feature: str, kb: Optional[dict] = None) -> dict:
    """Plain-language cue, coach-led practice drills and strength exercises for one feature (knowledge base)."""
    kb = kb or _kb()
    cue = (kb.get("technique_cues") or {}).get(feature) or {}
    rules = {r["id"]: r for r in kb.get("rules", [])}
    rule = rules.get(cue.get("rule")) or {}
    ex_rule = rules.get(cue.get("exercise_rule")) or {}
    exercises = []
    for eid in ex_rule.get("exercises", []):
        e = (kb.get("exercises") or {}).get(eid)
        if e:
            exercises.append({"id": eid, "name": e.get("name", eid), "dose": e.get("dose"), "targets": e.get("targets")})
    return {
        "bowler_title": cue.get("bowler_title"),
        # bowler Fix-it plan: which body part, why in plain words, the self-check question
        "body_part": cue.get("body_part"), "body_label": cue.get("body_label"),
        "why_plain": cue.get("why_plain"), "check_question": cue.get("check_question"),
        "cue": {k: cue[k] for k in ("do", "avoid", "feel") if cue.get(k)} or None,
        "practice": list(cue.get("practice") or []),
        "exercises": exercises,
        "exercise_plan": ex_rule.get("action"),
        "coach_note": rule.get("action"),
        "rule_id": rule.get("id"),
    }

# MediaPipe 33-landmark indices (contracts/README.md)
NOSE = 0
L_SHOULDER, R_SHOULDER = 11, 12
L_HIP, R_HIP = 23, 24
L_KNEE, R_KNEE = 25, 26
L_ANKLE, R_ANKLE = 27, 28
L_HEEL, R_HEEL = 29, 30
L_FOOT, R_FOOT = 31, 32
UPPER_BODY = list(range(0, 23))     # face, shoulders, arms, hands

# Lines drawn between keypoints (simplified MediaPipe skeleton: no face mesh, no fingers)
BONES = [
    (11, 12), (11, 13), (13, 15), (12, 14), (14, 16),          # shoulders + arms
    (11, 23), (12, 24), (23, 24),                              # trunk
    (23, 25), (25, 27), (27, 29), (29, 31), (27, 31),          # left leg
    (24, 26), (26, 28), (28, 30), (30, 32), (28, 32),          # right leg
]

EVENT_TOLERANCE = 1   # same as C2: if a keypoint is missing at the event frame, look +/- 1 frame

LABELS = {
    "trunk_lateral_flexion_deg": "Trunk side-bend at release",
    "front_knee_flexion_release_deg": "Front-knee bend at release",
    "front_knee_flexion_ffc_deg": "Front-knee bend at front-foot contact",
    "shoulder_counter_rotation_deg": "Shoulder counter-rotation",
    "hip_shoulder_separation_bfc_deg": "Hip-shoulder separation",
}
EVENT = {   # moment of the delivery each C2 feature is measured at (c2_biomech/features.py)
    "trunk_lateral_flexion_deg": "release",
    "front_knee_flexion_release_deg": "release",
    "front_knee_flexion_ffc_deg": "ffc",
}
DRAWABLE = {
    # feature -> camera views where the angle lies in the image plane (C2 features.VIEW_METHOD "2d")
    "trunk_lateral_flexion_deg": ("front", "rear"),
    "front_knee_flexion_release_deg": ("side",),
    "front_knee_flexion_ffc_deg": ("side",),
}
NOT_DRAWABLE = {
    "shoulder_counter_rotation_deg": "A phone can't measure this twist well, so it is not drawn on your body. "
                                     "The 3D figure below shows what the twist means, using your numbers.",
    "hip_shoulder_separation_bfc_deg": "A phone can't measure this twist well, so it is not drawn on your body. "
                                       "The 3D figure below shows what it means, using your numbers.",
}
NOTES = [
    "These angles are linked to back injury in research, but it is not proven that changing them prevents "
    "injury, and studies do not all agree. The target is a guide for your coach, not a guarantee.",
    "The green skeleton is a target for the coach to review, not an instruction to copy at once.",
    "Change technique step by step over several weeks with a coach - a sudden change can cause injury.",
    "Only the joint the advice is about is moved; the rest of the body is drawn as recorded.",
]


# ---------------------------------------------------------------------------
# 2-D geometry (image x to the right, y DOWN - MediaPipe / C1 convention)
# ---------------------------------------------------------------------------
Point = tuple[float, float]


def _sub(a: Point, b: Point) -> Point:
    return a[0] - b[0], a[1] - b[1]


def _angle_between(u: Point, v: Point) -> float:
    nu, nv = math.hypot(*u), math.hypot(*v)
    if nu < 1e-9 or nv < 1e-9:
        return float("nan")
    cos = max(-1.0, min(1.0, (u[0] * v[0] + u[1] * v[1]) / (nu * nv)))
    return math.degrees(math.acos(cos))


def _rotate(p: Point, centre: Point, deg: float) -> Point:
    t = math.radians(deg)
    dx, dy = p[0] - centre[0], p[1] - centre[1]
    return (centre[0] + dx * math.cos(t) - dy * math.sin(t),
            centre[1] + dx * math.sin(t) + dy * math.cos(t))


def _unit(v: Point) -> Point:
    n = math.hypot(*v)
    return (v[0] / n, v[1] / n) if n > 1e-9 else (0.0, -1.0)


def guide_angle(guide: dict, pts: list) -> float:
    """Angle between the guide's reference direction and vertex -> mean(ray keypoints), degrees."""
    ray = [pts[k] for k in guide["ray"]]
    end = (sum(p[0] for p in ray) / len(ray), sum(p[1] for p in ray) / len(ray))
    return _angle_between(tuple(guide["reference_dir"]), _sub(end, tuple(guide["vertex"])))


def _mid(a: Point, b: Point) -> Point:
    return (a[0] + b[0]) / 2.0, (a[1] + b[1]) / 2.0


def trunk_tilt(pts: list) -> float:
    """Trunk angle from the image vertical (same as C2 angles.trunk_tilt_2d), degrees >= 0."""
    trunk = _sub(_mid(pts[L_SHOULDER], pts[R_SHOULDER]), _mid(pts[L_HIP], pts[R_HIP]))
    return _angle_between(trunk, (0.0, -1.0))


def knee_flexion(pts: list, hip: int, knee: int, ankle: int) -> float:
    """180 - included hip-knee-ankle angle (same as C2 angles.knee_flexion): 0 = straight leg."""
    return 180.0 - _angle_between(_sub(pts[hip], pts[knee]), _sub(pts[ankle], pts[knee]))


def _front_leg(bowling_arm: str) -> dict:
    """A right-arm bowler lands on the LEFT foot at front-foot contact (C2 keypoints.sides)."""
    if bowling_arm == "left":
        return {"hip": R_HIP, "knee": R_KNEE, "ankle": R_ANKLE, "shank": [R_ANKLE, R_HEEL, R_FOOT]}
    return {"hip": L_HIP, "knee": L_KNEE, "ankle": L_ANKLE, "shank": [L_ANKLE, L_HEEL, L_FOOT]}


def _spec(feature: str, bowling_arm: str) -> dict:
    """Which keypoints are needed, which move, about which pivot, and how the angle is measured."""
    if feature == "trunk_lateral_flexion_deg":
        need = [L_SHOULDER, R_SHOULDER, L_HIP, R_HIP]
        return {"need": need, "moved": UPPER_BODY,
                "pivot": lambda p: _mid(p[L_HIP], p[R_HIP]), "measure": trunk_tilt,
                # angle guide: straight up from the mid-hip vs mid-hip -> mid-shoulder
                "reference": lambda p: (0.0, -1.0), "ray": [L_SHOULDER, R_SHOULDER],
                "reference_label": "upright"}
    leg = _front_leg(bowling_arm)
    return {"need": [leg["hip"], leg["knee"], leg["ankle"]], "moved": leg["shank"],
            "pivot": lambda p, k=leg["knee"]: p[k],
            "measure": lambda p, leg=leg: knee_flexion(p, leg["hip"], leg["knee"], leg["ankle"]),
            # angle guide: the thigh line carried on past the knee (= straight leg) vs knee -> ankle
            "reference": lambda p, leg=leg: _unit(_sub(p[leg["knee"]], p[leg["hip"]])), "ray": [leg["ankle"]],
            "reference_label": "straight leg"}


def _frame_points(frame: dict) -> list:
    """C1 frame -> 33 entries of (x, y) or None (missing keypoint)."""
    out = []
    for lm in (frame or {}).get("landmarks") or []:
        ok = isinstance(lm, (list, tuple)) and len(lm) >= 2 and all(
            isinstance(v, (int, float)) and math.isfinite(v) for v in lm[:2])
        out.append((float(lm[0]), float(lm[1])) if ok else None)
    return out + [None] * (33 - len(out))


def _find_frame(frames: list, frame_no: Optional[int], need: list) -> Optional[int]:
    """The event frame, or the nearest frame within +/- 1 where every needed keypoint is present."""
    if frame_no is None:
        return None
    for d in (0, -1, 1)[: 1 + 2 * EVENT_TOLERANCE]:
        i = frame_no + d
        if 0 <= i < len(frames):
            pts = _frame_points(frames[i])
            if all(pts[k] is not None for k in need):
                return i
    return None


def _round(pts: list) -> list:
    return [None if p is None else [round(p[0], 4), round(p[1], 4)] for p in pts]


# ---------------------------------------------------------------------------
# public API
# ---------------------------------------------------------------------------
def changes_from_breaches(c2_row: dict) -> list[dict]:
    """The technique changes the what-if check would test for this C2 row (same targets)."""
    out = []
    for feat, (fallback_limit, rule) in ANGLE_LIMITS.items():
        f = (c2_row.get("features") or {}).get(feat) or {}
        if f.get("value") is None or not f.get("breach"):
            continue
        limit = f.get("threshold") if f.get("threshold") is not None else fallback_limit
        out.append({"feature": feat, "target": technique_target(feat, float(limit), rule),
                    "limit": float(limit), "rule": rule})
    return out


def worst_rows(c2_rows: list) -> dict:
    """feature -> the C2 row with the worst breach of it (the row the what-if check uses)."""
    best: dict = {}
    for r in c2_rows or []:
        for feat, (fallback_limit, _rule) in ANGLE_LIMITS.items():
            f = (r.get("features") or {}).get(feat) or {}
            if f.get("value") is None or not f.get("breach"):
                continue
            limit = f.get("threshold") if f.get("threshold") is not None else fallback_limit
            gap = abs(f["value"] - limit)
            if feat not in best or gap > best[feat][0]:
                best[feat] = (gap, r)
    return {k: v[1] for k, v in best.items()}


CONFIDENCE_NOTE = {
    "good": "Measured in the camera's image plane from a suitable view: the most reliable kind of angle from one phone.",
    "limited": "Estimated from depth by one camera: treat it as approximate and check it on the video.",
    "low": "A phone can't measure this angle accurately. Check it on the video with your coach before you "
           "change anything.",
    "unknown": "The camera view of this angle is not known, so its accuracy is not known.",
}
EVIDENCE_EVENTS = (("bfc", "Back-foot contact"), ("ffc", "Front-foot contact"))
EVIDENCE_VIEWS = ("front", "rear")   # views where the shoulder and hip lines show their width
TWIST_TEXT = {
    "shoulder_counter_rotation_deg": "How far the shoulders turn away from the hips during the delivery stride",
    "hip_shoulder_separation_bfc_deg": "The angle between the hip line and the shoulder line at back-foot contact",
}


def _evidence(c1: Optional[dict], c2_row: dict) -> list:
    """The bowler's own 2-D skeleton at back-foot and front-foot contact, unchanged, so a coach can look at the
    shoulder line and hip line on the real frames. Nothing is moved or drawn on top. Front / rear views only."""
    if not c1:
        return []
    # From the side both shoulders and both hips overlap in the picture, so the frames show nothing of the twist.
    if str((c1.get("conditions") or {}).get("angle") or "") not in EVIDENCE_VIEWS:
        return []
    frames = c1.get("frames") or []
    events = c2_row.get("events") or {}
    need = [L_SHOULDER, R_SHOULDER, L_HIP, R_HIP]
    out = []
    for event, label in EVIDENCE_EVENTS:
        idx = _find_frame(frames, events.get(f"{event}_frame"), need)
        if idx is not None:
            out.append({"event": event, "label": label, "frame": idx, "points": _round(_frame_points(frames[idx]))})
    return out


def _top_view(feature: str, value, target, limit) -> Optional[dict]:
    """Numbers for the 3D illustration (a generic bowler whose shoulders turn by the angle against the hips).
    It explains what the twist IS using the bowler's numbers; it is not the bowler's body from the video."""
    if feature not in TWISTS or value is None or target is None:
        return None
    return {"now_deg": round(float(value), 1), "target_deg": round(float(target), 1),
            "limit_deg": None if limit is None else round(float(limit), 1),
            "caption": TWIST_TEXT.get(feature, "A twist about the vertical axis"),
            "schematic": True}


def _item(feature: str, c1: dict, c2_row: dict, change: dict, view: str) -> dict:
    f = (c2_row.get("features") or {}).get(feature) or {}
    value = f.get("value")
    target = change.get("target")
    # C4's stored C2 rows keep only value/threshold/breach, so fall back to C2's event for the feature
    event = f.get("event") or EVENT.get(feature)
    item = {
        "feature": feature,
        "label": f.get("label") or LABELS.get(feature, feature),
        "action": ANGLE_TEXT.get(feature, (LABELS.get(feature, feature), None))[0],
        "event": event, "frame": None,
        "value": value, "target": target,
        "limit": change.get("limit", f.get("threshold")), "rule": change.get("rule", f.get("rule")),
        "drawable": False, "reason": None,
        "drawn_before": None, "drawn_after": None,
        "actual": None, "suggested": None, "moved": [], "pivot": None, "turn_deg": None, "guide": None,
        "confidence": feature_confidence(feature, f), "evidence": [], "top_view": None,
        **coaching(feature),
    }
    item["confidence_note"] = CONFIDENCE_NOTE[item["confidence"]]

    if feature in NOT_DRAWABLE:
        item["reason"] = NOT_DRAWABLE[feature]
        item["evidence"] = _evidence(c1, c2_row)
        item["top_view"] = _top_view(feature, value, target, item["limit"])
        return item
    if feature not in DRAWABLE:
        item["reason"] = "This angle has no drawing yet."
        return item
    if value is None or target is None:
        item["reason"] = "No measured value for this angle in the delivery."
        return item
    method = f.get("method")
    good_view = view in DRAWABLE[feature]
    if (method is not None and method != "2d") or (method is None and not good_view):
        cams = " or ".join(DRAWABLE[feature])
        item["reason"] = (f"This angle can only be drawn from a {cams} camera; this video was filmed from "
                          f"'{view}'. The numbers above still apply.")
        return item

    events = c2_row.get("events") or {}
    frame_no = events.get(f"{event}_frame") if event else None
    frames = (c1 or {}).get("frames") or []
    spec = _spec(feature, (c1 or {}).get("bowling_arm") or c2_row.get("bowling_arm") or "right")
    idx = _find_frame(frames, frame_no, spec["need"])
    if idx is None:
        item["reason"] = ("The keypoints at this moment of the delivery are missing, so the body cannot be drawn."
                          if frame_no is not None else "The moment of the delivery (event frame) was not found.")
        return item

    pts = _frame_points(frames[idx])
    before = spec["measure"](pts)
    if not math.isfinite(before):
        item["reason"] = "The joint could not be measured on this frame."
        return item
    want = max(0.0, before + (float(target) - float(value)))    # apply C2's change size to the raw frame
    turn = abs(float(target) - float(value))
    pivot = spec["pivot"](pts)

    best = None
    for sign in (1.0, -1.0):                                     # the direction that reaches the target
        moved = list(pts)
        for k in spec["moved"]:
            if moved[k] is not None:
                moved[k] = _rotate(moved[k], pivot, sign * turn)
        after = spec["measure"](moved)
        if math.isfinite(after) and (best is None or abs(after - want) < abs(best[0] - want)):
            best = (after, moved, sign * turn)
    after, suggested, signed_turn = best

    item.update({
        "frame": idx, "drawable": True,
        "drawn_before": round(before, 1), "drawn_after": round(after, 1),
        "actual": _round(pts), "suggested": _round(suggested),
        "moved": [k for k in spec["moved"] if pts[k] is not None],
        # rotate `moved` about `pivot` by t * turn_deg (t = 0..1) to animate actual -> suggested exactly
        "pivot": [round(pivot[0], 4), round(pivot[1], 4)], "turn_deg": round(signed_turn, 3),
        # angle guide: draw a line from `vertex` along `reference_dir` and an arc to vertex -> mean(`ray`);
        # the arc's angle is the measured angle (drawn_before on `actual`, drawn_after on `suggested`)
        "guide": {"vertex": [round(pivot[0], 4), round(pivot[1], 4)],
                  "reference_dir": [round(c, 6) for c in spec["reference"](pts)],
                  "ray": list(spec["ray"]), "reference_label": spec["reference_label"]},
    })
    return item


def item_without_keypoints(feature: str, c2_row: dict, change: dict, reason: str) -> dict:
    """An item when the video's C1 keypoints are not available: numbers, confidence, cue and diagram, no drawing."""
    item = _item(feature, None, c2_row, change, "unknown")
    item.update({"drawable": False, "reason": NOT_DRAWABLE.get(feature, reason), "frame": None, "drawn_before": None, "drawn_after": None,
                 "actual": None, "suggested": None, "moved": [], "pivot": None, "turn_deg": None, "guide": None,
                 "evidence": []})
    return item


def build_view(c1: dict, c2_row: dict, changes: Optional[list] = None) -> dict:
    """Actual vs suggested skeleton for each technique change of one delivery.

    c1       C1 keypoints JSON of the delivery (contracts/c1_keypoints.schema.json)
    c2_row   C2 feature row of the SAME delivery (contracts/c2_features.schema.json)
    changes  [{"feature", "target"}]; default = the breached angles with the what-if check's targets
    """
    if not isinstance(c1, dict) or not isinstance(c1.get("frames"), list):
        raise ValueError("C1 keypoints must be a JSON object with a 'frames' list")
    if not isinstance(c2_row, dict) or not isinstance(c2_row.get("features"), dict):
        raise ValueError("C2 row must be a JSON object with 'features'")
    if c1.get("video_id") and c2_row.get("video_id") and c1["video_id"] != c2_row["video_id"]:
        raise ValueError(f"C1 video '{c1['video_id']}' and C2 video '{c2_row['video_id']}' are not the same delivery")

    changes = changes_from_breaches(c2_row) if changes is None else changes
    view = str((c1.get("conditions") or {}).get("angle") or "unknown")
    items = [_item(ch["feature"], c1, c2_row, ch, view) for ch in changes if ch.get("feature")]
    return {
        "video_id": c2_row.get("video_id") or c1.get("video_id"),
        "bowler_id": c2_row.get("bowler_id"),
        "bowling_arm": c1.get("bowling_arm"),
        "view": view,
        "items": items,
        "bones": [list(b) for b in BONES],
        "notes": list(NOTES),
        "action_type": classify([c2_row]),
        "fix_plan": fix_plan_text(),
    }
