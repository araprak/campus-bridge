import test from 'node:test';
import assert from 'node:assert/strict';
import { dispatchReminderEmail, emailJobRetryable, type ReminderEmailJob } from '../src/lib/reminder-email-transport.ts';

const now=Date.parse('2026-11-01T19:00:00Z');
const sample=():ReminderEmailJob=>({id:'job-1',reminder_id:'reminder-1',content_hash:'a'.repeat(64),payload:{from:'CampusBridge <verify@example.org>',to:['student@example.org'],subject:'CampusBridge reminder: Test',text:'A fictional test reminder.'},status:'queued',provider_id:null,error_code:null,created_at:new Date(now-60_000).toISOString(),updated_at:new Date(now-60_000).toISOString(),last_attempt_at:null});

test('an accepted email is not sent again on retry or reload',async()=>{
 let calls=0;const job=sample();job.status='accepted';
 await dispatchReminderEmail(job,{claim:async()=>{throw new Error('must not claim');},finish:async()=>{throw new Error('must not finish');}},'test',async()=>{calls++;return new Response();},now);
 assert.equal(calls,0);
});

test('concurrent request that loses the database claim never calls the provider',async()=>{
 let calls=0;await dispatchReminderEmail(sample(),{claim:async()=>false,finish:async()=>{throw new Error('must not finish');}},'test',async()=>{calls++;return new Response();},now);assert.equal(calls,0);
});

test('provider acceptance is recorded and identical retries reuse the saved message and key',async()=>{
 const bodies:string[]=[],keys:string[]=[],outcomes:unknown[]=[];
 const send:typeof fetch=async(url,options)=>{assert.equal(url,'https://api.resend.com/emails');bodies.push(String(options?.body));keys.push(new Headers(options?.headers).get('Idempotency-Key')!);return Response.json({id:'provider-id-1'});};
 const repo={claim:async()=>true,finish:async(_id:string,result:unknown)=>{outcomes.push(result);}};
 await dispatchReminderEmail(sample(),repo,'test',send,now);
 await dispatchReminderEmail({...sample(),status:'unknown'},repo,'test',send,now);
 assert.deepEqual(outcomes,[{status:'accepted',providerId:'provider-id-1'},{status:'accepted',providerId:'provider-id-1'}]);assert.equal(bodies[0],bodies[1]);assert.equal(keys[0],keys[1]);assert.equal(keys[0],'group-b-reminder/job-1');
});

test('network ambiguity remains explicit and a later rejection does not forget that ambiguity',async()=>{
 const outcomes:unknown[]=[];const repo={claim:async()=>true,finish:async(_id:string,result:unknown)=>{outcomes.push(result);}};
 await dispatchReminderEmail(sample(),repo,'test',async()=>{throw new Error('offline');},now);
 await dispatchReminderEmail({...sample(),status:'unknown'},repo,'test',async()=>new Response('',{status:429}),now);
 assert.deepEqual(outcomes,[{status:'unknown',errorCode:'provider_connection'},{status:'unknown',errorCode:'provider_limit'}]);
});

test('provider errors preserve saved reminders and expose no provider response content',async()=>{
 const outcomes:unknown[]=[];await dispatchReminderEmail(sample(),{claim:async()=>true,finish:async(_id,result)=>{outcomes.push(result);}},'test',async()=>new Response('private provider error details',{status:403}),now);
 assert.deepEqual(outcomes,[{status:'failed',errorCode:'provider_configuration'}]);
});

test('stale sending jobs can retry inside the idempotency window but ambiguity never resets that window',()=>{
 const job={...sample(),status:'sending' as const,last_attempt_at:new Date(now-20_000).toISOString()};assert.equal(emailJobRetryable(job,now),false);
 assert.equal(emailJobRetryable({...job,last_attempt_at:new Date(now-31_000).toISOString()},now),true);
 assert.equal(emailJobRetryable({...job,status:'unknown',created_at:new Date(now-24*3_600_000).toISOString(),last_attempt_at:new Date(now-60_000).toISOString()},now),false);
 assert.equal(emailJobRetryable({...job,status:'queued',created_at:new Date(now-24*3_600_000).toISOString()},now),true);
});
