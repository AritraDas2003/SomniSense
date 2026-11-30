import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { getDevice } from '../../services/deviceService'
import {
  getLatestReadings,
  getPatientOverview,
  getSessionPredictions,
  getSessionReadings,
  getSimulation,
} from '../../services/patientService'
import { DETAILS_EVERY_N_POLLS, POLL_INTERVAL_MS } from './monitoringConfig'
import { mergeById, toDeviceView, toPatientView, toPrediction, toReading, toSessionView } from './monitoringData'

const READING_PAGE_SIZE = 1000
const MAX_READING_PAGES = 22 // about 6 hours at 1 reading per second
const PREDICTION_PAGE_SIZE = 100
const MAX_PREDICTION_PAGES = 22
// Cover Phase 3A.2's bounded late-data/backfill horizon (180 s) during incremental polls.
export const READING_OVERLAP_MS = 180_000

/** Readings come oldest-first, so keep the last pages when a session is very long. */
async function loadReadingHistory(sessionId) {
  const first = await getSessionReadings(sessionId, { page: 0, size: READING_PAGE_SIZE })
  const totalPages = first?.totalPages || 0
  const start = Math.max(0, totalPages - MAX_READING_PAGES)
  const rows = start === 0 ? [...(first?.content || [])] : []
  for (let page = Math.max(1, start); page < totalPages; page += 1) {
    const next = await getSessionReadings(sessionId, { page, size: READING_PAGE_SIZE })
    rows.push(...(next?.content || []))
  }
  return rows
}

/** Predictions come newest-first, so the first pages are the recent ones. */
async function loadPredictionHistory(sessionId) {
  const rows = []
  for (let page = 0; page < MAX_PREDICTION_PAGES; page += 1) {
    const next = await getSessionPredictions(sessionId, { page, size: PREDICTION_PAGE_SIZE })
    rows.push(...(next?.content || []))
    if (page + 1 >= (next?.totalPages || 0)) break
  }
  return rows
}

/**
 * Loads a patient's monitoring data and keeps it up to date while the session is active.
 * Live mode: first loads bounded session history without redundant overview page fetches,
 * then polls incrementally with a 180s backfill overlap window every couple of seconds.
 */
export function useLiveMonitoring(patientId) {
  const [overview, setOverview] = useState(null)
  const [deviceDetail, setDeviceDetail] = useState(null)
  const [readings, setReadings] = useState([])
  const [predictions, setPredictions] = useState([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [staleWarning, setStaleWarning] = useState('')
  const [sessionExpired, setSessionExpired] = useState(false)

  const lastMeasuredRef = useRef(null)
  const sessionIdRef = useRef(null)
  const requestRef = useRef(0)

  const addReadings = useCallback((rows, sourceType) => {
    const mapped = rows.map((row) => toReading(row, sourceType))
    mapped.forEach((reading) => {
      if (lastMeasuredRef.current == null || reading.timestamp > lastMeasuredRef.current) {
        lastMeasuredRef.current = reading.timestamp
      }
    })
    setReadings((current) => mergeById(current, mapped, 'timestamp'))
  }, [])

  const addPredictions = useCallback((rows) => {
    setPredictions((current) => mergeById(current, rows.map(toPrediction), 'start'))
  }, [])

  /** Reads the patient, session and device again. A different session loads full bounded history cleanly. */
  const refresh = useCallback(async () => {
    requestRef.current += 1
    const request = requestRef.current
    const isInitialOrSessionSwap = sessionIdRef.current == null
    const next = await getPatientOverview(
      patientId,
      isInitialOrSessionSwap ? { skipHistory: true } : undefined,
    )
    if (request !== requestRef.current) return
    const sessionId = next.session?.id || null
    const sourceType = next.session?.sourceType || next.patient.sourceType

    if (sessionId !== sessionIdRef.current) {
      const live = next.dataMode === 'LIVE' && sessionId
      const [history, predictionHistory] = live
        ? await Promise.all([loadReadingHistory(sessionId), loadPredictionHistory(sessionId)])
        : [next.readings || [], next.predictions || []]
      if (request !== requestRef.current) return
      sessionIdRef.current = sessionId
      lastMeasuredRef.current = null
      setReadings([])
      setPredictions([])
      addReadings(history, sourceType)
      addPredictions(predictionHistory)
    } else {
      addReadings(next.readings || [], sourceType)
      addPredictions(next.predictions || [])
    }

    setOverview(next)
    setError('')
    setStaleWarning('')

    const deviceId = next.patient.currentDevice?.deviceId
    if (deviceId && next.dataMode === 'LIVE') {
      // Extra device fields are optional: the page still works without them.
      getDevice(deviceId).then((detail) => {
        if (request === requestRef.current) setDeviceDetail(detail)
      }).catch(() => {})
    }
  }, [patientId, addReadings, addPredictions])

  const reload = useCallback(async () => {
    setLoading(true)
    setError('')
    try {
      await refresh()
    } catch (loadError) {
      setError(loadError?.message || 'Patient details could not be loaded.')
    } finally {
      setLoading(false)
    }
  }, [refresh])

  useEffect(() => {
    let active = true
    refresh()
      .catch((loadError) => {
        if (active) setError(loadError?.message || 'Patient details could not be loaded.')
      })
      .finally(() => {
        if (active) setLoading(false)
      })
    return () => {
      active = false
      requestRef.current += 1
    }
  }, [refresh])

  useEffect(() => {
    function handleSessionExpired() {
      setSessionExpired(true)
    }
    window.addEventListener('somnisense:session-expired', handleSessionExpired)
    return () => window.removeEventListener('somnisense:session-expired', handleSessionExpired)
  }, [])

  const sessionId = overview?.session?.id || null
  const sourceType = overview?.session?.sourceType || overview?.patient.sourceType
  const polling = overview?.dataMode === 'LIVE' && overview?.session?.status === 'ACTIVE' && !sessionExpired

  useEffect(() => {
    if (!polling || !sessionId) return undefined
    let stopped = false
    let busy = false
    let count = 0
    let timer

    async function poll() {
      if (stopped || busy || document.visibilityState !== 'visible') return
      busy = true
      count += 1
      try {
        if (count % DETAILS_EVERY_N_POLLS === 0) {
          await refresh()
        } else {
          const from = lastMeasuredRef.current == null
            ? undefined
            : new Date(lastMeasuredRef.current - READING_OVERLAP_MS).toISOString()
          const [latestReadings, readingPage, predictionPage, simulation] = await Promise.all([
            getLatestReadings(sessionId),
            getSessionReadings(sessionId, { from, page: 0, size: READING_PAGE_SIZE }),
            getSessionPredictions(sessionId, { page: 0, size: 20 }),
            sourceType === 'SIMULATED' ? getSimulation(sessionId) : Promise.resolve(null),
          ])
          if (stopped) return
          addReadings(readingPage?.content || [], sourceType)
          addPredictions(predictionPage?.content || [])
          setOverview((current) => (current?.session?.id === sessionId
            ? { ...current, latestReadings, simulation, generatedAt: new Date().toISOString() }
            : current))
          setStaleWarning('')
          // The session was ended somewhere else: reload everything once.
          if (latestReadings?.sessionStatus && latestReadings.sessionStatus !== 'ACTIVE') await refresh()
        }
      } catch (pollError) {
        if (!stopped) setStaleWarning(pollError?.message || 'The latest data could not be fetched.')
      } finally {
        busy = false
      }
    }

    function schedule() {
      timer = window.setTimeout(async () => {
        await poll()
        if (!stopped) schedule()
      }, POLL_INTERVAL_MS)
    }

    schedule()
    document.addEventListener('visibilitychange', poll)
    return () => {
      stopped = true
      window.clearTimeout(timer)
      document.removeEventListener('visibilitychange', poll)
    }
  }, [polling, sessionId, sourceType, refresh, addReadings, addPredictions])

  const views = useMemo(() => (overview
    ? {
        patient: toPatientView(overview.patient),
        device: toDeviceView(overview, deviceDetail),
        session: toSessionView(overview),
      }
    : null), [overview, deviceDetail])

  return {
    overview,
    ...views,
    readings,
    predictions,
    loading,
    error,
    staleWarning,
    sessionExpired,
    refresh,
    reload,
  }
}
