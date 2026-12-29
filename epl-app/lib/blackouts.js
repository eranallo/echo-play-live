// Taking one day out of a person's blackout dates, for "I can play this show".
//
// A blackout is one record with a first and last day, so freeing a day in the
// middle of a vacation leaves two records: the days before and the days after.

import { airtableRaw, fetchTable } from './airtable';
import { blackoutCovers, ids } from './derive';
import { addDays } from './format';

const TABLE = 'BLACKOUT DATES';

const run = (first, last) => ({ Date: first, 'End Date': last === first ? null : last });

/** What is left of a blackout once `day` is free: no runs, one, or two. */
export function withoutDay(fields, day) {
  const start = fields['Date'];
  const end = fields['End Date'] || start;
  const left = [];
  if (start < day) left.push(run(start, addDays(day, -1)));
  if (day < end) left.push(run(addDays(day, 1), end));
  return left;
}

async function send(path, method, fields) {
  const { ok, status, data } = await airtableRaw(path, { method, body: fields && { fields } });
  if (ok) return data;
  const err = new Error(data?.error?.message || 'Airtable error');
  err.statusCode = status;
  throw err;
}

async function freeOne(record, day) {
  const [first, second] = withoutDay(record.fields, day);
  if (!first) return send(`${TABLE}/${record.id}`, 'DELETE');
  if (!second) return send(`${TABLE}/${record.id}`, 'PATCH', first);

  // Add the later days before shortening the original. If the second save
  // fails the person is still blocked for every day they asked for.
  const later = { Date: second.Date };
  if (second['End Date']) later['End Date'] = second['End Date'];
  for (const f of ['Member', 'Crew', 'Reason']) if (record.fields[f]) later[f] = record.fields[f];
  const added = await send(TABLE, 'POST', later);
  try {
    return await send(`${TABLE}/${record.id}`, 'PATCH', first);
  } catch (e) {
    await send(`${TABLE}/${added.id}`, 'DELETE').catch(() => {});
    throw e;
  }
}

/** Free `day` in every blackout `person` has over it. Returns how many. */
export async function freeDay(person, day) {
  const link = person.type === 'member' ? 'Member' : 'Crew';
  const all = await fetchTable(TABLE, { fields: ['Member', 'Crew', 'Date', 'End Date', 'Reason'] });
  const mine = all.filter(b => ids(b.fields[link]).includes(person.id) && blackoutCovers(b, day));
  for (const b of mine) await freeOne(b, day);
  return mine.length;
}
