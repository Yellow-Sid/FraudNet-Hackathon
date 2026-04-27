import React from 'react'
import { formatNumber } from '../utils/formatters'

export default function Header({ isConnected, stats, onReset, txCount }) {
  const fraudRate = stats?.fraud_rate
    ? (stats.fraud_rate * 100).toFixed(1)
    : '0.0'

  return (
    <header
      style={{
        background:   '#0f1117',
        borderBottom: '1px solid #2d3148',
        padding:      '0 1.25rem',
        height:       '52px',
        display:      'flex',
        alignItems:   'center',
        gap:          '1.5rem',
        flexShrink:   0,
        position:     'relative',
      }}
    >
      {/* Title */}
      <div style={{ display: 'flex', alignItems: 'center', gap: '0.6rem' }}>
        {/* Hex icon */}
        <svg width="22" height="22" viewBox="0 0 22 22" fill="none">
          <polygon
            points="11,2 20,6.5 20,15.5 11,20 2,15.5 2,6.5"
            fill="none"
            stroke="#6366f1"
            strokeWidth="1.5"
          />
          <polygon
            points="11,6 16,8.5 16,13.5 11,16 6,13.5 6,8.5"
            fill="#6366f130"
            stroke="#6366f1"
            strokeWidth="1"
          />
        </svg>
        <span
          style={{
            fontFamily:  "'IBM Plex Mono', monospace",
            fontSize:    '1rem',
            fontWeight:  600,
            letterSpacing: '0.04em',
            color:       '#f1f5f9',
          }}
        >
          FRAUDNET
        </span>
        <span
          style={{
            fontFamily:  "'IBM Plex Sans', sans-serif",
            fontSize:    '0.75rem',
            fontWeight:  300,
            color:       '#94a3b8',
            letterSpacing: '0.1em',
            marginLeft:  '0.1rem',
          }}
        >
          / LIVE DETECTION
        </span>
      </div>

      {/* Live indicator */}
      <div style={{ display: 'flex', alignItems: 'center', gap: '0.4rem' }}>
        <span
          style={{
            width:        8,
            height:       8,
            borderRadius: '50%',
            background:   isConnected ? '#2dd4bf' : '#ef4444',
            display:      'block',
            animation:    isConnected ? 'pulseDot 2s ease-in-out infinite' : 'none',
            boxShadow:    isConnected
              ? '0 0 6px #2dd4bf80'
              : '0 0 6px #ef444480',
          }}
        />
        <span
          style={{
            fontFamily:  "'IBM Plex Mono', monospace",
            fontSize:    '0.65rem',
            letterSpacing: '0.12em',
            color:       isConnected ? '#2dd4bf' : '#ef4444',
            fontWeight:  500,
          }}
        >
          {isConnected ? 'LIVE' : 'DISCONNECTED'}
        </span>
      </div>

      {/* Divider */}
      <div style={{ width: 1, height: 20, background: '#2d3148' }} />

      {/* Stats strip */}
      <div style={{ display: 'flex', gap: '1.5rem', alignItems: 'center' }}>
        <Stat label="PROCESSED" value={formatNumber(stats?.total_processed ?? 0)} />
        <Stat label="FRAUDS" value={formatNumber(stats?.fraud_count ?? 0)} color="#ef4444" />
        <Stat
          label="FRAUD RATE"
          value={`${fraudRate}%`}
          color={parseFloat(fraudRate) > 20 ? '#ef4444' : parseFloat(fraudRate) > 10 ? '#f59e0b' : '#94a3b8'}
        />
        <Stat label="AVG RISK" value={stats ? stats.avg_risk_score?.toFixed(2) : '—'} />
      </div>

      {/* Spacer */}
      <div style={{ flex: 1 }} />

      {/* Innovathon badge */}
      <div
        style={{
          fontFamily:    "'IBM Plex Mono', monospace",
          fontSize:      '0.6rem',
          letterSpacing: '0.15em',
          color:         '#6366f160',
          border:        '1px solid #6366f130',
          padding:       '2px 8px',
          borderRadius:  '2px',
        }}
      >
        INNOVATHON 2.0
      </div>

      {/* Reset button */}
      <button
        onClick={onReset}
        style={{
          fontFamily:    "'IBM Plex Mono', monospace",
          fontSize:      '0.7rem',
          letterSpacing: '0.1em',
          background:    'transparent',
          border:        '1px solid #2d3148',
          color:         '#94a3b8',
          padding:       '4px 14px',
          borderRadius:  '4px',
          cursor:        'pointer',
          transition:    'all 0.15s',
        }}
        onMouseEnter={(e) => {
          e.target.style.borderColor = '#ef4444'
          e.target.style.color = '#ef4444'
        }}
        onMouseLeave={(e) => {
          e.target.style.borderColor = '#2d3148'
          e.target.style.color = '#94a3b8'
        }}
      >
        ↺ RESET
      </button>
    </header>
  )
}

function Stat({ label, value, color = '#f1f5f9' }) {
  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '1px' }}>
      <span
        style={{
          fontFamily:    "'IBM Plex Mono', monospace",
          fontSize:      '0.55rem',
          letterSpacing: '0.12em',
          color:         '#94a3b8',
          lineHeight:    1,
        }}
      >
        {label}
      </span>
      <span
        style={{
          fontFamily:  "'IBM Plex Mono', monospace",
          fontSize:    '0.85rem',
          fontWeight:  600,
          color,
          lineHeight:  1,
        }}
      >
        {value ?? '—'}
      </span>
    </div>
  )
}
