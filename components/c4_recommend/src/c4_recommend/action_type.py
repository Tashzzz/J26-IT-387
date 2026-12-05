"""
Bowling action type for the bowler: "mixed" or "not mixed", instead of degrees.

School bowlers and coaches talk about action TYPES (side-on, front-on, semi-open, mixed), not about
34 degrees of shoulder counter-rotation. The mixed action is the one linked to lower-back stress
injury, and it can be decided from two angles C2 already reports:

    Mixed = hip-shoulder separation of 30 deg or more at back-foot contact,
            OR shoulder counter-rotation of 30 deg or more
    (Portus, ISBS 2001; four-type scheme from Elliott et al. 1992 and ACB 1998.
     C2's thresholds use the same 30 deg - Portus et al. 2004.)

What is NOT done, on purpose: side-on vs semi-open vs front-on also needs the shoulder angle at
back-foot contact in the transverse plane (<210, 210-240, >240 deg). That is a depth measurement one
phone camera cannot make well, so the three "not mixed" types are not told apart.

Both angles are twists about the vertical axis, which C2 rates "poor" from one camera, so the result
is always a low-confidence estimate: shown as such, and to be checked on video with a coach.
"""
from __future__ import annotations

from typing import Optional

MIXED_AT = 30.0   # degrees, "30 deg or more" (Portus 2001)
FEATURES = {
    "shoulder_counter_rotation_deg": "Shoulder twist during the delivery stride",
    "hip_shoulder_separation_bfc_deg": "Hips and shoulders pointing different ways at back-foot contact",
}
SOURCE = ("Portus (2001), ISBS: mixed = hip-shoulder separation of 30° or more at back-foot contact, "
          "or shoulder counter-rotation of 30° or more (scheme from Elliott et al. 1992; ACB 1998)")

TEXT = {
    "mixed": {
        "title": "Mixed action",
        "summary": "Your hips and shoulders point different ways when your back foot lands, or your shoulders twist "
                   "back against your hips. Coaches call this a mixed action.",
        "target": "Get your hips and shoulders pointing the same way: both side-on, or both front-on.",
        "why": "In research, young fast bowlers with a mixed action had more lower-back stress injuries. "
               "That is a link found in research, not a promise.",
    },
    "not_mixed": {
        "title": "No mixed action found",
        "summary": "Your hips and shoulders look like they point the same way. Keep it like that.",
        "target": "Keep your hips and shoulders turning together.",
        "why": "Hips and shoulders turning together is the action type with the least twist on the lower back.",
    },
    "unknown": {
        "title": "Action type not known",
        "summary": "The video did not give the two angles needed to tell the action type.",
        "target": "Film the delivery again; a camera from behind or in front shows the hips and shoulders best.",
        "why": "Without the two angles the app cannot say whether your action is mixed.",
    },
}
RECHECK = "Practise for about two weeks, then film again to see if it has changed."
CONFIDENCE_NOTE = ("Both angles are twists that one phone camera cannot measure accurately, so this is an estimate. "
                   "Check it on the video with your coach.")
SUBTYPE_NOTE = ("Side-on, semi-open and front-on are not told apart: that needs the shoulder angle at back-foot "
                "contact, which one phone cannot measure well.")


def _value(row: dict, feature: str) -> Optional[float]:
    v = ((row.get("features") or {}).get(feature) or {}).get("value")
    return float(v) if isinstance(v, (int, float)) else None


def classify(c2_rows: list, kb: Optional[dict] = None) -> dict:
    """Action type from the bowler's C2 rows. The delivery with the most twist decides (as the model check
    uses the worst breach). Returns type, plain text, the angles behind it, confidence and source."""
    best = None   # (largest of the two angles, row)
    for r in c2_rows or []:
        vals = [v for v in (_value(r, f) for f in FEATURES) if v is not None]
        if vals and (best is None or max(vals) > best[0]):
            best = (max(vals), r)

    if best is None:
        kind, row, because = "unknown", {}, []
    else:
        row = best[1]
        because = []
        for f, label in FEATURES.items():
            v = _value(row, f)
            if v is not None:
                because.append({"feature": f, "label": label, "value": round(v, 1), "limit": MIXED_AT,
                                "over": v >= MIXED_AT})
        kind = "mixed" if any(b["over"] for b in because) else "not_mixed"

    out = {"type": kind, **TEXT[kind], "because": because, "video_id": row.get("video_id"),
           "confidence": "low" if kind != "unknown" else "unknown",
           "confidence_note": CONFIDENCE_NOTE, "subtype_note": SUBTYPE_NOTE, "source": SOURCE,
           "cue": None, "drill": None, "recheck": RECHECK}
    # bowler mode: one thing to do, practice steps and a self-check, in words about the back foot and chest
    # (knowledge_base.json -> action_type_guide, DRAFT for a coach to check)
    if kb is None:
        from .engine import load_kb
        kb = load_kb()
    g = (kb.get("action_type_guide") or {}).get(kind) or {}
    out.update({"one_thing": g.get("one_thing"), "steps": list(g.get("steps") or []), "check": g.get("check")})
    if kind == "mixed":                  # one cue and one drill for the coach view, from the knowledge base
        from .technique_view import coaching
        c = coaching("shoulder_counter_rotation_deg", kb)
        out["cue"] = (c.get("cue") or {}).get("feel") or (c.get("cue") or {}).get("do")
        out["drill"] = (c.get("practice") or [None])[0]
    return out
