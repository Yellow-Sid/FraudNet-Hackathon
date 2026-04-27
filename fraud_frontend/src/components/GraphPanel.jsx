import React, {
  useEffect,
  useRef,
  useCallback,
  useState,
} from 'react'
import * as d3 from 'd3'
import {
  nodeColor,
  buildFlaggedNeighborSet,
  nodeRadius,
} from '../utils/graphUtils'
import { formatCurrency, formatScore } from '../utils/formatters'

export default function GraphPanel({
  graphDataRef,
  graphMeta,
  highlightedNodeId,
  onNodeClick,
  registerUpdateCallback,
  flaggedAccounts = new Map(),   // ← new prop; default = empty Map
}) {
  const svgRef       = useRef(null)
  const simRef       = useRef(null)
  const gRef         = useRef({})       // { node, link, label, ring }
  const tooltipRef   = useRef(null)
  const containerRef = useRef(null)
  const sizeRef      = useRef({ w: 800, h: 500 })
  const [isEmpty, setIsEmpty] = useState(true)

  // ── Init D3 simulation ──────────────────────────────────────────────────
  useEffect(() => {
    const container = containerRef.current
    if (!container) return

    const { width: w, height: h } = container.getBoundingClientRect()
    sizeRef.current = { w, h }

    const svg = d3.select(svgRef.current)
    svg.selectAll('*').remove()

    svg.attr('width', w).attr('height', h)

    // Scanline gradient background
    const defs = svg.append('defs')

    // Arrowhead markers
    defs.append('marker')
      .attr('id', 'arrow-normal')
      .attr('viewBox', '0 -4 8 8')
      .attr('refX', 20)
      .attr('refY', 0)
      .attr('markerWidth', 5)
      .attr('markerHeight', 5)
      .attr('orient', 'auto')
      .append('path')
      .attr('d', 'M0,-4L8,0L0,4')
      .attr('fill', '#4b5563')

    defs.append('marker')
      .attr('id', 'arrow-flagged')
      .attr('viewBox', '0 -4 8 8')
      .attr('refX', 20)
      .attr('refY', 0)
      .attr('markerWidth', 5)
      .attr('markerHeight', 5)
      .attr('orient', 'auto')
      .append('path')
      .attr('d', 'M0,-4L8,0L0,4')
      .attr('fill', '#ef4444')

    // Radial gradient for node glow
    ;['teal', 'red', 'amber'].forEach(name => {
      const colors = { teal: '#2dd4bf', red: '#ef4444', amber: '#f59e0b' }
      const g = defs.append('radialGradient')
        .attr('id', `glow-${name}`)
        .attr('r', '50%')
      g.append('stop').attr('offset', '0%').attr('stop-color', colors[name]).attr('stop-opacity', 0.25)
      g.append('stop').attr('offset', '100%').attr('stop-color', colors[name]).attr('stop-opacity', 0)
    })

    // Grid lines (subtle)
    const grid = svg.append('g').attr('class', 'grid').attr('pointer-events', 'none')
    for (let x = 0; x < w; x += 60) {
      grid.append('line')
        .attr('x1', x).attr('y1', 0).attr('x2', x).attr('y2', h)
        .attr('stroke', '#ffffff05').attr('stroke-width', 1)
    }
    for (let y = 0; y < h; y += 60) {
      grid.append('line')
        .attr('x1', 0).attr('y1', y).attr('x2', w).attr('y2', y)
        .attr('stroke', '#ffffff05').attr('stroke-width', 1)
    }

    // Layers
    const gLink  = svg.append('g').attr('class', 'links')
    const gRing  = svg.append('g').attr('class', 'rings')
    const gNode  = svg.append('g').attr('class', 'nodes')
    const gLabel = svg.append('g').attr('class', 'labels')

    gRef.current = { link: gLink, ring: gRing, node: gNode, label: gLabel }

    // Simulation
    const sim = d3.forceSimulation([])
      .force('link',    d3.forceLink([]).id((d) => d.id).distance(80).strength(0.5))
      .force('charge',  d3.forceManyBody().strength(-200))
      .force('center',  d3.forceCenter(w / 2, h / 2))
      .force('collide', d3.forceCollide((d) => nodeRadius(d.tx_count) + 4))
      .alphaDecay(0.03)
      .on('tick', ticked)

    simRef.current = sim

    function ticked() {
      gRef.current.link?.selectAll('line')
        .attr('x1', (d) => d.source.x)
        .attr('y1', (d) => d.source.y)
        .attr('x2', (d) => d.target.x)
        .attr('y2', (d) => d.target.y)

      gRef.current.node?.selectAll('circle.node-body')
        .attr('cx', (d) => d.x)
        .attr('cy', (d) => d.y)

      gRef.current.ring?.selectAll('circle.pulse-ring')
        .attr('cx', (d) => d.x)
        .attr('cy', (d) => d.y)

      gRef.current.node?.selectAll('circle.glow-circle')
        .attr('cx', (d) => d.x)
        .attr('cy', (d) => d.y)

      gRef.current.label?.selectAll('text')
        .attr('x', (d) => d.x)
        .attr('y', (d) => d.y + nodeRadius(d.tx_count) + 11)
    }

    // Zoom & pan
    const zoom = d3.zoom()
      .scaleExtent([0.3, 4])
      .on('zoom', (e) => {
        gLink.attr('transform',  e.transform)
        gRing.attr('transform',  e.transform)
        gNode.attr('transform',  e.transform)
        gLabel.attr('transform', e.transform)
      })
    svg.call(zoom)

    return () => sim.stop()
  }, []) // eslint-disable-line

  // ── Render update — called from App via registerUpdateCallback ───────────
  const renderGraph = useCallback((merged, latestTx) => {
    if (!simRef.current || !gRef.current.node) return
    setIsEmpty(merged.nodes.length === 0)

    const { nodes, links } = merged
    const sim    = simRef.current
    const topIds = new Set((graphDataRef.current?.topRisk) || [])

    const flaggedSet = buildFlaggedNeighborSet(links)

    // ── Links ──────────────────────────────────────────────────────────────
    const linkSel = gRef.current.link
      .selectAll('line')
      .data(links, (d) => `${d.source?.id ?? d.source}→${d.target?.id ?? d.target}`)

    linkSel.exit().remove()

    const linkEnter = linkSel.enter().append('line')

    linkEnter.merge(linkSel)
      .attr('stroke',           (d) => d.flagged ? '#ef4444' : '#2d3148')
      .attr('stroke-width',     (d) => d.flagged ? 2.5 : 1)
      .attr('stroke-dasharray', (d) => d.flagged ? '6 3' : null)
      .attr('marker-end',       (d) => d.flagged ? 'url(#arrow-flagged)' : 'url(#arrow-normal)')
      .attr('opacity',          (d) => d.flagged ? 0.9 : 0.5)
      .style('animation',       (d) => d.flagged ? 'dashMove 0.8s linear infinite' : 'none')

    // ── Pulse rings (high-risk nodes only) ─────────────────────────────────
    const riskNodes = nodes.filter(
      (n) => flaggedSet.has(n.id) || (n.risk_score || 0) >= 0.7
    )

    const ringSel = gRef.current.ring
      .selectAll('circle.pulse-ring')
      .data(riskNodes, (d) => d.id)

    ringSel.exit().remove()
    ringSel.enter().append('circle')
      .attr('class', 'pulse-ring')
      .attr('r', 0)
      .attr('fill', 'none')
      .attr('stroke', '#ef4444')
      .attr('stroke-width', 1.5)
      .attr('opacity', 0)
      .merge(ringSel)
      .attr('stroke', (d) => nodeColor(d, flaggedSet, topIds))
      .style('animation', 'nodeRing 1.4s ease-out infinite')

    // ── Glow circles ──────────────────────────────────────────────────────
    const glowSel = gRef.current.node
      .selectAll('circle.glow-circle')
      .data(nodes, (d) => d.id)

    glowSel.exit().remove()

    glowSel.enter().append('circle')
      .attr('class', 'glow-circle')
      .attr('fill', (d) => {
        const c = nodeColor(d, flaggedSet, topIds)
        if (c === '#ef4444') return 'url(#glow-red)'
        if (c === '#f59e0b') return 'url(#glow-amber)'
        return 'url(#glow-teal)'
      })
      .attr('r', (d) => nodeRadius(d.tx_count) * 2.5)
      .attr('pointer-events', 'none')
      .merge(glowSel)
      .attr('r', (d) => nodeRadius(d.tx_count) * 2.5)
      .attr('fill', (d) => {
        const c = nodeColor(d, flaggedSet, topIds)
        if (c === '#ef4444') return 'url(#glow-red)'
        if (c === '#f59e0b') return 'url(#glow-amber)'
        return 'url(#glow-teal)'
      })

    // ── Main node circles ─────────────────────────────────────────────────
    const nodeSel = gRef.current.node
      .selectAll('circle.node-body')
      .data(nodes, (d) => d.id)

    nodeSel.exit()
      .transition().duration(300).attr('r', 0).attr('opacity', 0)
      .remove()

    const nodeEnter = nodeSel.enter().append('circle')
      .attr('class', 'node-body')
      .attr('r', 0)
      .attr('opacity', 0)
      .attr('stroke-width', 1.5)
      .style('cursor', 'pointer')
      .on('click', (event, d) => {
        event.stopPropagation()
        onNodeClick?.(d.id)
      })
      .on('mouseenter', (event, d) => showTooltip(event, d, flaggedSet, topIds))
      .on('mousemove',  (event) => moveTooltip(event))
      .on('mouseleave', hideTooltip)
      .call(
        d3.drag()
          .on('start', (event, d) => {
            if (!event.active) simRef.current.alphaTarget(0.15).restart()
            d.fx = d.x; d.fy = d.y
          })
          .on('drag', (event, d) => { d.fx = event.x; d.fy = event.y })
          .on('end', (event, d) => {
            if (!event.active) simRef.current.alphaTarget(0)
            d.fx = null; d.fy = null
          })
      )

    nodeEnter.transition().duration(400)
      .attr('r',       (d) => nodeRadius(d.tx_count))
      .attr('opacity', 1)

    nodeEnter.merge(nodeSel)
      .transition().duration(300)
      .attr('r',            (d) => nodeRadius(d.tx_count))
      .attr('fill',         (d) => {
        const c = nodeColor(d, flaggedSet, topIds)
        return c + '22'
      })
      .attr('stroke',       (d) => nodeColor(d, flaggedSet, topIds))
      .attr('opacity',      1)

    // ── Labels ────────────────────────────────────────────────────────────
    const labelSel = gRef.current.label
      .selectAll('text')
      .data(nodes.filter((n) => n.tx_count > 2), (d) => d.id)

    labelSel.exit().remove()

    labelSel.enter().append('text')
      .attr('text-anchor', 'middle')
      .attr('font-family', "'IBM Plex Mono', monospace")
      .attr('font-size',   9)
      .attr('fill',        '#94a3b880')
      .attr('pointer-events', 'none')
      .text((d) => d.id.slice(0, 6) + '…')

    // ── Feed simulation updated data ──────────────────────────────────────
    sim.nodes(nodes)
    sim.force('link').links(links)
    sim.alpha(0.1).restart()
  }, [onNodeClick, graphDataRef])

  // Register callback so App.jsx can call renderGraph
  useEffect(() => {
    registerUpdateCallback?.(renderGraph)
  }, [registerUpdateCallback, renderGraph])

  // Highlight a node from tx feed click
  useEffect(() => {
    if (!highlightedNodeId || !gRef.current.node) return
    gRef.current.node.selectAll('circle.node-body')
      .transition().duration(200)
      .attr('stroke-width', (d) => d.id === highlightedNodeId ? 3.5 : 1.5)
      .attr('stroke',       (d) => d.id === highlightedNodeId
        ? '#f1f5f9'
        : nodeColor(d, new Set(), new Set())
      )
    const timer = setTimeout(() => {
      gRef.current.node?.selectAll('circle.node-body')
        .transition().duration(400)
        .attr('stroke-width', 1.5)
    }, 1800)
    return () => clearTimeout(timer)
  }, [highlightedNodeId])

  // ── Tooltip helpers ──────────────────────────────────────────────────────
  function showTooltip(event, d, flaggedSet, topIds) {
    const tip = tooltipRef.current
    if (!tip) return
    const color = nodeColor(d, flaggedSet, topIds)
    tip.style.opacity  = '1'
    tip.style.display  = 'block'
    tip.innerHTML = `
      <div style="font-family:'IBM Plex Mono',monospace;font-size:11px;line-height:1.8">
        <div style="color:${color};font-weight:600;margin-bottom:4px">${d.id}</div>
        <div><span style="color:#94a3b8">txns   </span><span style="color:#f1f5f9">${d.tx_count || 0}</span></div>
        <div><span style="color:#94a3b8">sent   </span><span style="color:#f1f5f9">${formatCurrency(d.total_sent)}</span></div>
        <div><span style="color:#94a3b8">risk   </span><span style="color:${color}">${formatScore(d.risk_score)}</span></div>
      </div>
    `
    moveTooltip(event)
  }

  function moveTooltip(event) {
    const tip = tooltipRef.current
    if (!tip) return
    const x = event.offsetX + 14
    const y = event.offsetY - 10
    tip.style.left = x + 'px'
    tip.style.top  = y + 'px'
  }

  function hideTooltip() {
    const tip = tooltipRef.current
    if (tip) tip.style.opacity = '0'
  }

  // ── Flagged accounts list (sorted by score desc, most recent 8 shown) ───
  const flaggedList = [...flaggedAccounts.values()]
    .sort((a, b) => b.score - a.score)
    .slice(0, 8)

  return (
    <div
      ref={containerRef}
      className="scanline"
      style={{
        position:   'relative',
        width:      '100%',
        height:     '100%',
        background: '#0a0c10',
        overflow:   'hidden',
      }}
    >
      {/* Panel header */}
      <div
        style={{
          position:    'absolute',
          top:         0,
          left:        0,
          right:       0,
          display:     'flex',
          alignItems:  'center',
          justifyContent: 'space-between',
          padding:     '8px 14px',
          background:  'linear-gradient(180deg, #0f1117 0%, transparent 100%)',
          zIndex:      10,
          pointerEvents: 'none',
        }}
      >
        <span style={{
          fontFamily:    "'IBM Plex Mono', monospace",
          fontSize:      '0.65rem',
          letterSpacing: '0.14em',
          color:         '#6366f1',
          fontWeight:    500,
        }}>
          NETWORK GRAPH
        </span>
        {graphMeta && (
          <span style={{
            fontFamily: "'IBM Plex Mono', monospace",
            fontSize:   '0.6rem',
            color:      '#94a3b8',
            letterSpacing: '0.08em',
          }}>
            {graphMeta.node_count ?? 0}N · {graphMeta.edge_count ?? 0}E · {graphMeta.flagged_edges ?? 0}⚠
          </span>
        )}
      </div>

      {/* Empty state */}
      {isEmpty && (
        <div style={{
          position:       'absolute',
          inset:          0,
          display:        'flex',
          flexDirection:  'column',
          alignItems:     'center',
          justifyContent: 'center',
          gap:            '0.75rem',
          pointerEvents:  'none',
        }}>
          <svg width="40" height="40" viewBox="0 0 40 40">
            <circle cx="20" cy="20" r="18" fill="none" stroke="#2d3148" strokeWidth="1.5"/>
            <circle cx="20" cy="20" r="3"  fill="#2d3148"/>
            <line x1="8"  y1="8"  x2="14" y2="14" stroke="#2d3148" strokeWidth="1.5"/>
            <line x1="32" y1="8"  x2="26" y2="14" stroke="#2d3148" strokeWidth="1.5"/>
            <line x1="8"  y1="32" x2="14" y2="26" stroke="#2d3148" strokeWidth="1.5"/>
            <line x1="32" y1="32" x2="26" y2="26" stroke="#2d3148" strokeWidth="1.5"/>
          </svg>
          <span style={{
            fontFamily:    "'IBM Plex Mono', monospace",
            fontSize:      '0.7rem',
            letterSpacing: '0.12em',
            color:         '#2d3148',
          }}>
            AWAITING STREAM…
          </span>
        </div>
      )}

      {/* D3 SVG */}
      <svg ref={svgRef} style={{ width: '100%', height: '100%', display: 'block' }} />

      {/* ── FLAGGED ACCOUNTS OVERLAY ── */}
      {flaggedList.length > 0 && (
        <div
          style={{
            position:     'absolute',
            bottom:       36,          // sits above the corner decoration
            left:         12,
            width:        210,
            background:   'rgba(10,12,16,0.92)',
            border:       '1px solid #ef444440',
            borderRadius: 6,
            zIndex:       20,
            backdropFilter: 'blur(6px)',
            overflow:     'hidden',
          }}
        >
          {/* Header row */}
          <div style={{
            display:        'flex',
            alignItems:     'center',
            gap:            6,
            padding:        '6px 10px',
            borderBottom:   '1px solid #ef444430',
            background:     '#ef444410',
          }}>
            {/* Pulsing red dot */}
            <span style={{
              width:        7,
              height:       7,
              borderRadius: '50%',
              background:   '#ef4444',
              display:      'inline-block',
              flexShrink:   0,
              animation:    'pulseDot 1.2s ease-in-out infinite',
            }} />
            <span style={{
              fontFamily:    "'IBM Plex Mono', monospace",
              fontSize:      '0.6rem',
              letterSpacing: '0.13em',
              color:         '#ef4444',
              fontWeight:    600,
            }}>
              FLAGGED ACCOUNTS
            </span>
            <span style={{
              marginLeft:    'auto',
              fontFamily:    "'IBM Plex Mono', monospace",
              fontSize:      '0.55rem',
              color:         '#ef444480',
            }}>
              {flaggedAccounts.size}
            </span>
          </div>

          {/* Account rows */}
          <div style={{ maxHeight: 220, overflowY: 'auto' }}>
            {flaggedList.map((entry) => (
              <div
                key={entry.account_id}
                onClick={() => onNodeClick?.(entry.account_id)}
                style={{
                  display:       'flex',
                  alignItems:    'center',
                  gap:           8,
                  padding:       '5px 10px',
                  borderBottom:  '1px solid #ffffff08',
                  cursor:        'pointer',
                  transition:    'background 0.15s',
                }}
                onMouseEnter={(e) => e.currentTarget.style.background = '#ef444412'}
                onMouseLeave={(e) => e.currentTarget.style.background = 'transparent'}
              >
                {/* Score bar */}
                <div style={{ position: 'relative', width: 28, height: 28, flexShrink: 0 }}>
                  <svg width="28" height="28" viewBox="0 0 28 28">
                    <circle cx="14" cy="14" r="11" fill="none" stroke="#ef444420" strokeWidth="2.5"/>
                    <circle
                      cx="14" cy="14" r="11"
                      fill="none"
                      stroke="#ef4444"
                      strokeWidth="2.5"
                      strokeDasharray={`${entry.score * 69.1} 69.1`}
                      strokeLinecap="round"
                      transform="rotate(-90 14 14)"
                    />
                  </svg>
                  <span style={{
                    position:   'absolute',
                    inset:      0,
                    display:    'flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    fontFamily: "'IBM Plex Mono', monospace",
                    fontSize:   '0.45rem',
                    color:      '#ef4444',
                    fontWeight: 700,
                  }}>
                    {(entry.score * 100).toFixed(0)}
                  </span>
                </div>

                {/* Account info */}
                <div style={{ flex: 1, minWidth: 0 }}>
                  <div style={{
                    fontFamily:  "'IBM Plex Mono', monospace",
                    fontSize:    '0.65rem',
                    color:       '#f1f5f9',
                    fontWeight:  600,
                    whiteSpace:  'nowrap',
                    overflow:    'hidden',
                    textOverflow:'ellipsis',
                  }}>
                    {entry.account_id}
                  </div>
                  <div style={{
                    fontFamily: "'IBM Plex Mono', monospace",
                    fontSize:   '0.5rem',
                    color:      '#94a3b8',
                    marginTop:  1,
                    whiteSpace: 'nowrap',
                    overflow:   'hidden',
                    textOverflow: 'ellipsis',
                  }}>
                    {entry.rules.slice(0, 2).map(r => r.replace('_rule','')).join(' · ')}
                    {entry.rules.length > 2 ? ` +${entry.rules.length - 2}` : ''}
                  </div>
                </div>

                {/* Hit count badge */}
                {entry.hits > 1 && (
                  <span style={{
                    fontFamily:  "'IBM Plex Mono', monospace",
                    fontSize:    '0.5rem',
                    color:       '#ef4444',
                    background:  '#ef444420',
                    border:      '1px solid #ef444440',
                    borderRadius: 3,
                    padding:     '1px 4px',
                    flexShrink:  0,
                  }}>
                    ×{entry.hits}
                  </span>
                )}
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Corner decoration */}
      <svg
        style={{ position: 'absolute', bottom: 8, right: 8, opacity: 0.15, pointerEvents: 'none' }}
        width="60" height="60" viewBox="0 0 60 60"
      >
        <path d="M60,0 L60,60 L0,60" fill="none" stroke="#6366f1" strokeWidth="1"/>
        <path d="M60,15 L60,60 L15,60" fill="none" stroke="#6366f1" strokeWidth="0.5"/>
        <path d="M60,30 L60,60 L30,60" fill="none" stroke="#6366f1" strokeWidth="0.5"/>
      </svg>

      {/* Tooltip */}
      <div
        ref={tooltipRef}
        style={{
          position:     'absolute',
          background:   '#1a1d27',
          border:       '1px solid #2d3148',
          borderRadius: '6px',
          padding:      '8px 12px',
          pointerEvents:'none',
          zIndex:       100,
          opacity:      0,
          transition:   'opacity 0.12s',
          whiteSpace:   'nowrap',
        }}
      />

      {/* CSS for animations injected inline */}
      <style>{`
        @keyframes dashMove { to { stroke-dashoffset: -18; } }
        @keyframes nodeRing {
          0%   { r: 0;  opacity: 0.8; }
          100% { r: 22; opacity: 0; }
        }
        @keyframes pulseDot {
          0%, 100% { opacity: 1;   transform: scale(1); }
          50%      { opacity: 0.4; transform: scale(0.85); }
        }
      `}</style>
    </div>
  )
}