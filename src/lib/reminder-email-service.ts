import 'server-only';
import { adminClient } from './server';
import { buildReminderEmail, reminderEmailFingerprint } from '../domain/reminder-email';
import type { GroupBReminderDocument, StudentReminder } from '../domain/group-b-reminders';
import { dispatchReminderEmail, emailJobRetryable, type EmailDelivery, type ReminderEmailJob } from './reminder-email-transport';

type Admin = ReturnType<typeof adminClient>;
const fields = 'id,reminder_id,content_hash,payload,status,provider_id,error_code,created_at,updated_at,last_attempt_at';
export function emailJobInput(reminder: StudentReminder, recipient: string) {
  const from = process.env.VERIFICATION_FROM ?? '';
  return { reminder_id: reminder.id, content_hash: reminderEmailFingerprint(reminder, recipient, from), payload: buildReminderEmail(reminder, recipient, from) };
}

export async function reminderEmailDeliveries(admin: Admin, userId: string, document: GroupBReminderDocument | null, recipient: string): Promise<EmailDelivery[]> {
  if (!document) return [];
  const enabled = document.reminders.filter(row => row.emailEnabled === true && !row.done);
  if (!enabled.length) return [];
  const result = await admin.from('group_b_reminder_email_jobs').select(fields).eq('user_id', userId).in('reminder_id', enabled.map(row => row.id));
  if (result.error) throw new Error('Email status could not be loaded.');
  return enabled.map(reminder => {
    const hash = emailJobInput(reminder, recipient).content_hash;
    const job = (result.data as ReminderEmailJob[]).find(row => row.reminder_id === reminder.id && row.content_hash === hash);
    return job ? { reminderId: reminder.id, status: job.status, retryable: emailJobRetryable(job) } : { reminderId: reminder.id, status: 'queued', retryable: true };
  });
}

export async function sendSavedReminderEmails(admin: Admin, userId: string, reminders: StudentReminder[], recipient: string) {
  for (const reminder of reminders) {
    const hash = emailJobInput(reminder, recipient).content_hash;
    const result = await admin.from('group_b_reminder_email_jobs').select(fields).eq('user_id', userId).eq('reminder_id', reminder.id).eq('content_hash', hash).maybeSingle();
    if (result.error || !result.data) throw new Error('Email could not be sent.');
    let claimedAt = '';
    await dispatchReminderEmail(result.data as ReminderEmailJob, {
      claim: async (job, at) => {
        const claimed = await admin.from('group_b_reminder_email_jobs').update({ status: 'sending', last_attempt_at: at, updated_at: at, error_code: null })
          .eq('id', job.id).eq('user_id', userId).eq('updated_at', job.updated_at).eq('status', job.status).select('id');
        if (claimed.error) throw new Error('Email could not be sent.');
        if (claimed.data.length === 1) claimedAt = at;
        return claimed.data.length === 1;
      },
      finish: async (jobId, outcome) => {
        const finished = await admin.from('group_b_reminder_email_jobs').update({
          status: outcome.status, provider_id: outcome.status === 'accepted' ? outcome.providerId : null,
          error_code: outcome.status === 'accepted' ? null : outcome.errorCode, updated_at: new Date().toISOString(),
        }).eq('id', jobId).eq('user_id', userId).eq('status', 'sending').eq('last_attempt_at', claimedAt);
        if (finished.error) throw new Error('Email status could not be saved.');
      },
    }, process.env.RESEND_API_KEY ?? '');
  }
}
