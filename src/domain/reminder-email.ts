import { createHash } from 'node:crypto';
import { SPRING_2027_SOURCES } from '../data/spring-2027.ts';
import { readStudentReminders, type GroupBReminderDocument, type StudentReminder } from './group-b-reminders.ts';

export const GROUP_B_REMINDERS_URL = 'https://grp-b.campusbridgeguide.com/group-tools#group-b-reminders';

export type ReminderEmailPayload = {
  from: string;
  to: [string];
  subject: string;
  text: string;
};

/** The address comes from the authenticated account, never the submitted reminder. */
function accountAddress(value: string) {
  const email = value.trim().toLowerCase();
  if (email.length > 254 || !/^[^\s@<>\x00-\x1f\x7f]+@[^\s@<>\x00-\x1f\x7f]+\.[^\s@<>\x00-\x1f\x7f]+$/.test(email)) {
    throw new Error('A confirmed account email is required.');
  }
  return email;
}

/** Build a byte-stable message so an ambiguous provider response can be retried safely. */
export function buildReminderEmail(reminder: StudentReminder, recipient: string, from: string): ReminderEmailPayload {
  const checked = readStudentReminders([reminder])?.[0];
  if (!checked) throw new Error('Review the reminder before emailing it.');
  if (!from.trim() || /[\x00-\x1f\x7f]/.test(from)) throw new Error('Reminder email is not configured.');
  const titleForSubject = checked.title.replace(/[\x00-\x1f\x7f]/g, ' ').replace(/\s+/g, ' ').trim();
  const source = SPRING_2027_SOURCES.find(item => item.id === checked.sourceId);
  const lines = [
    'Your CampusBridge reminder is saved to your account.',
    '',
    checked.title,
    `Your chosen date and time: ${checked.localDateTime.replace('T', ' ')} (${checked.timeZone})`,
    `UTC time: ${checked.utcISO}`,
    '',
    ...(source ? [`Official reference: ${source.url}`, `Source checked: ${source.checkedOn}`, ''] : []),
    `View or change this reminder: ${GROUP_B_REMINDERS_URL}`,
    '',
    'This email is sent immediately when you enable or update the reminder. It is not a scheduled email for the chosen due date.',
    'Your reminder time does not change an official deadline. Check the linked source and your university instructions before acting.',
    'CampusBridge is an independent student project, not an official university service.',
  ];
  return { from: from.trim(), to: [accountAddress(recipient)], subject: `CampusBridge reminder: ${titleForSubject}`, text: lines.join('\n') };
}

/** Separate identical reminders retain distinct identities; retries retain the same key. */
export function reminderEmailFingerprint(reminder: StudentReminder, recipient: string, from: string) {
  return createHash('sha256').update(JSON.stringify([reminder.id, buildReminderEmail(reminder, recipient, from)])).digest('hex');
}

function contentKey(reminder: StudentReminder) {
  return JSON.stringify([reminder.title.trim(), reminder.localDateTime, reminder.timeZone, reminder.utcISO, reminder.sourceId ?? null]);
}

/** Reloading, changing list visibility and marking completion never initiate delivery. */
export function remindersRequiringEmail(previous: GroupBReminderDocument | null, next: GroupBReminderDocument): StudentReminder[] {
  const before = new Map(previous?.reminders.map(reminder => [reminder.id, reminder]) ?? []);
  return next.reminders.filter(reminder => {
    if (reminder.emailEnabled !== true || reminder.done) return false;
    const old = before.get(reminder.id);
    return !old || old.emailEnabled !== true || contentKey(old) !== contentKey(reminder);
  });
}
