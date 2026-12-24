export const failed = [];

export function report(name, ok, words) {
  console.log(`${ok ? 'pass' : 'FAIL'}  ${name}: ${words}`);
  if (!ok) failed.push(name);
}

export const percent = (v) => `${(v * 100).toFixed(2)} %`;

export const clean = (name, problems) => report(name, !problems.length, problems.length ? problems.slice(0, 3).join(' | ') : 'no errors');
