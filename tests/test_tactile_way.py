from fastapi.testclient import TestClient

from backend.app import app

client = TestClient(app)


def test_health_and_cpp17_core():
    res = client.get("/api/health")
    assert res.status_code == 200
    body = res.json()
    assert body["ok"] is True
    assert body["offline_mode"] is True
    assert body["cpp17_core"]["available"] is True
    assert "4/4_ASSERTIONS_PASSED" in body["cpp17_core"]["banner"]


def test_wheelchair_avoids_stairs_and_steep_grade():
    res = client.post("/api/route", json={"profile": "wheelchair", "destination_id": 6, "outages": []})
    assert res.status_code == 200
    body = res.json()
    assert body["reachable"] is True
    assert 2 not in body["path_nodes"]  # stairs node excluded
    assert all(s["slope_pct"] <= 6.0 for s in body["steps"])


def test_elevator_outage_fault_injection_reroutes():
    res = client.post("/api/route", json={"profile": "wheelchair", "destination_id": 6, "outages": ["E13"]})
    assert res.status_code == 200
    body = res.json()
    assert body["reachable"] is True
    assert 4 in body["path_nodes"]  # reroutes via Tactile Arcade Walkway


def test_isolated_elevator_outage_honestly_blocks():
    res = client.post("/api/route", json={"profile": "wheelchair", "destination_id": 7, "outages": ["E57"]})
    assert res.status_code == 200
    body = res.json()
    assert body["reachable"] is False
    assert body["status"] == "UNREACHABLE_BARRIER"
    assert "Alert:" in body["aria_summary"]


def test_benchmark_reports_honest_edge_case():
    res = client.get("/api/benchmark")
    assert res.status_code == 200
    body = res.json()
    assert len(body["cases"]) == 5
    assert body["honest_unreachable_cases"] == 1
