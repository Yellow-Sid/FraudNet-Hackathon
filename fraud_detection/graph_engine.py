"""
graph_engine.py — In-memory transaction graph using NetworkX DiGraph.

Nodes  = accounts (ACC_001 … ACC_050)
Edges  = individual transactions (sender → receiver)

The graph is the shared source of truth for structural / topological signals
consumed by the ML scorer and the risk aggregator.
"""

import networkx as nx
from datetime import datetime, timezone
from models import Transaction


class TransactionGraph:
    def __init__(self):
        self.G = nx.DiGraph()
        # Cache detected rings so we don't re-run simple_cycles on every tx
        self._ring_cache: list[list[str]] = []
        self._tx_since_ring_check: int = 0
        self._RING_CHECK_INTERVAL = 20   # re-scan every 20 transactions

    # ── Graph mutation ────────────────────────────────────────────────────

    def add_transaction(self, tx: Transaction, flagged: bool = False):
        now = datetime.now(timezone.utc)

        # ---- Upsert sender node ----------------------------------------
        if tx.sender_id not in self.G:
            self.G.add_node(tx.sender_id,
                            total_sent=0.0, total_received=0.0,
                            tx_count=0, cities_used=set(), last_seen=now)
        s = self.G.nodes[tx.sender_id]
        s["total_sent"] += tx.amount
        s["tx_count"] += 1
        s["cities_used"].add(tx.location)
        s["last_seen"] = now

        # ---- Upsert receiver node --------------------------------------
        if tx.receiver_id not in self.G:
            self.G.add_node(tx.receiver_id,
                            total_sent=0.0, total_received=0.0,
                            tx_count=0, cities_used=set(), last_seen=now)
        r = self.G.nodes[tx.receiver_id]
        r["total_received"] += tx.amount
        r["tx_count"] += 1
        r["last_seen"] = now

        # ---- Add directed edge (allow parallel edges via key=tx_id) ----
        self.G.add_edge(
            tx.sender_id, tx.receiver_id,
            key=tx.transaction_id,         # NetworkX DiGraph ignores key, but handy
            amount=tx.amount,
            timestamp=tx.timestamp,
            location=tx.location,          # needed by geo_jump_rule
            flagged=flagged,
            tx_id=tx.transaction_id,
        )

        # Periodically refresh the ring cache
        self._tx_since_ring_check += 1
        if self._tx_since_ring_check >= self._RING_CHECK_INTERVAL:
            self._ring_cache = self.detect_rings()
            self._tx_since_ring_check = 0

    # ── Queries ──────────────────────────────────────────────────────────

    def get_neighbors(self, account_id: str) -> list[str]:
        """All accounts directly connected to account_id (in or out)."""
        if account_id not in self.G:
            return []
        return list(set(
            list(self.G.successors(account_id)) +
            list(self.G.predecessors(account_id))
        ))

    def get_subgraph(self, account_id: str, depth: int = 2) -> dict:
        """
        Returns the ego-network centred on account_id up to `depth` hops,
        formatted as {nodes: [...], edges: [...]} for D3 force-graph rendering.
        """
        if account_id not in self.G:
            return {"nodes": [], "edges": []}

        # ego_graph works on undirected view for BFS radius
        ego = nx.ego_graph(self.G.to_undirected(), account_id, radius=depth)
        subG = self.G.subgraph(ego.nodes())

        nodes = []
        for n in subG.nodes():
            attr = dict(subG.nodes[n])
            attr.pop("cities_used", None)   # sets aren't JSON-serialisable
            nodes.append({"id": n, **attr, "is_center": (n == account_id)})

        edges = []
        for u, v, data in subG.edges(data=True):
            edges.append({
                "source": u,
                "target": v,
                "amount": data.get("amount", 0),
                "flagged": data.get("flagged", False),
                "tx_id": data.get("tx_id", ""),
            })

        return {"nodes": nodes, "edges": edges}

    def detect_rings(self) -> list[list[str]]:
        """
        Finds all simple cycles of length 3–5 in the graph.
        NetworkX simple_cycles can be expensive on large graphs, so we call
        it periodically (every N transactions) rather than per-transaction.
        """
        rings = []
        try:
            for cycle in nx.simple_cycles(self.G):
                if 3 <= len(cycle) <= 5:
                    rings.append(cycle)
        except Exception:
            pass
        return rings

    def get_cached_rings(self) -> list[list[str]]:
        """Returns the most recently computed ring list."""
        return self._ring_cache

    def get_centrality(self, account_id: str) -> float:
        """
        Normalised betweenness centrality for account_id.
        Returns 0.0 if the account is not in the graph.
        Computed on-the-fly (cheap enough for 50 nodes).
        """
        if account_id not in self.G or len(self.G) < 2:
            return 0.0
        centrality = nx.betweenness_centrality(self.G, normalized=True)
        return centrality.get(account_id, 0.0)

    def is_in_ring(self, account_id: str) -> bool:
        """True if account_id appears in any cached ring."""
        return any(account_id in ring for ring in self._ring_cache)

    def get_node_attr(self, account_id: str) -> dict:
        if account_id not in self.G:
            return {}
        attr = dict(self.G.nodes[account_id])
        attr["cities_used"] = list(attr.get("cities_used", []))
        return attr

    def summary(self) -> dict:
        """Lightweight graph stats used by GET /graph."""
        flagged = sum(1 for _, _, d in self.G.edges(data=True) if d.get("flagged"))
        return {
            "node_count": self.G.number_of_nodes(),
            "edge_count": self.G.number_of_edges(),
            "flagged_edges": flagged,
        }

    def reset(self):
        self.G.clear()
        self._ring_cache = []
        self._tx_since_ring_check = 0


# Singleton shared across the application
graph = TransactionGraph()