import React, { useRef, useEffect, useCallback } from 'react'
import {
  formatCurrency,
  timeAgo,
  verdictBadgeStyle,
  scoreColor,
} from '../utils/formatters'

export default function TransactionFeed({ transactions, highlightedTxId, onTxClick }) {
  const containerRef    = useRef(null)
  const userScrolledRef = useRef(false)
  const prevCountRef    = useRef(0)

  // Auto-scroll to top unless user has scrolled
  useEffect(() => {
    if (transactions.length === prevCountRef.current) return
    prevCountRef.current = transactions.length

    const el = containerRef.current
    if (!el || userScrolledRef.current) return
    el.scrollTo({ top: 0, behavior: 'smooth' })
  }, [transactions])

  const handleScroll = useCallback(() => {
    const el = containerRef.current
    if (!el) return
    userScrolledRef.current = el.scrollTop > 40
  }, [])

  return (
    <div style={{ display: 'flex', flexDirection: 'column', height: '100%' }}>
      {/* Panel header */}
      <div
        style={{
          display:       'flex',
          alignItems:    'center',
          justifyContent:'space-between',
          padding:       '8px 14px',
          borderBottom:  '1px solid #2d3148',
          flexShrink:    0,
        }}
      >
        <span style={{
          fontFamily:    "'IBM Plex Mono', monospace",
          fontSize:      '0.65rem',
          letterSpacing: '0.14em',
          color:         '#6366f1',
          fontWeight:    500,
        }}>
          TRANSACTION FEED
        </span>
        <span style={{
          fontFamily:  "'IBM Plex Mono', monospace",
          fontSize:    '0.6rem',
          color:       '#94a3b8',
        }}>
          {transactions.length} / 50
        </span>
      </div>

      {/* Scrollable list */}
      <div
        ref={containerRef}
        onScroll={handleScroll}
        style={{
          flex:       '1 1 0',
          overflowY:  'auto',
          overflowX:  'hidden',
          padding:    '6px 0',
        }}
      >
        {transactions.length === 0 ? (
          <EmptyState />
        ) : (
          transactions.map((tx) => (
            <TxRow
              key={tx.transaction_id}
              tx={tx}
              highlighted={tx.transaction_id === highlightedTxId}
              onClick={() => onTxClick?.(tx)}
            />
          ))
        )}
      </div>
    </div>
  )
}

function EmptyState() {
  return (
    <div style={{
      display:        'flex',
      flexDirection:  'column',
      alignItems:     'center',
      justifyContent: 'center',
      height:         '200px',
      gap:            '8px',
    }}>
      <span style={{
        fontFamily:    "'IBM Plex Mono', monospace",
        fontSize:      '0.65rem',
        letterSpacing: '0.12em',
        color:         '#2d3148',
      }}>
        NO TRANSACTIONS YET
      </span>
    </div>
  )
}

function TxRow({ tx, highlighted, onClick }) {
  const badge  = verdictBadgeStyle(tx.verdict)
  const pct    = Math.round((tx.final_score || 0) * 100)
  const bar    = scoreColor(tx.final_score || 0)
  const isNew  = tx._isNew

  return (
    <div
      onClick={onClick}
      style={{
        padding:       '8px 14px',
        borderBottom:  '1px solid #1e2135',
        cursor:        'pointer',
        background:    highlighted ? '#1e2135' : 'transparent',
        borderLeft:    highlighted ? `3px solid ${badge.text}` : '3px solid transparent',
        transition:    'background 0.2s',
        animation:     'txSlideIn 0.28s ease-out',
        position:      'relative',
      }}
      onMouseEnter={(e) => e.currentTarget.style.background = '#1a1d2750'}
      onMouseLeave={(e) => e.currentTarget.style.background = highlighted ? '#1e2135' : 'transparent'}
    >
      {/* Row top: verdict badge + sender→receiver + amount */}
      <div style={{ display: 'flex', alignItems: 'center', gap: '8px', marginBottom: '5px' }}>
        {/* Verdict badge */}
        <span style={{
          fontFamily:    "'IBM Plex Mono', monospace",
          fontSize:      '0.58rem',
          fontWeight:    600,
          letterSpacing: '0.08em',
          padding:       '2px 6px',
          borderRadius:  '3px',
          background:    badge.bg,
          color:         badge.text,
          border:        `1px solid ${badge.border}`,
          whiteSpace:    'nowrap',
          flexShrink:    0,
        }}>
          {tx.verdict || 'SAFE'}
        </span>

        {/* Sender → Receiver */}
        <div style={{
          flex:        1,
          display:     'flex',
          alignItems:  'center',
          gap:         '4px',
          overflow:    'hidden',
          minWidth:    0,
        }}>
          <span style={{
            fontFamily:  "'IBM Plex Mono', monospace",
            fontSize:    '0.68rem',
            color:       '#f1f5f9',
            overflow:    'hidden',
            textOverflow:'ellipsis',
            whiteSpace:  'nowrap',
            maxWidth:    '80px',
          }}>
            {tx.sender_id || '—'}
          </span>
          <span style={{ color: '#4b5563', fontSize: '0.65rem', flexShrink: 0 }}>→</span>
          <span style={{
            fontFamily:  "'IBM Plex Mono', monospace",
            fontSize:    '0.68rem',
            color:       '#94a3b8',
            overflow:    'hidden',
            textOverflow:'ellipsis',
            whiteSpace:  'nowrap',
            maxWidth:    '80px',
          }}>
            {tx.receiver_id || '—'}
          </span>
        </div>

        {/* Amount */}
        <span style={{
          fontFamily:  "'IBM Plex Mono', monospace",
          fontSize:    '0.75rem',
          fontWeight:  600,
          color:       badge.text,
          flexShrink:  0,
        }}>
          {formatCurrency(tx.amount)}
        </span>
      </div>

      {/* Row mid: location + time + rules */}
      <div style={{ display: 'flex', alignItems: 'center', gap: '6px', flexWrap: 'wrap', marginBottom: '5px' }}>
        {tx.location && (
          <span style={{
            fontFamily: "'IBM Plex Sans', sans-serif",
            fontSize:   '0.62rem',
            color:      '#94a3b8',
          }}>
            📍 {tx.location}
          </span>
        )}
        <span style={{
          fontFamily:  "'IBM Plex Mono', monospace",
          fontSize:    '0.58rem',
          color:       '#4b5563',
          marginLeft:  'auto',
          flexShrink:  0,
        }}>
          {timeAgo(tx.timestamp)}
        </span>

        {(tx.triggered_rules || []).map((rule) => (
          <span
            key={rule}
            style={{
              fontFamily:    "'IBM Plex Mono', monospace",
              fontSize:      '0.55rem',
              letterSpacing: '0.06em',
              padding:       '1px 5px',
              borderRadius:  '2px',
              background:    '#ef444415',
              color:         '#ef4444',
              border:        '1px solid #ef444430',
            }}
          >
            {rule}
          </span>
        ))}
      </div>

      {/* Risk score bar */}
      <div style={{
        height:       '2px',
        background:   '#1e2135',
        borderRadius: '1px',
        overflow:     'hidden',
      }}>
        <div style={{
          height:           '100%',
          width:            `${pct}%`,
          background:       bar,
          borderRadius:     '1px',
          transition:       'width 0.4s ease',
          boxShadow:        `0 0 4px ${bar}60`,
        }} />
      </div>
    </div>
  )
}
