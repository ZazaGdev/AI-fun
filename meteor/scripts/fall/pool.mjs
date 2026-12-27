// Over processes because one thread takes too long over a whole town.
import { fork } from 'node:child_process';

const MOST = 3;

export function processesOf(value) {
  const n = value === undefined ? MOST : Number(value);
  if (!Number.isInteger(n) || n < 1 || n > MOST) throw new Error(`--processes=${value} will not do: this PC is shared, so give --processes=1, 2 or ${MOST}.`);
  return n;
}

export function serve(setup) {
  let run;
  const fail = (error) => process.send({ error: error.stack ?? String(error) }, () => process.exit(1));
  // Or a child would go on working for a parent that is gone.
  process.on('disconnect', () => process.exit(1));
  process.on('message', ({ job, end }) => {
    if (end) process.exit(0);
    try {
      process.send({ result: run(job) });
    } catch (error) {
      fail(error);
    }
  });
  try {
    run = setup();
    process.send({ ready: true });
  } catch (error) {
    fail(error);
  }
}

// Started with `args`, `script` has to call serve: nothing here can make it.
export async function spread(jobs, { processes, here, script, args, nameOf, onDone }) {
  const count = Math.min(processes, jobs.length);
  if (count <= 1) {
    for (const job of jobs) {
      let result;
      try {
        result = here(job);
      } catch (error) {
        throw new Error(`Failed at ${nameOf(job)}.`, { cause: error });
      }
      onDone(job, result);
    }
    return;
  }
  const waiting = [...jobs];
  const children = [];
  let left = jobs.length;
  let failed = false;
  await new Promise((resolve, reject) => {
    const fail = (why) => {
      if (failed) return;
      failed = true;
      for (const child of children) child.kill();
      reject(new Error(why));
    };
    for (let n = 0; n < count; n++) {
      const child = fork(script, args, { serialization: 'advanced' });
      let job, ended = false;
      const during = () => (job === undefined ? 'before it took a job' : `at ${nameOf(job)}`);
      child.on('message', ({ ready, result, error }) => {
        if (failed) return;
        if (error) return fail(`A child process failed ${during()}:\n${error}`);
        if (!ready) {
          onDone(job, result);
          left--;
        }
        job = waiting.shift();
        ended = job === undefined;
        child.send(ended ? { end: true } : { job });
        if (!left) resolve();
      });
      child.on('error', (error) => fail(`A child process could not be run ${during()}: ${error.message}`));
      child.on('exit', (code, signal) => {
        if (!ended) fail(`A child process died ${during()} (${signal ?? `exit code ${code}`}). Look for its own message above; if its heap ran out, start the bake with npm run bake, which raises the limit of Node, and if the PC's memory did, give fewer --processes.`);
      });
      children.push(child);
    }
  });
}
