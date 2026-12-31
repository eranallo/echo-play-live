// The orders a member can put a ballot in. Shuffled, how the server sends it,
// comes first: it's different for each member, so the same songs aren't always
// the ones scored last. None of these look at scores, so a song never moves
// when it's tapped.

const compare = (a, b) => (a || '').localeCompare(b || '', undefined, { sensitivity: 'base', numeric: true })
const title = (s) => s.fields['Song Title']
const byTitle = (a, b) => compare(title(a), title(b))
const last = (a, b) => (a ? 0 : 1) - (b ? 0 : 1) // blanks go to the end

const artistKey = (s) => (s.fields['Artist'] || '').trim().replace(/^the\s+/i, '')

// "Diamond Eyes (Deluxe)" and "Diamond Eyes" are one album.
export const albumName = (s) => (s.fields['Album'] || '')
  .replace(/\s*[([][^)\]]*(deluxe|edition|version|remaster|anniversary|expanded|bonus)[^)\]]*[)\]]\s*$/i, '').trim()

/** Whether every song is by one artist, as in a tribute band's vote. */
export const oneArtist = (songs) => new Set(songs.map(s => artistKey(s).toLowerCase())).size < 2

/** The choices for a ballot: [[key, label]]. */
export const sortsFor = (songs) => [
  ['shuffled', 'Shuffled'], ['title', 'A to Z'],
  ...(oneArtist(songs) ? [] : [['artist', 'Artist']]),
  ...(songs.some(albumName) ? [['album', 'Album']] : []),
]

/**
 * `list` in the chosen order, as [{ key, heading, year, songs }]. Only one
 * artist's albums get headings, oldest album first. With many artists most
 * albums have a single song, so those go in one list by album name.
 */
export function sortBallot(list, how, { grouped }) {
  if (how === 'album' && grouped) {
    const albums = new Map()
    for (const s of [...list].sort(byTitle)) {
      const heading = albumName(s), key = heading.toLowerCase(), year = Number(s.fields['Year']) || null
      const album = albums.get(key) || { key: `album:${key}`, heading: heading || 'Album not set', named: !!heading, year, songs: [] }
      if (year && (!album.year || year < album.year)) album.year = year
      album.songs.push(s)
      albums.set(key, album)
    }
    return [...albums.values()].sort((a, b) => last(a.named, b.named) || last(a.year, b.year) || a.year - b.year || compare(a.heading, b.heading))
  }
  const order = {
    title: byTitle,
    artist: (a, b) => last(artistKey(a), artistKey(b)) || compare(artistKey(a), artistKey(b)) || byTitle(a, b),
    album: (a, b) => last(albumName(a), albumName(b)) || compare(albumName(a), albumName(b)) || byTitle(a, b),
  }[how]
  return list.length ? [{ key: 'all', heading: null, songs: order ? [...list].sort(order) : list }] : []
}
