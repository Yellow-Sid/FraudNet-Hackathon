/**
 * Merge a new graph_snapshot into existing D3 node/edge arrays.
 * Mutates in-place for D3 compatibility, returns { nodes, links }.
 * Caps total nodes at MAX_NODES, evicting oldest low-risk nodes first.
 */
export const MAX_NODES = 50

export function mergeGraphData(existing, snapshot, topRiskIds = new Set()) {
  if (!snapshot) return existing

  const { nodes: snapNodes = [], edges: snapEdges = [] } = snapshot

  // ── Nodes ────────────────────────────────────────────────────────────────
  const nodeMap = new Map(existing.nodes.map((n) => [n.id, n]))

  for (const sn of snapNodes) {
    if (nodeMap.has(sn.id)) {
      // Update existing node's attributes (preserve D3 x/y/vx/vy)
      const existing = nodeMap.get(sn.id)
      existing.tx_count   = sn.tx_count   ?? existing.tx_count
      existing.total_sent = sn.total_sent ?? existing.total_sent
      existing.risk_score = sn.risk_score ?? existing.risk_score
      existing.lastSeen   = Date.now()
    } else {
      nodeMap.set(sn.id, {
        id:         sn.id,
        tx_count:   sn.tx_count   || 1,
        total_sent: sn.total_sent || 0,
        risk_score: sn.risk_score || 0,
        lastSeen:   Date.now(),
      })
    }
  }

  // Cap at MAX_NODES — evict oldest low-risk first
  if (nodeMap.size > MAX_NODES) {
    const sorted = [...nodeMap.values()].sort((a, b) => {
      const aRisk = topRiskIds.has(a.id) ? 1 : a.risk_score || 0
      const bRisk = topRiskIds.has(b.id) ? 1 : b.risk_score || 0
      if (aRisk !== bRisk) return aRisk - bRisk     // lowest risk first
      return a.lastSeen - b.lastSeen                // then oldest first
    })
    const toRemove = sorted.slice(0, nodeMap.size - MAX_NODES)
    for (const n of toRemove) nodeMap.delete(n.id)
  }

  const nodes = [...nodeMap.values()]
  const validIds = new Set(nodes.map((n) => n.id))

  // ── Edges ────────────────────────────────────────────────────────────────
  const linkKey = (e) => `${e.source?.id ?? e.source}→${e.target?.id ?? e.target}`
  const linkMap = new Map(existing.links.map((l) => [linkKey(l), l]))

  for (const se of snapEdges) {
    const key = `${se.source}→${se.target}`
    if (!validIds.has(se.source) || !validIds.has(se.target)) continue
    if (linkMap.has(key)) {
      linkMap.get(key).flagged = se.flagged
      linkMap.get(key).amount  = se.amount
    } else {
      linkMap.set(key, {
        source:  se.source,
        target:  se.target,
        amount:  se.amount  || 0,
        flagged: se.flagged || false,
      })
    }
  }

  // Remove links whose nodes were evicted
  const links = [...linkMap.values()].filter(
    (l) =>
      validIds.has(l.source?.id ?? l.source) &&
      validIds.has(l.target?.id ?? l.target)
  )

  return { nodes, links }
}

/**
 * Returns node color based on risk state.
 */
export function nodeColor(node, flaggedNeighborIds, topRiskIds) {
  if (topRiskIds.has(node.id) || flaggedNeighborIds.has(node.id)) return '#ef4444'
  if ((node.risk_score || 0) >= 0.4) return '#f59e0b'
  return '#2dd4bf'
}

/**
 * Build a Set of node IDs that have at least one flagged edge.
 */
export function buildFlaggedNeighborSet(links) {
  const s = new Set()
  for (const l of links) {
    if (l.flagged) {
      s.add(l.source?.id ?? l.source)
      s.add(l.target?.id ?? l.target)
    }
  }
  return s
}

/**
 * Radius of a node scaled by tx_count.
 */
export function nodeRadius(txCount) {
  const min = 7, max = 26
  const scale = Math.sqrt(Math.max(1, txCount || 1))
  return Math.min(max, Math.max(min, min + scale * 2))
}
