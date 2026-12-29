// Songs the voters add to a round (Evan, 29 Dec 2026): up to the round's
// limit each, until its "Add Songs Until" time.
//
// Any song will do. One that's already in SONGS is just linked. One that
// isn't is looked up in Apple's public song search, and a SONGS record is
// made with what that knows: title, artist, album, year and length. Key,
// BPM and tunings aren't published there, so they're left blank for a person
// to fill in. "Pipeline Status" is never set, since that starts a run.

import { airtableRaw, fetchTable } from './airtable';
import { cached, forget } from './cache';
import { VISIBLE_FIELDS } from './visibility';
import { ballotOf } from './voting';

const SUGGESTIONS = 'SONG SUGGESTIONS';
// Overridable so local tests can point at a stand-in.
const APPLE_ROOT = process.env.APPLE_SEARCH_ROOT || 'https://itunes.apple.com';

/** A problem the person can be told about in plain words. */
export class SuggestionError extends Error {
  constructor(message, statusCode) { super(message); this.statusCode = statusCode; this.plain = true; }
}

// --- Apple's song search ----------------------------------------------------

async function apple(path, params) {
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), 8000);
  try {
    const res = await fetch(`${APPLE_ROOT}/${path}?${new URLSearchParams({ country: 'US', entity: 'song', ...params })}`, { signal: ctrl.signal });
    if (!res.ok) throw new Error(`Apple song search: HTTP ${res.status}`);
    const json = await res.json();
    return (json.results || []).filter(r => r.trackId && r.trackName && r.artistName);
  } finally {
    clearTimeout(timer);
  }
}

const REMASTER = /\s*(?:[([]|-\s)\s*(?:\d{4}\s+)?(?:digital(?:ly)?\s+)?remaster(?:ed)?(?:\s+\d{4})?(?:\s+version)?\s*[)\]]?\s*$/i;

export const fromApple = (r) => ({
  trackId: r.trackId,
  title: r.trackName.replace(REMASTER, '').trim() || r.trackName,
  artist: r.artistName,
  album: r.collectionName || null,
  year: /^\d{4}/.test(r.releaseDate || '') ? r.releaseDate.slice(0, 4) : null,
  seconds: r.trackTimeMillis ? Math.round(r.trackTimeMillis / 1000) : null,
});

// How far a release is from the original studio recording. Apple lists a song
// once per release, and the album and year picked here end up in SONGS.
function distance(r) {
  const album = r.collectionName || '';
  return (/[([](?:[^)\]]*\b)?(live|acoustic|demo|remix|mix|version|re-?record\w*|karaoke|cover|instrumental|unplugged)\b/i.test(r.trackName) ? 8 : 0)
    + (/\b(live|session|festival|unplugged|remix(es)?|karaoke|tribute)\b/i.test(album) ? 4 : 0)
    + (/\b(hits|best of|greatest|essentials?|collection|anthology|ultimate|soundtrack)\b/i.test(album) || /various artists/i.test(r.collectionArtistName || '') ? 2 : 0)
    + (/\b(deluxe|expanded|anniversary|edition|single|ep)\b/i.test(album) ? 1 : 0);
}

// Songs matching what someone typed: one line per song, from the release
// closest to the original, in the order Apple ranked them.
function searchApple(q) {
  return cached(`apple:${q.toLowerCase()}`, 10 * 60 * 1000, async () => {
    const bySong = new Map();
    for (const r of await apple('search', { term: q, limit: '50' })) {
      const key = `${plainTitle(r.trackName)}|${plainArtist(r.artistName)}`;
      const best = bySong.get(key);
      const closer = !best || distance(r) - distance(best) || (r.releaseDate || '').localeCompare(best.releaseDate || '');
      if (!best || closer < 0) bySong.set(key, r);
    }
    return [...bySong.values()].slice(0, 10).map(fromApple);
  });
}

// --- is it already in SONGS? ------------------------------------------------

const plainWords = (s) => String(s || '').normalize('NFKD').replace(/[\u0300-\u036f]/g, '').toLowerCase()
  .replace(/&/g, ' and ').replace(/['’`]/g, '').replace(/[^\p{L}\p{N}]+/gu, ' ').trim();
// "The Middle (Live)" and "Cute Without The 'E' - Remastered" are the same
// song to a cover band.
const plainTitle = (s) => plainWords(String(s || '').replace(/\s*[([].*$/, '').replace(/\s+-\s+.*$/, '')) || plainWords(s);
// SONGS lists several artists as "A;B".
const plainArtist = (s) => plainWords(String(s || '').split(/;|\bfeat\.?\b|\bft\.?\b/i)[0]).replace(/^the /, '');

/** The SONGS record for a title and artist, however they're punctuated, or null. */
export function findSong(songs, title, artist) {
  const t = plainTitle(title), a = plainArtist(artist);
  if (!t || !a) return null;
  const same = songs.filter(s => plainTitle(s.fields['Song Title']) === t && plainArtist(s.fields['Artist']) === a);
  // Prefer the exact title when a song is in there twice.
  return same.find(s => plainWords(s.fields['Song Title']) === plainWords(title)) || same[0] || null;
}

/**
 * Search for a song to add: ours first, then Apple's for the ones we don't
 * have. Each is { songId } or { trackId } plus what to show. If Apple can't
 * be reached the search still answers with ours, and says so.
 */
export async function searchSongs(q) {
  // Ten minutes old is fine for finding a song; adding one reads again.
  const [songs, apple] = await Promise.all([
    cached('catalog:search', 10 * 60 * 1000, () => fetchTable('SONGS', { fields: VISIBLE_FIELDS.SONGS })),
    searchApple(q).catch(e => { console.error(e.message); return null; }),
  ]);
  const words = plainWords(q).split(' ').filter(Boolean);
  const first = (s) => (plainWords(s.fields['Song Title']).startsWith(words.join(' ')) ? 0 : 1);
  const ours = !words.length ? [] : songs
    .filter(s => s.fields?.['Song Title'])
    .filter(s => { const hay = plainWords(`${s.fields['Song Title']} ${s.fields['Artist'] || ''}`); return words.every(w => hay.includes(w)); })
    .sort((a, b) => first(a) - first(b) || a.fields['Song Title'].localeCompare(b.fields['Song Title']))
    .slice(0, 12);
  const theirs = [];
  for (const a of apple || []) {
    const have = findSong(songs, a.title, a.artist);
    if (!have) theirs.push(a);
    else if (!ours.includes(have)) ours.push(have);
  }
  const row = (s) => ({ songId: s.id, title: s.fields['Song Title'], artist: s.fields['Artist'] || '', album: s.fields['Album'] || null, year: s.fields['Year'] || null });
  return { songs: [...ours.map(row), ...theirs], appleDown: !apple };
}

const readCatalog = (fresh) => cached('catalog:songs', 60 * 1000, () => fetchTable('SONGS', { fields: VISIBLE_FIELDS.SONGS }), { fresh });

// --- adding and removing ----------------------------------------------------

async function createSong(person, round, song) {
  const fields = {
    'Song Title': song.title,
    'Artist': song.artist,
    'Show Status': 'Untouched',
    'Notes': `Added in the app by ${person.name} for the song vote "${round.name}".${song.trackId ? ' Album, year and length are from Apple Music.' : ' Typed in by hand.'}`,
  };
  if (song.album) fields['Album'] = song.album;
  if (song.year) fields['Year'] = song.year;
  if (song.seconds) fields['Duration'] = song.seconds;
  const { ok, status, data } = await airtableRaw('SONGS', { method: 'POST', body: { fields } });
  if (!ok) throw new Error(data?.error?.message || `Could not add the song: HTTP ${status}`);
  forget('catalog:songs');
  forget('catalog:search');
  return data;
}

/**
 * Add a song to the ballot for `person`. `pick` is one of
 * { songId }, { trackId } (both from searchSongs) or { title, artist }.
 * The caller has checked that adding is open to them.
 * Returns { songId, title, already, isNew }.
 */
export async function addSuggestion(person, round, pick) {
  const { ids, suggestions } = await ballotOf(round, { fresh: true });

  let song = null, details = null;
  if (pick.songId) {
    song = (await readCatalog()).find(s => s.id === pick.songId) || (await readCatalog(true)).find(s => s.id === pick.songId);
    if (!song?.fields?.['Song Title']) throw new SuggestionError("Couldn't find that song", 404);
  } else {
    // Read again from Apple by its number, so only what Apple says is saved.
    details = pick.trackId ? (await apple('lookup', { id: String(pick.trackId) })).map(fromApple).find(s => s.trackId === pick.trackId) : { title: pick.title, artist: pick.artist };
    if (!details) throw new SuggestionError("Couldn't find that song", 404);
    song = findSong(await readCatalog(true), details.title, details.artist);
  }

  if (song && ids.includes(song.id)) return { songId: song.id, title: song.fields['Song Title'], already: true, isNew: false };
  // Checked before a record is made, so a refused song leaves nothing behind.
  if (suggestions.filter(s => s.memberId === person.id).length >= round.addLimit) {
    throw new SuggestionError(`You've added all ${round.addLimit} of your songs`, 409);
  }

  const isNew = !song;
  if (isNew) song = await createSong(person, round, details);
  const title = song.fields['Song Title'];
  const { ok, status, data } = await airtableRaw(SUGGESTIONS, {
    method: 'PATCH',
    body: {
      performUpsert: { fieldsToMergeOn: ['Key'] },
      records: [{ fields: { Key: `${round.id}:${song.id}`, Entry: `${person.name}: ${title}`, Round: [round.id], Member: [person.id], Song: [song.id] } }],
    },
  });
  if (!ok) throw new Error(data?.error?.message || `Could not add to the ballot: HTTP ${status}`);
  forget(`voting-suggestions:${round.id}`);
  return { songId: song.id, title, already: false, isNew };
}

/** Take back a song this person added. The SONGS record stays. */
export async function removeSuggestion(person, round, songId) {
  const { suggestions } = await ballotOf(round, { fresh: true });
  const mine = suggestions.filter(s => s.songId === songId && s.memberId === person.id);
  if (!mine.length) throw new SuggestionError("That isn't one of the songs you added", 404);
  for (const s of mine) {
    const { ok, status, data } = await airtableRaw(`${SUGGESTIONS}/${s.rowId}`, { method: 'DELETE' });
    if (!ok) throw new Error(data?.error?.message || `Could not remove it: HTTP ${status}`);
  }
  forget(`voting-suggestions:${round.id}`);
}
