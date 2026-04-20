import { useJobs } from './hooks/useJobs'
import UploadZone from './components/UploadZone'
import JobCard from './components/JobCard'
import LiveIndicator from './components/LiveIndicator'
import styles from './App.module.css'

export default function App() {
  const { jobs, liveStatus, startDownload } = useJobs()

  const activeJobs = jobs.filter((job) => job.status === 'downloading').length
  const completedJobs = jobs.filter((job) => job.status === 'complete').length
  const errorJobs = jobs.filter((job) => job.status === 'error').length
  const totalSpeed = jobs.reduce((sum, job) => sum + (job.speedKbps || 0), 0)

  return (
    <div className={styles.root}>
      <header className={styles.header}>
        <div className={styles.headerInner}>
          <div className={styles.brandBlock}>
            <div className={styles.logoMark}>
              <svg viewBox="0 0 72 72" fill="none" xmlns="http://www.w3.org/2000/svg">
                <rect x="5" y="5" width="62" height="62" rx="20" stroke="currentColor" strokeWidth="1.4" />
                <path d="M23 44.5 34 55l17-26" stroke="currentColor" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round" />
                <path d="M15 24h42" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round" opacity=".45" />
              </svg>
            </div>
            <div>
              <p className={styles.kicker}>Torrent operations</p>
              <span className={styles.appName}>Control Room</span>
            </div>
          </div>
          <LiveIndicator status={liveStatus} />
        </div>
      </header>

      <main className={styles.main}>
        <section className={styles.hero}>
          <div className={styles.heroCopy}>
            <p className={styles.eyebrow}>Purpose-built BitTorrent monitoring</p>
            <h1 className={styles.heading}>
              Move downloads
              <br />
              with clarity.
            </h1>
            <p className={styles.subheading}>
              A calmer interface for starting transfers, tracking throughput, and spotting issues before the queue gets messy.
            </p>

            <div className={styles.heroStats}>
              <Metric label="Jobs in queue" value={jobs.length} detail={`${activeJobs} active now`} />
              <Metric label="Combined speed" value={`${totalSpeed.toFixed(1)} KB/s`} detail="Live aggregate throughput" />
              <Metric label="Completed" value={completedJobs} detail={errorJobs ? `${errorJobs} with errors` : 'No failure states'} />
            </div>
          </div>

          <aside className={styles.heroPanel}>
            <div className={styles.heroPanelFrame}>
              <p className={styles.panelEyebrow}>Session snapshot</p>
              <div className={styles.signalList}>
                <Signal label="Connection" value={<LiveIndicator status={liveStatus} />} />
                <Signal label="Download lane" value={`${activeJobs} running`} />
                <Signal label="Queue health" value={errorJobs ? 'Needs attention' : 'Stable'} muted={!errorJobs} />
              </div>
            </div>
          </aside>
        </section>

        <div className={styles.layout}>
          <aside className={styles.sidebar}>
            <section className={styles.panel}>
              <p className={styles.panelEyebrow}>Start transfer</p>
              <h2 className={styles.panelTitle}>Drop in a torrent file</h2>
              <p className={styles.panelText}>
                Keep it simple: add a file, confirm the handoff, and the queue updates in real time.
              </p>
              <UploadZone onStart={startDownload} />
            </section>

            <section className={styles.summaryRail}>
              <Counter label="Total jobs" value={jobs.length} />
              <Counter label="Active" value={activeJobs} accent />
              <Counter label="Completed" value={completedJobs} />
              <Counter label="Errors" value={errorJobs} error={errorJobs > 0} />
            </section>
          </aside>

          <section className={styles.jobSection}>
            <div className={styles.jobsHeader}>
              <div>
                <p className={styles.panelEyebrow}>Queue</p>
                <h2 className={styles.panelTitle}>Current download activity</h2>
              </div>
              <p className={styles.jobsMeta}>
                {jobs.length ? `${jobs.length} tracked item${jobs.length > 1 ? 's' : ''}` : 'Waiting for the first handoff'}
              </p>
            </div>

            {jobs.length === 0 ? (
              <EmptyState />
            ) : (
              <div className={styles.jobs}>
                {jobs.map((job) => (
                  <JobCard key={job.id} job={job} />
                ))}
              </div>
            )}
          </section>
        </div>
      </main>
    </div>
  )
}

function Metric({ label, value, detail }) {
  return (
    <div className={styles.metric}>
      <span className={styles.metricLabel}>{label}</span>
      <span className={styles.metricValue}>{value}</span>
      <span className={styles.metricDetail}>{detail}</span>
    </div>
  )
}

function Signal({ label, value, muted }) {
  return (
    <div className={styles.signalRow}>
      <span className={styles.signalLabel}>{label}</span>
      <span className={`${styles.signalValue} ${muted ? styles.signalMuted : ''}`}>{value}</span>
    </div>
  )
}

function Counter({ label, value, accent, error }) {
  return (
    <div className={styles.counter}>
      <span className={`${styles.counterVal} ${accent ? styles.counterAccent : ''} ${error ? styles.counterError : ''}`}>
        {value}
      </span>
      <span className={styles.counterLabel}>{label}</span>
    </div>
  )
}

function EmptyState() {
  return (
    <div className={styles.empty}>
      <div className={styles.emptyIcon}>
        <svg viewBox="0 0 48 48" fill="none" xmlns="http://www.w3.org/2000/svg">
          <rect x="6" y="6" width="36" height="36" rx="14" stroke="currentColor" strokeWidth="1.2" />
          <path d="M18 24h12M24 18v12" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" />
        </svg>
      </div>
      <p className={styles.emptyTitle}>No transfers in motion</p>
      <p className={styles.emptySub}>Add a torrent file to populate the queue and start monitoring live progress.</p>
    </div>
  )
}
