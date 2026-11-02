-- Reminder documents and their email requests commit together. Only the verified
-- server route can enqueue mail; students can read their own delivery status.
create table public.group_b_reminder_email_jobs (
 id uuid primary key default gen_random_uuid(),
 user_id uuid not null references auth.users(id) on delete cascade,
 reminder_id text not null check(reminder_id ~ '^[a-zA-Z0-9-]{1,80}$'),
 content_hash text not null check(content_hash ~ '^[a-f0-9]{64}$'),
 payload jsonb not null check(jsonb_typeof(payload)='object' and octet_length(payload::text)<=16000),
 status text not null default 'queued' check(status in ('queued','sending','accepted','failed','unknown')),
 provider_id text,
 error_code text,
 created_at timestamptz not null default now(),
 updated_at timestamptz not null default now(),
 last_attempt_at timestamptz,
 unique(user_id,reminder_id,content_hash)
);
alter table public.group_b_reminder_email_jobs enable row level security;
revoke all on public.group_b_reminder_email_jobs from public,anon,authenticated;
grant select on public.group_b_reminder_email_jobs to authenticated;
grant all on public.group_b_reminder_email_jobs to service_role;
create policy own_reminder_email_status on public.group_b_reminder_email_jobs
 for select to authenticated
 using((select auth.uid())=user_id and (select public.is_login_verified()));

-- These counts contain no message, recipient or reminder identifier. Keeping
-- them across copy removal prevents clear/add loops from bypassing the limit.
create table public.group_b_reminder_email_rate_events (
 id uuid primary key default gen_random_uuid(),
 user_id uuid not null references auth.users(id) on delete cascade,
 created_at timestamptz not null default now()
);
create index group_b_reminder_email_hour on public.group_b_reminder_email_rate_events(user_id,created_at);
alter table public.group_b_reminder_email_rate_events enable row level security;
revoke all on public.group_b_reminder_email_rate_events from public,anon,authenticated;
grant all on public.group_b_reminder_email_rate_events to service_role;

create function public.keep_group_b_reminder_email_payload()
 returns trigger language plpgsql security invoker set search_path=''
 as $$
begin
 if new.id is distinct from old.id or new.user_id is distinct from old.user_id
    or new.reminder_id is distinct from old.reminder_id
    or new.content_hash is distinct from old.content_hash
    or new.payload is distinct from old.payload
    or new.created_at is distinct from old.created_at then
  raise exception 'reminder_email_payload_immutable';
 end if;
 return new;
end;
$$;
revoke all on function public.keep_group_b_reminder_email_payload() from public,anon,authenticated;
grant execute on function public.keep_group_b_reminder_email_payload() to service_role;
create trigger keep_group_b_reminder_email_payload
 before update on public.group_b_reminder_email_jobs
 for each row execute function public.keep_group_b_reminder_email_payload();

create function public.save_group_b_reminders(
 p_user uuid,p_data jsonb,p_expected_revision integer,p_emails jsonb default '[]'::jsonb
) returns table(data jsonb,revision integer,updated_at timestamptz)
 language plpgsql security invoker set search_path=''
 as $$
declare
 v_revision integer;
 v_now timestamptz:=now();
 v_event jsonb;
 v_inserted uuid;
 v_new_count integer;
 v_recent_count integer;
begin
 if p_user is null or p_expected_revision is null or p_expected_revision<0
    or p_expected_revision>=2147483647 then
  raise exception 'invalid_reminder_document';
 end if;
 if p_data is not null and (
    jsonb_typeof(p_data) is distinct from 'object'
    or p_data->'schema' is distinct from '2'::jsonb
    or jsonb_typeof(p_data->'enabled') is distinct from 'boolean'
    or jsonb_typeof(p_data->'reminders') is distinct from 'array'
    or octet_length(p_data::text)>60000
 ) then
  raise exception 'invalid_reminder_document';
 end if;
 if p_data is not null and jsonb_array_length(p_data->'reminders')>30 then
  raise exception 'invalid_reminder_document';
 end if;
 if jsonb_typeof(p_emails) is distinct from 'array' or octet_length(p_emails::text)>500000 then
  raise exception 'invalid_reminder_email';
 end if;
 if jsonb_array_length(p_emails)>30 or (p_data is null and jsonb_array_length(p_emails)>0) then
  raise exception 'invalid_reminder_email';
 end if;
 for v_event in select value from jsonb_array_elements(p_emails) loop
  if jsonb_typeof(v_event) is distinct from 'object'
     or coalesce(v_event->>'reminder_id','')!~'^[a-zA-Z0-9-]{1,80}$'
     or coalesce(v_event->>'content_hash','')!~'^[a-f0-9]{64}$'
     or jsonb_typeof(v_event->'payload') is distinct from 'object'
     or octet_length((v_event->'payload')::text)>16000
     or jsonb_typeof(v_event->'payload'->'from') is distinct from 'string'
     or jsonb_typeof(v_event->'payload'->'to') is distinct from 'array'
     or jsonb_typeof(v_event->'payload'->'subject') is distinct from 'string'
     or jsonb_typeof(v_event->'payload'->'text') is distinct from 'string'
     or not exists(
       select 1 from jsonb_array_elements(p_data->'reminders') r
       where r->>'id'=v_event->>'reminder_id'
         and r->'emailEnabled'='true'::jsonb and r->'done'='false'::jsonb
     ) then
   raise exception 'invalid_reminder_email';
  end if;
 end loop;

 -- Account-scoped locking also covers the first insert, where no row exists
 -- yet to SELECT FOR UPDATE. All writes still check their expected revision.
 perform pg_advisory_xact_lock(hashtextextended('campusbridge-reminders:'||p_user::text,0));
 select g.revision into v_revision from public.group_b_saved_tools g
  where g.user_id=p_user and g.kind='reminders' for update;
 if (v_revision is null and p_expected_revision<>0)
    or (v_revision is not null and v_revision<>p_expected_revision) then
  raise exception 'group_revision_conflict';
 end if;

 -- An idempotency identity may never be reused with another payload.
 if exists(
  select 1 from jsonb_array_elements(p_emails) e
  join public.group_b_reminder_email_jobs j on j.user_id=p_user
   and j.reminder_id=e->>'reminder_id' and j.content_hash=e->>'content_hash'
  where j.payload is distinct from e->'payload'
 ) or exists(
  select 1 from jsonb_array_elements(p_emails) a
  join jsonb_array_elements(p_emails) b
   on a->>'reminder_id'=b->>'reminder_id' and a->>'content_hash'=b->>'content_hash'
  where a->'payload' is distinct from b->'payload'
 ) then
  raise exception 'reminder_email_payload_immutable';
 end if;

 select count(*) into v_new_count from (
  select distinct e->>'reminder_id' as reminder_id,e->>'content_hash' as content_hash
  from jsonb_array_elements(p_emails) e
 ) n where not exists(
  select 1 from public.group_b_reminder_email_jobs j
  where j.user_id=p_user and j.reminder_id=n.reminder_id and j.content_hash=n.content_hash
 );
 select count(*) into v_recent_count from public.group_b_reminder_email_rate_events r
  where r.user_id=p_user and r.created_at>v_now-interval '1 hour';
 if v_recent_count+v_new_count>20 then raise exception 'email_rate_limited'; end if;

 if v_revision is null then
  if p_data is null then
   delete from public.group_b_reminder_email_jobs j where j.user_id=p_user;
   return query select null::jsonb,0,null::timestamptz;
   return;
  end if;
  insert into public.group_b_saved_tools(user_id,kind,data,revision,updated_at)
   values(p_user,'reminders',p_data,1,v_now);
  v_revision:=1;
 else
  update public.group_b_saved_tools g
   set data=p_data,revision=g.revision+1,updated_at=v_now
   where g.user_id=p_user and g.kind='reminders';
  v_revision:=v_revision+1;
 end if;

 if p_data is null then
  delete from public.group_b_reminder_email_jobs j where j.user_id=p_user;
 else
  -- Removing a reminder also removes every queued or historical email payload
  -- for that reminder. The non-content hourly counts remain independent.
  delete from public.group_b_reminder_email_jobs j
   where j.user_id=p_user and not exists(
    select 1 from jsonb_array_elements(p_data->'reminders') r
    where r->>'id'=j.reminder_id
   );
  for v_event in select value from jsonb_array_elements(p_emails) loop
   v_inserted:=null;
   insert into public.group_b_reminder_email_jobs(user_id,reminder_id,content_hash,payload)
    values(p_user,v_event->>'reminder_id',v_event->>'content_hash',v_event->'payload')
    on conflict(user_id,reminder_id,content_hash) do nothing returning id into v_inserted;
   if v_inserted is not null then
    insert into public.group_b_reminder_email_rate_events(user_id,created_at) values(p_user,v_now);
   end if;
  end loop;
 end if;
 delete from public.group_b_reminder_email_rate_events r
  where r.user_id=p_user and r.created_at<=v_now-interval '1 hour';
 return query select p_data,v_revision,case when p_data is null then null::timestamptz else v_now end;
end;
$$;
revoke all on function public.save_group_b_reminders(uuid,jsonb,integer,jsonb) from public,anon,authenticated;
grant execute on function public.save_group_b_reminders(uuid,jsonb,integer,jsonb) to service_role;
