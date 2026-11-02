'use client';
import { useCallback, useEffect, useRef, useState, type SetStateAction } from 'react';

type Kind = 'arrival' | 'budget' | 'reminders';
export type GroupEmailDelivery = {reminderId:string;status:'queued'|'sending'|'accepted'|'failed'|'unknown';retryable:boolean};
type CloudResponse = {data:unknown;revision:number;emailDeliveries?:unknown;emailError?:unknown};
function readEmailDeliveries(value:unknown):GroupEmailDelivery[]{
  if(!Array.isArray(value))return [];
  return value.filter((row):row is GroupEmailDelivery=>!!row&&typeof row==='object'&&typeof row.reminderId==='string'
    &&['queued','sending','accepted','failed','unknown'].includes(row.status)&&typeof row.retryable==='boolean');
}
export function useGroupCloudData<T>({kind,parse,initialData}:{kind:Kind;parse:(value:unknown)=>T|null;initialData:()=>T}) {
  const [data,setValue]=useState<T>(initialData);
  const [loading,setLoading]=useState(true),[busy,setBusy]=useState(false);
  const [error,setError]=useState(''),[notice,setNotice]=useState('');
  const [revision,setRevision]=useState(0),[hasSaved,setHasSaved]=useState(false);
  const [hasUnsaved,setHasUnsaved]=useState(false),[needsReload,setNeedsReload]=useState(false);
  const [emailDeliveries,setEmailDeliveries]=useState<GroupEmailDelivery[]>([]),[emailError,setEmailError]=useState('');
  const parser=useRef(parse),initializer=useRef(initialData),draft=useRef(data);
  parser.current=parse;initializer.current=initialData;
  const active=useRef(true),generation=useRef(0),ready=useRef(false),working=useRef(false),currentRevision=useRef(0),unsaved=useRef(false);
  const setData=useCallback((update:SetStateAction<T>)=>{
    const value=typeof update==='function'?(update as (previous:T)=>T)(draft.current):update;
    draft.current=value;unsaved.current=true;setValue(value);setHasUnsaved(true);
  },[]);
  const acceptEmail=useCallback((body:{emailDeliveries?:unknown;emailError?:unknown})=>{
    setEmailDeliveries(readEmailDeliveries(body.emailDeliveries));
    setEmailError(typeof body.emailError==='string'?body.emailError:'');
  },[]);
  const accept=useCallback((body:CloudResponse)=>{
    if(!Number.isSafeInteger(body.revision)||body.revision<0)throw new Error('Invalid saved revision.');
    const value=body.data===null?initializer.current():parser.current(body.data);
    if(value===null)throw new Error('Your saved data uses an unsupported format.');
    setValue(value);draft.current=value;currentRevision.current=body.revision;setRevision(body.revision);setHasSaved(body.data!==null);
    unsaved.current=false;setHasUnsaved(false);setNeedsReload(false);ready.current=true;acceptEmail(body);
  },[acceptEmail]);
  const reload=useCallback(async()=>{
    if(working.current)return;
    const attempt=++generation.current;ready.current=false;setLoading(true);setError('');setNotice('');
    try{
      const response=await fetch(`/api/group-data/${kind}`,{cache:'no-store'});const body=await response.json();
      if(!response.ok)throw new Error(body.error||'Your saved data could not be loaded.');
      if(active.current&&attempt===generation.current)accept(body);
    }catch(problem){if(active.current&&attempt===generation.current){setNeedsReload(true);setError(problem instanceof Error?problem.message:'Your saved data could not be loaded.');}}
    finally{if(active.current&&attempt===generation.current)setLoading(false);}
  },[accept,kind]);
  useEffect(()=>{active.current=true;void reload();return()=>{active.current=false;generation.current++;};},[reload]);
  async function write(method:'PUT'|'DELETE',next?:T){
    if(!ready.current||working.current||loading)return false;
    working.current=true;setBusy(true);setError('');setNotice('');
    const attempt=generation.current,submitted=next===undefined?draft.current:next,expectedRevision=currentRevision.current;
    if(method==='PUT')setData(submitted);
    const draftAtStart=JSON.stringify(draft.current);
    try{
      const response=await fetch(`/api/group-data/${kind}`,{method,headers:{'Content-Type':'application/json'},body:JSON.stringify(method==='PUT'?{data:submitted,expectedRevision,consent:true}:{expectedRevision})});
      const body=await response.json();if(!response.ok){if(response.status===409){ready.current=false;setNeedsReload(true);}throw new Error(body.error||'Your saved data was not changed.');}
      if(!active.current||attempt!==generation.current)return false;
      const newerDraft=method==='PUT'&&JSON.stringify(draft.current)!==draftAtStart?draft.current:null;accept(body);if(newerDraft!==null){setData(newerDraft);draft.current=newerDraft;}setNotice(method==='PUT'?(newerDraft!==null?'Saved that copy. Your newer edits are still unsaved.':'Saved to your account.'):'Removed from your account.');return true;
    }catch(problem){if(active.current&&attempt===generation.current)setError(problem instanceof Error?problem.message:'Your saved data was not changed.');return false;}
    finally{working.current=false;if(active.current&&attempt===generation.current)setBusy(false);}
  }
  async function retryEmail(reminderId:string){
    if(kind!=='reminders'||!ready.current||working.current||loading||unsaved.current)return false;
    working.current=true;setBusy(true);setEmailError('');const attempt=generation.current;
    try{
      const response=await fetch('/api/group-data/reminders/email',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({reminderId})});
      const body=await response.json();
      if(!active.current||attempt!==generation.current)return false;
      if(!response.ok){acceptEmail(body);if(response.status===409){ready.current=false;setNeedsReload(true);}throw new Error(body.error||'The email could not be sent. Your saved reminder is unchanged.');}
      if('data'in body&&Number.isSafeInteger(body.revision))accept(body);else acceptEmail(body);
      return true;
    }catch(problem){if(active.current&&attempt===generation.current)setEmailError(problem instanceof Error?problem.message:'The email could not be sent. Your saved reminder is unchanged.');return false;}
    finally{working.current=false;if(active.current&&attempt===generation.current)setBusy(false);}
  }
  return {data,setData,loading,busy,error,notice,revision,hasSaved,hasUnsaved,needsReload,emailDeliveries,emailError,retryEmail,save:(next?:T)=>write('PUT',next),remove:()=>write('DELETE'),reload};
}
