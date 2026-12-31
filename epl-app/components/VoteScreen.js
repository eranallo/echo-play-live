// The song votes, under Songs. Each band has its own, and someone in more
// than one picks the band at the top. While voting is open: score each song
// 1 to 5, add songs of your own until that deadline, and see how the songs are
// ranking. Once it closes: the final ranking. Votes are anonymous throughout.
// components/useBallot.js does the saving.
import { useEffect, useMemo, useRef, useState } from 'react'
import { Headphones, Plus, Search, X } from 'lucide-react'
import { useApp } from './context'
import { Sheet } from './ui'
import { SongModal, useSongAnswers } from './SetlistsScreen'
import { bandRoster, knowledgeIndex, SONG_STATUS } from '../lib/derive'
import { appleMusicHref, fmtDur, matches, plural, spotifyHref } from '../lib/format'
import { MIN_TO_RANK, SCORES, SCORE_WORD } from '../lib/scores'
import { albumName, oneArtist, sortBallot, sortsFor } from '../lib/voteSort'
import { canAddSongs, fmtDeadline, fmtDeadlineTime, scoredCount } from './useBallot'

const SORT_KEY = 'epl-vote-sort'

export default function VoteScreen() {
  const { ballot } = useApp()
  const over = ballot.round.state !== 'open'
  return (
    <>
      <BandPicker />
      {/* The key starts each band's list afresh. */}
      {over ? <Results key={ballot.round.id} />
        // This phone's clock says it's over but the results haven't come yet.
        : Date.now() >= ballot.round.closes ? <section className="panel"><p className="empty">Voting has closed. <button className="text-link" onClick={() => ballot.refresh(true)}>Get the results</button></p></section>
        : <Ballot key={ballot.round.id} />}
    </>
  )
}

function BandPicker() {
  const { ballots, ballot, pickBallot, idx } = useApp()
  if (ballots.length < 2) return null
  const progress = (b) => {
    if (b.round.state !== 'open' || Date.now() >= b.round.closes) return 'See the results'
    const done = scoredCount(b), all = b.songs.length
    return done === 0 ? `${plural(all, 'song')} to score` : done < all ? `${done} of ${all} scored` : 'All scored'
  }
  return (
    <div className="vote-bands" role="group" aria-label="Which band's vote">
      {ballots.map(b => (
        <button key={b.round.id} aria-pressed={b.round.id === ballot.round.id} onClick={() => pickBallot(b.round.id)}>
          <span className="row-title">{idx.get('BANDS', b.round.band)?.fields['Band Name'] || b.round.name}</span>
          <span className="row-sub num">{progress(b)}</span>
        </button>
      ))}
    </div>
  )
}

// A limit of 100 or more in Airtable is there to mean "no limit", so the
// number isn't shown.
const hasLimit = (adding) => adding.limit < 100

function SearchBox({ value, onChange, placeholder, label, autoFocus }) {
  return (
    <label className="vote-search">
      <span className="sr-only">{label}</span>
      <Search aria-hidden="true" size={18} />
      <input className="input" type="search" autoFocus={autoFocus} placeholder={placeholder} value={value} onChange={e => onChange(e.target.value)} />
    </label>
  )
}

// The song page, opened from the ballot or the results.
function useSongPage() {
  const { data, idx, ballot } = useApp()
  const [openId, setOpenId] = useState(null)
  const knowledge = useMemo(() => knowledgeIndex(data), [data])
  const { answersFor, mineFor, answer, busy } = useSongAnswers(knowledge)
  const song = openId && ballot.songs.find(s => s.id === openId)
  // The app isn't sent bandmates' answers for a song no band plays yet, so
  // "Who knows it" is left off rather than saying nobody has answered.
  const known = song && idx.get('SONGS', song.id)
  const page = song ? (
    <SongModal
      song={song}
      roster={known ? bandRoster(data, ballot.round.band) : []}
      bandName={idx.get('BANDS', ballot.round.band)?.fields['Band Name']}
      answers={answersFor(song.id)}
      mine={mineFor(song.id)}
      busy={busy}
      onAnswer={(st) => answer(song.id, st)}
      onClose={() => setOpenId(null)}
    />
  ) : null
  return [page, setOpenId]
}

function Ballot() {
  const { ballot, idx } = useApp()
  const { round, songs, votes, added, adding } = ballot
  const [page, openSong] = useSongPage()
  const [show, setShow] = useState('todo') // 'todo' | 'all' | 'ranking'
  const [q, setQ] = useState('')
  const [addingOpen, setAddingOpen] = useState(false)
  // Kept on this phone, for every band's vote.
  const [picked, setPicked] = useState(() => { try { return localStorage.getItem(SORT_KEY) } catch { return null } })
  // Songs already scored when this list was opened. "To score" leaves those
  // out, but a song you score now stays put instead of vanishing mid-tap.
  const [before, setBefore] = useState(() => new Set(songs.filter(s => votes[s.id]).map(s => s.id)))

  const done = scoredCount(ballot)
  const left = songs.length - done
  const tally = {}
  for (const s of songs) if (votes[s.id]) tally[votes[s.id]] = (tally[votes[s.id]] || 0) + 1
  const list = show === 'ranking' ? [] : show === 'todo'
    ? songs.filter(s => !before.has(s.id))
    : songs.filter(s => matches(q, s.fields['Song Title'], s.fields['Artist']))
  const sorts = useMemo(() => sortsFor(songs), [songs])
  const grouped = useMemo(() => oneArtist(songs), [songs])
  const sort = sorts.some(([key]) => key === picked) ? picked : 'shuffled'
  const groups = sortBallot(list, sort, { grouped })
  const bandName = idx.get('BANDS', round.band)?.fields['Band Name']
  const canAdd = canAddSongs(ballot)

  const choose = (v) => {
    setShow(v)
    setQ('')
    setBefore(new Set(songs.filter(s => votes[s.id]).map(s => s.id)))
  }
  const sortBy = (key) => { setPicked(key); try { localStorage.setItem(SORT_KEY, key) } catch {} }
  const about = (s) => {
    const inBand = (s.fields['Performed By'] || []).includes(round.band)
    return adding?.mine.includes(s.id) ? 'You added this'
      : added.includes(s.id) ? 'Added for this vote'
      : inBand ? SONG_STATUS[s.fields['Show Status']]?.label
      : bandName ? `New for ${bandName}` : null
  }

  return (
    <>
      <section className="panel vote-head">
        <h2 className="panel-title">{round.name}</h2>
        <p className="vote-progress-text"><strong className="num">{done}</strong> of {songs.length} scored</p>
        <div className="vote-progress" role="progressbar" aria-label="Songs scored" aria-valuemin={0} aria-valuemax={songs.length} aria-valuenow={done}><span style={{ width: `${songs.length ? (done / songs.length) * 100 : 0}%` }} /></div>
        <dl className="vote-dates">
          {canAdd && <div><dt>Add songs until</dt><dd>{fmtDeadlineTime(adding.until)}</dd></div>}
          <div><dt>Voting closes</dt><dd>{fmtDeadlineTime(round.closes)}</dd></div>
        </dl>
        <ul className="vote-scale" aria-label="What the scores mean, and how many you've given">
          {SCORES.map(([n, word]) => <li key={n}><strong>{n}</strong><span>{word}</span><em className="num">{tally[n] || 0}</em></li>)}
        </ul>
        <p className="row-sub">Votes are anonymous in the app. All {round.voters.length} of you can see how songs are ranking, but not who gave what. You can change a score until voting closes.</p>
        {canAdd && (
          <button className="button button-tinted button-block" onClick={() => setAddingOpen(true)}>
            <Plus aria-hidden="true" />Add a song<span className="vote-added">{adding.mine.length}{hasLimit(adding) && ` of ${adding.limit}`} added</span>
          </button>
        )}
      </section>

      {ballot.stuck && ballot.waiting > 0 && (
        <div className="vote-unsaved" role="status">
          <span>{plural(ballot.waiting, 'score')} not saved yet. {ballot.waiting === 1 ? "It's" : "They're"} kept on this phone and will save when you're back in signal.</span>
          <button className="text-link" onClick={ballot.retry}>Try now</button>
        </div>
      )}

      <div className="seg" role="group" aria-label="Which songs to show">
        <button aria-pressed={show === 'todo'} onClick={() => choose('todo')}>To score ({left})</button>
        <button aria-pressed={show === 'all'} onClick={() => choose('all')}>All ({songs.length})</button>
        <button aria-pressed={show === 'ranking'} onClick={() => choose('ranking')}>Rankings</button>
      </div>
      {show === 'ranking' && <RankingSoFar onOpen={openSong} />}
      {show === 'all' && <SearchBox label="Search the ballot" placeholder="Song or artist" value={q} onChange={setQ} />}

      {(list.length > 1 || q) && (
        <div className="vote-sort" role="group" aria-label="Sort songs by">
          <span aria-hidden="true">Sort</span>
          {sorts.map(([key, label]) => <button key={key} className="chip" aria-pressed={sort === key} onClick={() => sortBy(key)}>{label}</button>)}
        </div>
      )}

      {/* One wrapper, so a search doesn't fade each album in again. */}
      {groups.length > 0 && (
        <div className="song-list">
          {groups.map(g => (
            <section className="panel" key={g.key}>
              {g.heading && (
                <h3 className="song-group-head">
                  <span><strong>{g.heading}</strong>{g.year && <span className="num">{g.year}</span>}</span>
                  <span className="num">{plural(g.songs.length, 'song')}</span>
                </h3>
              )}
              <ul className="rows">
                {g.songs.map(s => <SongToScore key={s.id} song={s} album={sort === 'album' && !grouped ? albumName(s) : null} about={about(s)} value={votes[s.id]} onScore={ballot.score} onOpen={openSong} />)}
              </ul>
            </section>
          ))}
        </div>
      )}
      {list.length === 0 && q && <section className="panel"><p className="empty">No songs match “{q}”.</p></section>}
      {show === 'todo' && left === 0 && (
        <section className="panel"><p className="empty">That's every song scored. <button className="text-link" onClick={() => choose('ranking')}>See how they're ranking</button>.{canAdd ? ' Songs the others add will turn up here to score.' : ''}</p></section>
      )}

      {addingOpen && <AddSongs onClose={() => setAddingOpen(false)} />}
      {page}
    </>
  )
}

function SongToScore({ song, album, about, value, onScore, onOpen }) {
  const title = song.fields['Song Title']
  return (
    <li className="vote-row">
      <button className="vote-song" onClick={() => onOpen(song.id)} aria-label={`${title}, song details`}>
        <span className="row-title">{title}</span>
        <span className="row-sub">{[song.fields['Artist'], album, about].filter(Boolean).join(' · ')}</span>
      </button>
      <div className="vote-side">
        <Headphones aria-hidden="true" />
        <a className="vote-listen" href={spotifyHref(song.fields)} target="_blank" rel="noopener noreferrer" aria-label={`Listen to ${title} on Spotify`}>Spotify</a>
        <a className="vote-listen" href={appleMusicHref(song.fields)} target="_blank" rel="noopener noreferrer" aria-label={`Listen to ${title} on Apple Music`}>Apple Music</a>
        <span className="vote-word" aria-live="polite">{value ? SCORE_WORD[value] : ''}</span>
      </div>
      <div className="vote-scores" role="group" aria-label={`Your score for ${title}`}>
        {SCORES.map(([n, word]) => (
          <button key={n} aria-pressed={value === n} aria-label={`${n}, ${word}`} onClick={() => onScore(song.id, value === n ? null : n)}>{n}</button>
        ))}
      </div>
    </li>
  )
}

// Find a song and put it on the ballot. One search covers Echo Play Live's
// own songs and Apple's; typing it in by hand is the way out if neither has it.
function AddSongs({ onClose }) {
  const { api, ballot, toast } = useApp()
  const { adding, songs, round } = ballot
  const only = adding.artist // a tribute band's vote takes songs by one artist
  const [q, setQ] = useState('')
  const [found, setFound] = useState(null) // { q, songs, appleDown } | { q, error }
  const [busy, setBusy] = useState(null) // what's being added or removed
  const [error, setError] = useState(null)
  const [byHand, setByHand] = useState(false)
  const [hand, setHand] = useState({ title: '', artist: '' })
  const latest = useRef('')

  const text = q.trim()
  useEffect(() => {
    latest.current = text
    if (text.length < 2) { setFound(null); return }
    const t = setTimeout(async () => {
      let next
      try {
        const res = await api(`/api/suggestions?round=${round.id}&q=${encodeURIComponent(text)}`)
        const json = await res.json()
        next = res.ok ? { q: text, ...json } : { q: text, error: json.error }
      } catch { next = { q: text, error: "Couldn't search. Check your signal." } }
      if (latest.current === text) setFound(next)
    }, 450)
    return () => clearTimeout(t)
  }, [text, api, round.id])

  const mine = adding.mine.map(id => songs.find(s => s.id === id)).filter(Boolean)
  const full = adding.mine.length >= adding.limit
  const onBallot = new Set(songs.map(s => s.id))

  async function run(key, work) {
    setBusy(key); setError(null)
    try { await work() } catch (e) { setError(/fetch|network|load failed/i.test(e.message) ? "Couldn't reach Echo Play Live. Check your signal and try again." : e.message) }
    setBusy(null)
  }
  const add = (key, pick) => run(key, async () => {
    const r = await ballot.addSong(pick)
    toast(r.already ? `${r.title} is already on the ballot` : `${r.title} is on the ballot`)
    if (!r.already) { setQ(''); setByHand(false); setHand({ title: '', artist: '' }) }
  })
  const remove = (song) => run(song.id, async () => {
    await ballot.removeSong(song.id)
    toast(`${song.fields['Song Title']} is off the ballot`)
  })

  return (
    <Sheet onClose={onClose} label="Add a song">
      {/* Tall, with the search at the top, so a phone's keyboard doesn't cover what it finds. */}
      <div className="add-songs">
        <h2>Add a song</h2>
        <p className="row-sub">{hasLimit(adding) ? `You've added ${adding.mine.length} of ${adding.limit}. You can add songs` : 'Add as many songs as you like'} until {fmtDeadlineTime(adding.until)}.{only && ` This vote is only for ${only} songs.`}</p>

        {error && <p className="form-error" role="alert" style={{ marginTop: '0.9rem' }}>{error}</p>}

        {full ? <p className="row-sub" style={{ marginTop: '1.1rem' }}>That's all {adding.limit}. Take one off to swap in another.</p> : byHand ? (
          <form className="sheet-section" onSubmit={e => { e.preventDefault(); add('hand', { title: hand.title, artist: only || hand.artist }) }}>
            <label><span className="label">Song title</span><input className="input" value={hand.title} maxLength={120} onChange={e => setHand(h => ({ ...h, title: e.target.value }))} /></label>
            {!only && <label><span className="label">Artist</span><input className="input" value={hand.artist} maxLength={120} onChange={e => setHand(h => ({ ...h, artist: e.target.value }))} /></label>}
            <button className="button button-filled button-block" disabled={!!busy || !hand.title.trim() || !(only || hand.artist.trim())}>{busy === 'hand' ? 'Adding…' : 'Add to the ballot'}</button>
            <button type="button" className="text-link" onClick={() => setByHand(false)}>Back to search</button>
          </form>
        ) : (
          <div className="sheet-section">
            <SearchBox label="Find a song" placeholder={only ? `${only} song` : 'Song and artist'} value={q} onChange={setQ} />
            {text.length >= 2 && found?.q !== text && <p className="row-sub" aria-busy="true"><span className="spinner spinner-small" /> Searching…</p>}
            {found?.error && <p className="row-sub">{found.error}</p>}
            {[['Songs we already have', found?.songs?.filter(s => s.songId)], ['Not in our songs yet', found?.songs?.filter(s => !s.songId)]].map(([heading, list]) => list?.length > 0 && (
              <div key={heading} className="add-group">
                <span className="label">{heading}</span>
                <ul className="rows link-list">
                  {list.map(s => {
                    const key = s.songId || s.trackId
                    const there = s.songId && onBallot.has(s.songId)
                    return (
                      <li key={key}>
                        <button className="row row-plain" disabled={there || !!busy} onClick={() => add(key, s.songId ? { songId: s.songId } : { trackId: s.trackId })}>
                          <span><span className="row-title">{s.title}</span><span className="row-sub">{[s.artist, s.album, s.year, fmtDur(s.seconds)].filter(Boolean).join(' · ')}</span></span>
                          <span className="row-end">{there ? 'On the ballot' : busy === key ? <span className="spinner spinner-small" /> : <Plus className="vote-plus" aria-label="Add" />}</span>
                        </button>
                      </li>
                    )
                  })}
                </ul>
              </div>
            ))}
            {found?.songs && !found.songs.length && <p className="row-sub">Nothing found for “{found.q}”.</p>}
            {found?.appleDown && <p className="row-sub">Only searched Echo Play Live's songs. The wider search isn't answering right now.</p>}
            {found && <p className="row-sub">Not the right one? {only ? 'You can' : 'Search the song and the band together, or'} <button type="button" className="text-link" onClick={() => { setByHand(true); setHand({ title: text, artist: '' }) }}>type it in yourself</button>.</p>}
          </div>
        )}
        {mine.length > 0 && (
          <div className="sheet-section">
            <span className="label">Songs you added ({mine.length})</span>
            <ul className="rows link-list">
              {mine.map(s => (
                <li key={s.id} className="row row-plain">
                  <span><span className="row-title">{s.fields['Song Title']}</span><span className="row-sub">{s.fields['Artist']}</span></span>
                  <button className="icon-btn" disabled={!!busy} onClick={() => remove(s)} aria-label={`Take ${s.fields['Song Title']} off the ballot`}>{busy === s.id ? <span className="spinner spinner-small" /> : <X aria-hidden="true" />}</button>
                </li>
              ))}
            </ul>
          </div>
        )}

        <div className="sheet-section"><button className="button button-tinted button-block" onClick={onClose}>Done</button></div>
      </div>
    </Sheet>
  )
}

const fmtAverage = (n) => n.toFixed(1)

// How the songs are doing so far. It's asked for each time this is opened, and
// again when the ballot is refreshed or a song is added.
function RankingSoFar({ onOpen }) {
  const { api, ballot } = useApp()
  const { round, songs, retry } = ballot
  const [ranking, setRanking] = useState(null)
  const [failed, setFailed] = useState(false)
  const [again, setAgain] = useState(0)
  useEffect(() => {
    let gone = false
    setFailed(false)
    ;(async () => {
      await retry() // so a score tapped a second ago is counted
      try {
        const res = await api(`/api/votes?ranking=${round.id}`)
        const json = await res.json()
        if (!res.ok || !Array.isArray(json.ranking)) throw new Error('No ranking')
        if (!gone) setRanking(json.ranking)
      } catch { if (!gone) setFailed(true) }
    })()
    return () => { gone = true }
  }, [api, retry, round.id, songs, again])

  if (!ranking) return (
    <section className="panel">
      {failed ? <p className="empty">Couldn't load the rankings. <button className="text-link" onClick={() => setAgain(n => n + 1)}>Try again</button></p>
        : <p className="empty" aria-busy="true"><span className="spinner spinner-small" /> Adding up the scores…</p>}
    </section>
  )
  return <Ranking ranking={ranking} onOpen={onOpen} />
}

// Songs in order, with averages. The server sends no names or single scores,
// apart from the member's own.
function Ranking({ ranking, onOpen }) {
  const { ballot } = useApp()
  const { round, songs, votes } = ballot
  const [q, setQ] = useState('')
  const byId = useMemo(() => new Map(songs.map(s => [s.id, s.fields])), [songs])
  const there = ranking.filter(r => byId.has(r.id))
  const list = there.filter(r => matches(q, byId.get(r.id)['Song Title'], byId.get(r.id)['Artist']))
  const ranked = list.filter(r => r.place != null)
  const waiting = list.filter(r => r.place == null)
  const row = (r) => {
    const f = byId.get(r.id)
    const sub = [f['Artist'], `${r.count} of ${round.voters.length} voted`].filter(Boolean).join(' · ')
    return (
      <li key={r.id}>
        <button className="result-row" data-ranked={r.place != null} onClick={() => onOpen(r.id)} aria-label={`${r.place != null ? `Number ${r.place}, ` : ''}${f['Song Title']}, ${r.average != null ? `average ${fmtAverage(r.average)}, ` : ''}${sub}${votes[r.id] ? `, you gave it ${votes[r.id]}` : ''}`}>
          {r.place != null && <span className="result-place num">{r.place}</span>}
          <span className="result-song">
            <span className="row-title">{f['Song Title']}</span>
            <span className="row-sub">{sub}</span>
            {r.average != null && <span className="result-bar"><span style={{ width: `${(r.average / 5) * 100}%` }} /></span>}
          </span>
          <span className="result-end">
            {r.average != null && <span className="result-average num">{fmtAverage(r.average)}</span>}
            {votes[r.id] && <span className="result-mine num">You: {votes[r.id]}</span>}
          </span>
        </button>
      </li>
    )
  }
  return (
    <>
      <SearchBox label="Search the rankings" placeholder="Song or artist" value={q} onChange={setQ} />
      {ranked.length > 0 && <section className="panel"><ol className="rows">{ranked.map(row)}</ol></section>}
      {waiting.length > 0 && (
        <section className="panel">
          <div className="result-waiting">
            <h2 className="panel-title">Not ranked yet</h2>
            <p className="row-sub">A song gets a rank once {MIN_TO_RANK} people have scored it, so nobody can work out who gave what.</p>
          </div>
          <ul className="rows">{waiting.map(row)}</ul>
        </section>
      )}
      {list.length === 0 && <section className="panel"><p className="empty">{q ? `No songs match “${q}”.` : 'Nothing to rank yet.'}</p></section>}
    </>
  )
}

function Results() {
  const { ballot } = useApp()
  const { round, ranking } = ballot
  const [page, openSong] = useSongPage()
  return (
    <>
      <section className="panel vote-head">
        <h2 className="panel-title">{round.name}</h2>
        <p className="row-sub">Voting closed {fmtDeadline(round.closes)}. Songs are ranked by average score, and ties go to the one with more 5s. The app never shows who gave what.</p>
      </section>
      <Ranking ranking={ranking || []} onOpen={openSong} />
      {page}
    </>
  )
}
