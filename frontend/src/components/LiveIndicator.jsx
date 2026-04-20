import styles from './LiveIndicator.module.css'

const CONFIG = {
  live:       { label: 'Live',        color: 'var(--accent)', pulse: true },
  connecting: { label: 'Connecting',  color: 'var(--amber)',  pulse: true },
  polling:    { label: 'Polling',     color: 'var(--amber)',  pulse: false },
  error:      { label: 'Disconnected',color: 'var(--red)',    pulse: false },
}

export default function LiveIndicator({ status }) {
  const { label, color, pulse } = CONFIG[status] || CONFIG.connecting
  return (
    <div className={styles.root} style={{ '--live-color': color }}>
      <span className={`${styles.dot} ${pulse ? styles.pulse : ''}`} style={{ background: color }}/>
      <span className={styles.label}>{label}</span>
    </div>
  )
}
