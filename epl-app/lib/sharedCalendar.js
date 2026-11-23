// The shared Echo Play Live Google calendar, behind the app's calendar
// buttons.
//
// The calendar is kept in step with Airtable by a separate nightly sync
// (not part of this app). Members are invited to it by email, so the
// Google button simply opens it. Apple Calendar can't sign in to Google, so
// it subscribes to /api/calendar/<token>.ics instead: the server reads the
// calendar's private iCal address (SHARED_CALENDAR_ICS_URL) and passes the
// events along. That private address never reaches a phone; each person's
// link is their own token, so it stops working when the token is cleared.

import { cached } from './cache';

export const SHARED_CALENDAR_ID = 'c_c5ae9f857e30f4e3bb55c9aad2e9d19d99119d58f8ea155d97812c7a6612d59c@group.calendar.google.com';

// The same link Google's "Get shareable link" gives: the calendar ID in
// base64 without padding. It opens (or offers to add) the calendar for
// anyone it's shared with.
export const googleCalendarLink = (id = SHARED_CALENDAR_ID) =>
  `https://calendar.google.com/calendar/u/0?cid=${btoa(id).replace(/=+$/, '')}`;

export const sharedFeedConfigured = () => !!process.env.SHARED_CALENDAR_ICS_URL;

const TTL_MS = 5 * 60 * 1000;
const TIMEOUT_MS = 10 * 1000;

/** The shared calendar as iCalendar text, cleaned up for phones. Throws if Google can't be read. */
export function sharedCalendarFeed() {
  return cached('shared-calendar', TTL_MS, async () => {
    const res = await fetch(process.env.SHARED_CALENDAR_ICS_URL, { signal: AbortSignal.timeout(TIMEOUT_MS) });
    if (!res.ok) throw new Error(`Google answered ${res.status}`);
    const text = (await res.text()).replace(/^﻿/, '').trim();
    // Anything else (a sign-in page, an error page) must not reach calendar
    // apps, which would treat it as "no events" and delete them all.
    if (!text.startsWith('BEGIN:VCALENDAR') || !text.includes('END:VCALENDAR')) throw new Error('Google did not send a calendar');
    return cleanCalendar(text);
  });
}

// Lines over 75 bytes continue on the next line after a space (RFC 5545 §3.1).
function fold(line) {
  const parts = [];
  let cur = '';
  let bytes = 0;
  for (const ch of line) {
    const b = Buffer.byteLength(ch);
    if (bytes + b > (parts.length ? 74 : 75)) { parts.push(cur); cur = ''; bytes = 0; }
    cur += ch;
    bytes += b;
  }
  parts.push(cur);
  return parts.join('\r\n ');
}

const ENTITIES = { nbsp: ' ', lt: '<', gt: '>', quot: '"', '#39': "'", '#x27': "'", apos: "'", amp: '&' };

// The sync writes event notes with HTML (<b>Band:</b> …). Google keeps it
// in the iCal copy, and Apple Calendar would show the tags as text, so the
// notes are turned back into plain text. Newlines in iCal text are "\n".
function plainNotes(value) {
  return value
    .replace(/<br\s*\/?>/gi, '\\n')
    .replace(/<\/(p|div|li)>/gi, '\\n')
    .replace(/<[^>]*>/g, '')
    .replace(/&(nbsp|lt|gt|quot|#39|#x27|apos|amp);/gi, (_, e) => ENTITIES[e.toLowerCase()]);
}

const DESCRIPTION = /^(DESCRIPTION(?:;(?:"[^"]*"|[^":])*)?):(.*)$/i;

/** Plain-text notes, refresh hints for Apple, and standard line lengths. */
export function cleanCalendar(ics) {
  const lines = ics.replace(/\r?\n[ \t]/g, '').split(/\r?\n/).filter(l => l.length);
  const out = [];
  const has = (name) => lines.some(l => l.toUpperCase().startsWith(name));
  for (const line of lines) {
    const m = line.match(DESCRIPTION);
    out.push(m ? `${m[1]}:${plainNotes(m[2])}` : line);
    // Ask calendar apps to check back hourly; the sync runs overnight.
    if (line === 'BEGIN:VCALENDAR') {
      if (!has('REFRESH-INTERVAL')) out.push('REFRESH-INTERVAL;VALUE=DURATION:PT1H');
      if (!has('X-PUBLISHED-TTL')) out.push('X-PUBLISHED-TTL:PT1H');
    }
  }
  return out.map(fold).join('\r\n') + '\r\n';
}
