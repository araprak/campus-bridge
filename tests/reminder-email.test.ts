import test from 'node:test';
import assert from 'node:assert/strict';
import { buildReminderEmail, GROUP_B_REMINDERS_URL, reminderEmailFingerprint, remindersRequiringEmail } from '../src/domain/reminder-email.ts';
import { readGroupBReminderDocument, readStudentReminders, type GroupBReminderDocument, type StudentReminder } from '../src/domain/group-b-reminders.ts';

const reminder: StudentReminder = { id: 'reminder-1', title: 'Lease checklist', localDateTime: '2027-01-11T09:00', timeZone: 'America/Chicago', utcISO: '2027-01-11T15:00:00.000Z', done: false, emailEnabled: true };
const document = (reminders: StudentReminder[], enabled = true): GroupBReminderDocument => ({ schema: 2, enabled, reminders });
const recipient = 'student@example.edu';
const from = 'CampusBridge <reminders@example.com>';

test('reminder emails preserve chosen multilingual content and time with a fixed account link', () => {
  const title = '임대 계약 확인 · याद दिलाना · موعد';
  const payload = buildReminderEmail({ ...reminder, title }, ' Student@Example.edu ', from);
  assert.deepEqual(payload.to, [recipient]);
  assert.equal(payload.from, from);
  assert.equal(payload.subject, `CampusBridge reminder: ${title}`);
  assert.ok(payload.text.includes(title));
  assert.ok(payload.text.includes('2027-01-11 09:00 (America/Chicago)'));
  assert.ok(payload.text.includes('2027-01-11T15:00:00.000Z'));
  assert.ok(payload.text.includes(GROUP_B_REMINDERS_URL));
  assert.match(payload.text, /sent immediately/);
  assert.match(payload.text, /not a scheduled email/);
  assert.equal('html' in payload, false);
});

test('reference emails include only the known official source and its factual check date', () => {
  const payload = buildReminderEmail({ ...reminder, sourceId: 'orientation' }, recipient, from);
  assert.ok(payload.text.includes('Official reference: https://icp.utdallas.edu/students/international-student-orientation/'));
  assert.ok(payload.text.includes('Source checked: 2026-10-27'));
  assert.match(payload.text, /does not change an official deadline/);
  assert.match(payload.text, /independent student project/);
  assert.doesNotMatch(buildReminderEmail(reminder, recipient, from).text, /Official reference:|Source checked:/);
});

test('untrusted reminder titles remain plain text and cannot create email headers', () => {
  const title = 'Lease\r\nBcc: stranger@example.com\u0000 <script>alert(1)</script>';
  const payload = buildReminderEmail({ ...reminder, title }, recipient, from);
  assert.doesNotMatch(payload.subject, /[\x00-\x1f\x7f]/);
  assert.equal(payload.subject, 'CampusBridge reminder: Lease Bcc: stranger@example.com <script>alert(1)</script>');
  assert.equal(payload.text.includes(title), true);
  assert.deepEqual(Object.keys(payload), ['from', 'to', 'subject', 'text']);
  for (const address of ['a@example.com\r\nBcc: other@example.com', 'not-an-address', '']) assert.throws(() => buildReminderEmail(reminder, address, from), /account email/);
  assert.throws(() => buildReminderEmail(reminder, recipient, 'Sender\r\nBcc: other@example.com'), /not configured/);
});

test('payload and fingerprint are deterministic across retries without a generation timestamp', () => {
  const first = buildReminderEmail(reminder, recipient, from);
  assert.deepEqual(buildReminderEmail(structuredClone(reminder), recipient, from), first);
  const hash = reminderEmailFingerprint(reminder, recipient, from);
  assert.match(hash, /^[a-f0-9]{64}$/);
  assert.equal(reminderEmailFingerprint(structuredClone(reminder), recipient.toUpperCase(), from), hash);
  assert.notEqual(reminderEmailFingerprint({ ...reminder, id: 'another-reminder' }, recipient, from), hash);
  assert.notEqual(reminderEmailFingerprint({ ...reminder, title: 'Updated checklist' }, recipient, from), hash);
  assert.notEqual(reminderEmailFingerprint(reminder, 'other@example.edu', from), hash);
  assert.notEqual(reminderEmailFingerprint(reminder, recipient, 'CampusBridge <other@example.com>'), hash);
});

test('only new enabled reminders and explicit enable transitions select immediate emails', () => {
  assert.deepEqual(remindersRequiringEmail(null, document([reminder])), [reminder]);
  assert.deepEqual(remindersRequiringEmail(document([]), document([reminder])), [reminder]);
  const legacy = { ...reminder };
  delete legacy.emailEnabled;
  assert.deepEqual(remindersRequiringEmail(document([legacy]), document([reminder])), [reminder]);
  assert.deepEqual(remindersRequiringEmail(document([{ ...reminder, emailEnabled: false }]), document([reminder])), [reminder]);
  assert.deepEqual(remindersRequiringEmail(null, document([legacy])), []);
  assert.deepEqual(remindersRequiringEmail(null, document([{ ...reminder, emailEnabled: false }])), []);
  assert.deepEqual(remindersRequiringEmail(null, document([{ ...reminder, done: true }])), []);
});

test('an enabled reminder update selects the changed content but reload and visibility never email', () => {
  const previous = document([reminder]);
  assert.deepEqual(remindersRequiringEmail(previous, structuredClone(previous)), []);
  assert.deepEqual(remindersRequiringEmail(previous, document([reminder], false)), []);
  assert.deepEqual(remindersRequiringEmail(document([reminder], false), previous), []);
  assert.deepEqual(remindersRequiringEmail(previous, document([{ ...reminder, done: true }])), []);
  assert.deepEqual(remindersRequiringEmail(document([{ ...reminder, done: true }]), previous), []);
  assert.deepEqual(remindersRequiringEmail(previous, document([{ ...reminder, emailEnabled: false }])), []);
  assert.deepEqual(remindersRequiringEmail(previous, document([])), []);
  for (const changed of [
    { ...reminder, title: 'Updated checklist' },
    { ...reminder, localDateTime: '2027-01-11T10:00', utcISO: '2027-01-11T16:00:00.000Z' },
    { ...reminder, timeZone: 'UTC', utcISO: '2027-01-11T09:00:00.000Z' },
    { ...reminder, sourceId: 'orientation' },
  ]) assert.deepEqual(remindersRequiringEmail(previous, document([changed])), [changed]);
});

test('legacy saved reminders stay email-off while boolean delivery choices survive validation', () => {
  const legacy = { ...reminder };
  delete legacy.emailEnabled;
  assert.deepEqual(readStudentReminders([legacy]), [legacy]);
  assert.equal(Object.hasOwn(readStudentReminders([legacy])![0], 'emailEnabled'), false);
  assert.deepEqual(readGroupBReminderDocument(document([legacy])), document([legacy]));
  for (const emailEnabled of [true, false]) {
    const row = { ...reminder, emailEnabled };
    assert.deepEqual(readStudentReminders([row]), [row]);
  }
  for (const emailEnabled of ['true', 'false', 0, 1, null, {}]) assert.equal(readStudentReminders([{ ...reminder, emailEnabled }]), null);
  assert.throws(() => buildReminderEmail({ ...reminder, utcISO: 'invalid' }, recipient, from), /Review the reminder/);
});
