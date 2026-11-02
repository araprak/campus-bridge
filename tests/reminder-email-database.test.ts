import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { PGlite } from '@electric-sql/pglite';

const A='20000000-0000-4000-8000-000000000001';
const B='20000000-0000-4000-8000-000000000002';
const migration='20261102123007_group_b_reminder_email_jobs.sql';
const reminder=(id='reminder-1')=>({id,title:'Fictional arrival check',localDateTime:'2027-01-11T09:00',timeZone:'America/Chicago',utcISO:'2027-01-11T15:00:00.000Z',done:false,emailEnabled:true});
const document=(reminders=[reminder()])=>({schema:2,enabled:true,reminders});
const event=(hash='a'.repeat(64),id='reminder-1')=>({reminder_id:id,content_hash:hash,payload:{from:'CampusBridge <fixture@example.invalid>',to:['student@example.invalid'],subject:'Fictional reminder',text:'A fictional integration-test reminder.'}});

test('reminder storage and email requests commit atomically with ownership, limits and cleanup',async t=>{
 const db=new PGlite();
 try {
  await db.exec(`
   create role anon; create role authenticated; create role service_role bypassrls;
   create schema auth;
   create table auth.users(id uuid primary key);
   create function auth.uid() returns uuid language sql stable as $$select nullif(current_setting('request.jwt.claim.sub',true),'')::uuid$$;
   grant usage on schema auth to authenticated;
   create function public.is_login_verified() returns boolean language sql stable as $$select coalesce(current_setting('request.jwt.claim.verified',true),'')='true'$$;
  `);
  for(const file of ['20261027165803_group_tools_accounts.sql','20261028114058_group_tools_deletion_revisions.sql',migration]){
   await db.exec(await readFile(new URL('../supabase/migrations/'+file,import.meta.url),'utf8'));
  }
  await db.query('insert into auth.users values($1),($2)',[A,B]);
  async function actor(role:'postgres'|'authenticated'|'service_role'|'anon',user='',verified=true){
   await db.exec('reset role');
   await db.query("select set_config('request.jwt.claim.sub',$1,false),set_config('request.jwt.claim.verified',$2,false)",[user,String(verified)]);
   await db.exec('set role '+role);
  }
  const save=(user:string,data:unknown,revision:number,emails:unknown[]=[])=>db.query<{data:unknown;revision:number;updated_at:string|null}>('select * from public.save_group_b_reminders($1,$2,$3,$4)',[user,data,revision,emails]);
  const count=(table:string,user=A)=>db.query<{n:number}>(`select count(*)::integer as n from public.${table} where user_id=$1`,[user]).then(result=>result.rows[0].n);

  await t.test('validates enabled reminder targets and rolls back every rejected write',async()=>{
   await actor('service_role');
   assert.deepEqual((await save(A,null,0)).rows,[{data:null,revision:0,updated_at:null}]);
   assert.equal(await count('group_b_saved_tools'),0);
   await assert.rejects(save(A,{schema:2,enabled:true,reminders:{}},0),/invalid_reminder_document/);
   await assert.rejects(save(A,document(),0,[event('bad-hash')]),/invalid_reminder_email/);
   await assert.rejects(save(A,document(),0,[event('b'.repeat(64),'missing-reminder')]),/invalid_reminder_email/);
   await assert.rejects(save(A,document([{...reminder(),emailEnabled:false}]),0,[event()]),/invalid_reminder_email/);
   await assert.rejects(save(A,document([{...reminder(),done:true}]),0,[event()]),/invalid_reminder_email/);
   assert.equal(await count('group_b_saved_tools'),0);
   assert.equal(await count('group_b_reminder_email_jobs'),0);
   const result=await save(A,document(),0,[event(),event()]);
   assert.equal(result.rows[0].revision,1);
   assert.deepEqual(result.rows[0].data,document());
   assert.equal(await count('group_b_reminder_email_jobs'),1,'identical event in the same request is queued once');
   assert.equal(await count('group_b_reminder_email_rate_events'),1);
  });

  await t.test('rejects stale-device writes without queuing mail and keeps the request body immutable',async()=>{
   const newer=document([{...reminder(),title:'Updated fictional check'}]);
   await assert.rejects(save(A,newer,0,[event('b'.repeat(64))]),/group_revision_conflict/);
   assert.equal(await count('group_b_reminder_email_jobs'),1);
   assert.equal((await db.query<{revision:number}>('select revision from public.group_b_saved_tools where user_id=$1',[A])).rows[0].revision,1);
   assert.equal((await save(A,document(),1,[event()])).rows[0].revision,2,'same job may be retried without another request');
   assert.equal(await count('group_b_reminder_email_jobs'),1);
   await assert.rejects(save(A,document(),2,[{...event(),payload:{...event().payload,text:'Different body under the same key'}}]),/reminder_email_payload_immutable/);
   await assert.rejects(db.query("update public.group_b_reminder_email_jobs set payload='{}' where user_id=$1",[A]),/reminder_email_payload_immutable/);
   await db.query("update public.group_b_reminder_email_jobs set status='accepted',provider_id='fictional-provider-id',updated_at=now() where user_id=$1",[A]);
   assert.equal((await db.query<{status:string}>('select status from public.group_b_reminder_email_jobs where user_id=$1',[A])).rows[0].status,'accepted');
  });

  await t.test('exposes only an approved owner status and denies student writes and enqueue RPC calls',async()=>{
   await actor('authenticated',A);
   assert.equal(await count('group_b_reminder_email_jobs'),1);
   await assert.rejects(db.query("update public.group_b_reminder_email_jobs set status='failed'"),/permission denied/);
   await assert.rejects(db.query('delete from public.group_b_reminder_email_jobs'),/permission denied/);
   await assert.rejects(db.query('insert into public.group_b_reminder_email_jobs(user_id,reminder_id,content_hash,payload) values($1,$2,$3,$4)',[A,'other','b'.repeat(64),event().payload]),/permission denied/);
   await assert.rejects(save(A,document(),2,[event()]),/permission denied/);
   await assert.rejects(db.query('select * from public.group_b_reminder_email_rate_events'),/permission denied/);
   await actor('authenticated',B);
   assert.equal(await count('group_b_reminder_email_jobs'),0,'another account cannot inspect delivery or recipient data');
   await actor('authenticated',A,false);
   assert.equal(await count('group_b_reminder_email_jobs'),0,'expired verification denies even owner reads');
   await actor('anon');
   await assert.rejects(db.query('select * from public.group_b_reminder_email_jobs'),/permission denied/);
   await assert.rejects(save(A,document(),2,[event()]),/permission denied/);
   await actor('service_role');
  });

  await t.test('removing one reminder clears only its email history and retains rate counts',async()=>{
   const both=document([reminder(),reminder('reminder-2')]);
   await save(B,both,0,[event(),event('b'.repeat(64),'reminder-2')]);
   assert.equal(await count('group_b_reminder_email_jobs',B),2);
   assert.equal(await count('group_b_reminder_email_rate_events',B),2);
   assert.equal((await save(B,document([reminder('reminder-2')]),1)).rows[0].revision,2);
   const remaining=await db.query<{reminder_id:string;payload:unknown}>('select reminder_id,payload from public.group_b_reminder_email_jobs where user_id=$1',[B]);
   assert.deepEqual(remaining.rows,[{reminder_id:'reminder-2',payload:event().payload}]);
   assert.equal(await count('group_b_reminder_email_rate_events',B),2,'removing a reminder cannot reset email limits');
   assert.equal(await count('group_b_reminder_email_jobs',A),1,'another account is unchanged');
  });

  await t.test('limits unique email requests across copy clearing while permitting safe retries',async()=>{
   const more=Array.from({length:19},(_,i)=>event((i+1).toString(16).padStart(64,'0')));
   assert.equal((await save(A,document(),2,more)).rows[0].revision,3);
   assert.equal(await count('group_b_reminder_email_jobs'),20);
   assert.equal(await count('group_b_reminder_email_rate_events'),20);
   await assert.rejects(save(A,document(),3,[event('c'.repeat(64))]),/email_rate_limited/);
   assert.equal((await db.query<{revision:number}>('select revision from public.group_b_saved_tools where user_id=$1',[A])).rows[0].revision,3,'rate rejection leaves the document unchanged');
   assert.equal(await count('group_b_reminder_email_jobs'),20);
   assert.equal((await save(A,document(),3,[event()])).rows[0].revision,4,'existing idempotent request does not consume a rate event');
   const removed=await save(A,null,4);
   assert.deepEqual(removed.rows,[{data:null,revision:5,updated_at:null}]);
   assert.equal(await count('group_b_reminder_email_jobs'),0,'copy removal clears email payloads and delivery records');
   assert.equal(await count('group_b_reminder_email_rate_events'),20,'non-content hourly counts survive copy clearing');
   await assert.rejects(save(A,document(),5,[event('c'.repeat(64))]),/email_rate_limited/);
   const tombstone=(await db.query<{data:unknown;revision:number}>('select data,revision from public.group_b_saved_tools where user_id=$1',[A])).rows[0];
   assert.deepEqual(tombstone,{data:null,revision:5});
   await db.query("update public.group_b_reminder_email_rate_events set created_at=now()-interval '2 hours' where user_id=$1",[A]);
   assert.equal((await save(A,document(),5,[event('c'.repeat(64))])).rows[0].revision,6);
   assert.equal(await count('group_b_reminder_email_rate_events'),1,'old minimal rate counts are pruned on a later save');
   await assert.rejects(save(A,null,4),/group_revision_conflict/);
   assert.equal(await count('group_b_reminder_email_jobs'),1,'stale copy removal cannot delete a newly saved email request');
  });

  await t.test('account deletion cascades content and operational metadata without affecting another account',async()=>{
   await actor('postgres');
   await db.query('delete from auth.users where id=$1',[A]);
   for(const table of ['group_b_saved_tools','group_b_reminder_email_jobs','group_b_reminder_email_rate_events']){
    assert.equal(await count(table,A),0,table+' is removed with the account');
    assert.equal(await count(table,B),table==='group_b_reminder_email_rate_events'?2:1,table+' preserves another account');
   }
  });
 } finally {await db.close();}
});
