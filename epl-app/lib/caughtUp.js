// When to celebrate someone clearing the last thing under "Needs you" on Home
// (Evan, 31 Dec 2026): once, when they get through everything, and not again
// until something new has come in and been cleared too.
//
// `waiting` is what was on the list last time we looked. `owed` means they've
// cleared it but haven't been back to Home to see the celebration yet.

import { isOnShow } from './derive'

export const START = { waiting: [], owed: false }

/** One key for each thing on the list. Holds count one by one. */
export const waitingKeys = (items) => items.flatMap(i => (i.kind === 'holds' ? i.ids.map(id => `h-${id}`) : [i.key]))

/**
 * Did they do this one, or did it only go away? A vote can close before
 * they've finished, and Evan can release a date or take them off a show.
 */
export function wasDone(key, { data, me, ballots }) {
  if (key.startsWith('h-')) return !!data['answers']?.[key.slice(2)]
  if (key.startsWith('c-')) return (data['SHOWS'] || []).some(s => s.id === key.slice(2) && isOnShow(s, me))
  if (key.startsWith('vote:')) {
    const b = ballots.find(b => b.round?.id === key.slice(5))
    return !!b?.songs?.length && b.songs.every(s => b.votes?.[s.id])
  }
  return true // the photo: it only leaves the list by being added
}

/** The next { waiting, owed }, given what's on the list now. */
export function step(was, keys, done) {
  if (keys.length) return { waiting: keys, owed: false }
  if (!was.waiting.length) return was
  const missedVote = was.waiting.some(k => k.startsWith('vote:') && !done(k))
  return { waiting: [], owed: !missedVote && was.waiting.some(done) }
}
