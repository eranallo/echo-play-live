// Who said they can play what, and when (Evan, 31 Dec 2026).
//
// SHOW ANSWERS in Airtable is a log: every yes or no is a new row and nothing
// is overwritten, so "yes in December, no in March" stays on record. Members
// answer in the app; Evan adds a row for anyone who tells them another way.
// A person's latest row for a show is their answer now.
//
// "Alert" is what Evan needs to hear about straight away. An Airtable
// automation emails any row that has one, so the wording here is the subject
// of that email. "Blackout added" rows are alerts only: whether someone is
// blacked out comes from BLACKOUT DATES, which they can change afterwards.

import { airtableRaw, fetchTable } from './airtable';
import { cached, forget } from './cache';
import { freeDay } from './blackouts';
import { blackoutCovers, ids } from './derive';

const TABLE = 'SHOW ANSWERS';
const TTL_MS = 30 * 1000;
const MAX_REASON = 500;
const SHOW_FIELDS = ['Show Name', 'Date', 'Status', 'Members Playing'];

// Vercel's clock is UTC; a show tonight in Texas is still today.
const todayInTexas = () => new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Chicago' }).format(new Date());

const readAnswers = () => fetchTable(TABLE, {
  fields: ['Show', 'Member', 'Answer', 'Reason', 'Answered', 'Told By'],
});

const when = (r) => r.fields['Answered'] || r.createdTime || '';

/** One member's answer now for each show: { showId: { answer, reason, at, by } }. */
export function currentAnswers(records, memberId) {
  const latest = {};
  records
    .filter(r => ids(r.fields['Member']).includes(memberId) && ['Yes', 'No'].includes(r.fields['Answer']))
    .sort((a, b) => when(a).localeCompare(when(b)) || (a.createdTime || '').localeCompare(b.createdTime || ''))
    .forEach((r) => {
      for (const showId of ids(r.fields['Show'])) {
        latest[showId] = {
          answer: r.fields['Answer'],
          reason: r.fields['Reason'] || null,
          at: when(r),
          by: r.fields['Told By'] || null,
        };
      }
    });
  return latest;
}

/** Your own answers. Nobody is sent anyone else's. Crew have none. */
export async function loadAnswers(person, { fresh = false } = {}) {
  if (person.type !== 'member') return {};
  return currentAnswers(await cached('answers', TTL_MS, readAnswers, { fresh }), person.id);
}

// "Elite @ Haltom Theater — 5/15/2027" reads better with a comma in a subject.
const showTitle = (show) => (show.fields['Show Name'] || 'a show').replace(' — ', ', ');

/** The email subject when an answer needs Evan's attention, or ''. */
export function alertFor(name, answer, show, before, freed = 0) {
  const title = showTitle(show);
  if (answer === 'No') {
    if (show.fields['Status'] === 'Confirmed') return `URGENT: ${name} can't play a confirmed show: ${title}`;
    if (before?.answer === 'Yes') return `${name} said yes, but now can't play a date on hold: ${title}`;
    return `${name} can't play a date on hold: ${title}`;
  }
  // Evan may already be looking for a sub, whether they said no or were
  // blacked out that day.
  return freed || before?.answer === 'No' ? `${name} can play after all: ${title}` : '';
}

async function addRow(person, show, answer, { reason = '', alert = '' }) {
  const fields = {
    Entry: `${person.name}: ${answer}, ${showTitle(show)}`,
    Show: [show.id],
    Member: [person.id],
    Answer: answer,
    Answered: new Date().toISOString(),
    'Told By': 'App',
    'Show Status': show.fields['Status'],
  };
  if (reason) fields.Reason = reason;
  if (alert) fields.Alert = alert;
  const { ok, status, data } = await airtableRaw(TABLE, { method: 'POST', body: { fields } });
  if (!ok) {
    const err = new Error(data?.error?.message || 'Airtable error');
    err.statusCode = status;
    throw err;
  }
  forget('answers');
  return data;
}

const problem = (statusCode, message) => Object.assign(new Error(message), { statusCode, shown: true });

/**
 * Save `person`'s yes or no for a show they're listed on. A yes also opens up
 * that day if they're blacked out. Returns their answer now.
 */
export async function saveAnswer(person, showId, answer, rawReason) {
  const { ok, status, data: show } = await airtableRaw(`SHOWS/${showId}`, { method: 'GET' });
  if (!ok && status !== 404) throw new Error('Could not read the show');
  const f = show?.fields || {};
  const open = ok && ['Hold', 'Confirmed'].includes(f['Status']) && f['Date'] >= todayInTexas();
  if (!open || !ids(f['Members Playing']).includes(person.id)) {
    throw problem(409, 'That date has changed. Pull down to refresh.');
  }

  const reason = answer === 'No' ? String(rawReason || '').trim().slice(0, MAX_REASON) : '';
  const before = (await loadAnswers(person, { fresh: true }))[showId];
  // Open the day first: if the log can't be written they're asked to try
  // again, rather than being down as a yes on a day they're blacked out.
  const freed = answer === 'Yes' ? await freeDay(person, f['Date']) : 0;
  // A second tap, or the same answer again, isn't a new entry.
  if (!freed && before?.answer === answer && (!reason || reason === before.reason)) return before;

  const row = await addRow(person, show, answer, { reason, alert: alertFor(person.name, answer, show, before, freed) });
  return { answer, reason: reason || null, at: row.fields?.['Answered'] || row.createdTime, by: 'App' };
}

/**
 * After a member blacks out dates: log and alert every show it lands on that
 * is confirmed, or that they'd said yes to, unless they've already told Evan
 * they can't play it. `had` is the blackout before an
 * edit, so days that were already covered aren't reported twice.
 */
export async function reportBlackout(person, blackout, had) {
  if (person.type !== 'member') return 0;
  const today = todayInTexas();
  const [shows, answers] = await Promise.all([
    fetchTable('SHOWS', { fields: SHOW_FIELDS, filterByFormula: "OR({Status} = 'Confirmed', {Status} = 'Hold')" }),
    loadAnswers(person, { fresh: true }),
  ]);
  const hit = shows.filter(s => {
    const day = s.fields['Date'];
    return day >= today && ids(s.fields['Members Playing']).includes(person.id)
      && blackoutCovers({ fields: blackout }, day) && !(had && blackoutCovers({ fields: had }, day))
      && answers[s.id]?.answer !== 'No' && (s.fields['Status'] === 'Confirmed' || answers[s.id]?.answer === 'Yes');
  });
  for (const show of hit) {
    const what = show.fields['Status'] === 'Confirmed'
      ? `URGENT: ${person.name} blacked out a confirmed show`
      : `${person.name} blacked out a date they said yes to`;
    await addRow(person, show, 'Blackout added', { reason: blackout['Reason'] || '', alert: `${what}: ${showTitle(show)}` });
  }
  return hit.length;
}
