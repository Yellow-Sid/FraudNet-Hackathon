"""
ml_scorer.py — Isolation Forest recalibrated for real IEEE-CIS data.

Key changes from the synthetic version:
  - Warm-up samples now match the real IEEE-CIS amount distribution
    (log-normal, heavy right tail) instead of uniform $10–$5,000
  - amount_log feature added — more discriminative than raw amount for
    skewed e-commerce distributions
  - Contamination raised to 0.035 to match the dataset's real 3.5% fraud rate
"""

import numpy as np
from datetime import datetime, timezone
from sklearn.ensemble import IsolationForest

from models import Transaction
from graph_engine import TransactionGraph

np.random.seed(42)

WARMUP_SAMPLES   = 500
RETRAIN_INTERVAL = 200
N_ESTIMATORS     = 100
# IEEE-CIS real fraud rate ≈ 3.5 % — set contamination to match
CONTAMINATION    = 0.035


def _extract_features(tx: Transaction, graph: TransactionGraph) -> np.ndarray:
    """
    Feature vector (6 features):
      0  amount_log     — log(amount + 1), handles the heavy right tail
      1  amount         — raw amount (kept for absolute-value signal)
      2  hour_of_day
      3  sender_tx_count
      4  sender_degree  (in + out)
      5  amount_zscore  (relative to sender's history)
    """
    hour     = datetime.now(timezone.utc).hour
    node_attr = graph.get_node_attr(tx.sender_id)
    tx_count  = node_attr.get("tx_count", 0)
    degree    = (graph.G.in_degree(tx.sender_id) + graph.G.out_degree(tx.sender_id)
                 if tx.sender_id in graph.G else 0)

    out_amounts = [
        data["amount"]
        for _, _, data in graph.G.out_edges(tx.sender_id, data=True)
    ] if tx.sender_id in graph.G else []

    if len(out_amounts) >= 2:
        mu     = np.mean(out_amounts)
        sigma  = np.std(out_amounts) + 1e-9
        zscore = (tx.amount - mu) / sigma
    else:
        zscore = 0.0

    return np.array([
        np.log1p(tx.amount),   # log-transform for skewed distribution
        tx.amount,
        hour,
        tx_count,
        degree,
        zscore,
    ], dtype=float)


def _generate_normal_samples(n: int) -> np.ndarray:
    """
    Synthesise warm-up samples matching the real IEEE-CIS amount distribution:
    - Amounts: log-normal (most transactions $10–$200, long tail to $2k+)
    - Hour: uniform (online transactions happen around the clock)
    - tx_count / degree: right-skewed (most accounts have few transactions)
    """
    # Log-normal amounts: median ≈ $80, ~5% above $1,000
    amounts   = np.random.lognormal(mean=4.4, sigma=1.2, size=n).clip(1, 10000)
    log_amts  = np.log1p(amounts)
    hours     = np.random.randint(0, 24, n).astype(float)
    tx_counts = np.random.exponential(scale=8, size=n).clip(0, 200)
    degrees   = np.random.exponential(scale=5, size=n).clip(0, 100)
    zscores   = np.random.normal(0, 1, n)
    return np.column_stack([log_amts, amounts, hours, tx_counts, degrees, zscores])


class MLScorer:
    def __init__(self):
        self._model: IsolationForest | None = None
        self._buffer: list[np.ndarray] = []
        self._total_scored: int = 0
        self._warmup()

    def _warmup(self):
        X = _generate_normal_samples(WARMUP_SAMPLES)
        self._model = IsolationForest(
            n_estimators=N_ESTIMATORS,
            contamination=CONTAMINATION,
            random_state=42,
        )
        self._model.fit(X)

    def _retrain(self):
        if len(self._buffer) < 10:
            return
        X_live  = np.array(self._buffer)
        X_synth = _generate_normal_samples(WARMUP_SAMPLES)
        self._model = IsolationForest(
            n_estimators=N_ESTIMATORS,
            contamination=CONTAMINATION,
            random_state=42,
        )
        self._model.fit(np.vstack([X_synth, X_live]))
        self._buffer = self._buffer[-(RETRAIN_INTERVAL // 2):]

    def score_transaction(self, tx: Transaction, graph: TransactionGraph) -> float:
        features = _extract_features(tx, graph)
        self._buffer.append(features)
        self._total_scored += 1

        if self._total_scored % RETRAIN_INTERVAL == 0:
            self._retrain()

        # decision_function: more negative = more anomalous.
        # Clip raw to [-0.5, 0.5] then invert so 1.0 = most anomalous.
        raw      = self._model.decision_function(features.reshape(1, -1))[0]
        ml_score = float(np.clip(0.5 - raw, 0.0, 1.0))
        return ml_score


ml_scorer = MLScorer()