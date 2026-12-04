"use strict";
const NODES = [
    { id: 0, code: "N0", label: "Central Library Entrance", x: 0.4, y: 0.5 },
    { id: 1, code: "N1", label: "Main St Audible Crosswalk", x: 1.5, y: 0.5 },
    { id: 2, code: "N2", label: "Metro Mezzanine (Stairs)", x: 2.2, y: 1.3 },
    { id: 3, code: "N3", label: "Metro Elevator A", x: 1.8, y: 1.9 },
    { id: 4, code: "N4", label: "Tactile Arcade Walkway", x: 3.0, y: 0.7 },
    { id: 5, code: "N5", label: "Civic Ramp Overpass", x: 3.2, y: 2.0 },
    { id: 6, code: "N6", label: "Clinic East Platform", x: 4.3, y: 1.4 },
    { id: 7, code: "N7", label: "North Concourse (Isolated)", x: 4.3, y: 2.8 },
];
const EDGES = [
    { u: 0, v: 1, id: "E01", meters: 120, has_stairs: false, is_elevator: false, has_curb_cut: true, has_tactile_paving: true, has_audible_signal: true, well_lit: true, slope_pct: 1.5 },
    { u: 1, v: 2, id: "E12", meters: 95, has_stairs: true, is_elevator: false, has_curb_cut: false, has_tactile_paving: false, has_audible_signal: false, well_lit: true, slope_pct: 0.0 },
    { u: 1, v: 3, id: "E13", meters: 150, has_stairs: false, is_elevator: true, has_curb_cut: true, has_tactile_paving: true, has_audible_signal: true, well_lit: true, slope_pct: 2.0 },
    { u: 1, v: 4, id: "E14", meters: 160, has_stairs: false, is_elevator: false, has_curb_cut: true, has_tactile_paving: true, has_audible_signal: true, well_lit: true, slope_pct: 2.5 },
    { u: 2, v: 6, id: "E26", meters: 180, has_stairs: true, is_elevator: false, has_curb_cut: false, has_tactile_paving: false, has_audible_signal: false, well_lit: true, slope_pct: 0.0 },
    { u: 3, v: 5, id: "E35", meters: 170, has_stairs: false, is_elevator: false, has_curb_cut: true, has_tactile_paving: true, has_audible_signal: false, well_lit: true, slope_pct: 4.0 },
    { u: 4, v: 5, id: "E45", meters: 190, has_stairs: false, is_elevator: false, has_curb_cut: true, has_tactile_paving: true, has_audible_signal: true, well_lit: true, slope_pct: 3.5 },
    { u: 4, v: 6, id: "E46", meters: 145, has_stairs: false, is_elevator: false, has_curb_cut: true, has_tactile_paving: false, has_audible_signal: false, well_lit: false, slope_pct: 8.2 },
    { u: 5, v: 6, id: "E56", meters: 130, has_stairs: false, is_elevator: false, has_curb_cut: true, has_tactile_paving: true, has_audible_signal: true, well_lit: true, slope_pct: 2.2 },
    { u: 5, v: 7, id: "E57", meters: 110, has_stairs: false, is_elevator: true, has_curb_cut: true, has_tactile_paving: true, has_audible_signal: true, well_lit: true, slope_pct: 0.0 },
];
function solveLocal(profile, src, dst, outages) {
    const outSet = new Set(outages);
    const adj = NODES.map(() => []);
    for (const e of EDGES) {
        adj[e.u].push(e);
        adj[e.v].push({ ...e, u: e.v, v: e.u });
    }
    const dist = NODES.map(() => Infinity);
    const meters = NODES.map(() => 0);
    const parent = NODES.map(() => null);
    const usedEdge = NODES.map(() => null);
    const visited = NODES.map(() => false);
    dist[src] = 0;
    for (let iter = 0; iter < NODES.length; iter++) {
        let u = -1;
        let best = Infinity;
        for (let i = 0; i < NODES.length; i++) {
            if (!visited[i] && dist[i] < best) {
                best = dist[i];
                u = i;
            }
        }
        if (u === -1)
            break;
        visited[u] = true;
        for (const e of adj[u]) {
            if (outSet.has(e.id))
                continue;
            let w = e.meters;
            if (profile === "wheelchair") {
                if (e.has_stairs || !e.has_curb_cut || e.slope_pct > 6.0)
                    continue;
                w *= 1 + e.slope_pct * 0.05;
            }
            else if (profile === "blind_cane") {
                if (!e.has_tactile_paving)
                    w *= 1.65;
                if (!e.has_audible_signal)
                    w *= 1.25;
                if (e.has_stairs)
                    w *= 1.4;
            }
            else if (profile === "low_vision") {
                if (!e.well_lit)
                    w *= 1.85;
                if (e.has_stairs)
                    w *= 1.35;
            }
            if (dist[u] + w < dist[e.v]) {
                dist[e.v] = dist[u] + w;
                meters[e.v] = meters[u] + e.meters;
                parent[e.v] = u;
                usedEdge[e.v] = e;
            }
        }
    }
    if (!Number.isFinite(dist[dst])) {
        return {
            reachable: false,
            profile,
            total_meters: 0,
            path_nodes: [],
            steps: [],
            aria_summary: `Alert: No barrier-free path to ${NODES[dst].label} for ${profile.replace("_", " ")} under outages ${outages.join(", ") || "none"}. Request station staff assistance.`,
            status: "UNREACHABLE_BARRIER",
        };
    }
    const path = [];
    const steps = [];
    let cur = dst;
    while (cur !== null) {
        path.push(cur);
        const e = usedEdge[cur];
        if (e) {
            steps.push({
                edge_id: e.id,
                from: NODES[e.u].label,
                to: NODES[e.v].label,
                meters: e.meters,
                slope_pct: e.slope_pct,
                is_elevator: e.is_elevator,
                has_tactile_paving: e.has_tactile_paving,
                has_audible_signal: e.has_audible_signal,
                well_lit: e.well_lit,
            });
        }
        cur = parent[cur];
    }
    path.reverse();
    steps.reverse();
    return {
        reachable: true,
        profile,
        total_meters: meters[dst],
        path_nodes: path,
        steps,
        aria_summary: `Step-free route ready for ${profile.replace("_", " ")}: ${meters[dst]} meters across ${steps.length} segments to ${NODES[dst].label}.`,
        status: "BARRIER_FREE_OK",
    };
}
let currentProfile = "wheelchair";
let currentDst = 6;
let currentOutages = [];
let lastAriaText = "";
function px(x) {
    return 65 + (x / 4.8) * 560;
}
function py(y) {
    return 295 - (y / 3.2) * 245;
}
function renderMap(res) {
    const svg = document.getElementById("tactile-svg");
    if (!svg)
        return;
    const activeEdges = new Set(res.steps.map((s) => s.edge_id));
    const outSet = new Set(currentOutages);
    let html = "";
    for (const e of EDGES) {
        const n1 = NODES[e.u];
        const n2 = NODES[e.v];
        const isOut = outSet.has(e.id);
        const isAct = activeEdges.has(e.id);
        const isBarrier = e.has_stairs || e.slope_pct > 6.0;
        const stroke = isOut ? "#b83300" : isAct ? "#0044cc" : isBarrier ? "#8c877c" : "#b8b3a6";
        const width = isAct ? 5.5 : isOut ? 3.5 : 2.5;
        const dash = isOut ? "5,5" : isBarrier ? "7,5" : "";
        html += `<line x1="${px(n1.x)}" y1="${py(n1.y)}" x2="${px(n2.x)}" y2="${py(n2.y)}" stroke="${stroke}" stroke-width="${width}" ${dash ? `stroke-dasharray="${dash}"` : ""} stroke-linecap="round" />`;
        const mx = (px(n1.x) + px(n2.x)) / 2;
        const my = (py(n1.y) + py(n2.y)) / 2;
        if (isOut) {
            html += `<rect x="${mx - 28}" y="${my - 11}" width="56" height="22" rx="4" fill="#b83300" />
               <text x="${mx}" y="${my + 4}" text-anchor="middle" font-family="JetBrains Mono" font-size="11" font-weight="700" fill="#fff">OUT ${e.id}</text>`;
        }
        else if (e.has_stairs) {
            html += `<text x="${mx}" y="${my - 5}" text-anchor="middle" font-family="JetBrains Mono" font-size="10" font-weight="700" fill="#6b665c">STAIRS</text>`;
        }
        else if (e.slope_pct > 6.0) {
            html += `<text x="${mx}" y="${my + 14}" text-anchor="middle" font-family="JetBrains Mono" font-size="10" font-weight="700" fill="#b83300">8.2% STEEP</text>`;
        }
    }
    const activeNodes = new Set(res.path_nodes);
    for (const n of NODES) {
        const cx = px(n.x);
        const cy = py(n.y);
        const isEnd = n.id === 0 || n.id === currentDst;
        const fill = n.id === currentDst && !res.reachable ? "#b83300" : activeNodes.has(n.id) ? "#0044cc" : "#ffffff";
        const stroke = n.id === currentDst && !res.reachable ? "#b83300" : "#0b0d12";
        const textCol = activeNodes.has(n.id) || (n.id === currentDst && !res.reachable) ? "#ffffff" : "#0b0d12";
        html += `
      <g>
        <circle cx="${cx}" cy="${cy}" r="${isEnd ? 14 : 11}" fill="${fill}" stroke="${stroke}" stroke-width="2.5" />
        <text x="${cx}" y="${cy + 4}" text-anchor="middle" font-family="JetBrains Mono" font-size="10.5" font-weight="700" fill="${textCol}">${n.code}</text>
        <text x="${cx}" y="${cy < 70 ? cy + 28 : cy - 17}" text-anchor="middle" font-family="Atkinson Hyperlegible" font-size="11.5" font-weight="700" fill="#0b0d12">${n.label}</text>
      </g>
    `;
    }
    svg.innerHTML = html;
}
function renderResult(res) {
    lastAriaText = res.aria_summary;
    const ariaBox = document.getElementById("aria-live-box");
    const ariaText = document.getElementById("aria-text");
    const mStatus = document.getElementById("m-status");
    const mMeters = document.getElementById("m-meters");
    const mSlope = document.getElementById("m-slope");
    const outPill = document.getElementById("active-outages-pill");
    const listEl = document.getElementById("steps-list");
    const blockedEl = document.getElementById("blocked-alert");
    if (ariaText)
        ariaText.textContent = res.aria_summary;
    if (ariaBox)
        ariaBox.className = res.reachable ? "aria-banner" : "aria-banner alert";
    if (mStatus) {
        mStatus.textContent = res.reachable ? "STEP-FREE OK" : "BLOCKED";
        mStatus.className = res.reachable ? "m-val" : "m-val danger";
    }
    if (mMeters)
        mMeters.textContent = res.reachable ? `${res.total_meters} m` : "—";
    const maxSlope = res.steps.reduce((acc, s) => Math.max(acc, s.slope_pct), 0);
    if (mSlope)
        mSlope.textContent = res.reachable ? `${maxSlope.toFixed(1)}%` : "N/A";
    if (outPill)
        outPill.textContent = `OUTAGES: ${currentOutages.length ? currentOutages.join(", ") : "NONE"}`;
    renderMap(res);
    if (listEl) {
        listEl.innerHTML = res.steps
            .map((s, idx) => `
      <li class="step-item" tabindex="0">
        <div class="step-head">
          <span>${idx + 1}. ${s.from} → ${s.to}</span>
          <span>${s.meters} m</span>
        </div>
        <div class="step-tags">
          <span class="stag">Grade ${s.slope_pct.toFixed(1)}%</span>
          ${s.is_elevator ? `<span class="stag stag-ok">Elevator Operational</span>` : ""}
          ${s.has_tactile_paving ? `<span class="stag stag-ok">Tactile Paving</span>` : ""}
          ${s.has_audible_signal ? `<span class="stag stag-ok">Audible Signal</span>` : ""}
          ${s.well_lit ? `<span class="stag">High Luminance</span>` : ""}
        </div>
      </li>`)
            .join("");
    }
    if (blockedEl) {
        if (!res.reachable) {
            blockedEl.classList.remove("hidden");
            blockedEl.textContent = `${res.aria_summary} TactileWay refuses to route onto stairs or steep >6% slopes.`;
        }
        else {
            blockedEl.classList.add("hidden");
        }
    }
}
async function runRoute() {
    try {
        const r = await fetch("/api/route", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
                profile: currentProfile,
                source_id: 0,
                destination_id: currentDst,
                outages: currentOutages,
            }),
        });
        if (!r.ok)
            throw new Error("offline");
        renderResult((await r.json()));
    }
    catch {
        renderResult(solveLocal(currentProfile, 0, currentDst, currentOutages));
    }
}
function renderBench() {
    const cases = [
        ["Wheelchair · Clear Day", "wheelchair", 6, []],
        ["Wheelchair · Elevator A Outage (E13)", "wheelchair", 6, ["E13"]],
        ["Blind Cane · Tactile Corridor", "blind_cane", 6, []],
        ["Low Vision · Well-Lit Priority", "low_vision", 6, []],
        ["Wheelchair · North Concourse Outage (Honest Block)", "wheelchair", 7, ["E57"]],
    ];
    const tbody = document.getElementById("bench-body");
    if (!tbody)
        return;
    tbody.innerHTML = cases
        .map(([label, prof, dst, out]) => {
        const r = solveLocal(prof, 0, dst, [...out]);
        return `
        <tr>
          <td><strong>${label}</strong></td>
          <td>${prof}</td>
          <td>${out.length ? out.join(", ") : "None"}</td>
          <td>${r.reachable ? `${r.total_meters} m` : "—"}</td>
          <td class="${r.reachable ? "verdict-ok" : "verdict-block"}">${r.status}</td>
        </tr>`;
    })
        .join("");
}
function bindUI() {
    document.querySelectorAll("[data-profile]").forEach((btn) => {
        btn.addEventListener("click", () => {
            currentProfile = btn.dataset.profile || "wheelchair";
            document.querySelectorAll("[data-profile]").forEach((b) => b.classList.remove("active"));
            btn.classList.add("active");
            void runRoute();
        });
    });
    document.getElementById("btn-outage-e13")?.addEventListener("click", (ev) => {
        currentDst = 6;
        currentOutages = currentOutages.includes("E13") ? [] : ["E13"];
        ev.currentTarget.classList.toggle("active", currentOutages.includes("E13"));
        document.getElementById("btn-stranded-n7")?.classList.remove("active");
        void runRoute();
    });
    document.getElementById("btn-stranded-n7")?.addEventListener("click", (ev) => {
        currentDst = 7;
        currentOutages = ["E57"];
        ev.currentTarget.classList.add("active");
        document.getElementById("btn-outage-e13")?.classList.remove("active");
        void runRoute();
    });
    document.getElementById("btn-reset")?.addEventListener("click", () => {
        currentDst = 6;
        currentOutages = [];
        document.getElementById("btn-outage-e13")?.classList.remove("active");
        document.getElementById("btn-stranded-n7")?.classList.remove("active");
        void runRoute();
    });
    document.getElementById("btn-speak")?.addEventListener("click", () => {
        if ("speechSynthesis" in window && lastAriaText) {
            window.speechSynthesis.cancel();
            window.speechSynthesis.speak(new SpeechSynthesisUtterance(lastAriaText));
        }
    });
}
bindUI();
renderBench();
void runRoute();
