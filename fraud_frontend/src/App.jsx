import React, { useState, useEffect, useCallback, useRef } from 'react'
import Header       from './components/Header'
import GraphPanel   from './components/GraphPanel'
import TransactionFeed from './components/TransactionFeed'
import AnalyticsBar from './components/AnalyticsBar'
import AccountModal from './components/AccountModal'
import { useSSE }   from './hooks/useSSE'
import { useGraph } from './hooks/useGraph'

const MAX_TX = 50
const STATS_POLL_MS = 3000
const MAX_FLAGGED = 20   // keep the most recent 20 flagged accounts in the overlay

export default function App() {
  const [transactions, setTransactions]   = useState([])
  const [stats,        setStats]          = useState(null)
  const [graphMeta,    setGraphMeta]      = useState(null)
  const [isConnected,  setIsConnected]    = useState(false)
  const [selectedAccount, setSelectedAccount] = useState(null)
  const [highlightedTxId, setHighlightedTxId] = useState(null)
  const [highlightedNodeId, setHighlightedNodeId] = useState(null)

  // Trend data for AnalyticsBar chart (last 30 scores)
  const [trendData, setTrendData] = useState([])

  // ── NEW: flagged accounts — Map<account_id, {score, rules, hits, lastSeen}> ──
  // Using a Map so repeated flags on the same account just update the entry
  const [flaggedAccounts, setFlaggedAccounts] = useState(new Map())

  // D3 graph management
  const { updateGraph, updateTopRisk, resetGraph, graphDataRef } = useGraph()

  // Ref to notify GraphPanel of new snapshot without re-render
  const graphUpdateCbRef = useRef(null)

  // ── SSE message handler ──────────────────────────────────────────────────
  const handleMessage = useCallback((tx) => {
    // Update transactions
    setTransactions((prev) => {
      const next = [tx, ...prev]
      return next.slice(0, MAX_TX)
    })

    // Update trend
    setTrendData((prev) => {
      const next = [
        ...prev,
        {
          index:           prev.length,
          final_score:     tx.final_score  || 0,
          verdict:         tx.verdict      || 'SAFE',
          triggered_rules: tx.triggered_rules || [],
          tx_id:           tx.transaction_id,
        },
      ]
      return next.slice(-30)
    })

    // ── Track flagged (HIGH RISK) accounts ───────────────────────────────
    if (tx.verdict === 'HIGH RISK') {
      setFlaggedAccounts((prev) => {
        const next = new Map(prev)
        const existing = next.get(tx.sender_id)
        next.set(tx.sender_id, {
          account_id: tx.sender_id,
          score:      tx.final_score,
          rules:      tx.triggered_rules || [],
          hits:       (existing?.hits || 0) + 1,
          lastSeen:   tx.timestamp,
          amount:     tx.amount,
        })
        // Cap at MAX_FLAGGED — drop the oldest entry (first inserted)
        if (next.size > MAX_FLAGGED) {
          const firstKey = next.keys().next().value
          next.delete(firstKey)
        }
        return next
      })
    }

    // Update D3 graph
    if (tx.graph_snapshot) {
      const merged = updateGraph(tx.graph_snapshot)
      graphUpdateCbRef.current?.(merged, tx)
    }
  }, [updateGraph])

  const handleConnect    = useCallback(() => setIsConnected(true),  [])
  const handleDisconnect = useCallback(() => setIsConnected(false), [])

  useSSE({
    url:          '/stream',
    onMessage:    handleMessage,
    onConnect:    handleConnect,
    onDisconnect: handleDisconnect,
    enabled:      true,
  })

  // ── Stats polling ────────────────────────────────────────────────────────
  useEffect(() => {
    let alive = true
    const poll = async () => {
      try {
        const r = await fetch('/stats')
        if (r.ok && alive) {
          const data = await r.json()
          setStats(data)
        }
      } catch { /* backend not ready */ }
    }
    poll()
    const id = setInterval(poll, STATS_POLL_MS)
    return () => { alive = false; clearInterval(id) }
  }, [])

  // ── Graph meta polling ───────────────────────────────────────────────────
  useEffect(() => {
    let alive = true
    const poll = async () => {
      try {
        const r = await fetch('/graph')
        if (r.ok && alive) {
          const data = await r.json()
          setGraphMeta(data)
          updateTopRisk(data.top_risk_accounts || [])
        }
      } catch { /* backend not ready */ }
    }
    poll()
    const id = setInterval(poll, 5000)
    return () => { alive = false; clearInterval(id) }
  }, [updateTopRisk])

  // ── Reset ────────────────────────────────────────────────────────────────
  const handleReset = useCallback(async () => {
    try {
      await fetch('/reset', { method: 'POST' })
    } catch { /* ignore */ }
    setTransactions([])
    setTrendData([])
    setStats(null)
    setGraphMeta(null)
    setFlaggedAccounts(new Map())   // clear flagged list too
    resetGraph()
    graphUpdateCbRef.current?.({ nodes: [], links: [] }, null)
  }, [resetGraph])

  // ── Account modal ─────────────────────────────────────────────────────────
  const handleNodeClick = useCallback(async (nodeId) => {
    try {
      const r = await fetch(`/account/${nodeId}`)
      if (r.ok) {
        const data = await r.json()
        setSelectedAccount(data)
      }
    } catch { /* ignore */ }
  }, [])

  // ── Tx row click → highlight graph node ─────────────────────────────────
  const handleTxClick = useCallback((tx) => {
    setHighlightedTxId(tx.transaction_id)
    setHighlightedNodeId(tx.sender_id)
    setTimeout(() => setHighlightedTxId(null), 2000)
  }, [])

  return (
    <div
      className="flex flex-col"
      style={{ height: '100vh', background: '#0f1117', overflow: 'hidden' }}
    >
      {/* ── Header ── */}
      <Header
        isConnected={isConnected}
        stats={stats}
        onReset={handleReset}
        txCount={transactions.length}
      />

      {/* ── Main panels ── */}
      <div className="flex flex-1 min-h-0" style={{ gap: '1px', background: '#2d3148' }}>
        {/* Graph — 60% */}
        <div style={{ flex: '0 0 60%', background: '#0f1117', position: 'relative' }}>
          <GraphPanel
            graphDataRef={graphDataRef}
            graphMeta={graphMeta}
            highlightedNodeId={highlightedNodeId}
            onNodeClick={handleNodeClick}
            registerUpdateCallback={(cb) => { graphUpdateCbRef.current = cb }}
            flaggedAccounts={flaggedAccounts}   
            
          />
        </div>

        {/* Feed — 40% */}
        <div style={{ flex: '1 1 40%', background: '#0f1117', overflow: 'hidden' }}>
          <TransactionFeed
            transactions={transactions}
            highlightedTxId={highlightedTxId}
            onTxClick={handleTxClick}
          />
        </div>
      </div>

      {/* ── Analytics bar ── */}
      <div style={{ borderTop: '1px solid #2d3148', background: '#0f1117' }}>
        <AnalyticsBar
          stats={stats}
          graphMeta={graphMeta}
          trendData={trendData}
        />
      </div>

      {/* ── Account modal ── */}
      {selectedAccount && (
        <AccountModal
          account={selectedAccount}
          onClose={() => setSelectedAccount(null)}
          onAccountClick={(id) => {
            setSelectedAccount(null)
            setTimeout(() => handleNodeClick(id), 100)
          }}
        />
      )}
    </div>
  )
}