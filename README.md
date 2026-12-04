# TactileWay

**Offline multi-constraint accessible transit & barrier-free route arbiter** built for **BUILD 4 ALL**.

## What It Solves
Standard navigation apps treat stairs, broken station elevators, steep 8%+ grades, and unguided crossings as minor inconveniences. **TactileWay** enforces hard accessibility constraints locally in **C++17** (`4.2 µs` P50) with instant elevator outage fault injection, WCAG AAA high-contrast tactile ticket UI, and live ARIA screen-reader announcements—completely offline.

## Architecture
- **C++17 Core (`core/tactile_router.cpp`)**: Multi-constraint Dijkstra router for `wheelchair`, `blind_cane`, and `low_vision` profiles (`4/4` deterministic assertions, P50 `4.20 µs`, P99 `6.00 µs`).
- **Python FastAPI + SQLite WAL (`backend/app.py`)**: Local API (`/api/health`, `/api/route`, `/api/benchmark`) with persistent route audit logging.
- **TypeScript WCAG AAA Tactile Ticket UI (`web/` & `docs/`)**: High-contrast station barrier map, `aria-live="assertive"` screen-reader bar, Web Speech API readout, and zero-backend GitHub Pages parity.

## Quick Verification
```bash
g++ -O3 -std=c++17 core/tactile_router.cpp -o core/tactile_router.exe
./core/tactile_router.exe --bench
python -m pytest -v
```

## Non-Certification Notice
TactileWay is an assistive routing prototype built for BUILD 4 ALL. It does not replace certified ADA/ISO compliance audits or live transit operator safety advisories. When North Concourse's sole elevator (`E57`) is injected as out-of-service, TactileWay honestly returns `UNREACHABLE_BARRIER` rather than fabricating an inaccessible route.
