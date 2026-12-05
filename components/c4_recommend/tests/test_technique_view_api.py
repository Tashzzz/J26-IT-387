"""Technique view endpoints on the shared backend (POST /recommend/technique-view ...)."""
import json
import sys
from pathlib import Path

import pytest

pytest.importorskip("fastapi")
pytest.importorskip("httpx")
from fastapi import FastAPI  # noqa: E402
from fastapi.testclient import TestClient  # noqa: E402

BACKEND = Path(__file__).resolve().parents[3] / "backend"
sys.path.insert(0, str(BACKEND))
from app.routers import recommend  # noqa: E402

from test_technique_view import _c1, _c2, _pose  # noqa: E402

app = FastAPI()
app.include_router(recommend.router, prefix="/recommend")
client = TestClient(app)
R = "/recommend"


@pytest.fixture(autouse=True)
def reset():
    client.post(f"{R}/demo/reset")


def _athlete(code="TV01"):
    body = {"bowler_id": code, "birth_year": 2010, "dominant_arm": "right", "playing_level": "school"}
    r = client.post(f"{R}/athletes", json=body)
    assert r.status_code == 201, r.text
    return r.json()


def _send_c2(aid, rows):
    r = client.post(f"{R}/athletes/{aid}/upstream", json={"c3": None, "c2": rows})
    assert r.status_code == 202, r.text


def test_stateless_view():
    r = client.post(f"{R}/technique-view", json={"c1": _c1(_pose(45), "front"), "c2": _c2(tlf=45, knee=35)})
    assert r.status_code == 200, r.text
    it = r.json()["items"][0]
    assert it["feature"] == "trunk_lateral_flexion_deg" and it["drawable"]
    assert it["drawn_after"] == pytest.approx(35, abs=0.1)
    assert r.json()["bones"] and r.json()["notes"]


def test_stateless_view_rejects_garbage_with_422():
    assert client.post(f"{R}/technique-view", json={"c1": {"frames": "x"}, "c2": {"features": {}}}).status_code == 422
    assert client.post(f"{R}/technique-view", json={"c1": {}}).status_code == 422


def test_demo_shows_trunk_from_front_and_knee_from_side():
    r = client.get(f"{R}/technique-view/demo")
    if r.status_code == 503:
        pytest.skip(r.json()["detail"])
    body = r.json()
    assert body["synthetic"] is True
    drawn = {(i["feature"], i["view"]) for i in body["items"] if i["drawable"]}
    assert ("trunk_lateral_flexion_deg", "front") in drawn
    assert ("front_knee_flexion_release_deg", "side") in drawn
    knee_front = [i for i in body["items"] if i["feature"] == "front_knee_flexion_release_deg" and i["view"] == "front"]
    assert knee_front and not knee_front[0]["drawable"]                 # explained, not drawn


def test_athlete_without_breach_gets_a_message_not_an_error():
    a = _athlete()
    r = client.post(f"{R}/athletes/{a['id']}/technique-view")
    assert r.status_code == 200
    assert r.json()["items"] == [] and "No technique angle" in r.json()["message"]


def test_athlete_view_explains_when_keypoints_are_not_on_the_server(tmp_path, monkeypatch):
    monkeypatch.setattr(recommend, "C1_RUNS_DIR", tmp_path / "none")
    a = _athlete()
    _send_c2(a["id"], [{**_c2("CLIP_X", tlf=50, knee=35), "bowler_id": a["bowler_id"]}])
    r = client.post(f"{R}/athletes/{a['id']}/technique-view")
    assert r.status_code == 200, r.text
    it = r.json()["items"][0]
    assert not it["drawable"] and "Analyse the video again" in it["reason"]
    assert it["value"] == 50 and it["target"] == 35.0
    assert it["cue"]["do"] and it["practice"] and it["exercises"]          # advice still given without a drawing


def test_athlete_view_uses_the_c1_run_of_the_same_video(tmp_path, monkeypatch):
    run = tmp_path / "abc123"
    run.mkdir()
    (run / "CLIP_Y.json").write_text(json.dumps(_c1(_pose(50), "front", video_id="CLIP_Y")))
    (run / "result.json").write_text(json.dumps({"clip_id": "CLIP_Y", "json_path": str(run / "CLIP_Y.json")}))
    (tmp_path / "broken").mkdir()
    (tmp_path / "broken" / "result.json").write_text("{not json")             # ignored, never crashes
    monkeypatch.setattr(recommend, "C1_RUNS_DIR", tmp_path)

    a = _athlete()
    _send_c2(a["id"], [{**_c2("CLIP_Y", tlf=50, knee=35), "bowler_id": a["bowler_id"]}])
    r = client.post(f"{R}/athletes/{a['id']}/technique-view")
    assert r.status_code == 200, r.text
    body = r.json()
    it = body["items"][0]
    assert it["drawable"] and it["video_id"] == "CLIP_Y" and it["view"] == "front"
    assert it["drawn_after"] == pytest.approx(35, abs=0.1)                  # 50 -> 35, the what-if target
    assert it["guide"]["reference_label"] == "upright" and it["cue"]["do"]
    assert body["videos"] == [{"video_id": "CLIP_Y", "view": "front", "bowling_arm": "right"}]


def test_unknown_athlete_is_404():
    assert client.post(f"{R}/athletes/9999/technique-view").status_code == 404


def test_c4_keeps_c2_reliability_fields(tmp_path, monkeypatch):
    """C4 must keep C2's method / view_suitability / reliable so it knows how far to trust an angle."""
    monkeypatch.setattr(recommend, "C1_RUNS_DIR", tmp_path / "none")
    a = _athlete()
    row = _c2("CLIP_Z", tlf=30, knee=35, tlf_method="3d", scr=36)
    row["features"]["shoulder_counter_rotation_deg"].update({"view_suitability": "poor", "reliable": False})
    _send_c2(a["id"], [{**row, "bowler_id": a["bowler_id"]}])
    up = client.get(f"{R}/athletes/{a['id']}/upstream").json()
    f = up["c2"][0]["features"]["shoulder_counter_rotation_deg"]
    assert f["method"] == "3d" and f["view_suitability"] == "poor" and f["reliable"] is False
    it = client.post(f"{R}/athletes/{a['id']}/technique-view").json()["items"][0]
    assert it["confidence"] == "low" and it["top_view"]["now_deg"] == 36


def test_technique_view_includes_action_type(tmp_path, monkeypatch):
    monkeypatch.setattr(recommend, "C1_RUNS_DIR", tmp_path / "none")
    a = _athlete()
    _send_c2(a["id"], [{**_c2("CLIP_A", tlf=30, knee=35, scr=36), "bowler_id": a["bowler_id"]}])
    body = client.post(f"{R}/athletes/{a['id']}/technique-view").json()
    assert body["action_type"]["type"] == "mixed" and body["action_type"]["video_id"] == "CLIP_A"
    empty = client.post(f"{R}/athletes/{_athlete('TV02')['id']}/technique-view").json()
    assert empty["action_type"]["type"] == "unknown"
