import type { Answers } from '../lib/model';

/** Starter answers intentionally omit saved home, ZIP, lease and car-arrival details. */
export function defaultPreferenceAnswers(arrivalDate: string): Answers {
  return {
    arrivalDate, housingLocation: 'off_campus', housingType: 'apartment', household: 'roommates',
    electricity: 'unknown', internet: 'unknown', hasCar: false, transport: 'transit',
    transitMode: 'undecided', rentalHelp: 'undecided', priorities: [],
  };
}

const dependencies: (keyof Answers)[][] = [
  ['transport','hasCar','transitMode','rentalHelp','carArrival'],
  ['housingLocation','housingType','housingCommunity','housingZip','leaseStartDate','electricity','internet'],
];
const equal = (a: unknown,b: unknown) => JSON.stringify(a) === JSON.stringify(b);

/** Show the plan handoff only after a successful save changes this visit's answers. */
export function hasUpdatedPreferences(initial: Answers, current: Answers, saved: boolean) {
  return saved && (Object.keys({ ...initial, ...current }) as (keyof Answers)[])
    .some(key => !equal(initial[key], current[key]));
}

/** Rebase only the edited values. Dependent changes require an explicit review. */
export function preferencePatch(base: Answers, current: Answers, draft: Partial<Answers>) {
  const keys = (Object.keys(draft) as (keyof Answers)[]).filter(key=>!equal(base[key],draft[key]));
  const guarded = new Set<keyof Answers>(keys);
  for(const group of dependencies) if(group.some(key=>keys.includes(key))) group.forEach(key=>guarded.add(key));
  const conflicts = [...guarded].filter(key=>!equal(base[key],current[key]) && !(keys.includes(key)&&equal(draft[key],current[key])));
  const patch = Object.fromEntries(keys.map(key=>[key,draft[key]])) as Partial<Answers>;
  return {patch,conflicts};
}
