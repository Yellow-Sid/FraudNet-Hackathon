"""
risk_aggregator.py — Combines rule, ML, and graph scores into a final verdict.

Scoring formula:
    final_score = 0.40 * rule_score
                + 0.35 * ml_score
                + 0.25 * graph_score

Verdict thresholds (lowered to match realistic early-stage signal strength):
    >= 0.42 → HIGH RISK
    >= 0.25 → MEDIUM RISK
    else    → SAFE
"""

from models import Transaction, ScoredTransaction
from graph_engine import TransactionGraph
from rule_engine import evaluate_rules
from ml_scorer import ml_scorer


def score_transaction(tx: Transaction, graph: TransactionGraph) -> ScoredTransaction:
    # ── 1. Rule engine ─────────────────────────────────────────────────
    rule_result = evaluate_rules(tx, graph)
    rule_score  = rule_result["rule_score"]
    triggered   = rule_result["triggered_rules"]

    # ── 2. ML scorer ───────────────────────────────────────────────────
    ml_score = ml_scorer.score_transaction(tx, graph)

    # ── 3. Graph score ─────────────────────────────────────────────────
    centrality  = graph.get_centrality(tx.sender_id)
    ring_member = 1.0 if graph.is_in_ring(tx.sender_id) else 0.0
    graph_score = min(1.0, centrality * 3.0 + ring_member * 0.5)

    # ── 4. Weighted combination ────────────────────────────────────────
    final_score = (
        0.40 * rule_score
        + 0.35 * ml_score
        + 0.25 * graph_score
    )
    final_score = round(min(1.0, final_score), 4)

    # ── 5. Verdict ─────────────────────────────────────────────────────
    # Thresholds lowered: with a sparse early-stage graph and real e-commerce
    # data, the old 0.70 / 0.40 thresholds were mathematically unreachable.
    if final_score >= 0.42:
        verdict = "HIGH RISK"
        flagged = True
    elif final_score >= 0.25:
        verdict = "MEDIUM RISK"
        flagged = False
    else:
        verdict = "SAFE"
        flagged = False

    # ── 6. Persist into graph AFTER scoring ────────────────────────────
    graph.add_transaction(tx, flagged=flagged)

    # ── 7. Graph snapshot for frontend ────────────────────────────────
    graph_snapshot = graph.get_subgraph(tx.sender_id, depth=2)

    return ScoredTransaction(
        **tx.model_dump(),
        rule_score      = round(rule_score, 4),
        ml_score        = round(ml_score,   4),
        graph_score     = round(graph_score, 4),
        final_score     = final_score,
        verdict         = verdict,
        triggered_rules = triggered,
        graph_snapshot  = graph_snapshot,
    )