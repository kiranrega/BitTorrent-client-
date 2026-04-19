import { useRef, useEffect } from 'react'
import { useJobs } from './hooks/useJobs'
import UploadZone from './components/UploadZone'
import JobCard from './components/JobCard'
import LiveIndicator from './components/LiveIndicator'
import styles from './App.module.css'

export default function App() {
  const { jobs, liveStatus, startDownload } = useJobs()

  return (
    <div className={styles.root}>
      {/* Header */}
      <header className={styles.header}>
        <div className={styles.headerInner}>
          <div className={styles.wordmark}>
            <div className={styles.logoMark}>
              <svg viewBox="0 0 20 20" fill="none" xmlns="http://www.w3.org/2000/svg">
                <circle cx="10" cy="10" r="9" stroke="var(--accent)" strokeWidth="1.2" />
                <path d="M6 10l3 3 5-6" stroke="var(--accent)" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round"/>
              </svg>
            </div>
            <span className={styles.appName}>Torrent Control Room</span>
          </div>
          <LiveIndicator status={liveStatus} />
        </div>
      </header>

      <main className={styles.main}>
        {/* Hero */}
        <section className={styles.hero}>
          <p className={styles.eyebrow}>BitTorrent Client — v1.0</p>
          <h1 className={styles.heading}>
            Control<br/>Room
          </h1>
          <p className={styles.subheading}>
            Upload a <code>.torrent</code> file, watch it download live. Built on the BitTorrent wire protocol.
          </p>
        </section>

        {/* Two-col layout */}
        <div className={styles.layout}>
          {/* Sidebar */}
          <aside className={styles.sidebar}>
            <div className={styles.panel}>
              <p className={styles.panelEyebrow}>New Download</p>
              <h2 className={styles.panelTitle}>Start a job</h2>
              <div className={styles.divider}/>
              <UploadZone onStart={startDownload} />
            </div>

            {/* Summary counters */}
            <div className={styles.counters}>
              <Counter label="Total"      value={jobs.length} />
              <Counter label="Active"     value={jobs.filter(j => j.status === 'downloading').length} accent />
              <Counter label="Complete"   value={jobs.filter(j => j.status === 'complete').length} />
              <Counter label="Errors"     value={jobs.filter(j => j.status === 'error').length} error={jobs.some(j => j.status === 'error')} />
            </div>
          </aside>

          {/* Job list */}
          <section className={styles.jobSection}>
            <div className={styles.jobsHeader}>
              <div>
                <p className={styles.panelEyebrow}>Active Jobs</p>
                <h2 className={styles.panelTitle}>Download queue</h2>
              </div>
            </div>

            {jobs.length === 0 ? (
              <EmptyState />
            ) : (
              <div className={styles.jobs}>
                {jobs.map(job => <JobCard key={job.id} job={job} />)}
              </div>
            )}
          </section>
        </div>
      </main>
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
        <svg viewBox="0 0 40 40" fill="none" xmlns="http://www.w3.org/2000/svg">
          <circle cx="20" cy="20" r="18" stroke="currentColor" strokeWidth="1.2" strokeDasharray="4 3"/>
          <path d="M14 22l4 4 8-10" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" opacity=".4"/>
        </svg>
      </div>
      <p className={styles.emptyTitle}>No downloads yet</p>
      <p className={styles.emptySub}>Upload a .torrent file to begin.</p>
    </div>
  )
}
