import React, { useMemo } from 'react'
import {
  AreaChart, Area, XAxis, YAxis, Tooltip, ResponsiveContainer,
  BarChart, Bar, Cell, CartesianGrid,
} from 'recharts'
import { formatNumber, formatScore, scoreColor } from '../utils/formatters'

const CARD_STYLE = {
  background:   '#1a1d27',
  border:       '1px solid #2d3148',
  borderRadius: '8px',
  padding:      '10px 14px',
  display:      'flex',
  flexDirection:'column',
  gap:          '2px',
  minWidth:     '110px',
}

export default function AnalyticsBar({ stats, graphMeta, trendData }) {
  const alertData = useMemo(() => {
    if (!stats?.alerts_by_type) return []
    const t = stats.alerts_by_type
    return [
      { name: 'velocity',     value: t.velocity     || 0, color: '#f59e0b' },
      { name: 'large_amount', value: t.large_amount  || 0, color: '#ef4444' },
      { name: 'geo_jump',     value: t.geo_jump      || 0, color: '#818cf8' },
      { name: 'ring',         value: t.ring          || 0, color: '#f43f5e' },
    ]
  }, [stats])

  const avgScore  = stats?.avg_risk_score || 0
  const scoreClr  = scoreColor(avgScore)

  return (
    <div
      style={{
        display:        'flex',
        alignItems:     'stretch',
        gap:            '10px',
        padding:        '10px 14px',
        height:         '130px',
        overflowX:      'auto',
        overflowY:      'hidden',
      }}
    >
      {/* Stat cards */}
      <div style={CARD_STYLE}>
        <Label>TOTAL TXN</Label>
        <Value>{formatNumber(stats?.total_processed || 0)}</Value>
      </div>

      <div style={CARD_STYLE}>
        <Label>FRAUDS</Label>
        <Value color="#ef4444">{formatNumber(stats?.fraud_count || 0)}</Value>
        {stats?.fraud_rate != null && (
          <span style={{
            fontFamily: "'IBM Plex Mono', monospace",
            fontSize:   '0.6rem',
            color:      '#ef4444',
            background: '#ef444415',
            border:     '1px solid #ef444430',
            borderRadius: '2px',
            padding:    '1px 5px',
            alignSelf:  'flex-start',
            marginTop:  '2px',
          }}>
            {(stats.fraud_rate * 100).toFixed(1)}%
          </span>
        )}
      </div>

      <div style={CARD_STYLE}>
        <Label>AVG RISK</Label>
        <Value color={scoreClr}>{formatScore(avgScore)}</Value>
        <div style={{
          height:       '3px',
          background:   '#2d3148',
          borderRadius: '2px',
          marginTop:    '4px',
          overflow:     'hidden',
        }}>
          <div style={{
            height:     '100%',
            width:      `${avgScore * 100}%`,
            background: scoreClr,
            transition: 'width 0.6s ease',
          }} />
        </div>
      </div>

      <div style={CARD_STYLE}>
        <Label>ACCOUNTS</Label>
        <Value>{graphMeta?.node_count ?? '—'}</Value>
        {graphMeta?.flagged_edges > 0 && (
          <span style={{
            fontFamily: "'IBM Plex Mono', monospace",
            fontSize:   '0.58rem',
            color:      '#ef4444',
            marginTop:  '2px',
          }}>
            ⚠ {graphMeta.flagged_edges} flagged
          </span>
        )}
      </div>

      {/* Separator */}
      <div style={{ width: 1, background: '#2d3148', flexShrink: 0, margin: '0 4px' }} />

      {/* Fraud trend area chart */}
      <div style={{ flex: '2 1 200px', minWidth: '180px' }}>
        <div style={{
          fontFamily:    "'IBM Plex Mono', monospace",
          fontSize:      '0.6rem',
          letterSpacing: '0.1em',
          color:         '#6366f1',
          marginBottom:  '4px',
        }}>
          RISK TREND
        </div>
        <ResponsiveContainer width="100%" height={82}>
          <AreaChart data={trendData} margin={{ top: 4, right: 4, left: -28, bottom: 0 }}>
            <defs>
              <linearGradient id="riskGrad" x1="0" y1="0" x2="0" y2="1">
                <stop offset="5%"  stopColor="#ef4444" stopOpacity={0.4} />
                <stop offset="95%" stopColor="#f59e0b" stopOpacity={0.05} />
              </linearGradient>
            </defs>
            <XAxis dataKey="index" hide />
            <YAxis domain={[0, 1]} tick={{ fontSize: 8, fill: '#4b5563', fontFamily: 'IBM Plex Mono' }} />
            <Tooltip content={<RiskTooltip />} />
            <Area
              type="monotone"
              dataKey="final_score"
              stroke="#ef4444"
              strokeWidth={1.5}
              fill="url(#riskGrad)"
              dot={false}
              isAnimationActive={false}
            />
          </AreaChart>
        </ResponsiveContainer>
      </div>

      {/* Alert breakdown bar chart */}
      {alertData.length > 0 && (
        <div style={{ flex: '1 1 150px', minWidth: '140px' }}>
          <div style={{
            fontFamily:    "'IBM Plex Mono', monospace",
            fontSize:      '0.6rem',
            letterSpacing: '0.1em',
            color:         '#6366f1',
            marginBottom:  '4px',
          }}>
            ALERT TYPES
          </div>
          <ResponsiveContainer width="100%" height={82}>
            <BarChart
              data={alertData}
              layout="vertical"
              margin={{ top: 0, right: 8, left: 0, bottom: 0 }}
            >
              <XAxis type="number" hide />
              <YAxis
                type="category"
                dataKey="name"
                width={65}
                tick={{ fontSize: 8, fill: '#94a3b8', fontFamily: 'IBM Plex Mono' }}
              />
              <Bar dataKey="value" radius={[0, 2, 2, 0]} isAnimationActive={false}>
                {alertData.map((entry) => (
                  <Cell key={entry.name} fill={entry.color} />
                ))}
              </Bar>
            </BarChart>
          </ResponsiveContainer>
        </div>
      )}
    </div>
  )
}

function Label({ children }) {
  return (
    <span style={{
      fontFamily:    "'IBM Plex Mono', monospace",
      fontSize:      '0.55rem',
      letterSpacing: '0.12em',
      color:         '#94a3b8',
      lineHeight:    1,
    }}>
      {children}
    </span>
  )
}

function Value({ children, color = '#f1f5f9' }) {
  return (
    <span style={{
      fontFamily:  "'IBM Plex Mono', monospace",
      fontSize:    '1.3rem',
      fontWeight:  700,
      color,
      lineHeight:  1.1,
    }}>
      {children}
    </span>
  )
}

function RiskTooltip({ active, payload }) {
  if (!active || !payload?.length) return null
  const d = payload[0].payload
  return (
    <div style={{
      background:   '#1a1d27',
      border:       '1px solid #2d3148',
      borderRadius: '4px',
      padding:      '6px 10px',
      fontFamily:   "'IBM Plex Mono', monospace",
      fontSize:     '0.65rem',
    }}>
      <div style={{ color: scoreColor(d.final_score), fontWeight: 600 }}>
        {d.verdict || 'SAFE'}
      </div>
      <div style={{ color: '#94a3b8' }}>
        score: <span style={{ color: '#f1f5f9' }}>{formatScore(d.final_score)}</span>
      </div>
      {d.triggered_rules?.length > 0 && (
        <div style={{ color: '#ef4444', marginTop: 2 }}>
          {d.triggered_rules.join(', ')}
        </div>
      )}
    </div>
  )
}
