import { useRef, useCallback } from 'react'
import { mergeGraphData } from '../utils/graphUtils'

/**
 * useGraph - manages the mutable D3 graph data (nodes + links).
 * Lives outside React state to avoid re-renders on every SSE tick.
 * Consumers call `updateGraph` and D3 handles its own DOM mutations.
 */
export function useGraph() {
  const graphDataRef = useRef({ nodes: [], links: [] })
  const topRiskRef   = useRef(new Set())

  const updateTopRisk = useCallback((topRiskAccounts = []) => {
    topRiskRef.current = new Set(topRiskAccounts.map((a) => a.id ?? a))
  }, [])

  const updateGraph = useCallback((snapshot) => {
    graphDataRef.current = mergeGraphData(
      graphDataRef.current,
      snapshot,
      topRiskRef.current
    )
    return graphDataRef.current
  }, [])

  const resetGraph = useCallback(() => {
    graphDataRef.current = { nodes: [], links: [] }
    topRiskRef.current   = new Set()
  }, [])

  const getGraph = useCallback(() => graphDataRef.current, [])

  return { updateGraph, updateTopRisk, resetGraph, getGraph, graphDataRef }
}
