import { test } from 'node:test';
import assert from 'node:assert/strict';
import { signup } from '../tools/signups.mjs';

const now = Date.UTC(2027, 0, 1), day = 864e5;
const t = { slug: 'x', name: 'X', gamemode: 2, registrationEnabled: true, registrationDateOpen: now - day, registrationDateClose: now + 9 * day, registrationCountryCodeRestriction: ['EE', 'NO'], soloTournament: true, stages: [{ startDate: now + 30 * day }, { startDate: now + 20 * day }] };

test('a tournament for a Nordic country is shown at once, one without a country list waits for an admin', () => {
  assert.deepEqual(signup(t, now), { slug: 'x', name: 'X', start: '2027-01-21', open: '2026-12-31T00:00:00.000Z', until: '2027-01-10T00:00:00.000Z', signup: true, nordic: true, team: null, rank: [null, null], about: '' });
  assert.equal(signup({ ...t, registrationCountryCodeRestriction: [] }, now).nordic, false);
});

test('leaves out other countries, other modes and closed sign-ups, and keeps ones that open later', () => {
  for (const no of [{ registrationCountryCodeRestriction: ['CA'] }, { gamemode: 3 }, { registrationDateClose: now }, { registrationDateClose: null }, { stages: [] }]) assert.equal(signup({ ...t, ...no }, now), null);
  assert.ok(signup({ ...t, registrationDateOpen: now + day }, now));
});

test('sign-ups outside wyBin always wait for an admin, and stay until the first day', () => {
  const s = signup({ ...t, registrationEnabled: false, registrationDateClose: now - day }, now);
  assert.deepEqual([s.signup, s.nordic, s.open, s.until.slice(0, 10)], [false, false, null, '2027-01-21']);
});

test('the description is plain text', () => {
  assert.equal(signup({ ...t, tags: 'CIS', cardDescription: '<p><strong>ONLY&nbsp;CIS</strong></p>' }, now).about, 'CIS. ONLY CIS');
});
