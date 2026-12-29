// Dates on hold, for the "On hold, not booked" list on the Calendar tab
// (Evan, 29 Dec 2026).
//
// Holds are kept apart from shows on purpose: a hold that looks like a show
// gets mistaken for a booking. They never join results.SHOWS, so they can't
// turn up on Home, a show page, a setlist or the month calendar. A member is
// sent only the holds they're listed on, and only the date and the band: no
// venue, times or lineup. Inquiries stay in Airtable.

import { fetchTable } from './airtable';
import { cached } from './cache';

const TTL_MS = 30 * 1000;

const readHolds = () => fetchTable('SHOWS', {
  fields: ['Date', 'Status', 'Band', 'Members Playing'],
  filterByFormula: "{Status} = 'Hold'",
});

/**
 * One member's holds as [{ date, band }], soonest first; band is a BANDS
 * record id or null. Crew get none. Throws if Airtable can't be read, so the
 * app can say so rather than suggest there are no holds.
 */
export async function loadHolds(person, { fresh = false } = {}) {
  if (person.type !== 'member') return [];
  // Everyone's holds are read once and shared; each person is sent only theirs.
  const records = await cached('holds', TTL_MS, readHolds, { fresh });
  return records
    .map(r => r.fields || {})
    .filter(f => f['Status'] === 'Hold' && f['Date'] && (f['Members Playing'] || []).includes(person.id))
    .map(f => ({ date: f['Date'], band: (f['Band'] || [])[0] || null }))
    .sort((a, b) => a.date.localeCompare(b.date));
}
