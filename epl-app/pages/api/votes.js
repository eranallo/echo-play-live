// Song voting (lib/voting.js explains how ballots are kept apart).
//
//   GET  /api/votes?all=1   { ballots: [...] }, one for each band the member
//                     votes with. While a vote is open: its songs and their
//                     own scores, nobody else's. Once it closes: the ranking
//                     and everyone's scores. Empty for anyone who doesn't
//                     vote. &have=<round ids> names closed votes the phone
//                     already has the results of, so they aren't sent again.
//   POST /api/votes   { roundId, votes: { songId: 1-5 or null } }, up to ten
//                     at a time. Who is voting comes from the personal link,
//                     so nobody can vote as someone else.

import { methodGuard } from '../../lib/airtable';
import { requirePerson } from '../../lib/identity';
import { isScore } from '../../lib/scores';
import {
  MAX_VOTES_PER_SAVE, isRecordId, roundsFor, votersRound, addingOpen, ballotOf, ballotsOf, songsById,
  ballotOrder, ownVotes, roundResults, saveVotes,
} from '../../lib/voting';
import { onlyArtist } from '../../lib/suggestions';

export default async function handler(req, res) {
  if (req.method !== 'GET' && req.method !== 'POST') return methodGuard(res, ['GET', 'POST']);
  res.setHeader('Cache-Control', 'private, no-store, max-age=0');

  const person = await requirePerson(req, res);
  if (!person) return;

  try {
    return req.method === 'GET' ? await getBallots(req, res, person) : await postVotes(req, res, person);
  } catch (e) {
    console.error('Song voting failed:', e.message);
    return res.status(503).json({ error: 'Voting is unavailable right now' });
  }
}

async function getBallots(req, res, person) {
  const fresh = req.query.fresh === '1';
  const have = new Set(String(req.query.have || '').split(','));
  const rounds = await roundsFor(person, { fresh });
  const wanted = rounds.filter(r => r.state === 'open' || !have.has(r.id));

  const contents = await ballotsOf(wanted, { fresh });
  const [songs, votes] = await Promise.all([
    songsById(contents.flatMap(c => c.ids)),
    ownVotes(person, wanted.filter(r => r.state === 'open')),
  ]);
  const byId = new Map(songs.map(s => [s.id, s]));

  const ballots = await Promise.all(rounds.map(async (round) => {
    const { id, name, band, closes, state, voters } = round;
    const shown = { id, name, band, closes, state, voters };
    const content = contents[wanted.indexOf(round)];
    if (!content) return { round: shown, kept: true };
    const list = content.ids.map(songId => byId.get(songId)).filter(Boolean);
    if (state !== 'open') return { round: shown, songs: list, results: await roundResults(round, list) };
    return {
      round: shown,
      songs: ballotOrder(list, id, person.id),
      votes: votes[id],
      // Which songs were added is sent, and which of those are yours. Who
      // added the others isn't, so a song is judged on the song.
      added: content.suggestions.map(s => s.songId),
      adding: {
        open: addingOpen(round), until: round.addUntil, limit: round.addLimit, artist: onlyArtist(round, list),
        mine: content.suggestions.filter(s => s.memberId === person.id).map(s => s.songId),
      },
    };
  }));
  // A phone still running the app from before there was more than one vote
  // asks without "all", and gets the one that closes first.
  return res.status(200).json(req.query.all === '1' ? { ballots } : ballots[0] || { round: null });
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
