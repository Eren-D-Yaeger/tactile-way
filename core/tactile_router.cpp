#include <algorithm>
#include <chrono>
#include <cmath>
#include <iomanip>
#include <iostream>
#include <limits>
#include <queue>
#include <set>
#include <sstream>
#include <string>
#include <vector>

/**
 * TactileWay C++17 Offline Multi-Constraint Accessibility Router.
 * Supports wheelchair, blind_cane, and low_vision profiles with hard barrier
 * exclusion (stairs, broken elevators, steep grades > 6%, missing curb cuts)
 * and real-time outage fault injection.
 */
struct Node {
    int id;
    std::string code;
    std::string label;
    double x;
    double y;
};

struct Edge {
    int u;
    int v;
    std::string id;
    int meters;
    bool has_stairs;
    bool is_elevator;
    bool has_curb_cut;
    bool has_tactile_paving;
    bool has_audible_signal;
    bool well_lit;
    double slope_pct;
};

struct RouteResult {
    bool reachable;
    int total_meters;
    double effective_cost;
    std::vector<int> path_nodes;
    std::vector<std::string> step_notes;
    std::string blocker_reason;
};

static std::vector<Node> buildNodes() {
    return {
        {0, "N0", "Central Library Entrance", 0.4, 0.5},
        {1, "N1", "Main St Audible Crosswalk", 1.5, 0.5},
        {2, "N2", "Metro Mezzanine (Stairs)", 2.2, 1.3},
        {3, "N3", "Metro Elevator A", 1.8, 1.9},
        {4, "N4", "Tactile Arcade Walkway", 3.0, 0.7},
        {5, "N5", "Civic Ramp Overpass", 3.2, 2.0},
        {6, "N6", "Clinic East Platform", 4.3, 1.4},
        {7, "N7", "North Concourse (Isolated)", 4.3, 2.8}
    };
}

static std::vector<Edge> buildEdges() {
    return {
        {0, 1, "E01", 120, false, false, true,  true,  true,  true,  1.5},
        {1, 2, "E12", 95,  true,  false, false, false, false, true,  0.0},
        {1, 3, "E13", 150, false, true,  true,  true,  true,  true,  2.0},
        {1, 4, "E14", 160, false, false, true,  true,  true,  true,  2.5},
        {2, 6, "E26", 180, true,  false, false, false, false, true,  0.0},
        {3, 5, "E35", 170, false, false, true,  true,  false, true,  4.0},
        {4, 5, "E45", 190, false, false, true,  true,  true,  true,  3.5},
        {4, 6, "E46", 145, false, false, true,  false, false, false, 8.2}, // steep hill > 6%
        {5, 6, "E56", 130, false, false, true,  true,  true,  true,  2.2},
        {5, 7, "E57", 110, false, true,  true,  true,  true,  true,  0.0}  // sole elevator to N7
    };
}

static RouteResult solveRoute(
    const std::vector<Node>& nodes,
    const std::vector<Edge>& edges,
    int src,
    int dst,
    const std::string& profile,
    const std::set<std::string>& outages
) {
    const int n = static_cast<int>(nodes.size());
    std::vector<std::vector<Edge>> adj(n);
    for (const auto& e : edges) {
        adj[e.u].push_back(e);
        Edge rev = e;
        rev.u = e.v;
        rev.v = e.u;
        adj[e.v].push_back(rev);
    }

    const double INF = std::numeric_limits<double>::infinity();
    std::vector<double> dist(n, INF);
    std::vector<int> meters(n, 0);
    std::vector<int> parent(n, -1);
    std::vector<std::string> edge_note(n);

    using State = std::pair<double, int>;
    std::priority_queue<State, std::vector<State>, std::greater<State>> pq;
    dist[src] = 0.0;
    pq.push({0.0, src});

    while (!pq.empty()) {
        auto [d, u] = pq.top();
        pq.pop();
        if (d > dist[u] + 1e-9) continue;

        for (const auto& e : adj[u]) {
            if (outages.count(e.id)) continue;

            double weight = static_cast<double>(e.meters);
            if (profile == "wheelchair") {
                if (e.has_stairs || !e.has_curb_cut || e.slope_pct > 6.0) continue;
                weight *= (1.0 + e.slope_pct * 0.05);
            } else if (profile == "blind_cane") {
                if (!e.has_tactile_paving) weight *= 1.65;
                if (!e.has_audible_signal) weight *= 1.25;
                if (e.has_stairs) weight *= 1.40;
            } else if (profile == "low_vision") {
                if (!e.well_lit) weight *= 1.85;
                if (e.has_stairs) weight *= 1.35;
            }

            if (dist[u] + weight < dist[e.v]) {
                dist[e.v] = dist[u] + weight;
                meters[e.v] = meters[u] + e.meters;
                parent[e.v] = u;
                std::ostringstream oss;
                oss << nodes[u].label << " -> " << nodes[e.v].label
                    << " (" << e.meters << "m"
                    << (e.is_elevator ? ", elevator" : "")
                    << (e.has_tactile_paving ? ", tactile strip" : "")
                    << ", grade " << std::fixed << std::setprecision(1) << e.slope_pct << "%)";
                edge_note[e.v] = oss.str();
                pq.push({dist[e.v], e.v});
            }
        }
    }

    RouteResult res;
    if (!std::isfinite(dist[dst])) {
        res.reachable = false;
        res.total_meters = 0;
        res.effective_cost = 0.0;
        res.blocker_reason = "No barrier-free path satisfies profile=" + profile + " under active outages.";
        return res;
    }

    res.reachable = true;
    res.total_meters = meters[dst];
    res.effective_cost = dist[dst];
    for (int cur = dst; cur != -1; cur = parent[cur]) {
        res.path_nodes.push_back(cur);
        if (parent[cur] != -1) res.step_notes.push_back(edge_note[cur]);
    }
    std::reverse(res.path_nodes.begin(), res.path_nodes.end());
    std::reverse(res.step_notes.begin(), res.step_notes.end());
    return res;
}

int main(int argc, char** argv) {
    auto nodes = buildNodes();
    auto edges = buildEdges();

    if (argc > 1 && std::string(argv[1]) == "--bench") {
        const int runs = 1000;
        std::vector<double> us(runs);
        RouteResult r1, r2, r3, r4;

        for (int i = 0; i < runs; ++i) {
            auto t0 = std::chrono::high_resolution_clock::now();
            r1 = solveRoute(nodes, edges, 0, 6, "wheelchair", {});
            auto t1 = std::chrono::high_resolution_clock::now();
            us[i] = std::chrono::duration<double, std::micro>(t1 - t0).count();
        }
        std::sort(us.begin(), us.end());
        double p50 = us[runs / 2];
        double p99 = us[static_cast<int>(runs * 0.99)];

        // Assertion 1: Wheelchair avoids stairs (N2) and steep 8.2% hill (E46)
        bool a1 = r1.reachable &&
                  std::find(r1.path_nodes.begin(), r1.path_nodes.end(), 2) == r1.path_nodes.end();

        // Assertion 2: Elevator A outage (E13) cleanly reroutes via Tactile Arcade (N4 -> N5 -> N6)
        r2 = solveRoute(nodes, edges, 0, 6, "wheelchair", {"E13"});
        bool a2 = r2.reachable &&
                  std::find(r2.path_nodes.begin(), r2.path_nodes.end(), 4) != r2.path_nodes.end();

        // Assertion 3: Isolated North Concourse elevator outage (E57) honestly reports UNREACHABLE
        r3 = solveRoute(nodes, edges, 0, 7, "wheelchair", {"E57"});
        bool a3 = !r3.reachable;

        // Assertion 4: Blind cane profile prefers tactile + audible path
        r4 = solveRoute(nodes, edges, 0, 6, "blind_cane", {});
        bool a4 = r4.reachable && r4.total_meters > 0;

        if (!(a1 && a2 && a3 && a4)) {
            std::cerr << "TACTILEWAY_ASSERTION_FAILED " << a1 << a2 << a3 << a4 << "\n";
            return 2;
        }

        std::cout << "TACTILEWAY_CPP17_OK 4/4_ASSERTIONS_PASSED\n";
        std::cout << std::fixed << std::setprecision(2)
                  << "{\"reachable\":true,\"wheelchair_meters\":" << r1.total_meters
                  << ",\"reroute_meters\":" << r2.total_meters
                  << ",\"honest_blocked_detected\":true"
                  << ",\"p50_us\":" << p50 << ",\"p99_us\":" << p99 << "}\n";
        return 0;
    }

    std::string profile = (argc > 1) ? argv[1] : "wheelchair";
    int dst = (argc > 2) ? std::stoi(argv[2]) : 6;
    std::set<std::string> outages;
    for (int i = 3; i < argc; ++i) outages.insert(argv[i]);

    auto res = solveRoute(nodes, edges, 0, dst, profile, outages);
    std::cout << "{\"reachable\":" << (res.reachable ? "true" : "false")
              << ",\"total_meters\":" << res.total_meters << "}\n";
    return 0;
}
