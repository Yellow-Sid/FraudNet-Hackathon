"""
Pydantic data models for the fraud detection system.
All API responses and internal data structures are typed here.
"""

from pydantic import BaseModel, Field
from typing import Optional
from datetime import datetime


class Transaction(BaseModel):
    transaction_id: str
    timestamp: str
    sender_id: str
    receiver_id: str
    amount: float
    location: str
    transaction_type: str  # "transfer" | "payment" | "withdrawal"


class ScoredTransaction(Transaction):
    """Extends Transaction with scoring results from all engines."""
    rule_score: float = 0.0
    ml_score: float = 0.0
    graph_score: float = 0.0
    final_score: float = 0.0
    verdict: str = "SAFE"                   # "SAFE" | "MEDIUM RISK" | "HIGH RISK"
    triggered_rules: list[str] = Field(default_factory=list)
    graph_snapshot: dict = Field(default_factory=dict)  # ego-network for D3 viz


class AccountProfile(BaseModel):
    account_id: str
    tx_count: int = 0
    total_sent: float = 0.0
    total_received: float = 0.0
    risk_score_history: list[float] = Field(default_factory=list)
    connected_accounts: list[str] = Field(default_factory=list)
    is_in_ring: bool = False
    # Derived fields so the modal shows the real verdict, not always SAFE
    peak_risk_score: float = 0.0    # highest score ever seen for this account
    latest_risk_score: float = 0.0  # most recent score
    high_risk_count: int = 0        # number of HIGH RISK hits
    verdict: str = "SAFE"           # derived from peak score


class GraphSummary(BaseModel):
    node_count: int = 0
    edge_count: int = 0
    flagged_edges: int = 0
    top_risk_accounts: list[dict] = Field(default_factory=list)
    ring_clusters: list[list[str]] = Field(default_factory=list)


class Stats(BaseModel):
    total_processed: int = 0
    fraud_count: int = 0
    fraud_rate: float = 0.0
    avg_risk_score: float = 0.0
    alerts_by_type: dict = Field(default_factory=lambda: {
        "velocity": 0,
        "large_amount": 0,
        "geo_jump": 0,
        "ring": 0,
    })