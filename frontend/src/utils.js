export function formatBytes(bytes) {
  if (!bytes || bytes === 0) return '0 B'
  const units = ['B', 'KB', 'MB', 'GB', 'TB']
  let v = bytes, i = 0
  while (v >= 1024 && i < units.length - 1) { v /= 1024; i++ }
  return `${v >= 10 || i === 0 ? v.toFixed(0) : v.toFixed(1)} ${units[i]}`
}

export function formatETA(job) {
  if (job.status !== 'downloading' || job.speedKbps === 0 || job.progress >= 100) return null
  const remaining = job.totalBytes - job.downloadedBytes
  const secs = Math.ceil(remaining / (job.speedKbps * 1024))
  if (!isFinite(secs) || secs < 0) return null
  const h = Math.floor(secs / 3600)
  const m = Math.floor((secs % 3600) / 60)
  const s = secs % 60
  if (h > 0) return `${h}h ${m}m`
  if (m > 0) return `${m}m ${s}s`
  return `${s}s`
}

export function statusMeta(status) {
  switch (status) {
    case 'complete':    return { label: 'Complete',    color: 'var(--accent)', bg: 'var(--accent-dim)' }
    case 'error':       return { label: 'Error',       color: 'var(--red)',    bg: 'var(--red-dim)' }
    case 'downloading': return { label: 'Downloading', color: 'var(--amber)',  bg: 'var(--amber-dim)' }
    case 'paused':      return { label: 'Paused',      color: 'var(--blue)',   bg: 'rgba(74,158,240,0.12)' }
    case 'stopped':     return { label: 'Stopped',     color: 'var(--muted)',  bg: 'var(--surface-3)' }
    default:            return { label: 'Starting',    color: 'var(--blue)',   bg: 'rgba(74,158,240,0.12)' }
  }
}
