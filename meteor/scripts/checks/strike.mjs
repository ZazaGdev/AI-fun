import { surfaceAt } from '../../src/blast/crater.js';
import { HIT_AT } from '../../src/event/script.js';
import { HIT } from '../../src/ground/height.js';
import { report } from './report.mjs';

const AFTER = 40;

export async function strike(page) {
  // Loaded anew, because the run to compare with must be the first one of this page.
  await page.reload();
  await page.waitForFunction(() => window.__meteor?.ready);
  const seen = await page.evaluate(async ([x, z, after]) => {
    const t = window.__meteor;
    const town = async () => {
      await t.byHand();
      const { pieces, bends } = await t.buffers();
      return JSON.stringify([Array.from(new Float32Array(pieces)), Array.from(new Float32Array(bends))]);
    };
    t.pause();
    t.restart();
    const first = await town();
    await t.runTo(after);
    const struck = await town();
    t.view({ from: [x, -40, z], to: [x + 10, -6, z], fov: 60 });
    await t.byHand();
    const height = t.camera.position.y;
    t.restart();
    const again = await town();
    return { same: first === again, changed: first !== struck, height };
  }, [HIT.x, HIT.z, AFTER]);
  report('strike-restart', seen.same && seen.changed, `after a restart from ${AFTER} s the town's buffers are ${seen.same ? 'those' : 'NOT those'} of the first start, and the strike had ${seen.changed ? 'changed them' : 'changed NOTHING: the compare proves nothing'}`);
  const floor = surfaceAt(HIT.x, HIT.z, AFTER - HIT_AT);
  report('crater-floor', seen.height > floor + 0.3 && seen.height < floor + 0.5, `a camera put 40 m under the hit stands at ${seen.height.toFixed(2)} m, over the crater's floor at ${floor.toFixed(2)} m`);
}
