import { useState, useEffect, useCallback, useRef } from 'react'

export function useJobs() {
  const [jobs, setJobs]           = useState([])
  const [liveStatus, setLiveStatus] = useState('connecting') // connecting | live | polling | error
  const pollRef = useRef(null)
  const sseRef  = useRef(null)

  const upsertJob = useCallback((job) => {
    setJobs(prev => {
      const idx = prev.findIndex(j => j.id === job.id)
      if (idx === -1) return [job, ...prev]
      const next = [...prev]
      next[idx] = job
      return next
    })
  }, [])

  const deleteJob = useCallback((jobId) => {
    setJobs(prev => prev.filter(j => j.id !== jobId))
  }, [])

  const fetchJobs = useCallback(async () => {
    try {
      const res = await fetch('/api/downloads')
      if (!res.ok) throw new Error('Failed')
      const { jobs: list } = await res.json()
      setJobs(list || [])
    } catch {
      setLiveStatus(s => s === 'live' ? s : 'error')
    }
  }, [])

  // SSE connection
  useEffect(() => {
    const es = new EventSource('/api/events')
    sseRef.current = es

    es.onopen = () => {
      setLiveStatus('live')
      if (pollRef.current) {
        clearInterval(pollRef.current)
        pollRef.current = null
      }
    }

    es.onerror = () => {
      setLiveStatus('polling')
      if (!pollRef.current) {
        pollRef.current = setInterval(fetchJobs, 1500)
      }
    }

    es.onmessage = (e) => {
      const payload = JSON.parse(e.data)
      if (payload.type === 'snapshot') {
        setJobs(payload.jobs || [])
      } else if (payload.type === 'job') {
        upsertJob(payload.job)
      } else if (payload.type === 'deleted') {
        deleteJob(payload.id)
      }
    }

    fetchJobs()

    return () => {
      es.close()
      if (pollRef.current) clearInterval(pollRef.current)
    }
  }, [fetchJobs, upsertJob, deleteJob])

  const startDownload = useCallback(async (file) => {
    const buffer = await file.arrayBuffer()
    let binary = ''
    const bytes = new Uint8Array(buffer)
    for (let i = 0; i < bytes.byteLength; i++) binary += String.fromCharCode(bytes[i])
    const torrentData = btoa(binary)

    const res = await fetch('/api/downloads', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ torrentData }),
    })
    const payload = await res.json()
    if (!res.ok) throw new Error(payload.error || 'Failed to start download')
    upsertJob(payload.job)
    return payload.job
  }, [upsertJob])

  return { jobs, liveStatus, startDownload }
}
