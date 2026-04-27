// Currency formatting
export function formatCurrency(amount) {
  if (amount === undefined || amount === null) return '$0.00'
  return new Intl.NumberFormat('en-US', {
    style: 'currency',
    currency: 'USD',
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  }).format(amount)
}

// Relative time (e.g. "3s ago")
export function timeAgo(timestamp) {
  if (!timestamp) return ''
  const now = Date.now()
  const then = new Date(timestamp).getTime()
  const diffMs = now - then
  if (isNaN(diffMs)) return ''
  const secs = Math.floor(diffMs / 1000)
  if (secs < 5)  return 'just now'
  if (secs < 60) return `${secs}s ago`
  const mins = Math.floor(secs / 60)
  if (mins < 60) return `${mins}m ago`
  return `${Math.floor(mins / 60)}h ago`
}

// Score → CSS color class
export function scoreColor(score) {
  if (score >= 0.7) return '#ef4444'   // danger
  if (score >= 0.4) return '#f59e0b'   // warning
  return '#2dd4bf'                      // safe
}

// Score → text label
export function scoreLabel(score) {
  if (score >= 0.7) return 'HIGH RISK'
  if (score >= 0.4) return 'MEDIUM RISK'
  return 'SAFE'
}

// Verdict → color
export function verdictColor(verdict) {
  if (!verdict) return '#94a3b8'
  const v = verdict.toUpperCase()
  if (v.includes('HIGH'))   return '#ef4444'
  if (v.includes('MEDIUM')) return '#f59e0b'
  return '#2dd4bf'
}

// Verdict → bg class for badges
export function verdictBadgeStyle(verdict) {
  if (!verdict) return { bg: '#2d3148', text: '#94a3b8' }
  const v = verdict.toUpperCase()
  if (v.includes('HIGH'))   return { bg: 'rgba(239,68,68,0.15)',  text: '#ef4444',  border: '#ef444450' }
  if (v.includes('MEDIUM')) return { bg: 'rgba(245,158,11,0.15)', text: '#f59e0b',  border: '#f59e0b50' }
  return                            { bg: 'rgba(45,212,191,0.15)', text: '#2dd4bf',  border: '#2dd4bf50' }
}

// Format score as 0.00
export function formatScore(score) {
  if (score === undefined || score === null) return '0.00'
  return Number(score).toFixed(2)
}

// Format large numbers
export function formatNumber(n) {
  if (!n && n !== 0) return '0'
  if (n >= 1_000_000) return (n / 1_000_000).toFixed(1) + 'M'
  if (n >= 1_000)     return (n / 1_000).toFixed(1) + 'K'
  return String(n)
}
