// Song voting: which round a member is in, their own ballot, and the results.
//
// Votes are secret until the round closes, and this file is where that is
// kept. They never go through /api/me, which sends its tables to everyone.
// While a round is open a member is only ever sent their own scores; the
// rest are read from Airtable only once the round's closing time has passed,
// by the server's clock.
//
// Three tables, written so the next vote needs a new record and no code:
//   VOTING ROUNDS     one row per vote: its dates, starting songs, voters.
//   SONG VOTES        one row per member per song per round, found by its Key
//                     ("<round>:<member>:<song>"), which the app writes.
//   SONG SUGGESTIONS  songs the voters added themselves (lib/suggestions.js).

import { createHash } from 'crypto';
import { airtableRaw, fetchTable } from './airtable';
import { cached } from './cache';
import { VISIBLE_FIELDS } from './visibility';
import { isScore } from './scores';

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
 * them the wrong way round, stays a draft: it is never opened, and its votes
 * are never shown, on a guess.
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
 * The round to show a member, or null: the open one they vote in (the
 * soonest to close if there are two), otherwise the last one that closed.
 */
export async function roundFor(person, { fresh = false, now = Date.now() } = {}) {
  if (person.type !== 'member') return null;
  const rounds = await cached('voting-rounds', TTL_MS, readRounds, { fresh });
  const mine = rounds.filter(r => r.voters.includes(person.id)).map(r => ({ ...r, state: roundState(r, now) }));
  const open = mine.filter(r => r.state === 'open').sort((a, b) => a.closes - b.closes);
  const closed = mine.filter(r => r.state === 'closed').sort((a, b) => b.closes - a.closes);
  return open[0] || closed[0] || null;
}

/** One round by id, only if this member votes in it. */
export async function votersRound(person, roundId, { fresh = false } = {}) {
  if (person.type !== 'member') return null;
  const rounds = await cached('voting-rounds', TTL_MS, readRounds, { fresh });
  const round = rounds.find(r => r.id === roundId && r.voters.includes(person.id));
  return round ? { ...round, state: roundState(round) } : null;
}

// The songs voters added to a round: [{ rowId, songId, memberId }].
async function readSuggestions(round) {
  const prefix = `${round.id}:`;
  const rows = await fetchTable(SUGGESTIONS, {
    fields: ['Key', 'Member', 'Song'],
    filterByFormula: `LEFT({Key}, ${prefix.length}) = '${prefix}'`,
  });
  return rows
    .filter(r => typeof r.fields?.Key === 'string' && r.fields.Key.startsWith(prefix))
    .map(r => ({ rowId: r.id, songId: r.fields.Key.slice(prefix.length), memberId: (r.fields.Member || [])[0] || null }))
    .filter(r => isRecordId(r.songId));
}

/**
 * What's on a round's ballot: the songs it started with, then the ones
 * voters added. Returns { ids, suggestions }.
 */
export async function ballotOf(round, { fresh = false } = {}) {
  const suggestions = await cached(`voting-suggestions:${round.id}`, TTL_MS, () => readSuggestions(round), { fresh });
  return { ids: [...new Set([...round.songs, ...suggestions.map(s => s.songId)])], suggestions };
}

/**
 * Songs by id, with the fields the library shows. The ballot carries its
 * own songs because some belong to no band yet, and /api/me leaves those out.
 */
export function songsById(ids) {
  return cached(`voting-songs:${ids.join()}`, 60 * 1000, async () => {
    const found = [];
    // In groups, so the formula in the web address never gets too long.
    for (let i = 0; i < ids.length; i += 50) {
      const some = ids.slice(i, i + 50).map(id => `RECORD_ID() = '${id}'`).join(', ');
      found.push(...await fetchTable('SONGS', { fields: VISIBLE_FIELDS.SONGS, filterByFormula: `OR(${some})` }));
    }
    const wanted = new Set(ids);
    return found.filter(s => wanted.has(s.id) && s.fields?.['Song Title']);
  });
}

// The same songs in a different order for each member, and the same order
// every time they come back, so no song is always the one voted on last.
export function ballotOrder(songs, roundId, memberId) {
  const place = (s) => createHash('sha1').update(`${roundId}:${memberId}:${s.id}`).digest('hex');
  return songs.map(s => [place(s), s]).sort((a, b) => (a[0] < b[0] ? -1 : 1)).map(([, s]) => s);
}

const voteKey = (roundId, memberId, songId) => `${roundId}:${memberId}:${songId}`;

// Rows whose Key starts with `prefix`, checked again here rather than
// trusting the formula, since this is what keeps ballots apart.
async function readVotes(prefix) {
  const rows = await fetchTable(VOTES, {
    fields: ['Key', 'Score'],
    filterByFormula: `LEFT({Key}, ${prefix.length}) = '${prefix}'`,
  });
  return rows.filter(r => typeof r.fields?.Key === 'string' && r.fields.Key.startsWith(prefix));
}

/** One member's own scores in a round: { songId: score }. */
export async function ownVotes(person, round) {
  const prefix = `${round.id}:${person.id}:`;
  const votes = {};
  for (const r of await readVotes(prefix)) {
    if (isScore(r.fields.Score)) votes[r.fields.Key.slice(prefix.length)] = r.fields.Score;
  }
  return votes;
}

/**
 * Everyone's scores, ranked. Refuses unless the round has closed.
 * Songs rank by average; ties go to the most 5s, then the fewest 1s, and
 * songs still level share a place. Someone who skipped a song isn't counted
 * in its average.
 */
export async function roundResults(round, songs) {
  if (roundState(round) !== 'closed') throw new Error('Results are hidden until voting closes');
  const rows = await cached(`voting-results:${round.id}:${round.closes}`, TTL_MS, () => readVotes(`${round.id}:`));
  const voters = new Set(round.voters);
  const bySong = new Map(songs.map(s => [s.id, {}]));
  for (const r of rows) {
    const [, memberId, songId] = r.fields.Key.split(':');
    if (voters.has(memberId) && bySong.has(songId) && isScore(r.fields.Score)) bySong.get(songId)[memberId] = r.fields.Score;
  }
  return rankSongs(songs, bySong);
}

export function rankSongs(songs, bySong) {
  const count = (scores, n) => scores.filter(s => s === n).length;
  const rows = songs.map(s => {
    const scores = bySong.get(s.id) || {};
    const list = Object.values(scores);
    return {
      id: s.id, title: s.fields['Song Title'], scores,
      average: list.length ? list.reduce((a, b) => a + b, 0) / list.length : null,
      fives: count(list, 5), ones: count(list, 1),
    };
  });
  const level = (a, b) => (b.average ?? 0) - (a.average ?? 0) || b.fives - a.fives || a.ones - b.ones;
  rows.sort((a, b) => level(a, b) || a.title.localeCompare(b.title, undefined, { sensitivity: 'base' }));
  let place = 0;
  return rows.map((row, i) => {
    if (i === 0 || level(rows[i - 1], row) !== 0) place = i + 1;
    return { id: row.id, place: row.average == null ? null : place, average: row.average, scores: row.scores };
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
}
