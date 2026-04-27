"""
rule_engine.py — Rules recalibrated for real IEEE-CIS e-commerce data.

Velocity fix:  lowered to 3 txns in 10 min (same sender reappears ~every 7 min)
Ring fix:      replaced simple_cycles (useless on bipartite ACC→MER graph) with
               "coordinated merchant targeting" — multiple accounts hitting the
               same merchant in a short window, a real card-testing ring pattern.
"""

from datetime import datetime, timezone, timedelta
from collections import defaultdict
from models import Transaction
from graph_engine import TransactionGraph

_WEIGHTS = {
    "velocity_rule":     0.35,
    "large_amount_rule": 0.30,
    "geo_jump_rule":     0.30,
    "round_amount_rule": 0.15,
    "new_account_rule":  0.20,
    "coordinated_rule":  0.40,   # ring replacement — strong signal
}

# Module-level window: merchant_id → list of (timestamp, sender_id)
# Tracks which accounts hit each merchant recently (for coordinated detection)
_merchant_hit_log: dict[str, list[tuple[str, str]]] = defaultdict(list)
_COORD_WINDOW_MIN  = 3     # minutes to look back
_COORD_MIN_SENDERS = 8     # how many distinct senders to the same merchant = suspicious


def evaluate_rules(tx: Transaction, graph: TransactionGraph) -> dict:
    triggered: list[str] = []
    raw_score = 0.0
    now_str = datetime.now(timezone.utc).isoformat()

    # ── Rule 1: Velocity ──────────────────────────────────────────────────
    # Lowered: 3 txns in 10 min (was 5 in 5 min — almost never fired)
    cutoff = (datetime.now(timezone.utc) - timedelta(minutes=10)).isoformat()
    recent_sends = [
        1 for _, _, data in graph.G.out_edges(tx.sender_id, data=True)
        if data.get("timestamp", "") >= cutoff
    ] if tx.sender_id in graph.G else []

    if len(recent_sends) >= 3:
        triggered.append("velocity_rule")
        raw_score += _WEIGHTS["velocity_rule"]

    # ── Rule 2: Large amount ──────────────────────────────────────────────
    if tx.amount > 1000:
        triggered.append("large_amount_rule")
        raw_score += _WEIGHTS["large_amount_rule"]

    # ── Rule 3: Geo / domain jump ─────────────────────────────────────────
    five_min_ago = (datetime.now(timezone.utc) - timedelta(minutes=5)).isoformat()
    if tx.sender_id in graph.G:
        for _, _, data in graph.G.out_edges(tx.sender_id, data=True):
            if data.get("timestamp", "") >= five_min_ago:
                if data.get("location", tx.location) != tx.location:
                    triggered.append("geo_jump_rule")
                    raw_score += _WEIGHTS["geo_jump_rule"]
                    break

    # ── Rule 4: Round / card-testing amount ──────────────────────────────
    if tx.amount >= 10 and tx.amount % 10 == 0:
        triggered.append("round_amount_rule")
        raw_score += _WEIGHTS["round_amount_rule"]

    # ── Rule 5: New account ───────────────────────────────────────────────
    node_attr = graph.get_node_attr(tx.sender_id)
    if node_attr.get("tx_count", 0) < 3:
        triggered.append("new_account_rule")
        raw_score += _WEIGHTS["new_account_rule"]

    # ── Rule 6: Coordinated merchant targeting (replaces ring detection) ──
    # Real fraud rings in e-commerce = multiple stolen cards all hitting the
    # same merchant in a short window (card-testing / account-takeover ring).
    # simple_cycles never fires on ACC→MER bipartite graphs, so we track this
    # pattern directly instead.
    coord_cutoff = (datetime.now(timezone.utc) - timedelta(minutes=_COORD_WINDOW_MIN)).isoformat()

    # Log this transaction
    _merchant_hit_log[tx.receiver_id].append((now_str, tx.sender_id))

    # Prune old entries for this merchant
    _merchant_hit_log[tx.receiver_id] = [
        (ts, sid) for ts, sid in _merchant_hit_log[tx.receiver_id]
        if ts >= coord_cutoff
    ]

    # Count distinct senders to this merchant in the window
    recent_senders = {sid for _, sid in _merchant_hit_log[tx.receiver_id]}
    if len(recent_senders) >= _COORD_MIN_SENDERS:
        triggered.append("coordinated_rule")
        raw_score += _WEIGHTS["coordinated_rule"]

    return {
        "triggered_rules": triggered,
        "rule_score": min(1.0, raw_score),
        "rule_details": {rule: (rule in triggered) for rule in _WEIGHTS},
    }