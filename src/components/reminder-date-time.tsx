'use client';

import styles from './group-b-tools.module.css';

/** Separate native inputs allow incomplete keyboard edits without rejecting the draft. */
export function ReminderDateTime({ id, value, onChange, required = false }: {
  id: string; value: string; onChange: (value: string) => void; required?: boolean;
}) {
  const [date = '', time = ''] = value.split('T');
  return <div className={styles.formRow}>
    <label className={styles.field} htmlFor={`${id}-date`}>Reminder date<input id={`${id}-date`} type="date" min="2000-01-01" max="2100-12-31" required={required} value={date} onChange={event => onChange(`${event.target.value}T${time}`)}/></label>
    <label className={styles.field} htmlFor={`${id}-time`}>Reminder time<input id={`${id}-time`} type="time" required={required} value={time} onChange={event => onChange(`${date}T${event.target.value}`)}/></label>
  </div>;
}
