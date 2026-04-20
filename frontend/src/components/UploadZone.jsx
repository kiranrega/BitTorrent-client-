import { useState, useRef, useCallback } from 'react'
import styles from './UploadZone.module.css'

export default function UploadZone({ onStart }) {
  const [file, setFile]       = useState(null)
  const [dragging, setDragging] = useState(false)
  const [status, setStatus]   = useState(null)  // null | { type: 'loading'|'ok'|'err', msg }
  const inputRef = useRef(null)

  const handleFile = (f) => {
    if (!f || !f.name.endsWith('.torrent')) {
      setStatus({ type: 'err', msg: 'Only .torrent files are accepted.' })
      return
    }
    setFile(f)
    setStatus(null)
  }

  const onDrop = useCallback((e) => {
    e.preventDefault()
    setDragging(false)
    handleFile(e.dataTransfer.files[0])
  }, [])

  const onDragOver = (e) => { e.preventDefault(); setDragging(true) }
  const onDragLeave = () => setDragging(false)

  const handleSubmit = async (e) => {
    e.preventDefault()
    if (!file) { setStatus({ type: 'err', msg: 'Choose a .torrent file first.' }); return }

      setStatus({ type: 'loading', msg: 'Sending to backend…' })
    try {
      const job = await onStart(file)
      setStatus({ type: 'ok', msg: `Started: ${job.name}` })
      setFile(null)
      if (inputRef.current) inputRef.current.value = ''
    } catch (err) {
      setStatus({ type: 'err', msg: err.message })
    }
  }

  return (
    <form className={styles.form} onSubmit={handleSubmit}>
      <div
        className={`${styles.dropzone} ${dragging ? styles.dragging : ''} ${file ? styles.hasFile : ''}`}
        onDrop={onDrop}
        onDragOver={onDragOver}
        onDragLeave={onDragLeave}
        onClick={() => inputRef.current?.click()}
      >
        <input
          ref={inputRef}
          type="file"
          accept=".torrent"
          className={styles.hidden}
          onChange={(e) => handleFile(e.target.files[0])}
        />
        <div className={styles.icon}>
          {file ? (
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5">
              <path d="M9 12l2 2 4-4m6 2a9 9 0 11-18 0 9 9 0 0118 0z"/>
            </svg>
          ) : (
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5">
              <path d="M12 16V8m0 0-3 3m3-3 3 3M4 16v1a3 3 0 003 3h10a3 3 0 003-3v-1"/>
            </svg>
          )}
        </div>
        <p className={styles.label}>
          {file ? file.name : 'Drop a torrent file here'}
        </p>
        <p className={styles.sub}>
          {file ? `${(file.size / 1024).toFixed(1)} KB ready for handoff` : 'or click to browse from your machine'}
        </p>
      </div>

      <button
        type="submit"
        className={styles.btn}
        disabled={!file || (status?.type === 'loading')}
      >
        {status?.type === 'loading' ? (
          <><span className={styles.spinner}/> Starting transfer…</>
        ) : (
          <>
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" width="16" height="16">
              <path d="m6 12 4 4 8-8"/>
            </svg>
            Start transfer
          </>
        )}
      </button>

      {status && status.type !== 'loading' && (
        <p className={`${styles.status} ${styles[status.type]}`}>{status.msg}</p>
      )}
    </form>
  )
}
