export const failed = [];

export function report(name, ok, words) {
  console.log(`${ok ? 'pass' : 'FAIL'}  ${name}: ${words}`);
  if (!ok) failed.push(name);
}

/** `broken` is what was measured while the fault was there. Three reviews found limits that the broken state would have passed. */
export function limit(name, { now, allowed, broken, unit }, words) {
  if (!(broken > allowed)) throw new Error(`${name}: ${allowed} ${unit} are allowed, but the broken state had ${broken}, so this check cannot fail on it; lower the limit or measure something else`);
  report(name, now <= allowed, `${now.toFixed(0)} ${unit} ${words} (${allowed} allowed, ${broken} when it was broken)`);
}

export const percent = (v) => `${(v * 100).toFixed(2)} %`;

export const clean = (name, problems) => report(name, !problems.length, problems.length ? problems.slice(0, 3).join(' | ') : 'no errors');
