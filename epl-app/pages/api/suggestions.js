// Adding songs to the ballot while a round takes them (lib/suggestions.js).
//
//   GET    /api/suggestions?round=&q=   Songs to pick from: Echo Play Live's
//                                own, then Apple's for ones that aren't there.
//   POST   /api/suggestions      { roundId } plus { songId }, { trackId } or
//                                { title, artist }: put it on the ballot.
//   DELETE /api/suggestions      { roundId, songId }: take back your own.

import { methodGuard } from '../../lib/airtable';
import { requirePerson } from '../../lib/identity';
import { addingOpen, isRecordId, roundsFor, songsById, votersRound } from '../../lib/voting';
import { addSuggestion, onlyArtist, removeSuggestion, searchSongs } from '../../lib/suggestions';

const text = (v, max = 120) => (typeof v === 'string' ? v.replace(/\s+/g, ' ').trim().slice(0, max) : '');

export default async function handler(req, res) {
  if (!['GET', 'POST', 'DELETE'].includes(req.method)) return methodGuard(res, ['GET', 'POST', 'DELETE']);
  res.setHeader('Cache-Control', 'private, no-store, max-age=0');

  const person = await requirePerson(req, res);
  if (!person) return;

  try {
    if (req.method === 'GET') {
      // Without a round it's a phone from before there was more than one vote.
      const round = isRecordId(req.query.round) ? await votersRound(person, req.query.round) : (await roundsFor(person))[0];
      if (!round || !addingOpen(round)) return res.status(403).json({ error: "Adding songs isn't open" });
      const q = text(req.query.q);
      if (q.length < 2) return res.status(400).json({ error: 'Type a song or artist' });
      return res.status(200).json(await searchSongs(q, onlyArtist(round, await songsById(round.songs))));
    }

    const { roundId, songId, trackId } = req.body || {};
    const title = text(req.body?.title), artist = text(req.body?.artist);
    if (!isRecordId(roundId)) return res.status(400).json({ error: "That song couldn't be read" });
    let round = await votersRound(person, roundId);
    if (!round || !addingOpen(round)) round = await votersRound(person, roundId, { fresh: true });
    if (!round) return res.status(403).json({ error: "You're not voting in this round" });
    if (!addingOpen(round)) return res.status(409).json({ error: 'The time for adding songs is over' });

    if (req.method === 'DELETE') {
      if (!isRecordId(songId)) return res.status(400).json({ error: "That song couldn't be read" });
      await removeSuggestion(person, round, songId);
      return res.status(200).json({ removed: songId });
    }

    const pick = isRecordId(songId) ? { songId }
      : Number.isSafeInteger(trackId) && trackId > 0 ? { trackId }
      : title && artist ? { title, artist }
      : null;
    if (!pick) return res.status(400).json({ error: 'Add the song title and the artist' });
    return res.status(200).json(await addSuggestion(person, round, pick));
  } catch (e) {
    if (e.plain) return res.status(e.statusCode).json({ error: e.message });
    console.error('Song suggestions failed:', e.message);
    return res.status(503).json({ error: req.method === 'GET' ? "Couldn't search right now" : "Couldn't save that right now" });
  }
}
