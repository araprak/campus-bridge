import { accountsEnabled, assertOrigin, identity, reply } from '@/lib/server';
import { groupDataTable } from '@/domain/group-data-access';
import { readGroupBReminderDocument } from '@/domain/group-b-reminders';
import { saveReminderAccountCopy } from '@/lib/group-b-reminder-api';

export const runtime = 'nodejs';
export const maxDuration = 60;
export async function POST(request: Request) {
  if (!groupDataTable(request.headers.get('host'), 'reminders', process.env.NODE_ENV === 'development')) return reply({ error: 'Page not found.' }, 404);
  try { assertOrigin(request); } catch { return reply({ error: 'Please reopen CampusBridge and try again.' }, 403); }
  if (!accountsEnabled()) return reply({ error: 'Account access is temporarily unavailable.' }, 503);
  try {
    const { client, user, loginVerified } = await identity();
    if (!user) return reply({ error: 'Log in to email your saved reminder.' }, 401);
    if (!loginVerified) return reply({ error: 'Your session expired. Please log in again.' }, 403);
    const raw = await request.text();
    if (new TextEncoder().encode(raw).length > 500) return reply({ error: 'Choose a saved reminder.' }, 400);
    const body = JSON.parse(raw);
    if (!body || typeof body !== 'object' || Array.isArray(body) || Object.keys(body).some(key => key !== 'reminderId') || typeof body.reminderId !== 'string' || !/^[a-zA-Z0-9-]{1,80}$/.test(body.reminderId)) return reply({ error: 'Choose a saved reminder.' }, 400);
    const saved = await client.from('group_b_saved_tools').select('data,revision').eq('user_id', user.id).eq('kind', 'reminders').maybeSingle();
    if (saved.error) return reply({ error: 'Your saved reminder could not be loaded.' }, 503);
    const document = readGroupBReminderDocument(saved.data?.data);
    if (!document || !saved.data) return reply({ error: 'Save and enable this reminder before retrying email.' }, 400);
    return await saveReminderAccountCopy(user, document, document, saved.data.revision, body.reminderId);
  } catch { return reply({ error: 'Email could not be confirmed. Your saved reminders have been kept.' }, 503); }
}
