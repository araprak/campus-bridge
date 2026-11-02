import type { ReminderEmailPayload } from '../domain/reminder-email.ts';

export type EmailJobStatus = 'queued' | 'sending' | 'accepted' | 'failed' | 'unknown';
export type ReminderEmailJob = {
  id: string; reminder_id: string; content_hash: string; payload: ReminderEmailPayload;
  status: EmailJobStatus; provider_id: string | null; error_code: string | null;
  created_at: string; updated_at: string; last_attempt_at: string | null;
};
export type EmailDelivery = { reminderId: string; status: EmailJobStatus; retryable: boolean };
type Outcome = { status: 'accepted'; providerId: string } | { status: 'failed' | 'unknown'; errorCode: string };
export type EmailJobRepository = {
  claim: (job: ReminderEmailJob, at: string) => Promise<boolean>;
  finish: (jobId: string, outcome: Outcome) => Promise<void>;
};

// A network timeout may hide a successful send. Never retry such a job beyond
// the provider's 24-hour idempotency window. Leave one hour of clock margin.
export function emailJobRetryable(job: Pick<ReminderEmailJob, 'status' | 'created_at' | 'last_attempt_at'>, now = Date.now()) {
  if (job.status === 'accepted') return false;
  if (job.status === 'sending' && job.last_attempt_at && now - Date.parse(job.last_attempt_at) < 30_000) return false;
  if ((job.status === 'unknown' || job.status === 'sending') && now - Date.parse(job.created_at) >= 23 * 3_600_000) return false;
  return true;
}

/** Provider retries always reuse the saved payload and job ID. No message content is logged. */
export async function dispatchReminderEmail(job: ReminderEmailJob, repository: EmailJobRepository, apiKey: string, send: typeof fetch = fetch, now = Date.now()) {
  if (!emailJobRetryable(job, now)) return;
  if (!apiKey) throw new Error('Reminder email is not configured.');
  if (!await repository.claim(job, new Date(now).toISOString())) return;
  let outcome: Outcome;
  try {
    const response = await send('https://api.resend.com/emails', {
      method: 'POST',
      headers: { Authorization: `Bearer ${apiKey}`, 'Content-Type': 'application/json', 'Idempotency-Key': `group-b-reminder/${job.id}` },
      body: JSON.stringify(job.payload), signal: AbortSignal.timeout(8_000),
    });
    if (response.ok) {
      const body: unknown = await response.json();
      outcome = body && typeof body === 'object' && 'id' in body && typeof body.id === 'string' && /^[a-zA-Z0-9-]{1,100}$/.test(body.id)
        ? { status: 'accepted', providerId: body.id }
        : { status: 'unknown', errorCode: 'provider_response' };
    } else if (response.status >= 500 || response.status === 409) {
      outcome = { status: 'unknown', errorCode: response.status === 409 ? 'provider_conflict' : 'provider_unavailable' };
    } else {
      outcome = { status: job.status === 'unknown' || job.status === 'sending' ? 'unknown' : 'failed', errorCode: response.status === 429 ? 'provider_limit' : [401, 403].includes(response.status) ? 'provider_configuration' : 'provider_rejected' };
    }
  } catch {
    outcome = { status: 'unknown', errorCode: 'provider_connection' };
  }
  await repository.finish(job.id, outcome);
}
