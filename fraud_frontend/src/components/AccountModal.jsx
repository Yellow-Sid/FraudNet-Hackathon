import React, { useEffect, useCallback } from 'react'
import {
  LineChart, Line, ResponsiveContainer, Tooltip, YAxis,
} from 'recharts'
import { formatCurrency, formatScore, scoreColor, verdictBadgeStyle } from '../utils/formatters'

export default function AccountModal({ account, onClose, onAccountClick }) {
  const handleKey = useCallback((e) => {
    if (e.key === 'Escape') onClose?.()
  }, [onClose])

  useEffect(() => {
    window.addEventListener('keydown', handleKey)
    return () => window.removeEventListener('keydown', handleKey)
  }, [handleKey])

  if (!account) return null

  // ── FIX 1: use backend-derived verdict directly instead of recomputing ──
  // account.risk_score does not exist in AccountProfile — was always 0 → SAFE
  const verdict  = account.verdict || 'SAFE'
  const score    = account.peak_risk_score ?? 0     // peak, not missing field
  const riskClr  = scoreColor(score)
  const badge    = verdictBadgeStyle(verdict)        // pass the real verdict string

  const sparkData = (account.risk_score_history || []).map((v, i) => ({ i, score: v }))

  return (
    <div
      onClick={onClose}
      style={{
        position:       'fixed',
        inset:          0,
        background:     'rgba(0,0,0,0.72)',
        zIndex:         1000,
        display:        'flex',
        alignItems:     'center',
        justifyContent: 'center',
        animation:      'fadeIn 0.15s ease-out',
      }}
    >
      <div
        onClick={(e) => e.stopPropagation()}
        style={{
          background:   '#1a1d27',
          border:       '1px solid #2d3148',
          borderRadius: '12px',
          width:        '420px',
          maxWidth:     '90vw',
          maxHeight:    '80vh',
          overflowY:    'auto',
          position:     'relative',
          animation:    'slideUp 0.2s ease-out',
        }}
      >
        {/* Header */}
        <div style={{
          display:        'flex',
          alignItems:     'center',
          justifyContent: 'space-between',
          padding:        '16px 20px',
          borderBottom:   '1px solid #2d3148',
        }}>
          <div style={{ display: 'flex', flexDirection: 'column', gap: '3px' }}>
            <span style={{
              fontFamily:    "'IBM Plex Mono', monospace",
              fontSize:      '0.6rem',
              letterSpacing: '0.12em',
              color:         '#94a3b8',
            }}>
              ACCOUNT PROFILE
            </span>
            <span style={{
              fontFamily: "'IBM Plex Mono', monospace",
              fontSize:   '1rem',
              fontWeight: 600,
              color:      '#f1f5f9',
            }}>
              {account.id || account.account_id || '—'}
            </span>
          </div>

          <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
            {/* ── FIX 2: render verdict string directly, not by comparing hex ── */}
            <span style={{
              fontFamily:    "'IBM Plex Mono', monospace",
              fontSize:      '0.6rem',
              fontWeight:    600,
              letterSpacing: '0.08em',
              padding:       '3px 9px',
              borderRadius:  '4px',
              background:    badge.bg,
              color:         badge.text,
              border:        `1px solid ${badge.border}`,
            }}>
              {verdict}
            </span>

            <button
              onClick={onClose}
              style={{
                background:    'transparent',
                border:        '1px solid #2d3148',
                borderRadius:  '4px',
                color:         '#94a3b8',
                cursor:        'pointer',
                width:         '26px',
                height:        '26px',
                display:       'flex',
                alignItems:    'center',
                justifyContent:'center',
                fontSize:      '0.8rem',
              }}
            >
              ✕
            </button>
          </div>
        </div>

        {/* Body */}
        <div style={{ padding: '16px 20px', display: 'flex', flexDirection: 'column', gap: '14px' }}>

          {/* Ring warning */}
          {account.is_in_ring && (
            <div style={{
              background:   '#ef444410',
              border:       '1px solid #ef444440',
              borderRadius: '6px',
              padding:      '10px 14px',
              display:      'flex',
              alignItems:   'center',
              gap:          '8px',
            }}>
              <span style={{ fontSize: '1rem' }}>⚠️</span>
              <span style={{
                fontFamily:    "'IBM Plex Mono', monospace",
                fontSize:      '0.68rem',
                color:         '#ef4444',
                letterSpacing: '0.05em',
              }}>
                FLAGGED: Account is part of a fraud ring cluster
              </span>
            </div>
          )}

          {/* HIGH RISK hit count banner */}
          {account.high_risk_count > 0 && (
            <div style={{
              background:   '#ef444410',
              border:       '1px solid #ef444430',
              borderRadius: '6px',
              padding:      '8px 14px',
              display:      'flex',
              justifyContent: 'space-between',
              alignItems:   'center',
            }}>
              <span style={{
                fontFamily:    "'IBM Plex Mono', monospace",
                fontSize:      '0.62rem',
                color:         '#ef4444',
                letterSpacing: '0.06em',
              }}>
                HIGH RISK DETECTIONS
              </span>
              <span style={{
                fontFamily: "'IBM Plex Mono', monospace",
                fontSize:   '0.85rem',
                fontWeight: 700,
                color:      '#ef4444',
              }}>
                ×{account.high_risk_count}
              </span>
            </div>
          )}

          {/* Stats grid */}
          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr 1fr', gap: '10px' }}>
            <StatBox label="TRANSACTIONS" value={account.tx_count ?? '—'} />
            <StatBox label="TOTAL SENT"   value={formatCurrency(account.total_sent)} />
            <StatBox label="TOTAL RECV"   value={formatCurrency(account.total_received)} />
          </div>

          {/* Risk score — peak and latest */}
          <div>
            <div style={{
              display:        'flex',
              justifyContent: 'space-between',
              alignItems:     'center',
              marginBottom:   '5px',
            }}>
              <span style={{
                fontFamily:    "'IBM Plex Mono', monospace",
                fontSize:      '0.6rem',
                letterSpacing: '0.1em',
                color:         '#94a3b8',
              }}>
                PEAK RISK SCORE
              </span>
              <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                {account.latest_risk_score !== undefined && (
                  <span style={{
                    fontFamily: "'IBM Plex Mono', monospace",
                    fontSize:   '0.6rem',
                    color:      '#64748b',
                  }}>
                    latest {formatScore(account.latest_risk_score)}
                  </span>
                )}
                <span style={{
                  fontFamily: "'IBM Plex Mono', monospace",
                  fontSize:   '0.8rem',
                  fontWeight: 600,
                  color:      riskClr,
                }}>
                  {formatScore(score)}
                </span>
              </div>
            </div>
            <div style={{ height: '4px', background: '#2d3148', borderRadius: '2px', overflow: 'hidden' }}>
              <div style={{
                height:       '100%',
                width:        `${score * 100}%`,
                background:   `linear-gradient(90deg, #6366f1, ${riskClr})`,
                borderRadius: '2px',
                transition:   'width 0.4s ease',
              }} />
            </div>
          </div>

          {/* Sparkline */}
          {sparkData.length > 1 && (
            <div>
              <span style={{
                fontFamily:    "'IBM Plex Mono', monospace",
                fontSize:      '0.6rem',
                letterSpacing: '0.1em',
                color:         '#94a3b8',
                display:       'block',
                marginBottom:  '6px',
              }}>
                RISK HISTORY
              </span>
              <ResponsiveContainer width="100%" height={50}>
                <LineChart data={sparkData}>
                  <YAxis domain={[0, 1]} hide />
                  <Tooltip
                    content={({ payload }) =>
                      payload?.[0]
                        ? <div style={{
                            background:   '#0f1117',
                            border:       '1px solid #2d3148',
                            borderRadius: '3px',
                            padding:      '3px 7px',
                            fontFamily:   'IBM Plex Mono',
                            fontSize:     '0.65rem',
                            color:        riskClr,
                          }}>
                            {formatScore(payload[0].value)}
                          </div>
                        : null
                    }
                  />
                  <Line
                    type="monotone"
                    dataKey="score"
                    stroke={riskClr}
                    strokeWidth={1.5}
                    dot={false}
                    isAnimationActive={false}
                  />
                </LineChart>
              </ResponsiveContainer>
            </div>
          )}

          {/* Connected accounts */}
          {account.connected_accounts?.length > 0 && (
            <div>
              <span style={{
                fontFamily:    "'IBM Plex Mono', monospace",
                fontSize:      '0.6rem',
                letterSpacing: '0.1em',
                color:         '#94a3b8',
                display:       'block',
                marginBottom:  '6px',
              }}>
                CONNECTED ACCOUNTS ({account.connected_accounts.length})
              </span>
              <div style={{ display: 'flex', flexWrap: 'wrap', gap: '6px' }}>
                {account.connected_accounts.map((id) => (
                  <button
                    key={id}
                    onClick={() => onAccountClick?.(id)}
                    style={{
                      fontFamily:   "'IBM Plex Mono', monospace",
                      fontSize:     '0.65rem',
                      background:   '#2d314820',
                      border:       '1px solid #2d3148',
                      borderRadius: '4px',
                      color:        '#6366f1',
                      padding:      '3px 10px',
                      cursor:       'pointer',
                      transition:   'all 0.15s',
                    }}
                    onMouseEnter={(e) => {
                      e.target.style.borderColor = '#6366f1'
                      e.target.style.background  = '#6366f120'
                    }}
                    onMouseLeave={(e) => {
                      e.target.style.borderColor = '#2d3148'
                      e.target.style.background  = '#2d314820'
                    }}
                  >
                    {id}
                  </button>
                ))}
              </div>
            </div>
          )}
        </div>

        <style>{`
          @keyframes fadeIn  { from { opacity: 0 } to { opacity: 1 } }
          @keyframes slideUp {
            from { opacity: 0; transform: translateY(12px) }
            to   { opacity: 1; transform: translateY(0) }
          }
        `}</style>
      </div>
    </div>
  )
}

function StatBox({ label, value }) {
  return (
    <div style={{
      background:   '#0f1117',
      border:       '1px solid #2d3148',
      borderRadius: '6px',
      padding:      '8px 10px',
    }}>
      <div style={{
        fontFamily:    "'IBM Plex Mono', monospace",
        fontSize:      '0.55rem',
        letterSpacing: '0.1em',
        color:         '#94a3b8',
        marginBottom:  '3px',
      }}>
        {label}
      </div>
      <div style={{
        fontFamily: "'IBM Plex Mono', monospace",
        fontSize:   '0.82rem',
        fontWeight: 600,
        color:      '#f1f5f9',
      }}>
        {value ?? '—'}
      </div>
    </div>
  )
}