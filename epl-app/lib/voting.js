// Song voting: which rounds a member is in, their own ballots, and how the
// songs are ranking.
//
// Votes are anonymous, and this file is where that is kept. They never go
// through /api/me, which sends its tables to everyone. A member is only ever
// sent their own scores. Of everyone else's they get each song's average and
// how many people scored it, never who gave what, before or after the round
// closes (roundRanking).
//
// Three tables, written so the next vote needs a new record and no code:
//   VOTING ROUNDS     one row per vote: its dates, starting songs, voters.
//   SONG VOTES        one row per member per song per round, found by its Key
//                     ("<round>:<member>:<song>"), which the app writes.
//   SONG SUGGESTIONS  songs the voters added themselves (lib/suggestions.js).

import { createHash } from 'crypto';
import { airtableRaw, fetchTable } from './airtable';
import { cached, forget } from './cache';
import { VISIBLE_FIELDS } from './visibility';
import { isScore, MIN_TO_RANK } from './scores';

const ROUNDS = 'VOTING ROUNDS';
const VOTES = 'SONG VOTES';
const SUGGESTIONS = 'SONG SUGGESTIONS';
const TTL_MS = 30 * 1000;
const RECORD_RE = /^rec[A-Za-z0-9]{14}$/;
export const isRecordId = (id) => typeof id === 'string' && RECORD_RE.test(id);

// Airtable saves at most ten rows in one request.
export const MAX_VOTES_PER_SAVE = 10;

const time = (v) => { const t = v ? new Date(v).getTime() : NaN; return Number.isNaN(t) ? null : t; };

async function readRounds() {
  const rows = await fetchTable(ROUNDS, { fields: ['Round', 'Band', 'Opens', 'Add Songs Until', 'Closes', 'Songs Each Can Add', 'Songs', 'Voters'] });
  return rows.map(({ id, fields: f }) => ({
    id,
    name: f['Round'] || 'Song vote',
    band: (f['Band'] || [])[0] || null,
    opens: time(f['Opens']),
    addUntil: time(f['Add Songs Until']),
    closes: time(f['Closes']),
    addLimit: f['Songs Each Can Add'] || 0,
    songs: (f['Songs'] || []).filter(isRecordId),
    voters: f['Voters'] || [],
  }));
}

/**
 * 'draft' | 'soon' | 'open' | 'closed'. A round missing either date, or with
 * them the wrong way round, stays a draft: it is never opened, and its
 * ranking is never shown, on a guess.
 */
export function roundState(round, now = Date.now()) {
  if (!round.opens || !round.closes || round.closes <= round.opens) return 'draft';
  if (now < round.opens) return 'soon';
  return now < round.closes ? 'open' : 'closed';
}

/** Whether voters can still add songs: a stretch at the start of the round. */
export function addingOpen(round, now = Date.now()) {
  return roundState(round, now) === 'open' && !!round.addUntil && now < round.addUntil && round.addLimit > 0;
}

/**
 * The rounds to show a member. Each band votes on its own, so someone in
 * three bands can have three: every open one they vote in, soonest to close
 * first, then the last one that closed for each band with nothing open.
 */
export async function roundsFor(person, { fresh = false, now = Date.now() } = {}) {
  if (person.type !== 'member') return [];
  const rounds = await cached('voting-rounds', TTL_MS, readRounds, { fresh });
  const mine = rounds.filter(r => r.voters.includes(person.id)).map(r => ({ ...r, state: roundState(r, now) }));
  const byName = (a, b) => a.name.localeCompare(b.name);
  const open = mine.filter(r => r.state === 'open').sort((a, b) => a.closes - b.closes || byName(a, b));
  const bands = new Set(open.map(r => r.band));
  const closed = mine.filter(r => r.state === 'closed').sort((a, b) => b.closes - a.closes || byName(a, b))
    .filter(r => !bands.has(r.band) && bands.add(r.band));
  return [...open, ...closed];
}

/** One round by id, only if this member votes in it. */
export async function votersRound(person, roundId, { fresh = false } = {}) {
  if (person.type !== 'member') return null;
  const rounds = await cached('voting-rounds', TTL_MS, readRounds, { fresh });
  const round = rounds.find(r => r.id === roundId && r.voters.includes(person.id));
  return round ? { ...round, state: roundState(round) } : null;
}

// The songs voters have added, every round's in one read:
// Map(round id -> [{ rowId, songId, memberId }]).
const ADDED = 'voting-suggestions';
export const forgetSuggestions = () => forget(ADDED);
async function readSuggestions() {
  const byRound = new Map();
  for (const r of await fetchTable(SUGGESTIONS, { fields: ['Key', 'Member', 'Song'] })) {
    const [roundId, songId] = String(r.fields?.Key || '').split(':');
    if (!isRecordId(roundId) || !isRecordId(songId)) continue;
    if (!byRound.has(roundId)) byRound.set(roundId, []);
    byRound.get(roundId).push({ rowId: r.id, songId, memberId: (r.fields.Member || [])[0] || null });
  }
  return byRound;
}

/**
 * What's on each round's ballot: the songs it started with, then the ones
 * voters added. Returns [{ ids, suggestions }], in the order asked for.
 */
export async function ballotsOf(rounds, { fresh = false } = {}) {
  const added = await cached(ADDED, TTL_MS, readSuggestions, { fresh });
  return rounds.map(round => {
    const suggestions = added.get(round.id) || [];
    return { ids: [...new Set([...round.songs, ...suggestions.map(s => s.songId)])], suggestions };
  });
}
export const ballotOf = async (round, opts) => (await ballotsOf([round], opts))[0];

/**
 * Songs by id, with the fields the library shows. The ballot carries its
 * own songs because some belong to no band yet, and /api/me leaves those out.
 * Each is kept for a minute, whichever ballot it was read for.
 */
const SONG_TTL_MS = 60 * 1000;
const songCache = new Map(); // id -> { song, until }
export async function songsById(ids) {
  const now = Date.now();
  const need = [...new Set(ids)].filter(id => !(songCache.get(id)?.until > now));
  // A page at a time, which also keeps the formula in the web address short enough.
  for (let i = 0; i < need.length; i += 100) {
    const some = need.slice(i, i + 100);
    const rows = await fetchTable('SONGS', { fields: VISIBLE_FIELDS.SONGS, filterByFormula: `OR(${some.map(id => `RECORD_ID() = '${id}'`).join(', ')})` });
    const found = new Map(rows.map(r => [r.id, r]));
    for (const id of some) songCache.set(id, { song: found.get(id) || null, until: now + SONG_TTL_MS });
  }
  return [...new Set(ids)].map(id => songCache.get(id)?.song).filter(s => s?.fields?.['Song Title']);
}

// The same songs in a different order for each member, and the same order
// every time they come back, so no song is always the one voted on last.
export function ballotOrder(list, roundId, memberId) {
  const place = (s) => createHash('sha1').update(`${roundId}:${memberId}:${s.id}`).digest('hex');
  return list.map(s => [place(s), s]).sort((a, b) => (a[0] < b[0] ? -1 : 1)).map(([, s]) => s);
}

const voteKey = (roundId, memberId, songId) => `${roundId}:${memberId}:${songId}`;

// Rows whose Key starts with one of `prefixes`, checked again here rather
// than trusting the formula, since this is what keeps ballots apart.
async function readVotes(...prefixes) {
  const rows = await fetchTable(VOTES, {
    fields: ['Key', 'Score'],
    filterByFormula: `OR(${prefixes.map(p => `LEFT({Key}, ${p.length}) = '${p}'`).join(', ')})`,
  });
  return rows.filter(r => typeof r.fields?.Key === 'string' && prefixes.some(p => r.fields.Key.startsWith(p)));
}

/** One member's own scores in some rounds: { roundId: { songId: score } }. */
export async function ownVotes(person, rounds) {
  const votes = Object.fromEntries(rounds.map(r => [r.id, {}]));
  if (!rounds.length) return votes;
  for (const r of await readVotes(...rounds.map(r => `${r.id}:${person.id}:`))) {
    const [roundId, , songId] = r.fields.Key.split(':');
    if (isScore(r.fields.Score)) votes[roundId][songId] = r.fields.Score;
  }
  return votes;
}

/**
 * How the songs are ranking, while a round is open and after it closes, with
 * nobody's name on anything: [{ id, place, average, count }].
 */
// Open and closed are kept apart, so the final ranking is never one read a few
// seconds before the last scores came in.
const rankingKey = (roundId, state) => `voting-ranking:${roundId}:${state}`;
export async function roundRanking(round, songs) {
  const state = roundState(round);
  if (state !== 'open' && state !== 'closed') throw new Error('This vote has no ranking yet');
  const rows = await cached(rankingKey(round.id, state), TTL_MS, () => readVotes(`${round.id}:`));
  const voters = new Set(round.voters);
  const bySong = new Map(songs.map(s => [s.id, new Map()]));
  for (const r of rows) {
    const [, memberId, songId] = r.fields.Key.split(':');
    // By member, so a row that got doubled counts once.
    if (voters.has(memberId) && isScore(r.fields.Score)) bySong.get(songId)?.set(memberId, r.fields.Score);
  }
  return rankSongs(songs, new Map([...bySong].map(([id, scores]) => [id, [...scores.values()]])));
}

/**
 * Songs rank by average; ties go to the most 5s, then the fewest 1s, and
 * songs still level share a place. Someone who skipped a song isn't counted
 * in its average.
 *
 * A song scored by fewer than MIN_TO_RANK people gets no average or place.
 * With two scores in, either of those people could work out the other's.
 * Those songs come last, by title, so their order gives nothing away either.
 */
export function rankSongs(songs, bySong) {
  const count = (scores, n) => scores.filter(s => s === n).length;
  const rows = songs.map(s => {
    const scores = bySong.get(s.id) || [];
    const row = { id: s.id, title: s.fields['Song Title'], count: scores.length };
    if (scores.length < MIN_TO_RANK) return { ...row, average: null, fives: 0, ones: 0 };
    return { ...row, average: scores.reduce((a, b) => a + b, 0) / scores.length, fives: count(scores, 5), ones: count(scores, 1) };
  });
  const level = (a, b) => (b.average ?? 0) - (a.average ?? 0) || b.fives - a.fives || a.ones - b.ones;
  rows.sort((a, b) => level(a, b) || a.title.localeCompare(b.title, undefined, { sensitivity: 'base' }));
  let place = 0;
  return rows.map((row, i) => {
    if (i === 0 || level(rows[i - 1], row) !== 0) place = i + 1;
    return { id: row.id, place: row.average == null ? null : place, average: row.average, count: row.count };
  });
}

/**
 * Save some of a member's scores: { songId: 1-5, or null to clear }.
 * The caller has checked that the round is open to them and that every song
 * is on its ballot. Rows are matched on Key, so saving twice changes the
 * same row instead of adding another.
 */
export async function saveVotes(person, round, votes, songs) {
  const titles = new Map(songs.map(s => [s.id, s.fields['Song Title']]));
  const records = Object.entries(votes).map(([songId, score]) => ({
    fields: {
      Key: voteKey(round.id, person.id, songId),
      Entry: `${person.name}: ${titles.get(songId) || 'Song'}`,
      Round: [round.id], Member: [person.id], Song: [songId],
      Score: score,
    },
  }));
  const save = () => airtableRaw(VOTES, { method: 'PATCH', body: { performUpsert: { fieldsToMergeOn: ['Key'] }, records } });

  let result = await save();
  if (result.status === 422) {
    // Airtable refuses to match a Key that is on two rows, which two phones
    // saving at the same moment could cause. Keep one of each and try again.
    const seen = new Set();
    let extras = 0;
    for (const r of await readVotes(`${round.id}:${person.id}:`)) {
      if (seen.has(r.fields.Key)) { await airtableRaw(`${VOTES}/${r.id}`, { method: 'DELETE' }); extras++; }
      seen.add(r.fields.Key);
    }
    if (extras) result = await save();
  }
  if (!result.ok) {
    const err = new Error(result.data?.error?.message || `Could not save votes: HTTP ${result.status}`);
    err.statusCode = result.status;
    throw err;
  }
  forget(rankingKey(round.id, 'open'));
}
