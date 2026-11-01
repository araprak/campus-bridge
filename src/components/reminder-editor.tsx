'use client';

import { useEffect, useId, useState, type ReactNode } from 'react';
import { editedStudentReminder, type StudentReminder } from '@/domain/group-b-reminders';
import { ReminderDateTime } from './reminder-date-time';
import styles from './group-b-tools.module.css';

export function ReminderEditor({ reminder, onUpdate, onEditingChange, children }: {
  reminder: StudentReminder; onUpdate: (next: StudentReminder) => void;
  onEditingChange: (id: string, editing: boolean) => void;
  children: (editing: boolean) => ReactNode;
}) {
  const id = useId();
  const [title, setTitle] = useState(reminder.title);
  const [localDateTime, setLocalDateTime] = useState(reminder.localDateTime);
  const [timeZone, setTimeZone] = useState(reminder.timeZone);
  const [error, setError] = useState('');
  const dirty = title !== reminder.title || localDateTime !== reminder.localDateTime || timeZone !== reminder.timeZone;
  useEffect(() => {
    onEditingChange(reminder.id, dirty);
    return () => onEditingChange(reminder.id, false);
  }, [dirty, reminder.id, onEditingChange]);
  function discard() { setTitle(reminder.title); setLocalDateTime(reminder.localDateTime); setTimeZone(reminder.timeZone); setError(''); }
  return <div className={styles.reminderEditor}>
    <form onSubmit={event => {
      event.preventDefault();
      const result = editedStudentReminder(reminder, { title, localDateTime, timeZone });
      if (!result.ok) { setError(result.message); return; }
      setError('');
      setTitle(result.reminder.title); setLocalDateTime(result.reminder.localDateTime); setTimeZone(result.reminder.timeZone);
      onUpdate(result.reminder);
    }}>
      <label className={styles.field} htmlFor={`${id}-title`}>Reminder title<input id={`${id}-title`} value={title} maxLength={120} required onChange={event => setTitle(event.target.value)}/></label>
      <ReminderDateTime id={id} value={localDateTime} onChange={setLocalDateTime} required/>
      <label className={styles.field} htmlFor={`${id}-zone`}>Time zone<input id={`${id}-zone`} value={timeZone} required maxLength={80} list={`${id}-zones`} onChange={event => setTimeZone(event.target.value)}/></label>
      <datalist id={`${id}-zones`}>{['America/Chicago', 'Asia/Kolkata', 'Asia/Seoul', 'UTC'].map(zone => <option key={zone} value={zone} translate="no">{zone}</option>)}</datalist>
      <p className={styles.note}>Finish editing, then choose Update reminder. Choose Save to my account below to keep the updated list across devices.</p>
      <div className={styles.actions}><button type="submit" disabled={!dirty}>Update reminder</button>{dirty && <button type="button" onClick={discard}>Discard reminder edits</button>}</div>
      {error && <p className={styles.error} role="alert">{error}</p>}
    </form>
    {children(dirty)}
  </div>;
}
