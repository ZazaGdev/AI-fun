const inWorker = (job) => new Promise((done, failed) => {
  const worker = new Worker(new URL('./grow-worker.js', import.meta.url), { type: 'module' });
  worker.onmessage = ({ data }) => {
    worker.terminate();
    done(data);
  };
  worker.onerror = (event) => {
    worker.terminate();
    failed(new Error(`The paws could not be made (${event.message}): open the console and fix the first error in src/body/grow-worker.js.`));
  };
  worker.postMessage(job);
});

export async function growPaws(count) {
  const [left, right] = await Promise.all([inWorker({ side: -1, count, seed: 8 }), inWorker({ side: 1, count, seed: 3 })]);
  return { mesh: right.mesh, coats: [left.roots, right.roots] };
}
