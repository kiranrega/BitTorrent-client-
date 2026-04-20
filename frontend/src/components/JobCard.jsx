import { useRef, useEffect, useState } from 'react'
import { formatBytes, formatETA, statusMeta } from '../utils'
import styles from './JobCard.module.css'

export default function JobCard({ job }) {
  const cardRef = useRef(null)
  const isNew = useRef(true)
  const [isLoading, setIsLoading] = useState(false)

  useEffect(() => {
    if (isNew.current && cardRef.current) {
      cardRef.current.classList.add(styles.enter)
      const t = setTimeout(() => cardRef.current?.classList.remove(styles.enter), 500)
      isNew.current = false
      return () => clearTimeout(t)
    }
  }, [])

  const { label, color, bg } = statusMeta(job.status)
  const eta = formatETA(job)
  const pct = Math.min(job.progress || 0, 100)
  const isActive = job.status === 'downloading'
  const isPaused = job.status === 'paused'
  const isDone = job.status === 'complete'
  const isError = job.status === 'error'
  const isStopped = job.status === 'stopped'
  const progressLabel = pct >= 100 ? 'Ready' : `${pct.toFixed(1)}%`

  const barColor = isDone
    ? 'linear-gradient(90deg, #d9a94b 0%, #f0d38f 100%)'
    : isError
      ? 'var(--red)'
      : 'linear-gradient(90deg, #7aa5ff 0%, #e9b849 100%)'

  const handleControl = async (action) => {
    setIsLoading(true)
    try {
      const response = await fetch(`/api/downloads/${job.id}/${action}`, { method: 'POST' })
      if (!response.ok) {
        const err = await response.json()
        console.error(`Failed to ${action} download:`, err)
      }
    } catch (err) {
      console.error(`Error during ${action}:`, err)
    } finally {
      setIsLoading(false)
    }
  }

  const handleDelete = async (deleteFiles) => {
    setIsLoading(true)
    try {
      const response = await fetch(`/api/downloads/${job.id}`, {
        method: 'DELETE',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ deleteFiles })
      })
      if (!response.ok) {
        const err = await response.json()
        console.error('Failed to delete download:', err)
      }
    } catch (err) {
      console.error('Error during delete:', err)
    } finally {
      setIsLoading(false)
    }
  }

  const openDeleteDialog = () => {
    if (isDone) {
      // For completed downloads, ask if they want to delete the file
      const shouldDelete = window.confirm(
        `Delete "${job.name}"?\n\nClick OK to delete the job and downloaded file.\nClick Cancel to only remove from list.`
      )
      if (shouldDelete) {
        handleDelete(true)
      } else {
        handleDelete(false)
      }
    } else {
      // For active downloads, just confirm deletion
      const confirmed = window.confirm(
        `Delete "${job.name}"?\n\nThis will stop the download and remove it from the list.`
      )
      if (confirmed) {
        handleDelete(false)
      }
    }
  }

  return (
    <article ref={cardRef} className={`${styles.card} ${isDone ? styles.done : ''} ${isError ? styles.err : ''}`}>
      <div className={styles.topRow}>
        <div className={styles.meta}>
          <div className={styles.nameRow}>
            <span className={styles.name}>{job.name || 'Unknown torrent'}</span>
            <span className={styles.badge} style={{ color, background: bg }}>
              <span className={`${styles.dot} ${isActive ? styles.pulse : ''}`} style={{ background: color }} />
              {label}
            </span>
          </div>
          <p className={styles.path}>{job.outputPath || '—'}</p>
        </div>
        <div className={styles.progressMeta}>
          <span className={styles.progressValue}>{progressLabel}</span>
          <span className={styles.progressLabel}>{isDone ? 'Completed' : eta ? `ETA ${eta}` : 'Awaiting peers'}</span>
        </div>
      </div>

      <div className={styles.barTrack}>
        <div
          className={`${styles.barFill} ${isActive ? styles.animated : ''}`}
          style={{ width: `${pct}%`, background: barColor }}
        />
      </div>

      <div className={styles.stats}>
        <Stat label="Progress" value={`${pct.toFixed(1)}%`} sub={eta ? `ETA ${eta}` : null} highlight={isDone} />
        <Stat
          label="Throughput"
          value={`${(job.speedKbps || 0).toFixed(1)}`}
          unit="KB/s"
          highlight={isActive && job.speedKbps > 0}
        />
        <Stat label="Peers" value={String(job.peersConnected || 0)} />
        <Stat
          label="Downloaded"
          value={formatBytes(job.downloadedBytes || 0)}
          sub={`/ ${formatBytes(job.totalBytes || 0)}`}
        />
      </div>

      {(isActive || isPaused) && !isDone && !isStopped && (
        <div className={styles.controls}>
          {isActive && (
            <button
              className={styles.btn}
              onClick={() => handleControl('pause')}
              disabled={isLoading}
              title="Pause download"
            >
              Pause
            </button>
          )}
          {isPaused && (
            <button
              className={styles.btn}
              onClick={() => handleControl('resume')}
              disabled={isLoading}
              title="Resume download"
            >
              Resume
            </button>
          )}
          <button
            className={`${styles.btn} ${styles.danger}`}
            onClick={() => handleControl('stop')}
            disabled={isLoading}
            title="Stop download"
          >
            Stop
          </button>
          <button
            className={`${styles.btn} ${styles.delete}`}
            onClick={openDeleteDialog}
            disabled={isLoading}
            title="Delete download"
          >
            Remove
          </button>
        </div>
      )}

      {(isDone || isStopped || isError) && (
        <div className={styles.controls}>
          <button
            className={`${styles.btn} ${styles.delete}`}
            onClick={openDeleteDialog}
            disabled={isLoading}
            title="Delete download"
          >
            Remove
          </button>
        </div>
      )}

      {job.error && (
        <div className={styles.errorBox}>
          <svg viewBox="0 0 16 16" fill="currentColor" width="13" height="13">
            <path d="M8 1a7 7 0 100 14A7 7 0 008 1zm0 3.5a.75.75 0 01.75.75v3a.75.75 0 01-1.5 0v-3A.75.75 0 018 4.5zm0 7a.875.875 0 110-1.75.875.875 0 010 1.75z" />
          </svg>
          {job.error}
        </div>
      )}
    </article>
  )
}

function Stat({ label, value, unit, sub, highlight }) {
  return (
    <div className={styles.stat}>
      <span className={styles.statLabel}>{label}</span>
      <span className={`${styles.statValue} ${highlight ? styles.statHighlight : ''}`}>
        {value}
        {unit && <span className={styles.statUnit}> {unit}</span>}
      </span>
      {sub && <span className={styles.statSub}>{sub}</span>}
    </div>
  )
}
