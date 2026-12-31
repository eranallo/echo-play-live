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
import { ballotOf, forgetSuggestions, songsById } from './voting';

const SUGGESTIONS = 'SONG SUGGESTIONS';
// Overridable so local tests can point at a stand-in.
const APPLE_ROOT = process.env.APPLE_SEARCH_ROOT || 'https://itunes.apple.com';

/** A problem the person can be told about in plain words. */
export class SuggestionError extends Error {
  constructor(message, statusCode) { super(message); this.statusCode = statusCode; this.plain = true; }
}

// --- Apple's song search ----------------------------------------------------

async function appleRaw(path, params, ms = 8000) {
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), ms);
  try {
    const res = await fetch(`${APPLE_ROOT}/${path}?${new URLSearchParams({ country: 'US', entity: 'song', ...params })}`, { signal: ctrl.signal });
    if (!res.ok) throw new Error(`Apple song search: HTTP ${res.status}`);
    return (await res.json()).results || [];
  } finally {
    clearTimeout(timer);
  }
}

// Karaoke tracks, lullabies and the like: never the song someone means.
const SOUNDALIKE = /karaoke|lullab|in the style of|originally performed|made famous|tribute to|vitamin string|8-?\s?bit|piano dreamers|ringtone|[([][^)\]]*\bcover\b/i;

const apple = async (path, params, ms) => (await appleRaw(path, params, ms))
  .filter(r => r.trackId && r.trackName && r.artistName && !SOUNDALIKE.test(`${r.trackName} ${r.artistName} ${r.collectionName || ''}`));

const REMASTER = /\s*(?:[([]|-\s)\s*(?:\d{4}\s+)?(?:digital(?:ly)?\s+)?remaster(?:ed)?(?:\s+\d{4})?(?:\s+version)?\s*[)\]]?\s*$/i;

// Apple's own page for the song, without the tracking it adds on the end.
const appleLink = (url) => /^https:\/\/music\.apple\.com\/[^?]+\?i=\d+/.exec(url || '')?.[0] || null;

export const fromApple = (r) => ({
  trackId: r.trackId,
  title: r.trackName.replace(REMASTER, '').trim() || r.trackName,
  artist: r.artistName,
  album: r.collectionName || null,
  year: /^\d{4}/.test(r.releaseDate || '') ? r.releaseDate.slice(0, 4) : null,
  seconds: r.trackTimeMillis ? Math.round(r.trackTimeMillis / 1000) : null,
  link: appleLink(r.trackViewUrl),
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

// Apple's song search leaves out every song marked explicit, whatever it's
// asked for (seen 29 Dec 2026: "The Drug in Me Is You" brought back only
// covers of it). A band's own list does have all its songs, so the likely
// bands' lists are searched too. Those are the ones Apple's artist search
// finds, which works from a song title as well, and any whose name or album
// was typed. It's extra: if a list is slow or fails, the ordinary search
// still answers.
const songsBy = (artistId) => cached(`apple:artist:${artistId}`, 60 * 60 * 1000, () => apple('lookup', { id: String(artistId), limit: '200' }, 5000));

// Was this song's title typed, with or without the band?
function titleTyped(typed, r) {
  const title = plainTitle(r.trackName), artist = plainArtist(r.artistName);
  return typed.startsWith(title) || typed === `${artist} ${title}` || (typed !== artist && title.startsWith(typed));
}

async function songsByLikelyArtists(q, plainSearch) {
  const matching = matcher(q);
  const [named, plain] = await Promise.all([
    appleRaw('search', { term: q, entity: 'musicArtist', limit: '3' }, 5000),
    plainSearch,
  ]);
  // Already there? Then don't ask for more: Apple cuts off a server that asks
  // too often (about 100 times in 25 seconds did it).
  const isNamed = new Set(named.map(a => a.artistId));
  const there = plain.filter(r => isNamed.has(r.artistId) && titleTyped(plainWords(q), r));
  if (there.length) return { songs: there };
  const onAlbum = plain.filter(r => matching(r.collectionName, r.artistName));
  const ids = [...new Set([...onAlbum.slice(0, 1), ...named].map(a => a.artistId).filter(Boolean))].slice(0, 3);
  const lists = await Promise.allSettled(ids.map(songsBy));
  const failed = lists.find(l => l.reason);
  return { songs: lists.flatMap(l => l.value || []).filter(r => matching(r.trackName, r.artistName)), failed: failed?.reason };
}

// Songs matching what someone typed: one line per song, from the release
// closest to the original. Songs whose title was typed come first when they're
// by a band Apple's artist search named, since the rest are often covers.
function searchApple(q) {
  const key = `apple:${q.toLowerCase()}`;
  return cached(key, 10 * 60 * 1000, async () => {
    const plainSearch = apple('search', { term: q, limit: '50' });
    const [plain, { songs: extra, failed }] = await Promise.all([
      plainSearch,
      songsByLikelyArtists(q, plainSearch).catch(failed => ({ songs: [], failed })),
    ]);
    // Not kept when part of it failed, so the next search tries again.
    if (failed) { console.error(failed.message); setTimeout(() => forget(key)); }
    const typed = plainWords(q);
    const inOrder = extra.filter(r => titleTyped(typed, r));
    // Then Apple's own order. A band's list goes in where Apple first names it.
    const placed = new Set();
    for (const r of plain) {
      if (!placed.has(r.artistId)) { placed.add(r.artistId); inOrder.push(...extra.filter(x => x.artistId === r.artistId)); }
      inOrder.push(r);
    }
    const unplaced = extra.filter(x => !placed.has(x.artistId));
    // A band with nothing but explicit songs is never named, so it goes first.
    inOrder.unshift(...unplaced.filter(x => titleTyped(typed, x) || typed.includes(plainArtist(x.artistName))));

    const bySong = new Map();
    for (const r of inOrder) {
      const song = `${plainTitle(r.trackName)}|${plainArtist(r.artistName)}`;
      const best = bySong.get(song);
      const closer = !best || distance(r) - distance(best) || (r.releaseDate || '').localeCompare(best.releaseDate || '');
      if (!best || closer < 0) bySong.set(song, r);
    }
    return [...bySong.values()].slice(0, 25).map(fromApple);
  });
}

// --- is it already in SONGS? ------------------------------------------------

// "R.E.M." is one word, the way people type it.
const plainWords = (s) => String(s || '').normalize('NFKD').replace(/[\u0300-\u036f]/g, '').toLowerCase()
  .replace(/(?<![\p{L}\p{N}])(?:\p{L}\.)+\p{L}(?![\p{L}\p{N}])\.?/gu, m => m.replace(/\./g, '')).replace(/&/g, ' and ').replace(/['’`]/g, '').replace(/[^\p{L}\p{N}]+/gu, ' ').trim();
// "The Middle (Live)" and "Cute Without The 'E' - Remastered" are the same
// song to a cover band.
const plainTitle = (s) => plainWords(String(s || '').replace(/\s*[([].*$/, '').replace(/\s+-\s+.*$/, '')) || plainWords(s);
// SONGS lists several artists as "A;B".
const plainArtist = (s) => plainWords(String(s || '').split(/;|\bfeat\.?\b|\bft\.?\b/i)[0]).replace(/^the /, '');

// Does a song match what was typed? Every word has to be there, as the start
// of a word or run together ("blink182", "3oh3"), but the little ones people
// misremember ("Killing in the Name of") don't have to be.
const LITTLE = new Set(['a', 'an', 'and', 'by', 'in', 'of', 'on', 'the', 'to']);
function matcher(q) {
  const plain = (x) => plainWords(x).replace(/\bremaster(ed)?\b/g, ' '); // or "REM" finds every remaster
  const all = plain(q).split(' ').filter(Boolean);
  const main = all.filter(w => !LITTLE.has(w));
  const words = main.length ? main : all;
  return (title, artist) => {
    const text = ` ${plain(`${title || ''} ${artist || ''}`).replace(/ +/g, ' ').trim()}`;
    const joined = text.replace(/ /g, '');
    return words.length > 0 && words.every(w => text.includes(` ${w}`) || (w.length > 3 && joined.includes(w)));
  };
}

/** The SONGS record for a title and artist, however they're punctuated, or null. */
export function findSong(songs, title, artist) {
  const t = plainTitle(title), a = plainArtist(artist);
  if (!t || !a) return null;
  const same = songs.filter(s => plainTitle(s.fields['Song Title']) === t && plainArtist(s.fields['Artist']) === a);
  // Prefer the exact title when a song is in there twice.
  return same.find(s => plainWords(s.fields['Song Title']) === plainWords(title)) || same[0] || null;
}

/**
 * A tribute band's vote only takes songs by the band they play (Evan, 31 Dec
 * 2026). That's any vote whose starting songs are all by one artist; this is
 * the artist's name, or null when any song will do.
 */
export function onlyArtist(round, songs) {
  const starting = songs.filter(s => round.songs.includes(s.id)).map(s => s.fields['Artist'] || '');
  const same = starting.length > 1 && plainArtist(starting[0]) && starting.every(a => plainArtist(a) === plainArtist(starting[0]));
  return same ? starting[0].split(';')[0].trim() : null;
}
const isBy = (artist, name) => !artist || plainArtist(name) === plainArtist(artist);

/**
 * Search for a song to add: ours first, then Apple's for the ones we don't
 * have, all by `artist` if there is one. Each is { songId } or { trackId }
 * plus what to show. If Apple can't be reached the search still answers with
 * ours, and says so.
 */
export async function searchSongs(q, artist = null) {
  const forApple = artist && !plainWords(q).includes(plainArtist(artist)) ? `${artist} ${q}` : q;
  // Ten minutes old is fine for finding a song; adding one reads again.
  const [songs, apple] = await Promise.all([
    cached('catalog:search', 10 * 60 * 1000, () => fetchTable('SONGS', { fields: VISIBLE_FIELDS.SONGS })),
    searchApple(forApple).catch(e => { console.error(e.message); return null; }),
  ]);
  const matching = matcher(q), typed = plainWords(q);
  // A band's songs when its name was typed, then titles that start that way.
  const first = (s) => (plainArtist(s.fields['Artist']) === typed.replace(/^the /, '') ? 0 : plainWords(s.fields['Song Title']).startsWith(typed) ? 1 : 2);
  const ours = songs
    .filter(s => s.fields?.['Song Title'] && isBy(artist, s.fields['Artist']) && matching(s.fields['Song Title'], s.fields['Artist']))
    .sort((a, b) => first(a) - first(b) || a.fields['Song Title'].localeCompare(b.fields['Song Title']))
    .slice(0, 60);
  const theirs = [];
  for (const a of (apple || []).filter(a => isBy(artist, a.artist))) {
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
  if (song.link) fields['Apple Music'] = song.link;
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
  const artist = onlyArtist(round, await songsById(round.songs));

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
  if (!isBy(artist, song ? song.fields['Artist'] : details.artist)) throw new SuggestionError(`This vote is only for ${artist} songs`, 400);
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
  forgetSuggestions();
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
  forgetSuggestions();
}
