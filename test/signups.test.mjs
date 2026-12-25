import { test } from 'node:test';
import assert from 'node:assert/strict';
import { signup, underWay } from '../tools/signups.mjs';
import { cupStatus } from '../site/events.js';

const now = Date.UTC(2027, 0, 1), day = 864e5;
const t = { slug: 'x', name: 'X', gamemode: 2, registrationEnabled: true, registrationDateOpen: now - day, registrationDateClose: now + 9 * day, registrationCountryCodeRestriction: ['EE', 'NO'], soloTournament: true, stages: [{ startDate: now + 30 * day }, { startDate: now + 20 * day }] };

test('a tournament for a Nordic country is shown at once, one without a country list waits for an admin', () => {
  assert.deepEqual(signup(t, now), { slug: 'x', name: 'X', start: '2027-01-21', last: '2027-01-31', open: '2026-12-31T00:00:00.000Z', until: '2027-01-10T00:00:00.000Z', signup: true, nordic: true, team: null, rank: [null, null], about: '' });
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

test('one we listed stays after its sign-ups close, until it is over', () => {
  const closed = { ...t, registrationDateClose: now };
  assert.equal(signup(closed, now), null);
  assert.equal(signup(closed, now, true).last, '2027-01-31');
  assert.equal(signup(closed, now + 60 * day, true), null);
});

test('one that left the upcoming list stays only if it has started', () => {
  const s = { slug: 'x', start: '2027-01-21', last: '2027-01-31', signup: true, until: '2027-01-10' }, at = d => underWay([s], [], Date.parse(d)).length;
  assert.deepEqual([at('2027-01-15'), at('2027-01-22'), at('2027-02-05'), at('2027-03-01')], [0, 1, 1, 0]);
  assert.equal(underWay([s], ['x'], Date.parse('2027-01-22')).length, 0);
});

test('says where a tournament stands on each day', () => {
  const s = { start: '2027-01-21', last: '2027-01-31', signup: true, open: '2027-01-02', until: '2027-01-10' }, at = (d, x = s) => cupStatus(x, Date.parse(d))?.[1];
  assert.deepEqual(['2027-01-01', '2027-01-02', '2027-01-08', '2027-01-10', '2027-01-21', '2027-02-02', '2027-02-03', '2027-02-10'].map(d => at(d)),
    ['Sign-ups not open yet', 'Sign-ups open', 'Sign-ups close soon', 'Sign-ups closed', 'Ongoing', 'Ongoing', 'Ended', undefined]);
  assert.deepEqual(['2027-01-20', '2027-01-21', '2027-01-24'].map(d => at(d, { start: '2027-01-21' })), ['Upcoming', 'Ongoing', undefined]); // added by hand: only a first day
});

test('the description is plain text', () => {
  assert.equal(signup({ ...t, tags: 'CIS', cardDescription: '<p><strong>ONLY&nbsp;CIS</strong></p>' }, now).about, 'CIS. ONLY CIS');
});
