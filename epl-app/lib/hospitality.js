// What the venue gives the band on a show: the tab, green room, parking,
// merch table, guest list and, out of town, hotel rooms. An upcoming show
// always lists every one of them and says so when something isn't provided.
//
// The band tab is set once on the venue (the usual deal) and can be changed
// on a single show. Anything filled in on the show replaces the venue's deal
// as a whole, so a show's budget is never mixed with the venue's details.

const filled = (v) => v != null && String(v).trim() !== '';
const dollars = (n) => '$' + Number(n).toLocaleString('en-US', { minimumFractionDigits: n % 1 ? 2 : 0, maximumFractionDigits: 2 });
const count = (n, one, many) => `${n} ${Number(n) === 1 ? one : many}`;

const COVERS = { 'Food and drinks': 'food and drinks', 'Food only': 'food only', 'Drinks only': 'drinks only' };

const tabFields = (f) => ({ type: f['Band Tab'], budget: f['Band Tab Budget'], details: f['Band Tab Details'] });
const hasTab = (t) => filled(t.type) || Number(t.budget) > 0 || filled(t.details);

/** The deal for one show: { provided, budget, covers, details }. */
export function bandTab(show, venue = {}, { usual = true } = {}) {
  const own = tabFields(show);
  const house = tabFields(venue);
  const from = hasTab(own) ? own : usual ? house : {};
  // A show with only a budget or details still covers what the venue usually does.
  const type = from.type || (usual && house.type !== 'No tab' ? house.type : null);
  const details = filled(from.details) ? String(from.details).trim() : null;
  if (!hasTab(from) || from.type === 'No tab') return { provided: false, budget: null, covers: null, details };
  return { provided: true, budget: Number(from.budget) > 0 ? dollars(from.budget) : null, covers: COVERS[type] || null, details };
}

// VENUES "Market / Region" comes from the address. A venue it can't place
// isn't called out of town; filling in Hotel Rooms lists them either way.
export const outOfTown = (venue = {}) => filled(venue['Market / Region']) && !['DFW', 'Needs Review'].includes(venue['Market / Region']);

/**
 * The list for a show, as { key, provided, title, sub }. Past shows from
 * before this was tracked would all read "not provided", so a past show only
 * lists what's known, and doesn't assume it got the venue's usual tab.
 */
export function hospitality(show, venue = {}, { past = false } = {}) {
  const tab = bandTab(show, venue, { usual: !past });
  const rooms = Number(show['Hotel Rooms']) || 0;
  const guests = Number(show['Guest List Spots']) || 0;
  const row = (key, provided, title, missing, sub = null) => ({ key, provided: !!provided, title: provided ? title : missing, sub });
  const covers = tab.covers && `Covers ${tab.covers}`;
  const rows = [
    row('tab', tab.provided, tab.budget ? `${tab.budget} band tab` : tab.covers ? `Band tab: ${tab.covers}` : 'Band tab provided', 'No band tab provided',
      [tab.budget && covers, tab.details].filter(Boolean).join('. ') || null),
    row('green', venue['Green Room'], 'Green room provided', 'No green room provided'),
    row('parking', filled(venue['Parking Notes']), 'Parking', 'No parking info provided', filled(venue['Parking Notes']) ? String(venue['Parking Notes']).trim() : null),
    row('merch', show['Merch Table Provided'], 'Merch table provided', 'No merch table provided'),
    row('guests', guests > 0, `Guest list: ${count(guests, 'spot', 'spots')}`, 'No guest list provided', guests > 0 ? 'For the whole band' : null),
  ];
  if (rooms > 0 || outOfTown(venue)) rows.push(row('hotel', rooms > 0, `${count(rooms, 'hotel room', 'hotel rooms')} covered`, 'No hotel rooms provided'));
  return past ? rows.filter(r => r.provided) : rows;
}
