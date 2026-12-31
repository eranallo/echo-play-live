// "Can you play this?" for one date: Yes, No with a reason, and what you said
// last time. Used on each hold (Calendar) and on the show page. Every answer
// is logged in Airtable with its date (lib/answers.js).
import { useState } from 'react'
import { Check, X } from 'lucide-react'
import { useApp } from './context'
import { fmtDate, toDateStr } from '../lib/format'

const saidOn = (at) => {
  const d = new Date(at)
  if (isNaN(d)) return ''
  const sameYear = d.getFullYear() === new Date().getFullYear()
  return ' on ' + fmtDate(toDateStr(d), { month: 'short', day: 'numeric', ...(sameYear ? {} : { year: 'numeric' }) })
}
// Evan logs the answers he gets by text or in person.
const HOW = { Text: ' by text', 'In person': ' in person', 'Phone call': ' by phone', Email: ' by email' }

/**
 * booked: a confirmed show rather than a hold. blocked: you're blacked out
 * that day, so an earlier yes no longer stands and has to be said again.
 */
export function ShowAnswer({ showId, day, booked = false, blocked = false }) {
  const { data, api, reload, toast } = useApp()
  const [changing, setChanging] = useState(false)
  const [declining, setDeclining] = useState(false)
  const [reason, setReason] = useState('')
  const [busy, setBusy] = useState(null)
  const [error, setError] = useState(null)
  const said = data.answers?.[showId]

  async function send(answer) {
    setBusy(answer); setError(null)
    try {
      const res = await api('/api/answer', { method: 'POST', body: JSON.stringify({ showId, answer, reason }) }).catch(() => null)
      if (!res) throw new Error("That didn't save. Check your signal and try again.")
      const json = await res.json().catch(() => ({}))
      if (!res.ok || json.error) throw new Error(json.error || "That didn't save. Try again.")
      await reload()
      const short = fmtDate(day, { month: 'short', day: 'numeric' })
      toast(answer === 'Yes' ? `Saved: you can play ${short}` : `Saved. Evan knows you can't play ${short}`)
      setChanging(false); setDeclining(false); setReason('')
    } catch (e) { setError(e.message) }
    setBusy(null)
  }

  if (said && !changing && !(blocked && said.answer === 'Yes')) {
    const yes = said.answer === 'Yes'
    return (
      <div className="answer-said">
        <span className="answer-mark" data-answer={yes ? 'yes' : 'no'}>{yes ? <Check aria-hidden="true" /> : <X aria-hidden="true" />}</span>
        <span>
          You said {yes ? 'yes' : 'no'}{HOW[said.by] || ''}{saidOn(said.at)}
          {!yes && said.reason && <span className="row-sub">{said.reason}</span>}
        </span>
        <button className="text-link" onClick={() => setChanging(true)}>Change</button>
      </div>
    )
  }

  return (
    <div className="answer">
      {declining ? (
        <>
          <label className="label">Why can't you play? <span style={{ fontWeight: 400 }}>(optional)</span>
            <textarea className="input answer-reason" rows={2} maxLength={500} value={reason} onChange={e => setReason(e.target.value)} />
          </label>
          <p className="row-sub">Evan gets an email right away. Bandmates don't see the reason.</p>
          <div className="button-row">
            <button className="button button-danger" onClick={() => send('No')} disabled={!!busy}>{busy ? 'Saving…' : "Tell Evan I can't"}</button>
            <button className="button button-tinted" onClick={() => setDeclining(false)} disabled={!!busy}>Back</button>
          </div>
        </>
      ) : (
        <div className={`button-row ${booked ? 'answer-booked' : ''}`}>
          <button className="button button-filled" onClick={() => send('Yes')} disabled={!!busy}>{busy ? 'Saving…' : booked ? 'I can play this show' : 'Yes, I can'}</button>
          <button className="button button-tinted" onClick={() => setDeclining(true)} disabled={!!busy}>{booked ? "I can't" : "No, I can't"}</button>
        </div>
      )}
      {changing && !declining && <button className="text-link" onClick={() => { setChanging(false); setError(null) }} disabled={!!busy}>Keep my answer</button>}
      {error && <p className="form-error" role="alert">{error}</p>}
    </div>
  )
}
