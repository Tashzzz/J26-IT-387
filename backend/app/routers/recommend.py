"""C4 router (owner: Rathnayaka).

Personalised, explainable prevention plans. Logic lives in components/c4_recommend.

Endpoints (all under /recommend)
    GET  /ping                              health check
    GET  /knowledge-base                    rules + sources (every rule is traceable)

    Key function 2 - athlete profile, workload log, dashboard
    GET  /athletes                          list athlete profiles (anonymised codes)
    POST /athletes                          create profile
    GET  /athletes/{id}                     get profile
    PUT  /athletes/{id}                     update profile
    GET  /athletes/{id}/workloads           workload log
    POST /athletes/{id}/workloads           log a session
    DELETE /workloads/{wid}                 delete a session

    Integration - C3 / C2 hand their outputs to C4
    POST /athletes/{id}/upstream            body {c3: <c3_risk JSON>, c2: [<c2 feature rows>]}
    GET  /athletes/{id}/upstream            what C4 last received

    Key function 1 - recommendation engine
    POST /athletes/{id}/plan                generate + save plan (uses stored upstream)
    GET  /athletes/{id}/plans               plan history (FR10)
    GET  /plans/{pid}                       one plan + its feedback
    POST /plans/{pid}/feedback              coach / physio feedback or override (FR11)
    POST /from-c3                           stateless: profile + workload + C3/C2 JSON -> plan

    Model-guided check (research extension)
    POST /athletes/{id}/whatif              ask C3's risk model how much each plan action would
                                            lower the risk; ranks actions + best combination.
                                            503 when the C3 model is not available.
    POST /athletes/{id}/week-plan           week planner: next week's overs chosen by simulating candidate
                                            weeks with C3's model (?mode=tradeoff|keep_bowling|lower_risk|state)
    POST /week-plan                         stateless version (body as /from-c3)

    Technique view (explains the what-if technique actions as a picture)
    POST /athletes/{id}/technique-view      actual vs suggested 2-D skeleton for each breached technique angle,
                                            drawn on the bowler's own C1 keypoints (found by video_id)
    POST /technique-view                    stateless: body {c1: <C1 keypoints JSON>, c2: <C2 row>, changes?}
    GET  /technique-view/demo               synthetic front + side deliveries (labelled synthetic)

    POST /demo/reset                        reseed the 3 synthetic demo bowlers
"""

import json
import sys
from datetime import date
from pathlib import Path
from typing import Optional

from fastapi import APIRouter, Body, HTTPException

from app import cloud

# Use the installed package (pip install -e components/c4_recommend); fall back to the
# monorepo source folder so the API also runs without installing it.
try:
    import c4_recommend  # noqa: F401
except ImportError:
    sys.path.insert(0, str(Path(__file__).resolve().parents[3] / "components" / "c4_recommend" / "src"))

from c4_recommend import store  # noqa: E402
from c4_recommend.engine import generate_plan, load_kb  # noqa: E402
from c4_recommend.whatif import simulate  # noqa: E402
from c4_recommend import weekplan  # noqa: E402
from c4_recommend import technique_view  # noqa: E402
from c4_recommend.models import (  # noqa: E402
    Athlete, AthleteCreate, Feedback, FeedbackCreate, PreventionPlan,
    StatelessRequest, UpstreamInput, WeekPlanResult, Workload, WorkloadCreate,
)

router = APIRouter()
KB = load_kb()
store.init_db()
if not store.list_athletes():
    from c4_recommend.seed import seed
    seed()


def _athlete_or_404(aid: int) -> dict:
    a = store.get_athlete(aid)
    if not a:
        raise HTTPException(404, f"Athlete {aid} not found")
    return a


@router.get("/ping")
def ping():
    return {"component": "C4", "status": "ok", "engine_version": KB["version"], "rules": len(KB["rules"])}


@router.get("/knowledge-base")
def knowledge_base():
    return KB


# --- athletes ----------------------------------------------------------------
@router.get("/athletes", response_model=list[Athlete])
def list_athletes():
    return store.list_athletes()


@router.post("/athletes", response_model=Athlete, status_code=201)
def create_athlete(body: AthleteCreate):
    if any(a["bowler_id"] == body.bowler_id for a in store.list_athletes()):
        raise HTTPException(409, f"Bowler {body.bowler_id} already exists")
    aid = store.create_athlete(body.model_dump(mode="json"))
    cloud.c4_athlete(aid)
    return {"id": aid, **body.model_dump()}


@router.get("/athletes/{aid}", response_model=Athlete)
def get_athlete(aid: int):
    return _athlete_or_404(aid)


@router.put("/athletes/{aid}", response_model=Athlete)
def update_athlete(aid: int, body: AthleteCreate):
    _athlete_or_404(aid)
    store.update_athlete(aid, body.model_dump(mode="json"))
    cloud.c4_athlete(aid)
    return {"id": aid, **body.model_dump()}


# --- workloads ---------------------------------------------------------------
@router.get("/athletes/{aid}/workloads", response_model=list[Workload])
def list_workloads(aid: int):
    _athlete_or_404(aid)
    return store.list_workloads(aid)


@router.post("/athletes/{aid}/workloads", response_model=Workload, status_code=201)
def add_workload(aid: int, body: WorkloadCreate):
    _athlete_or_404(aid)
    wid = store.add_workload(aid, body.model_dump(mode="json"))
    cloud.c4_workload(aid, {"id": wid, "athlete_id": aid, **body.model_dump(mode="json")})
    return {"id": wid, "athlete_id": aid, **body.model_dump()}


@router.delete("/workloads/{wid}", status_code=204)
def delete_workload(wid: int):
    with store.conn() as c:
        row = c.execute("SELECT athlete_id FROM workloads WHERE id=?", (wid,)).fetchone()
    if not store.delete_workload(wid):
        raise HTTPException(404, "Workload entry not found")
    cloud.c4_workload_deleted(wid, row["athlete_id"])


# --- integration -------------------------------------------------------------
@router.post("/athletes/{aid}/upstream", status_code=202)
def receive_upstream(aid: int, body: UpstreamInput):
    a = _athlete_or_404(aid)
    for code in ([body.c3.bowler_id] if body.c3 else []) + [r.bowler_id for r in body.c2]:
        if code != a["bowler_id"]:
            raise HTTPException(422, f"Input is for bowler {code}, but athlete {aid} is {a['bowler_id']}")
    store.save_upstream(aid, body.model_dump(mode="json"))
    cloud.c4_upstream(aid)
    return {"accepted": True}


@router.get("/athletes/{aid}/upstream")
def get_upstream(aid: int):
    _athlete_or_404(aid)
    return store.get_upstream(aid) or {"c3": None, "c2": []}


# --- plans -------------------------------------------------------------------
def _inputs(aid: int, upstream: Optional[UpstreamInput]):
    a = _athlete_or_404(aid)
    athlete = AthleteCreate(**{k: v for k, v in a.items() if k != "id"})
    workloads = [WorkloadCreate(**{k: v for k, v in w.items() if k not in ("id", "athlete_id")})
                 for w in store.list_workloads(aid)
                 if date.fromisoformat(str(w["session_date"])) <= date.today()]
    if upstream is None:
        stored = store.get_upstream(aid) or {}
        upstream = UpstreamInput(**{k: v for k, v in stored.items() if k in ("c3", "c2")})
    return athlete, workloads, upstream


def _build(aid: int, upstream: Optional[UpstreamInput]) -> PreventionPlan:
    athlete, workloads, upstream = _inputs(aid, upstream)
    return generate_plan(athlete, workloads, upstream, KB)


@router.post("/athletes/{aid}/plan", response_model=PreventionPlan)
def create_plan(aid: int):
    plan = _build(aid, None)
    plan.id = store.save_plan(aid, plan.model_dump(mode="json"))
    cloud.c4_plan(aid, store.get_plan(plan.id))
    return plan


@router.get("/athletes/{aid}/plans", response_model=list[PreventionPlan])
def plan_history(aid: int):
    _athlete_or_404(aid)
    return store.list_plans(aid)


@router.get("/plans/{pid}")
def get_plan(pid: int):
    p = store.get_plan(pid)
    if not p:
        raise HTTPException(404, "Plan not found")
    return {**p, "feedback": store.list_feedback(pid)}


@router.post("/plans/{pid}/feedback", response_model=Feedback, status_code=201)
def add_feedback(pid: int, body: FeedbackCreate):
    if not store.get_plan(pid):
        raise HTTPException(404, "Plan not found")
    if body.decision == "modify" and not body.modified_action:
        raise HTTPException(422, "modified_action is required when decision is 'modify'")
    feedback = store.add_feedback(pid, body.model_dump())
    with store.conn() as c:
        aid = c.execute("SELECT athlete_id FROM plans WHERE id=?", (pid,)).fetchone()["athlete_id"]
    cloud.c4_feedback(aid, feedback)
    return feedback


@router.post("/from-c3", response_model=PreventionPlan)
def from_c3(body: StatelessRequest):
    """No database. Teammates can post C3/C2 JSON with a profile and get the plan back."""
    return generate_plan(body.athlete, body.workloads, body.upstream, KB)


@router.post("/demo/reset")
def demo_reset():
    from c4_recommend.seed import seed
    seed()
    cloud.delete_collection("athletes")  # same ids are reused, so clear the old copies first
    cloud.c4_everything()
    return {"reset": True, "athletes": len(store.list_athletes())}


# --- model-guided what-if (counterfactual check with C3's model) --------------
C3_SRC = Path(__file__).resolve().parents[3] / "components" / "c3_risk" / "src"


def _c3_scorer():
    """C3's risk model as a scorer(athlete, workloads, c2_rows) -> 0-1. Loaded lazily so C4 never
    depends on C3 being installed: if it is missing the endpoint answers 503 and nothing else breaks."""
    try:
        import c3_risk  # noqa: F401
    except ImportError:
        if str(C3_SRC) not in sys.path:
            sys.path.insert(0, str(C3_SRC))
    try:
        from c3_risk.model import ModelNotReady, get_model
        from c3_risk.service import run
    except ImportError as e:
        raise HTTPException(503, f"The what-if check needs C3's risk model (pip install -e components/c3_risk): {e}")
    try:
        model = get_model()
    except ModelNotReady as e:
        raise HTTPException(503, str(e))
    name = getattr(model, "name", None) or getattr(model, "version", None) or "c3_model"
    return (lambda a, w, c: float(run(a, w, c)["risk_score"])), str(name)


@router.post("/athletes/{aid}/whatif")
def whatif(aid: int):
    """For each action in the current plan, how much would C3's model say the risk drops?"""
    a = _athlete_or_404(aid)
    scorer, model_name = _c3_scorer()
    workloads = [{k: v for k, v in w.items() if k not in ("id", "athlete_id")}
                 for w in store.list_workloads(aid) if date.fromisoformat(str(w["session_date"])) <= date.today()]
    upstream = store.get_upstream(aid) or {}
    c2_rows = [r for r in (upstream.get("c2") or []) if r.get("bowler_id") == a["bowler_id"]]
    plan = _build(aid, None).model_dump(mode="json")
    try:
        result = simulate(a, workloads, c2_rows, scorer, plan=plan, kb=KB, model_name=model_name)
    except Exception as e:  # a model failure must never break the plan screen
        raise HTTPException(503, f"The risk model could not score the what-if scenarios: {e}")
    result["plan_tier"] = plan["risk_tier"]
    result["referral_required"] = plan["referral"]["required"]
    return result


# --- week planner (model-guided next-week plan, components/c4_recommend/weekplan.py) ---
WEEKPLAN_MODES = ("tradeoff", "keep_bowling", "lower_risk", "state")


def _week_plan(athlete, workloads, upstream, mode: str, over_value: Optional[float]) -> WeekPlanResult:
    if mode not in WEEKPLAN_MODES:
        raise HTTPException(422, f"mode must be one of {', '.join(WEEKPLAN_MODES)}")
    plan = generate_plan(athlete, workloads, upstream, KB)
    try:
        return weekplan.week_plan(athlete, workloads, upstream, KB, plan=plan, mode=mode,
                                  over_value=weekplan.DEFAULT_OVER_VALUE if over_value is None else over_value)
    except weekplan.WeekPlanUnavailable as e:
        raise HTTPException(503, str(e)) from e


@router.post("/athletes/{aid}/week-plan", response_model=WeekPlanResult)
def week_plan(aid: int, mode: str = "tradeoff", over_value: Optional[float] = None):
    """Simulate next week's options with C3's model and choose the plan (see weekplan.py)."""
    athlete, workloads, upstream = _inputs(aid, None)
    return _week_plan(athlete, workloads, upstream, mode, over_value)


@router.post("/week-plan", response_model=WeekPlanResult)
def week_plan_stateless(body: StatelessRequest, mode: str = "tradeoff", over_value: Optional[float] = None):
    return _week_plan(body.athlete, body.workloads, body.upstream, mode, over_value)


# --- technique view (what-if technique change drawn on the bowler's skeleton, technique_view.py) ---
REPO = Path(__file__).resolve().parents[3]
C1_RUNS_DIR = REPO / "data" / "c1_runs"          # where the C1 router keeps processed uploads
C2_SRC = REPO / "components" / "c2_biomech" / "src"


def _c1_for_video(video_id: Optional[str]) -> Optional[dict]:
    """C1 keypoints of the most recent processed upload with this video_id, or None.
    C4 only reads C1's saved result (read only); the video itself is never used."""
    if not video_id or not C1_RUNS_DIR.is_dir():
        return None
    runs = sorted((d for d in C1_RUNS_DIR.iterdir() if (d / "result.json").is_file()),
                  key=lambda d: (d / "result.json").stat().st_mtime, reverse=True)
    for d in runs:
        try:
            result = json.loads((d / "result.json").read_text())
            if result.get("clip_id") != video_id:
                continue
            c1 = json.loads(Path(result["json_path"]).read_text())
        except (OSError, ValueError, KeyError, TypeError):
            continue
        if c1.get("video_id") in (None, video_id):
            return c1
    return None


def _view_or_422(c1: dict, c2_row: dict, changes: Optional[list] = None) -> dict:
    try:
        return technique_view.build_view(c1, c2_row, changes)
    except ValueError as e:
        raise HTTPException(422, str(e)) from e


@router.post("/athletes/{aid}/technique-view")
def athlete_technique_view(aid: int):
    """Actual vs suggested skeleton for every breached technique angle of this bowler (the what-if targets)."""
    a = _athlete_or_404(aid)
    upstream = store.get_upstream(aid) or {}
    c2_rows = [r for r in (upstream.get("c2") or []) if r.get("bowler_id") == a["bowler_id"]]
    worst = technique_view.worst_rows(c2_rows)
    out = {"bowler_id": a["bowler_id"], "items": [], "videos": [],
           "bones": [list(b) for b in technique_view.BONES], "notes": list(technique_view.NOTES)}
    if not worst:
        out["message"] = ("No technique angle is over its limit, so there is no body change to show. "
                          "Keep the current action and follow the plan.")
        return out

    by_video: dict = {}
    for feat, row in worst.items():
        by_video.setdefault(row.get("video_id"), (row, []))[1].append(feat)
    for vid, (row, feats) in by_video.items():
        changes = [ch for ch in technique_view.changes_from_breaches(row) if ch["feature"] in feats]
        c1 = _c1_for_video(vid)
        if c1 is None:
            for ch in changes:
                f = row["features"][ch["feature"]]
                out["items"].append({
                    "feature": ch["feature"], "label": f.get("label") or technique_view.LABELS.get(ch["feature"]),
                    "action": technique_view.ANGLE_TEXT[ch["feature"]][0], "event": f.get("event"), "frame": None,
                    "value": f.get("value"), "target": ch["target"], "limit": ch["limit"], "rule": ch["rule"],
                    "drawable": False, "drawn_before": None, "drawn_after": None,
                    "actual": None, "suggested": None, "moved": [], "pivot": None, "turn_deg": None,
                    "guide": None, **technique_view.coaching(ch["feature"], KB), "video_id": vid,
                    "reason": f"The keypoints of video '{vid}' are not on this server. Analyse the video again "
                              "in the Analyse tab to see the drawing.",
                })
            continue
        view = _view_or_422(c1, row, changes)
        out["videos"].append({"video_id": vid, "view": view["view"], "bowling_arm": view["bowling_arm"]})
        out["items"].extend({**it, "video_id": vid, "view": view["view"]} for it in view["items"])
    return out


@router.post("/technique-view")
def technique_view_stateless(
    c1: dict = Body(..., description="C1 keypoints JSON of one delivery"),
    c2: dict = Body(..., description="C2 feature row of the same delivery"),
    changes: Optional[list] = Body(None, description="[{feature, target}]; default = breached angles"),
):
    return _view_or_422(c1, c2, changes)


@router.get("/technique-view/demo")
def technique_view_demo():
    """Synthetic deliveries with known angles: a front-on clip (trunk side-bend can be drawn) and the same
    action filmed side-on (knee bend can be drawn). Labelled synthetic - for the app before real data."""
    try:
        import c2_biomech  # noqa: F401
    except ImportError:
        if str(C2_SRC) not in sys.path:
            sys.path.insert(0, str(C2_SRC))
    try:
        from c2_biomech.features import compute_features
        from c2_biomech.loader import from_c1_json
        from c2_biomech.synthetic import make_delivery
    except ImportError as e:
        raise HTTPException(503, f"The demo needs C2's code (components/c2_biomech): {e}")

    out = {"bowler_id": "SYNTHETIC", "synthetic": True, "items": [], "videos": [],
           "bones": [list(b) for b in technique_view.BONES], "notes": list(technique_view.NOTES)}
    for side in (False, True):
        c1 = make_delivery(video_id="SYN_D02_side_10m" if side else "SYN_D01_front_10m")
        c1.pop("_truth", None)
        if side:   # the same synthetic body seen from the side: image x = depth
            c1["conditions"] = {**(c1.get("conditions") or {}), "angle": "side"}
            for f in c1["frames"]:
                f["landmarks"] = [None if p is None else [p[2], p[1], -p[0], p[3]] for p in f["landmarks"]]
        row, _ = compute_features(from_c1_json(c1), {})
        view = _view_or_422(c1, row)
        out["videos"].append({"video_id": view["video_id"], "view": view["view"], "bowling_arm": view["bowling_arm"]})
        out["items"].extend({**it, "video_id": view["video_id"], "view": view["view"]}
                            for it in view["items"] if it["drawable"] or not side)
    return out
