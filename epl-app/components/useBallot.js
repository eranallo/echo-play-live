// The song vote on this phone: loads the member's ballot, saves scores as
// they're tapped, and keeps any that didn't save until they do.
//
// A tap shows straight away and is sent a moment later, with any others, so
// going down a long list never waits on the network. What hasn't reached the
// server yet is kept in localStorage, so scoring works with no signal and
// survives closing the app.
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { plural } from '../lib/format'

const SEND_AFTER = 600 // ms after the last tap
const PER_SAVE = 10 // the server's limit
const RETRY = [5000, 15000, 30000, 60000]
const HOUR = 60 * 60 * 1000

const savedKey = (token) => `epl-ballot:${token}`
function readSaved(token) {
  try { return JSON.parse(localStorage.getItem(savedKey(token)) || 'null') || {} } catch { return {} }
}
function writeSaved(token, value) {
  try { localStorage.setItem(savedKey(token), JSON.stringify(value)) } catch {}
}
export function forgetBallot(token) {
  try { localStorage.removeItem(savedKey(token)) } catch {}
}

// Deadlines are said in Central time, where the band is, so everyone sees
// the same day no matter where their phone is.
const CENTRAL = { timeZone: 'America/Chicago' }
export const fmtDeadline = (ms) => new Date(ms).toLocaleDateString('en-US', { ...CENTRAL, weekday: 'short', month: 'short', day: 'numeric' })
export const fmtDeadlineTime = (ms) => `${fmtDeadline(ms)}, ${new Date(ms).toLocaleTimeString('en-US', { ...CENTRAL, hour: 'numeric', minute: '2-digit' })}`

export const canAddSongs = (ballot) => !!ballot.adding?.open && Date.now() < ballot.adding.until
export const scoredCount = (ballot) => (ballot.songs || []).filter(s => ballot.votes[s.id]).length

/** The "Needs you" line on Home, or null once every song has a score. */
export function voteToDo(ballot, bandName) {
  const { round, songs, adding } = ballot
  if (round?.state !== 'open' || Date.now() >= round.closes) return null
  const done = scoredCount(ballot)
  if (done >= songs.length) return null
  const add = canAddSongs(ballot) && adding.mine.length < adding.limit
    ? ` Add your own by ${fmtDeadline(adding.until)}.` : ''
  return {
    key: 'vote', kind: 'vote',
    title: done ? `Finish your ${bandName || 'song'} votes` : `Vote on ${plural(songs.length, 'song')}${bandName ? ` for ${bandName}` : ''}`,
    sub: `${done ? `${done} of ${songs.length} scored. ` : ''}Voting closes ${fmtDeadline(round.closes)}.${add}`,
  }
}

export function useBallot({ api, token, toast, enabled }) {
  const [server, setServer] = useState(null) // the last ballot the server sent
  const [unsaved, setUnsaved] = useState({}) // { songId: score or null } still to be saved
  const [stuck, setStuck] = useState(false) // the last save didn't get through
  // The same things for code that runs between renders.
  const now = useRef({ server: null, unsaved: {}, sending: false, timer: null, tries: 0, sent: [], loadedAt: 0 })

  const keep = useCallback((nextServer, nextUnsaved) => {
    const n = now.current
    n.server = nextServer
    n.unsaved = nextUnsaved
    setServer(nextServer)
    setUnsaved(nextUnsaved)
    if (nextServer?.round) writeSaved(token, { ballot: nextServer, unsaved: nextUnsaved })
    else forgetBallot(token)
  }, [token])

  const refresh = useCallback(async (fresh = false) => {
    if (!enabled) return
    const started = Date.now()
    try {
      const res = await api(fresh ? '/api/votes?fresh=1' : '/api/votes')
      const json = await res.json()
      if (!res.ok || !('round' in json)) return // keep what's on screen
      const n = now.current
      n.loadedAt = Date.now()
      if (json.votes) {
        // A score saved while this was on its way isn't in it yet.
        for (const s of n.sent) if (s.at >= started) Object.assign(json.votes, s.votes)
      }
      const same = json.round && json.round.state === 'open' && json.round.id === n.server?.round?.id
      const lost = same ? 0 : Object.keys(n.unsaved).length
      keep(json.round ? json : null, same ? n.unsaved : {})
      if (lost) { setStuck(false); toast(`Voting closed before ${plural(lost, 'score')} could save`) }
    } catch {} // no signal: the copy on this phone stays
  }, [api, enabled, keep, toast])

  const flush = useCallback(async () => {
    const n = now.current
    clearTimeout(n.timer)
    const batch = Object.fromEntries(Object.entries(n.unsaved).slice(0, PER_SAVE))
    if (n.sending || !n.server?.round || !Object.keys(batch).length) return
    n.sending = true
    let wait = 0
    try {
      const res = await api('/api/votes', { method: 'POST', body: JSON.stringify({ roundId: n.server.round.id, votes: batch }), keepalive: true })
      const json = await res.json().catch(() => ({}))
      if (res.ok) {
        n.tries = 0
        setStuck(false)
        n.sent = [...n.sent.filter(s => Date.now() - s.at < 60000), { at: Date.now(), votes: batch }]
        // Leave out anything changed again while this was being saved.
        const left = Object.fromEntries(Object.entries(n.unsaved).filter(([id, v]) => !(id in batch) || batch[id] !== v))
        keep({ ...n.server, votes: { ...n.server.votes, ...batch } }, left)
        if (json.skipped?.length) refresh(true)
      } else if ([400, 403, 409].includes(res.status)) {
        // Trying again can't help: voting closed, or they're not in it.
        const left = res.status === 400 ? Object.fromEntries(Object.entries(n.unsaved).filter(([id]) => !(id in batch))) : {}
        keep(n.server, left)
        setStuck(false)
        toast(json.error || "Couldn't save those scores")
        refresh(true)
      } else throw new Error('Not saved')
    } catch {
      setStuck(true)
      wait = RETRY[Math.min(n.tries++, RETRY.length - 1)]
    }
    n.sending = false
    if (Object.keys(n.unsaved).length) n.timer = setTimeout(flush, wait)
  }, [api, keep, refresh, toast])

  const score = useCallback((songId, value) => {
    const n = now.current
    if (n.server?.round?.state !== 'open') return
    keep(n.server, { ...n.unsaved, [songId]: value })
    clearTimeout(n.timer)
    n.timer = setTimeout(flush, SEND_AFTER)
  }, [flush, keep])

  const suggest = useCallback(async (method, body) => {
    const res = await api('/api/suggestions', { method, body: JSON.stringify({ roundId: now.current.server?.round?.id, ...body }) })
    const json = await res.json().catch(() => ({}))
    if (!res.ok) {
      if (res.status === 409 || res.status === 403) refresh(true)
      throw new Error(json.error || "Couldn't save that right now")
    }
    await refresh(true)
    return json
  }, [api, refresh])

  // Start from the copy on this phone, then get the latest.
  useEffect(() => {
    if (!enabled) return
    const saved = readSaved(token)
    if (saved.ballot?.round && !now.current.server) keep(saved.ballot, saved.unsaved || {})
    refresh().then(flush)
  }, [enabled, token, keep, refresh, flush])

  // Back in signal or back in the app: send what's waiting, get what's new.
  // Leaving the app: send now rather than in a moment.
  useEffect(() => {
    if (!enabled) return
    const back = () => { flush(); if (Date.now() - now.current.loadedAt > 60000) refresh() }
    const onVisible = () => (document.visibilityState === 'hidden' ? flush() : back())
    window.addEventListener('online', back)
    document.addEventListener('visibilitychange', onVisible)
    return () => { window.removeEventListener('online', back); document.removeEventListener('visibilitychange', onVisible); clearTimeout(now.current.timer) }
  }, [enabled, flush, refresh])

  // Get the results soon after voting closes. If this phone's clock is ahead
  // of the server's, look again each minute rather than over and over.
  const closes = server?.round?.state === 'open' ? server.round.closes : null
  useEffect(() => {
    if (!closes) return
    const left = closes - Date.now()
    const t = setTimeout(() => refresh(true), left > 0 ? Math.min(left + 3000, HOUR) : 60000)
    return () => clearTimeout(t)
  }, [server, closes, refresh])

  return useMemo(() => ({
    round: null, songs: [], added: [], adding: null, results: null,
    ...server,
    votes: { ...server?.votes, ...unsaved },
    waiting: Object.keys(unsaved).length, stuck,
    score, refresh, retry: flush,
    addSong: (pick) => suggest('POST', pick),
    removeSong: (songId) => suggest('DELETE', { songId }),
  }), [server, unsaved, stuck, score, refresh, flush, suggest])
}
