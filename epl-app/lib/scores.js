// The 1 to 5 scale for song votes (Evan, 29 Dec 2026), shared by the ballot,
// the results and the server's check on what it will save.
export const SCORES = [
  [1, 'Drop it'],
  [2, 'Rather not'],
  [3, 'Fine with it'],
  [4, 'Want it'],
  [5, 'Must play'],
]
export const SCORE_WORD = Object.fromEntries(SCORES)
// A song needs this many scores before anyone is shown its average, so an
// average never gives away one person's score (lib/voting.js).
export const MIN_TO_RANK = 3
export const isScore = (n) => Number.isInteger(n) && n >= 1 && n <= 5
