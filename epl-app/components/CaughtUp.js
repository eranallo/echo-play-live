// The "you got through everything" moment on Home. The rules for when it's
// earned are in lib/caughtUp.js; this keeps track on the phone and shows it.
import { useCallback, useEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { Check } from 'lucide-react'
import { START, step, waitingKeys, wasDone } from '../lib/caughtUp'

const stateKey = (token) => `epl-caught-up:${token}`
function read(token) {
  try { const v = JSON.parse(localStorage.getItem(stateKey(token)) || 'null'); return Array.isArray(v?.waiting) ? v : START } catch { return START }
}
function write(token, value) {
  try { localStorage.setItem(stateKey(token), JSON.stringify(value)) } catch {}
}
export function forgetCaughtUp(token) {
  try { localStorage.removeItem(stateKey(token)) } catch {}
}

/**
 * Watches the "Needs you" list from every tab. `ready` is false until all of
 * it has loaded, so a list that only looks empty is never celebrated.
 * Returns `owed`, and `seen()` to call once it has been shown.
 */
export function useCaughtUp({ token, items, ready, data, me, ballots }) {
  const [owed, setOwed] = useState(false)
  const keys = waitingKeys(items)
  const latest = useRef(null)
  latest.current = { keys, data, me, ballots }
  useEffect(() => {
    if (!ready) return
    const was = read(token)
    const next = step(was, latest.current.keys, key => wasDone(key, latest.current))
    if (next !== was) write(token, next)
    setOwed(next.owed)
  }, [ready, token, keys.join()])
  const seen = useCallback(() => { write(token, { ...read(token), owed: false }); setOwed(false) }, [token])
  return { owed, seen }
}

// Thrown out and up from the check mark, then falling. Spread evenly with a
// little unevenness, the same every time.
const COLORS = ['#efc47c', '#d9704a', '#3f9c8f', '#6f8fe0', '#c86fa6', '#b07a1e']
const PIECES = Array.from({ length: 44 }, (_, i) => {
  const wobble = ((i * 73) % 17) / 17
  const angle = (-122 + (108 * i) / 43) * (Math.PI / 180) // a fan, mostly to the right: the check mark is on the left
  const reach = 80 + 220 * wobble
  return {
    '--x': `${Math.round(Math.cos(angle) * reach)}px`,
    '--y': `${Math.round(Math.sin(angle) * reach)}px`,
    '--fall': `${Math.round(220 + 200 * (((i * 31) % 13) / 13))}px`,
    '--turn': `${(i % 2 ? 1 : -1) * (300 + ((i * 47) % 360))}deg`,
    animationDelay: `${300 + ((i * 29) % 140)}ms`, // once the page has faded in
    background: COLORS[i % COLORS.length],
    ...(i % 3 === 0 ? { borderRadius: '999px', height: '0.5rem' } : {}),
  }
})

export function CaughtUp({ name }) {
  const badge = useRef(null)
  const [from, setFrom] = useState(null)
  useEffect(() => {
    const r = badge.current.getBoundingClientRect()
    setFrom({ left: r.left + r.width / 2, top: Math.min(r.top + r.height / 2, window.innerHeight * 0.7) })
    const t = setTimeout(() => setFrom(null), 3400)
    return () => clearTimeout(t)
  }, [])
  return (
    <div className="caught-up" role="status">
      <span className="caught-up-badge" ref={badge}><Check aria-hidden="true" /></span>
      <span>
        <strong>You got through everything!</strong>
        <span className="row-sub">You're all up to date. Nice work, {name}.</span>
      </span>
      {/* In <body>, so nothing on the page clips it or moves it. */}
      {from && createPortal(<div className="confetti" style={from} aria-hidden="true">{PIECES.map((style, i) => <i key={i} style={style} />)}</div>, document.body)}
    </div>
  )
}
