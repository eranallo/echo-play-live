// Battle of the Bands, the hidden game. Seven taps on the next show's date on
// Home open it. The game is its own set of files in public/botb and runs in a
// frame on top of the app, so nothing of it loads until someone finds it.
import { useCallback, useEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { useApp } from './context'

const TAPS = 7
const calm = () => window.matchMedia('(prefers-reduced-motion: reduce)').matches

// --- the knocks, made on the spot so there's no sound file to load ---------

let ac = null
let bus = null
let hiss = null
function sound() {
  if (ac) { if (ac.state === 'suspended') ac.resume().catch(() => {}); return true }
  const Ctx = window.AudioContext || window.webkitAudioContext
  if (!Ctx) return false
  try { ac = new Ctx() } catch { return false }
  const squeeze = ac.createDynamicsCompressor()
  squeeze.threshold.value = -16
  squeeze.ratio.value = 5
  bus = ac.createGain()
  bus.gain.value = 0.56
  bus.connect(squeeze)
  squeeze.connect(ac.destination)
  hiss = ac.createBuffer(1, ac.sampleRate, ac.sampleRate)
  const d = hiss.getChannelData(0)
  for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1
  return true
}
function shape(gain, t, attack, length, level) {
  gain.gain.setValueAtTime(0.0001, t)
  gain.gain.linearRampToValueAtTime(level, t + attack)
  gain.gain.exponentialRampToValueAtTime(0.0001, t + attack + length)
}
function tone(type, from, to, t, length, level) {
  const o = ac.createOscillator(), g = ac.createGain()
  o.type = type
  o.frequency.setValueAtTime(from, t)
  o.frequency.exponentialRampToValueAtTime(to, t + length)
  shape(g, t, 0.004, length, level)
  o.connect(g); g.connect(bus)
  o.start(t); o.stop(t + length + 0.08)
}
function rush(from, to, t, length, level) {
  const s = ac.createBufferSource(), f = ac.createBiquadFilter(), g = ac.createGain()
  s.buffer = hiss
  s.loop = true
  f.type = 'bandpass'
  f.frequency.setValueAtTime(from, t)
  if (to) f.frequency.exponentialRampToValueAtTime(to, t + length)
  shape(g, t, 0.002, length, level)
  s.connect(f); f.connect(g); g.connect(bus)
  s.start(t, Math.random() * 0.8); s.stop(t + length + 0.05)
}
function playKnock(n) {
  if (!sound()) return
  const t = ac.currentTime + 0.01
  tone('triangle', 240 + n * 46, 120 + n * 30, t, 0.14, 0.32)
  rush(1900, 0, t, 0.03, 0.12)
}
function playSwirl() {
  if (!sound()) return
  const t = ac.currentTime + 0.01
  rush(220, 4200, t, 1, 0.32)
  tone('sawtooth', 70, 560, t, 1, 0.22)
}
function hush() {
  const was = ac
  ac = bus = hiss = null
  if (was) setTimeout(() => was.close().catch(() => {}), 1300) // after the swirl has finished
}

// --- the way in ------------------------------------------------------------

/** `card` goes on the card that shakes, `knock` on the date inside it. */
export function useSecretDate() {
  const { openGame } = useApp()
  const card = useRef(null)
  const count = useRef(0)
  const timer = useRef(0)
  useEffect(() => () => clearTimeout(timer.current), [])
  const knock = useCallback(() => {
    const el = card.current
    if (!el) return
    clearTimeout(timer.current)
    const n = ++count.current
    playKnock(n)
    const glow = (k) => el.style.setProperty('--knock', k)
    if (!calm()) {
      el.animate([
        { transform: 'none' },
        { transform: `rotate(${(n % 2 ? 1 : -1) * n * 0.45}deg) scale(${1 + n * 0.006})` },
        { transform: 'none' },
      ], { duration: 190 + n * 15 })
    }
    glow(n / TAPS)
    if (n < TAPS) {
      timer.current = setTimeout(() => { count.current = 0; glow(0) }, 1600)
      return
    }
    count.current = 0
    playSwirl()
    const r = el.getBoundingClientRect()
    openGame({ copy: el.cloneNode(true), rect: { left: r.left, top: r.top, width: r.width, height: r.height } })
    glow(0)
  }, [openGame])
  return { card, knock }
}

/** The tappable date. It looks like the rest of the text on purpose. */
export function SecretDate({ knock, children }) {
  return <span className="secret-date" onClick={knock}>{children}</span>
}

// --- the game, on top of everything ----------------------------------------

export function SecretGame({ from, onClose }) {
  const root = useRef(null)
  const frame = useRef(null)
  const [state, setState] = useState('loading') // loading, ready or failed

  // The card flies at you as the lights go down.
  useEffect(() => {
    if (!from?.copy || calm()) return
    const { copy, rect } = from
    copy.setAttribute('aria-hidden', 'true')
    Object.assign(copy.style, { position: 'fixed', margin: 0, left: `${rect.left}px`, top: `${rect.top}px`, width: `${rect.width}px`, height: `${rect.height}px`, pointerEvents: 'none' })
    root.current.append(copy)
    const a = copy.animate([{ transform: 'none', opacity: 1 }, { transform: 'scale(1.5) rotate(10deg)', opacity: 0 }], { duration: 520, easing: 'ease-in', fill: 'forwards' })
    a.onfinish = () => copy.remove()
    return () => { a.cancel(); copy.remove() }
  }, [from])

  // The page behind stays put, and the phone's status bar goes dark.
  useEffect(() => {
    hush()
    const bar = document.querySelector('meta[name="theme-color"]')
    const color = bar?.getAttribute('content')
    const overflow = document.documentElement.style.overflow
    bar?.setAttribute('content', '#0b0a10')
    document.documentElement.style.overflow = 'hidden'
    return () => {
      if (color) bar.setAttribute('content', color)
      document.documentElement.style.overflow = overflow
    }
  }, [])

  // The game says when it has started, and when someone wants to leave.
  useEffect(() => {
    if (navigator.onLine === false) { setState('failed'); return }
    const hear = (e) => {
      if (e.origin !== window.location.origin || e.source !== frame.current?.contentWindow) return
      if (e.data === 'botb:ready') setState('ready')
      if (e.data === 'botb:close') onClose()
    }
    const late = setTimeout(() => setState(s => (s === 'loading' ? 'failed' : s)), 20000)
    window.addEventListener('message', hear)
    return () => { clearTimeout(late); window.removeEventListener('message', hear) }
  }, [onClose])

  // A page in a frame can't see the notch or the home bar, so pass them along.
  const fit = useCallback(() => {
    const doc = frame.current?.contentDocument
    if (!doc || !root.current) return
    const pad = getComputedStyle(root.current)
    doc.documentElement.style.setProperty('--sat', pad.getPropertyValue('padding-top'))
    doc.documentElement.style.setProperty('--sab', pad.getPropertyValue('padding-bottom'))
    frame.current.contentWindow.dispatchEvent(new Event('resize'))
  }, [])
  useEffect(() => {
    window.addEventListener('resize', fit)
    return () => window.removeEventListener('resize', fit)
  }, [fit])

  return createPortal(
    <div className="secret-game" role="dialog" aria-modal="true" aria-label="Battle of the Bands" ref={root}>
      {state !== 'failed' && (
        <iframe ref={frame} src="/botb/index.html" title="Battle of the Bands" allow="autoplay" onLoad={() => { fit(); frame.current?.focus() }} />
      )}
      {state !== 'ready' && (
        <div className="secret-wait" role="status">
          {state === 'loading' ? <span className="spinner" aria-label="Loading" /> : <p>The game didn't load. Check your signal and try again.</p>}
          <button className="button" onClick={onClose}>Back to the app</button>
        </div>
      )}
    </div>,
    document.body,
  )
}
