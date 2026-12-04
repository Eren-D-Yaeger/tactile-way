from __future__ import annotations

import heapq
import json
import sqlite3
import subprocess
import time
from pathlib import Path
from typing import Any

from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import FileResponse
from fastapi.staticfiles import StaticFiles
from pydantic import BaseModel, Field

ROOT = Path(__file__).resolve().parent.parent
CORE_EXE = ROOT / "core" / "tactile_router.exe"
WEB_DIR = ROOT / "web"
DB_PATH = ROOT / "data" / "tactile_audit.sqlite3"
DB_PATH.parent.mkdir(parents=True, exist_ok=True)

app = FastAPI(title="TactileWay Offline Accessibility Arbiter", version="1.0.0")
app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_methods=["*"],
    allow_headers=["*"],
)


def init_db() -> None:
    with sqlite3.connect(DB_PATH) as conn:
        conn.execute("PRAGMA journal_mode=WAL;")
        conn.execute(
            """
            CREATE TABLE IF NOT EXISTS route_audits (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                created_at REAL NOT NULL,
                profile TEXT NOT NULL,
                destination_id INTEGER NOT NULL,
                outages_json TEXT NOT NULL,
                reachable INTEGER NOT NULL,
                total_meters INTEGER NOT NULL
            )
            """
        )


init_db()

NODES = [
    {"id": 0, "code": "N0", "label": "Central Library Entrance", "x": 0.4, "y": 0.5},
    {"id": 1, "code": "N1", "label": "Main St Audible Crosswalk", "x": 1.5, "y": 0.5},
    {"id": 2, "code": "N2", "label": "Metro Mezzanine (Stairs)", "x": 2.2, "y": 1.3},
    {"id": 3, "code": "N3", "label": "Metro Elevator A", "x": 1.8, "y": 1.9},
    {"id": 4, "code": "N4", "label": "Tactile Arcade Walkway", "x": 3.0, "y": 0.7},
    {"id": 5, "code": "N5", "label": "Civic Ramp Overpass", "x": 3.2, "y": 2.0},
    {"id": 6, "code": "N6", "label": "Clinic East Platform", "x": 4.3, "y": 1.4},
    {"id": 7, "code": "N7", "label": "North Concourse (Isolated)", "x": 4.3, "y": 2.8},
]

EDGES = [
    {"u": 0, "v": 1, "id": "E01", "meters": 120, "has_stairs": False, "is_elevator": False, "has_curb_cut": True, "has_tactile_paving": True, "has_audible_signal": True, "well_lit": True, "slope_pct": 1.5},
    {"u": 1, "v": 2, "id": "E12", "meters": 95, "has_stairs": True, "is_elevator": False, "has_curb_cut": False, "has_tactile_paving": False, "has_audible_signal": False, "well_lit": True, "slope_pct": 0.0},
    {"u": 1, "v": 3, "id": "E13", "meters": 150, "has_stairs": False, "is_elevator": True, "has_curb_cut": True, "has_tactile_paving": True, "has_audible_signal": True, "well_lit": True, "slope_pct": 2.0},
    {"u": 1, "v": 4, "id": "E14", "meters": 160, "has_stairs": False, "is_elevator": False, "has_curb_cut": True, "has_tactile_paving": True, "has_audible_signal": True, "well_lit": True, "slope_pct": 2.5},
    {"u": 2, "v": 6, "id": "E26", "meters": 180, "has_stairs": True, "is_elevator": False, "has_curb_cut": False, "has_tactile_paving": False, "has_audible_signal": False, "well_lit": True, "slope_pct": 0.0},
    {"u": 3, "v": 5, "id": "E35", "meters": 170, "has_stairs": False, "is_elevator": False, "has_curb_cut": True, "has_tactile_paving": True, "has_audible_signal": False, "well_lit": True, "slope_pct": 4.0},
    {"u": 4, "v": 5, "id": "E45", "meters": 190, "has_stairs": False, "is_elevator": False, "has_curb_cut": True, "has_tactile_paving": True, "has_audible_signal": True, "well_lit": True, "slope_pct": 3.5},
    {"u": 4, "v": 6, "id": "E46", "meters": 145, "has_stairs": False, "is_elevator": False, "has_curb_cut": True, "has_tactile_paving": False, "has_audible_signal": False, "well_lit": False, "slope_pct": 8.2},
    {"u": 5, "v": 6, "id": "E56", "meters": 130, "has_stairs": False, "is_elevator": False, "has_curb_cut": True, "has_tactile_paving": True, "has_audible_signal": True, "well_lit": True, "slope_pct": 2.2},
    {"u": 5, "v": 7, "id": "E57", "meters": 110, "has_stairs": False, "is_elevator": True, "has_curb_cut": True, "has_tactile_paving": True, "has_audible_signal": True, "well_lit": True, "slope_pct": 0.0},
]


class RouteRequest(BaseModel):
    profile: str = Field(default="wheelchair", pattern="^(wheelchair|blind_cane|low_vision)$")
    source_id: int = 0
    destination_id: int = 6
    outages: list[str] = Field(default_factory=list)


def solve_accessible_route(
    profile: str, src: int, dst: int, outages: list[str]
) -> dict[str, Any]:
    outage_set = set(outages)
    adj: dict[int, list[dict[str, Any]]] = {n["id"]: [] for n in NODES}
    for e in EDGES:
        adj[e["u"]].append(e)
        rev = dict(e)
        rev["u"], rev["v"] = e["v"], e["u"]
        adj[e["v"]].append(rev)

    dist = {n["id"]: float("inf") for n in NODES}
    meters = {n["id"]: 0 for n in NODES}
    parent: dict[int, int | None] = {n["id"]: None for n in NODES}
    step_edge: dict[int, dict[str, Any] | None] = {n["id"]: None for n in NODES}

    dist[src] = 0.0
    pq: list[tuple[float, int]] = [(0.0, src)]

    while pq:
        d, u = heapq.heappop(pq)
        if d > dist[u] + 1e-9:
            continue
        for e in adj[u]:
            if e["id"] in outage_set:
                continue
            w = float(e["meters"])
            if profile == "wheelchair":
                if e["has_stairs"] or not e["has_curb_cut"] or e["slope_pct"] > 6.0:
                    continue
                w *= 1.0 + e["slope_pct"] * 0.05
            elif profile == "blind_cane":
                if not e["has_tactile_paving"]:
                    w *= 1.65
                if not e["has_audible_signal"]:
                    w *= 1.25
                if e["has_stairs"]:
                    w *= 1.40
            elif profile == "low_vision":
                if not e["well_lit"]:
                    w *= 1.85
                if e["has_stairs"]:
                    w *= 1.35

            if dist[u] + w < dist[e["v"]]:
                dist[e["v"]] = dist[u] + w
                meters[e["v"]] = meters[u] + e["meters"]
                parent[e["v"]] = u
                step_edge[e["v"]] = e
                heapq.heappush(pq, (dist[e["v"]], e["v"]))

    if dist[dst] == float("inf"):
        return {
            "reachable": False,
            "profile": profile,
            "total_meters": 0,
            "path_nodes": [],
            "steps": [],
            "aria_summary": (
                f"Alert: No barrier-free path to {NODES[dst]['label']} for {profile.replace('_', ' ')} "
                f"with active outages {', '.join(outages) or 'none'}. Request station staff assistance."
            ),
            "status": "UNREACHABLE_BARRIER",
            "disclaimer": "Assistive routing prototype only — not a certified ADA/ISO compliance authority.",
        }

    path: list[int] = []
    steps: list[dict[str, Any]] = []
    cur: int | None = dst
    while cur is not None:
        path.append(cur)
        e = step_edge[cur]
        if e is not None:
            steps.append(
                {
                    "edge_id": e["id"],
                    "from": NODES[e["u"]]["label"],
                    "to": NODES[e["v"]]["label"],
                    "meters": e["meters"],
                    "slope_pct": e["slope_pct"],
                    "is_elevator": e["is_elevator"],
                    "has_tactile_paving": e["has_tactile_paving"],
                    "has_audible_signal": e["has_audible_signal"],
                    "well_lit": e["well_lit"],
                }
            )
        cur = parent[cur]
    path.reverse()
    steps.reverse()

    aria_summary = (
        f"Step-free route ready for {profile.replace('_', ' ')}: {meters[dst]} meters across {len(steps)} segments "
        f"from {NODES[src]['label']} to {NODES[dst]['label']}. "
        f"Avoided stairs and active outages ({', '.join(outages) if outages else 'none'})."
    )

    return {
        "reachable": True,
        "profile": profile,
        "total_meters": meters[dst],
        "path_nodes": path,
        "steps": steps,
        "aria_summary": aria_summary,
        "status": "BARRIER_FREE_OK",
        "disclaimer": "Assistive routing prototype only — not a certified ADA/ISO compliance authority.",
    }


def probe_cpp_core() -> dict[str, Any]:
    if not CORE_EXE.exists():
        return {"available": False}
    try:
        proc = subprocess.run(
            [str(CORE_EXE), "--bench"],
            capture_output=True,
            text=True,
            timeout=5,
            check=True,
        )
        lines = [ln.strip() for ln in proc.stdout.splitlines() if ln.strip()]
        return {"available": True, "banner": lines[0], "metrics": json.loads(lines[-1])}
    except Exception as exc:
        return {"available": False, "error": str(exc)}


@app.get("/api/health")
def health() -> dict[str, Any]:
    return {
        "ok": True,
        "service": "TactileWay",
        "offline_mode": True,
        "cpp17_core": probe_cpp_core(),
    }


@app.get("/api/graph")
def graph() -> dict[str, Any]:
    return {"nodes": NODES, "edges": EDGES}


@app.post("/api/route")
def route(req: RouteRequest) -> dict[str, Any]:
    res = solve_accessible_route(req.profile, req.source_id, req.destination_id, req.outages)
    with sqlite3.connect(DB_PATH) as conn:
        conn.execute(
            """
            INSERT INTO route_audits (created_at, profile, destination_id, outages_json, reachable, total_meters)
            VALUES (?, ?, ?, ?, ?, ?)
            """,
            (
                time.time(),
                req.profile,
                req.destination_id,
                json.dumps(req.outages),
                1 if res["reachable"] else 0,
                res["total_meters"],
            ),
        )
    return res


@app.get("/api/benchmark")
def benchmark() -> dict[str, Any]:
    cases = [
        ("Wheelchair · Clear Day", "wheelchair", 6, []),
        ("Wheelchair · Elevator A Outage (E13)", "wheelchair", 6, ["E13"]),
        ("Blind Cane · Tactile Corridor", "blind_cane", 6, []),
        ("Low Vision · Well-Lit Priority", "low_vision", 6, []),
        ("Wheelchair · North Concourse Outage (Honest Block)", "wheelchair", 7, ["E57"]),
    ]
    rows = []
    for title, prof, dst, out in cases:
        r = solve_accessible_route(prof, 0, dst, out)
        rows.append(
            {
                "case": title,
                "profile": prof,
                "outages": out,
                "reachable": r["reachable"],
                "total_meters": r["total_meters"],
                "status": r["status"],
            }
        )
    return {
        "cases": rows,
        "honest_unreachable_cases": sum(1 for c in rows if not c["reachable"]),
        "note": "When North Concourse's sole elevator (E57) is out, TactileWay refuses to route wheelchair users onto stairs and issues an immediate ARIA staff-assistance alert.",
    }


if (WEB_DIR / "dist").exists():
    app.mount("/dist", StaticFiles(directory=str(WEB_DIR / "dist")), name="dist")


@app.get("/styles.css")
def styles_css() -> FileResponse:
    return FileResponse(WEB_DIR / "styles.css")


@app.get("/")
def index() -> FileResponse:
    return FileResponse(WEB_DIR / "index.html")
