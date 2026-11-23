// The shared Echo Play Live calendar for Apple Calendar and others:
// /api/calendar/<token>.ics
//
// Calendar apps can't send the app's header, so the personal token is in
// the address, the same as the personal link. The events come from the
// shared Google calendar (lib/sharedCalendar.js); clearing the token in
// Airtable stops this link.

import { methodGuard } from '../../../lib/airtable';
import { findPersonByToken } from '../../../lib/identity';
import { sharedCalendarFeed, sharedFeedConfigured } from '../../../lib/sharedCalendar';

const BUSY = 'Echo Play Live is busy. Try again shortly.';

export default async function handler(req, res) {
  if (req.method !== 'GET' && req.method !== 'HEAD') return methodGuard(res, ['GET']);
  res.setHeader('Cache-Control', 'private, no-store, max-age=0');

  const token = String(req.query.token || '').replace(/\.ics$/i, '');
  let person;
  try {
    person = await findPersonByToken(token);
  } catch {
    return res.status(503).send(BUSY);
  }
  if (!person) return res.status(404).send('Not found');
  if (!sharedFeedConfigured()) return res.status(503).send("The Echo Play Live calendar isn't connected yet.");

  // If Google can't be read, answer with an error rather than an empty
  // calendar, so calendar apps keep their last copy instead of deleting it.
  let ics;
  try {
    ics = await sharedCalendarFeed();
  } catch (e) {
    console.warn('Could not read the shared Google calendar:', e.message);
    return res.status(503).send(BUSY);
  }

  res.setHeader('Content-Type', 'text/calendar; charset=utf-8');
  res.setHeader('Content-Disposition', 'inline; filename="echo-play-live.ics"');
  return res.status(200).send(ics);
}
