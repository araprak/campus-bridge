import 'server-only';
import { adminClient, reply } from './server';
import { readGroupBReminderDocument, type GroupBReminderDocument } from '../domain/group-b-reminders';
import { remindersRequiringEmail } from '../domain/reminder-email';
import { emailJobInput, reminderEmailDeliveries, sendSavedReminderEmails } from './reminder-email-service';

export async function reminderResponseEmails(userId: string, document: GroupBReminderDocument | null, email: string) {
  try { return { emailDeliveries: await reminderEmailDeliveries(adminClient(), userId, document, email) }; }
  catch { return { emailDeliveries: [], emailError: 'Your reminders are saved, but email status could not be checked. Reload before retrying email.' }; }
}

/** The account and destination are taken only from the authenticated server identity. */
export async function saveReminderAccountCopy(user: { id: string; email?: string; email_confirmed_at?: string }, previous: GroupBReminderDocument | null, next: GroupBReminderDocument | null, revision: number, retryReminderId?: string) {
  const recipient = user.email ?? '';
  const emails = retryReminderId
    ? next?.reminders.filter(reminder => reminder.id === retryReminderId && reminder.emailEnabled === true && !reminder.done) ?? []
    : next ? remindersRequiringEmail(previous, next) : [];
  if (retryReminderId && emails.length !== 1) return reply({ error: 'Enable a saved, pending reminder before retrying its email.' }, 400);
  if (emails.length && (!recipient || !user.email_confirmed_at)) return reply({ error: 'Confirm your account email before enabling email reminders.' }, 403);
  const admin = adminClient();
  const result = await admin.rpc('save_group_b_reminders', {
    p_user: user.id, p_data: next, p_expected_revision: revision,
    p_emails: emails.map(reminder => emailJobInput(reminder, recipient)),
  }).single();
  if (result.error) {
    if (result.error.message.includes('group_revision_conflict')) return reply({ error: 'This data changed on another device. Reload the saved copy before saving again; your draft has been kept.' }, 409);
    if (result.error.message.includes('email_rate_limited')) return reply({ error: 'You have enabled too many email reminders recently. Your latest change was not saved. Wait an hour before trying again.' }, 429);
    return reply({ error: 'Your reminders could not be saved. Your changes are still on this page. Please try again.' }, 503);
  }
  let emailError = '';
  try { await sendSavedReminderEmails(admin, user.id, emails, recipient); }
  catch { emailError = 'Your reminder is saved, but its email could not be confirmed. Check its email status before retrying.'; }
  const stored = result.data as { data: unknown; revision: number; updated_at: string | null };
  return reply({ data: stored.data, revision: stored.revision, updatedAt: stored.updated_at, ...await reminderResponseEmails(user.id, readGroupBReminderDocument(stored.data), recipient), ...(emailError ? { emailError } : {}) });
}
