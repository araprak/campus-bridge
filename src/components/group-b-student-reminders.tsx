'use client';
import { useCallback,useEffect,useId,useState } from 'react';
import { tasks,type StudentState } from '@/lib/model';
import { SPRING_2027_DEADLINES,SPRING_2027_SOURCES } from '@/data/spring-2027';
import { formatReminderTime,readGroupBReminderDocument,readStudentReminders,reminderCalendar,reminderStatus,resolveReminderDeadline,type GroupBReminderDocument,type StudentReminder } from '@/domain/group-b-reminders';
import { useGroupCloudData,type GroupEmailDelivery } from './use-group-cloud-data';
import { GroupBCloudControls } from './group-b-cloud-controls';
import { useWebsiteLanguage } from './group-b-language';
import { ReminderDateTime } from './reminder-date-time';
import { ReminderEditor } from './reminder-editor';
import styles from './group-b-tools.module.css';
const initial=():GroupBReminderDocument=>({schema:2,enabled:false,reminders:[]});
function downloadCalendar(content:string){const url=URL.createObjectURL(new Blob([content],{type:'text/calendar;charset=utf-8'}));const link=document.createElement('a');link.href=url;link.download='campusbridge-reminder.ics';document.body.appendChild(link);link.click();link.remove();setTimeout(()=>URL.revokeObjectURL(url),1000);}
function deliveryMessage(delivery:GroupEmailDelivery|undefined,unsaved:boolean){
 if(unsaved)return 'Changes are not saved yet. Email has not been confirmed for these changes.';
 if(!delivery)return 'Saved · email status is not available. Reload your saved reminders to check it.';
 if(delivery.status==='accepted')return 'Saved · email sent to the email service. Check your inbox and spam folder.';
 if(delivery.status==='queued')return 'Saved · email is waiting to be sent.';
 if(delivery.status==='sending')return 'Saved · email is being sent.';
 if(delivery.status==='failed')return 'Saved · email could not be sent.';
 return 'Saved · the email service has not confirmed this attempt. Check your inbox before retrying.';
}
export function GroupBStudentReminders({accountId,state}:{accountId:string;state:StudentState}){
 const id=useId(),saved=useGroupCloudData({kind:'reminders',parse:readGroupBReminderDocument,initialData:initial});
 const language=useWebsiteLanguage();
 const [title,setTitle]=useState(''),[localDateTime,setLocalDateTime]=useState(''),[timeZone,setTimeZone]=useState('America/Chicago'),[error,setError]=useState(''),[notice,setNotice]=useState(''),[now,setNow]=useState<number|null>(null),[dates,setDates]=useState<Record<string,string>>({}),[alerts,setAlerts]=useState<Record<string,boolean>>({});
 const [pendingEditors,setPendingEditors]=useState<string[]>([]);
 const reportEditing=useCallback((reminderId:string,editing:boolean)=>setPendingEditors(current=>editing?(current.includes(reminderId)?current:[...current,reminderId]):current.includes(reminderId)?current.filter(value=>value!==reminderId):current),[]);
 const hasPendingEdits=pendingEditors.length>0;
 const blocked=saved.loading||saved.busy||saved.needsReload||saved.hasUnsaved;
 useEffect(()=>{
  let timer:ReturnType<typeof setTimeout>;
  const update=()=>{clearTimeout(timer);const time=Date.now();setNow(time);timer=setTimeout(update,60_000-time%60_000);};
  update();window.addEventListener('focus',update);document.addEventListener('visibilitychange',update);
  return()=>{clearTimeout(timer);window.removeEventListener('focus',update);document.removeEventListener('visibilitychange',update);};
 },[]);
 async function persist(next:GroupBReminderDocument){setError('');setNotice('');return saved.save(next);}
 async function add(input:{title:string;localDateTime:string;timeZone:string;sourceId?:string;templateId?:string}){
  if(blocked||hasPendingEdits)return false;
  if(saved.data.reminders.length>=30){setError('Keep at most 30 reminders. Remove one before adding another.');return false;}
  if(input.templateId&&saved.data.reminders.some(row=>row.templateId===input.templateId)){setError('This template is already in your list. Edit the existing reminder instead.');return false;}
  if(!input.title.trim()||input.title.trim().length>120){setError('Enter a title of up to 120 characters.');return false;}
  const deadline=resolveReminderDeadline(input.localDateTime,input.timeZone);if(!deadline.ok){setError(deadline.message);return false;}
  await persist({...saved.data,enabled:true,reminders:[...saved.data.reminders,{...input,id:crypto.randomUUID(),title:input.title.trim(),utcISO:deadline.iso,done:false,emailEnabled:true}]});return true;
 }
 function edit(reminder:StudentReminder,patch:Partial<StudentReminder>){if(blocked||hasPendingEdits)return;const next={...reminder,...patch};const deadline=resolveReminderDeadline(next.localDateTime,next.timeZone);if(!deadline.ok){setError(deadline.message);return;}void persist({...saved.data,reminders:saved.data.reminders.map(row=>row.id===next.id?{...next,utcISO:deadline.iso}:row)});}
 function exportOne(reminder:StudentReminder){try{downloadCalendar(reminderCalendar(reminder,new Date(),alerts[reminder.id]?{alarmMinutes:15}:{}));setNotice('Calendar file prepared. Import it into your calendar and check its notification settings. CampusBridge does not deliver calendar alerts.');}catch{setError('Check the reminder date and time before exporting.');}}
 return <section className={styles.section} aria-labelledby={`${id}-title`}>
 <p className={styles.kicker}>Group B · Helpful reminders</p><h2 id={`${id}-title`}>Keep your Spring 2027 next steps together</h2>
 <p>Choose the templates that apply to you, then edit your reminder times. Source dates are navigation references; your university instructions determine your actual requirement. No health records, I-20 numbers or immigration documents belong here.</p>
 <p className={styles.notice}>Enabling or adding a reminder saves it to your CampusBridge account and immediately emails a copy to your account email address{state.email&&<>: <span translate="no" dir="auto">{state.email}</span></>}. Updating an email-enabled reminder sends an updated copy. These emails are sent immediately, not scheduled for the future reminder date.</p>

 <fieldset className={styles.loadingGuard} disabled={blocked}>
 <legend className={styles.srOnly}>Edit reminders</legend>
 <label className={styles.check}><input type="checkbox" checked={saved.data.enabled} disabled={hasPendingEdits} onChange={event=>void persist({...saved.data,enabled:event.target.checked})}/>Show my reminder list</label>
 <p className={styles.note}>This only shows or hides the list and saves that preference. It does not send email or disable email for individual reminders. Existing reminders stay saved without email until you enable their email checkbox. Imported calendar events must be removed in the calendar app separately.</p>
 <h3>Official dates and personal planning templates</h3>
 <p className={styles.note}>Templates with a published date but no exact time use 9 a.m. Dallas time as your editable planning reminder, not an official cutoff. A template with no verified date requires your chosen date/time. Eligibility appears on each card; add only the steps that apply.</p>
 <div className={styles.templateGrid}>{SPRING_2027_DEADLINES.map(template=>{const source=SPRING_2027_SOURCES.find(row=>row.id===template.sourceId)!;const choice=dates[template.id]??(template.date?`${template.date}T${template.time??'09:00'}`:'');return <article className={styles.template} key={template.id}>
 <h4>{template.title}</h4><p className={styles.note}>Applies to: {template.eligibility.replaceAll('-',' ')} · {template.date??'Choose a planning date'}{template.time?` · ${template.time} Dallas time`:''}</p><p className={styles.note}>{template.note}</p>
 <p className={styles.note}><a href={source.url} target="_blank" rel="noopener noreferrer">{source.publisher}</a> · Checked {source.checkedOn}</p>
 <p className={styles.note}>My reminder time · America/Chicago</p><ReminderDateTime id={`${id}-template-${template.id}`} value={choice} onChange={value=>setDates(current=>({...current,[template.id]:value}))}/>
 <button type="button" disabled={hasPendingEdits||!choice||saved.data.reminders.some(row=>row.templateId===template.id)} onClick={()=>void add({title:template.title,localDateTime:choice,timeZone:template.timeZone,sourceId:template.sourceId,templateId:template.id})}>{saved.data.reminders.some(row=>row.templateId===template.id)?'Added':'Enable & email this reminder'}</button>
 </article>;})}</div>
 <h3>From my plan</h3><p>Your shared arrival date is {state.answers.arrivalDate}. Confirm your flight and lease dates separately.</p><button type="button" disabled={hasPendingEdits||saved.data.reminders.some(row=>row.templateId==='arrival')} onClick={()=>void add({title:'Review my arrival-day plan',localDateTime:`${state.answers.arrivalDate}T09:00`,timeZone:'America/Chicago',templateId:'arrival'})}>Enable & email my arrival-day reminder</button>
 <form className={styles.reminderForm} onSubmit={async event=>{event.preventDefault();if(await add({title,localDateTime,timeZone:timeZone.trim()})){setTitle('');setLocalDateTime('');}}}>
 <fieldset disabled={hasPendingEdits}><legend>Add a personal reminder</legend><label className={styles.field} htmlFor={`${id}-personal-title`}>Task or deadline<input id={`${id}-personal-title`} required maxLength={120} list={`${id}-tasks`} value={title} onChange={event=>setTitle(event.target.value)}/></label><datalist id={`${id}-tasks`}>{tasks.filter(task=>!state.progress[task.id]?.completedAt&&!state.progress[task.id]?.notApplicableAt).map(task=><option key={task.id} value={task.title}/>)}</datalist>
 <ReminderDateTime id={`${id}-personal`} value={localDateTime} onChange={setLocalDateTime} required/><div className={styles.formRow}><label className={styles.field} htmlFor={`${id}-personal-zone`}>IANA time zone<input id={`${id}-personal-zone`} required maxLength={80} list={`${id}-zones`} value={timeZone} onChange={event=>setTimeZone(event.target.value)}/></label></div><datalist id={`${id}-zones`}>{['America/Chicago','Asia/Kolkata','Asia/Seoul','UTC'].map(zone=><option key={zone} value={zone} translate="no">{zone}</option>)}</datalist><button type="submit">Enable & email reminder</button></fieldset></form>
 {error&&<p className={styles.error} role="alert">{error}</p>}{notice&&<p className={styles.notice} role="status">{notice}</p>}
 {saved.data.enabled&&<><h3>My reminders</h3>{saved.data.reminders.length===0&&<p>No reminders added yet.</p>}<ul className={styles.reminders}>{[...saved.data.reminders].sort((a,b)=>a.utcISO.localeCompare(b.utcISO)).map(reminder=>{const source=SPRING_2027_SOURCES.find(row=>row.id===reminder.sourceId);const originalTitle=reminder.templateId==='arrival'?'Review my arrival-day plan':SPRING_2027_DEADLINES.find(row=>row.id===reminder.templateId)?.title;const delivery=saved.emailDeliveries.find(row=>row.reminderId===reminder.id);return <li key={reminder.id}>
 <div><strong translate={originalTitle===reminder.title?undefined:'no'} dir="auto">{reminder.title}</strong><span className={styles.badge}>{now===null?'Checking time':reminderStatus(reminder,now)}</span></div>
 <p className={`${styles.note} ${styles.reminderTime}`}><time dateTime={reminder.utcISO} dir="auto" translate="no">{formatReminderTime(reminder,language)}</time></p>
 <fieldset className={styles.loadingGuard} disabled={hasPendingEdits&&!pendingEditors.includes(reminder.id)}><legend className={styles.srOnly}>Edit this reminder</legend>
 <ReminderEditor key={`${reminder.id}:${reminder.utcISO}:${reminder.timeZone}:${reminder.title}`} reminder={reminder} onEditingChange={reportEditing} onUpdate={next=>{if(!blocked)void persist({...saved.data,reminders:saved.data.reminders.map(row=>row.id===next.id?next:row)});}}>{editing=><>
 {source&&<p className={styles.note}><a href={source.url} target="_blank" rel="noopener noreferrer">Official reference</a> · Checked {source.checkedOn}. Your edited reminder time does not change the official requirement.</p>}
 <label className={styles.check}><input type="checkbox" checked={reminder.emailEnabled===true} disabled={hasPendingEdits||editing} onChange={event=>edit(reminder,{emailEnabled:event.target.checked})}/>Email this reminder to my account</label>
 {reminder.emailEnabled===true?<p className={styles.note} role="status">{reminder.done?'Saved · email is paused while this reminder is done.':deliveryMessage(delivery,saved.hasUnsaved)}</p>:<p className={styles.note}>Email is off for this reminder. Enable it to send a copy immediately.</p>}
 {reminder.emailEnabled===true&&!reminder.done&&delivery?.retryable&&['failed','queued','unknown','sending'].includes(delivery.status)&&<button type="button" disabled={editing||hasPendingEdits||saved.hasUnsaved} onClick={()=>void saved.retryEmail(reminder.id)}>Retry reminder email</button>}
 <label className={styles.check}><input type="checkbox" checked={alerts[reminder.id]??false} onChange={event=>setAlerts(current=>({...current,[reminder.id]:event.target.checked}))}/>Request a calendar alert 15 minutes before</label>
 <div className={styles.actions}><button type="button" disabled={hasPendingEdits||editing} onClick={()=>edit(reminder,{done:!reminder.done})}>{reminder.done?'Mark pending':'Mark done'}</button><button type="button" disabled={editing||hasPendingEdits} onClick={()=>exportOne(reminder)}>Download calendar file (.ics)</button><button type="button" disabled={hasPendingEdits||editing} aria-label={`Delete reminder ${reminder.title}`} onClick={()=>void persist({...saved.data,reminders:saved.data.reminders.filter(row=>row.id!==reminder.id)})}>Remove from list</button></div>{editing&&<p className={styles.note}>Update this reminder before downloading a new calendar file.</p>}</>}</ReminderEditor></fieldset></li>;})}</ul></>}
 </fieldset>
 <GroupBCloudControls automatic saved={saved} accountId={accountId} kind="reminders" pendingEdits={hasPendingEdits} parseLegacy={value=>{const reminders=readStudentReminders(value);return reminders?{schema:2 as const,enabled:true,reminders:reminders.map(reminder=>({...reminder,emailEnabled:false}))}:null;}}/>
 </section>;
}
