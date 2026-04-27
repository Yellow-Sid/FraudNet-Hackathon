"""
main.py — FastAPI application for the Real-Time Fraud Detection system.
"""

import asyncio
import json
from contextlib import asynccontextmanager
from datetime import datetime, timezone

import uvicorn
from fastapi import FastAPI


class _SafeEncoder(json.JSONEncoder):
    """Fallback encoder so datetime / set objects never crash the SSE stream."""
    def default(self, obj):
        if hasattr(obj, "isoformat"):
            return obj.isoformat()
        if isinstance(obj, set):
            return list(obj)
        return repr(obj)

from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import StreamingResponse, JSONResponse

from models import AccountProfile, GraphSummary, Stats
from graph_engine import graph
from simulator import transaction_stream
from risk_aggregator import score_transaction


_state = {
    "total_processed": 0,
    "fraud_count": 0,
    "score_sum": 0.0,
    "alerts_by_type": {"velocity": 0, "large_amount": 0, "geo_jump": 0, "ring": 0},
    "risk_score_history": {},
}

_latest_event: dict | None = None
_debug_log: list[dict] = []
_sse_queues: list[asyncio.Queue] = []


def _update_state(scored):
    _state["total_processed"] += 1
    _state["score_sum"] += scored.final_score

    _debug_log.append({
        "tx_id":     scored.transaction_id,
        "sender":    scored.sender_id,
        "amount":    scored.amount,
        "rule":      scored.rule_score,
        "ml":        scored.ml_score,
        "graph":     scored.graph_score,
        "final":     scored.final_score,
        "verdict":   scored.verdict,
        "rules_hit": scored.triggered_rules,
    })
    if len(_debug_log) > 100:
        _debug_log.pop(0)

    if scored.verdict == "HIGH RISK":
        _state["fraud_count"] += 1

    rule_map = {
        "velocity_rule":     "velocity",
        "large_amount_rule": "large_amount",
        "geo_jump_rule":     "geo_jump",
        "coordinated_rule":  "ring",
    }
    for rule in scored.triggered_rules:
        key = rule_map.get(rule)
        if key:
            _state["alerts_by_type"][key] += 1

    if graph.is_in_ring(scored.sender_id):
        _state["alerts_by_type"]["ring"] += 1

    hist = _state["risk_score_history"].setdefault(scored.sender_id, [])
    hist.append(scored.final_score)
    _state["risk_score_history"][scored.sender_id] = hist[-50:]


async def _simulator_task():
    global _latest_event
    async for tx in transaction_stream():
        scored = score_transaction(tx, graph)
        _update_state(scored)

        event_data = scored.model_dump(mode="json")
        _latest_event = event_data

        dead = []
        for q in _sse_queues:
            try:
                q.put_nowait(event_data)
            except asyncio.QueueFull:
                dead.append(q)
        for q in dead:
            _sse_queues.remove(q)


@asynccontextmanager
async def lifespan(app: FastAPI):
    task = asyncio.create_task(_simulator_task())
    yield
    task.cancel()


app = FastAPI(
    title="Fraud Detection API",
    description="Real-time graph-based fraud detection — Innovathon 2.0",
    version="1.0.0",
    lifespan=lifespan,
)

app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_methods=["*"],
    allow_headers=["*"],
)


async def _event_generator(queue: asyncio.Queue):
    if _latest_event:
        yield f"data: {json.dumps(_latest_event, cls=_SafeEncoder)}\n\n"

    while True:
        try:
            data = await asyncio.wait_for(queue.get(), timeout=15.0)
            yield f"data: {json.dumps(data, cls=_SafeEncoder)}\n\n"
        except asyncio.TimeoutError:
            yield ": keepalive\n\n"


@app.get("/stream")
async def stream_transactions():
    queue: asyncio.Queue = asyncio.Queue(maxsize=50)
    _sse_queues.append(queue)
    return StreamingResponse(
        _event_generator(queue),
        media_type="text/event-stream",
        headers={
            "Cache-Control": "no-cache",
            "X-Accel-Buffering": "no",
            "Connection": "keep-alive",
        },
    )


@app.get("/graph", response_model=GraphSummary)
async def get_graph():
    summary = graph.summary()
    rings   = graph.get_cached_rings()

    import networkx as nx
    if graph.G.number_of_nodes() >= 2:
        centrality = nx.betweenness_centrality(graph.G, normalized=True)
        top = sorted(centrality.items(), key=lambda x: x[1], reverse=True)[:10]
        top_risk = [{"account_id": a, "centrality": round(c, 4)} for a, c in top]
    else:
        top_risk = []

    return GraphSummary(
        node_count        = summary["node_count"],
        edge_count        = summary["edge_count"],
        flagged_edges     = summary["flagged_edges"],
        top_risk_accounts = top_risk,
        ring_clusters     = rings,
    )


@app.get("/stats", response_model=Stats)
async def get_stats():
    total = _state["total_processed"]
    fraud = _state["fraud_count"]
    return Stats(
        total_processed = total,
        fraud_count     = fraud,
        fraud_rate      = round(fraud / total, 4) if total else 0.0,
        avg_risk_score  = round(_state["score_sum"] / total, 4) if total else 0.0,
        alerts_by_type  = dict(_state["alerts_by_type"]),
    )


@app.get("/account/{account_id}", response_model=AccountProfile)
async def get_account(account_id: str):
    """Returns the full profile for a single account."""
    attr      = graph.get_node_attr(account_id)
    neighbors = graph.get_neighbors(account_id)
    in_ring   = graph.is_in_ring(account_id)
    history   = _state["risk_score_history"].get(account_id, [])

    # ── FIX: derive verdict from score history so modal never shows SAFE wrongly
    peak     = round(max(history), 4) if history else 0.0
    latest   = round(history[-1],  4) if history else 0.0
    hr_count = sum(1 for s in history if s >= 0.55)

    if peak >= 0.55:
        verdict = "HIGH RISK"
    elif peak >= 0.30:
        verdict = "MEDIUM RISK"
    else:
        verdict = "SAFE"

    return AccountProfile(
        account_id         = account_id,
        tx_count           = attr.get("tx_count", 0),
        total_sent         = round(attr.get("total_sent", 0.0), 2),
        total_received     = round(attr.get("total_received", 0.0), 2),
        risk_score_history = history,
        connected_accounts = neighbors,
        is_in_ring         = in_ring,
        peak_risk_score    = peak,
        latest_risk_score  = latest,
        high_risk_count    = hr_count,
        verdict            = verdict,
    )


@app.post("/reset")
async def reset():
    graph.reset()
    _state.update({
        "total_processed": 0,
        "fraud_count": 0,
        "score_sum": 0.0,
        "alerts_by_type": {"velocity": 0, "large_amount": 0, "geo_jump": 0, "ring": 0},
        "risk_score_history": {},
    })
    return {"status": "reset", "timestamp": datetime.now(timezone.utc).isoformat()}


@app.get("/debug/scores")
async def debug_scores():
    return {
        "recent":     _debug_log[-20:],
        "thresholds": {"high_risk": 0.55, "medium_risk": 0.30},
        "note":       "rule*0.40 + ml*0.35 + graph*0.25 = final",
    }


if __name__ == "__main__":
    uvicorn.run("main:app", host="0.0.0.0", port=8000, reload=False)