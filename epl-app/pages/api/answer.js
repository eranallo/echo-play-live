// "Can you play this?": POST { showId, answer: 'Yes' | 'No', reason? }.
//
// Who is answering comes from the personal link, and only someone in the
// show's lineup can answer for it. lib/answers.js explains the log.

import { methodGuard } from '../../lib/airtable';
import { requirePerson } from '../../lib/identity';
import { saveAnswer } from '../../lib/answers';

const RECORD_RE = /^rec[A-Za-z0-9]{14}$/;

export default async function handler(req, res) {
  if (req.method !== 'POST') return methodGuard(res, ['POST']);
  const person = await requirePerson(req, res);
  if (!person) return;
  if (person.type !== 'member') return res.status(403).json({ error: 'Only band members answer for shows' });

  const { showId, answer, reason } = req.body || {};
  if (typeof showId !== 'string' || !RECORD_RE.test(showId) || !['Yes', 'No'].includes(answer)) {
    return res.status(400).json({ error: "That answer couldn't be read" });
  }
  try {
    return res.status(200).json({ answer: await saveAnswer(person, showId, answer, reason) });
  } catch (e) {
    if (e.shown) return res.status(e.statusCode).json({ error: e.message });
    console.error('Saving an answer failed:', e.message);
    return res.status(503).json({ error: "That didn't save. Try again." });
  }
}
