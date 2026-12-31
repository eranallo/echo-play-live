// The song votes on this phone: loads the member's ballots, one for each band
// they vote with, saves scores as they're tapped, and keeps any that didn't
// save until they do.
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

const PICKED_KEY = 'epl-vote-round'
const savedKey = (token) => `epl-ballot:${token}`
// { ballots, unsaved: { roundId: { songId: score } } }
function readSaved(token) {
  let saved
  try { saved = JSON.parse(localStorage.getItem(savedKey(token)) || 'null') } catch {}
  // Saved by the app from when there was only one vote.
  if (saved?.ballot?.round) return { ballots: [saved.ballot], unsaved: { [saved.ballot.round.id]: saved.unsaved || {} } }
  return Array.isArray(saved?.ballots) ? { ballots: saved.ballots, unsaved: saved.unsaved || {} } : { ballots: [], unsaved: {} }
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
    key: `vote:${round.id}`, kind: 'vote', roundId: round.id,
    title: `${done ? 'Finish voting' : `Vote on ${plural(songs.length, 'song')}`}${bandName ? ` for ${bandName}` : ''}`,
    sub: `${done ? `${done} of ${songs.length} scored. ` : ''}Voting closes ${fmtDeadline(round.closes)}.${add}`,
  }
}

const isOpen = (ballot) => ballot?.round.state === 'open'
const EMPTY = { round: null, songs: [], votes: {}, added: [], adding: null, ranking: null }
const countUnsaved = (unsaved) => Object.values(unsaved).reduce((n, votes) => n + Object.keys(votes).length, 0)

/**
 * Returns `ballots`, every vote this member is in, and `ballot`, the one on
 * screen, which `pick(roundId)` changes. `loaded` turns true once the server
 * has answered; before that, `ballots` is the copy on this phone, if any. What `ballot` can do (score, add a
 * song) is done to that vote.
 */
export function useBallot({ api, token, toast, enabled }) {
  const [server, setServer] = useState([]) // the last ballots the server sent
  const [unsaved, setUnsaved] = useState({}) // { roundId: { songId: score or null } } still to be saved
  const [stuck, setStuck] = useState(false) // the last save didn't get through
  const [pickedId, setPickedId] = useState(null)
  const [loaded, setLoaded] = useState(false) // heard from the server since the app opened
  // The same things for code that runs between renders.
  const now = useRef({ server: [], unsaved: {}, sending: false, timer: null, tries: 0, sent: [], loadedAt: 0 })

  const keep = useCallback((nextServer, nextUnsaved) => {
    const n = now.current
    n.server = nextServer
    n.unsaved = Object.fromEntries(Object.entries(nextUnsaved).filter(([, votes]) => Object.keys(votes).length))
    setServer(n.server)
    setUnsaved(n.unsaved)
    if (nextServer.length) writeSaved(token, { ballots: n.server, unsaved: n.unsaved })
    else forgetBallot(token)
  }, [token])

  const refresh = useCallback(async (fresh = false) => {
    if (!enabled) return
    const started = Date.now()
    // A closed vote's ranking doesn't change, so only a pull to refresh asks again.
    const have = fresh ? [] : now.current.server.filter(b => b.ranking).map(b => b.round.id)
    try {
      const res = await api(`/api/votes?all=1${fresh ? '&fresh=1' : ''}${have.length ? `&have=${have.join()}` : ''}`)
      const json = await res.json()
      if (!res.ok || !Array.isArray(json.ballots)) return // keep what's on screen
      const n = now.current
      n.loadedAt = Date.now()
      const next = json.ballots.map(b => {
        if (b.kept) return { ...n.server.find(old => old.round.id === b.round.id), round: b.round }
        // A score saved while this was on its way isn't in it yet.
        for (const s of n.sent) if (s.at >= started && s.roundId === b.round.id && b.votes) Object.assign(b.votes, s.votes)
        return b
      })
      const open = new Set(next.filter(isOpen).map(b => b.round.id))
      const still = Object.fromEntries(Object.entries(n.unsaved).filter(([id]) => open.has(id)))
      const lost = countUnsaved(n.unsaved) - countUnsaved(still)
      keep(next, still)
      setLoaded(true)
      if (lost) { setStuck(false); toast(`Voting closed before ${plural(lost, 'score')} could save`) }
    } catch {} // no signal: the copy on this phone stays
  }, [api, enabled, keep, toast])

  const flush = useCallback(async () => {
    const n = now.current
    clearTimeout(n.timer)
    const [roundId, waiting] = Object.entries(n.unsaved)[0] || []
    if (n.sending || !roundId) return
    const batch = Object.fromEntries(Object.entries(waiting).slice(0, PER_SAVE))
    n.sending = true
    let wait = 0
    try {
      const res = await api('/api/votes', { method: 'POST', body: JSON.stringify({ roundId, votes: batch }), keepalive: true })
      const json = await res.json().catch(() => ({}))
      const latest = n.unsaved[roundId] || {} // more may have been tapped meanwhile
      if (res.ok) {
        n.tries = 0
        setStuck(false)
        n.sent = [...n.sent.filter(s => Date.now() - s.at < 60000), { at: Date.now(), roundId, votes: batch }]
        // Leave out anything changed again while this was being saved.
        const left = Object.fromEntries(Object.entries(latest).filter(([id, v]) => !(id in batch) || batch[id] !== v))
        keep(n.server.map(b => (b.round.id === roundId && b.votes ? { ...b, votes: { ...b.votes, ...batch } } : b)), { ...n.unsaved, [roundId]: left })
        if (json.skipped?.length) refresh(true)
      } else if ([400, 403, 409].includes(res.status)) {
        // Trying again can't help: voting closed, or they're not in it.
        const left = res.status === 400 ? Object.fromEntries(Object.entries(latest).filter(([id]) => !(id in batch))) : {}
        keep(n.server, { ...n.unsaved, [roundId]: left })
        setStuck(false)
        toast(json.error || "Couldn't save those scores")
        refresh(true)
      } else throw new Error('Not saved')
    } catch {
      setStuck(true)
      wait = RETRY[Math.min(n.tries++, RETRY.length - 1)]
    }
    n.sending = false
    if (countUnsaved(n.unsaved)) n.timer = setTimeout(flush, wait)
  }, [api, keep, refresh, toast])

  const score = useCallback((roundId, songId, value) => {
    const n = now.current
    if (!isOpen(n.server.find(b => b.round.id === roundId))) return
    keep(n.server, { ...n.unsaved, [roundId]: { ...n.unsaved[roundId], [songId]: value } })
    clearTimeout(n.timer)
    n.timer = setTimeout(flush, SEND_AFTER)
  }, [flush, keep])

  const suggest = useCallback(async (method, body) => {
    const res = await api('/api/suggestions', { method, body: JSON.stringify(body) })
    const json = await res.json().catch(() => ({}))
    if (!res.ok) {
      if (res.status === 409 || res.status === 403) refresh(true)
      throw new Error(json.error || "Couldn't save that right now")
    }
    await refresh(true)
    return json
  }, [api, refresh])

  const pick = useCallback((roundId) => {
    setPickedId(roundId)
    try { localStorage.setItem(PICKED_KEY, roundId) } catch {}
  }, [])
  useEffect(() => { try { setPickedId(localStorage.getItem(PICKED_KEY)) } catch {} }, [])

  // Start from the copy on this phone, then get the latest.
  useEffect(() => {
    if (!enabled) return
    const saved = readSaved(token)
    if (saved.ballots.length && !now.current.server.length) keep(saved.ballots, saved.unsaved)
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
  const closes = Math.min(...server.filter(isOpen).map(b => b.round.closes))
  useEffect(() => {
    if (!Number.isFinite(closes)) return
    const left = closes - Date.now()
    const t = setTimeout(() => refresh(true), left > 0 ? Math.min(left + 3000, HOUR) : 60000)
    return () => clearTimeout(t)
  }, [server, closes, refresh])

  return useMemo(() => {
    const ballots = server.map(b => ({ ...EMPTY, ...b, votes: { ...b.votes, ...unsaved[b.round.id] } }))
    const ballot = ballots.find(b => b.round.id === pickedId) || ballots[0] || EMPTY
    const roundId = ballot.round?.id
    return {
      ballots, loaded, pick, refresh,
      ballot: {
        ...ballot,
        waiting: countUnsaved(unsaved), stuck, // whichever vote they're from
        refresh, retry: flush,
        score: (songId, value) => score(roundId, songId, value),
        addSong: (song) => suggest('POST', { ...song, roundId }),
        removeSong: (songId) => suggest('DELETE', { songId, roundId }),
      },
    }
  }, [server, unsaved, stuck, loaded, pickedId, pick, score, refresh, flush, suggest])
}
