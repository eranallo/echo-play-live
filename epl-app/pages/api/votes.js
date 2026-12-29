// Song voting (lib/voting.js explains how ballots are kept apart).
//
//   GET  /api/votes   The member's current round. While it's open: its songs
//                     and their own scores, nobody else's. Once it closes:
//                     the ranking and everyone's scores. { round: null } for
//                     anyone who doesn't vote.
//   POST /api/votes   { roundId, votes: { songId: 1-5 or null } }, up to ten
//                     at a time. Who is voting comes from the personal link,
//                     so nobody can vote as someone else.

import { methodGuard } from '../../lib/airtable';
import { requirePerson } from '../../lib/identity';
import { isScore } from '../../lib/scores';
import {
  MAX_VOTES_PER_SAVE, isRecordId, roundFor, votersRound, addingOpen, ballotOf, songsById,
  ballotOrder, ownVotes, roundResults, saveVotes,
} from '../../lib/voting';

export default async function handler(req, res) {
  if (req.method !== 'GET' && req.method !== 'POST') return methodGuard(res, ['GET', 'POST']);
  res.setHeader('Cache-Control', 'private, no-store, max-age=0');

  const person = await requirePerson(req, res);
  if (!person) return;

  try {
    return req.method === 'GET' ? await getBallot(req, res, person) : await postVotes(req, res, person);
  } catch (e) {
    console.error('Song voting failed:', e.message);
    return res.status(503).json({ error: 'Voting is unavailable right now' });
  }
}

async function getBallot(req, res, person) {
  const fresh = req.query.fresh === '1';
  const round = await roundFor(person, { fresh });
  if (!round) return res.status(200).json({ round: null });

  const { id, name, band, closes, state, voters } = round;
  const { ids, suggestions } = await ballotOf(round, { fresh });
  const songs = await songsById(ids);
  const shown = { id, name, band, closes, state, voters };

  if (state !== 'open') {
    return res.status(200).json({ round: shown, songs, results: await roundResults(round, songs) });
  }
  return res.status(200).json({
    round: shown,
    songs: ballotOrder(songs, id, person.id),
    votes: await ownVotes(person, round),
    // Which songs were added is sent, and which of those are yours. Who
    // added the others isn't, so a song is judged on the song.
    added: suggestions.map(s => s.songId),
    adding: {
      open: addingOpen(round), until: round.addUntil, limit: round.addLimit,
      mine: suggestions.filter(s => s.memberId === person.id).map(s => s.songId),
    },
  });
}

async function postVotes(req, res, person) {
  const { roundId, votes } = req.body || {};
  const entries = votes && typeof votes === 'object' && !Array.isArray(votes) ? Object.entries(votes) : [];
  if (!isRecordId(roundId) || !entries.length || entries.length > MAX_VOTES_PER_SAVE) {
    return res.status(400).json({ error: "Those scores couldn't be read" });
  }
  if (entries.some(([songId, score]) => !isRecordId(songId) || !(score === null || isScore(score)))) {
    return res.status(400).json({ error: 'A score is a number from 1 to 5' });
  }

  let round = await votersRound(person, roundId);
  // Look again before turning anyone away, in case the closing time was just moved.
  if (round?.state !== 'open') round = await votersRound(person, roundId, { fresh: true });
  if (!round) return res.status(403).json({ error: "You're not voting in this round" });
  if (round.state !== 'open') return res.status(409).json({ error: 'Voting has closed' });

  // The same for a song someone added a moment ago. A song that has been
  // taken off the ballot is skipped, and the rest of the scores still save.
  let { ids } = await ballotOf(round);
  if (entries.some(([songId]) => !ids.includes(songId))) ({ ids } = await ballotOf(round, { fresh: true }));
  const keep = entries.filter(([songId]) => ids.includes(songId));
  const skipped = entries.filter(([songId]) => !ids.includes(songId)).map(([songId]) => songId);

  if (keep.length) await saveVotes(person, round, Object.fromEntries(keep), await songsById(ids));
  return res.status(200).json({ saved: keep.length, skipped });
}
