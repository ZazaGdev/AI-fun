const CLOSE = 1.3;

export function createCues() {
  let events = null;
  let read = 0;
  let ahead = new Map();

  function at(shown, point) {
    const dx = point[0] - shown.x;
    const dz = point[2] - shown.z;
    const far = Math.hypot(dx, dz);
    const right = far > 0.2 ? (dx * Math.cos(shown.yaw) - dz * Math.sin(shown.yaw)) / far : 0;
    return { gain: 1 / (1 + far * 0.13), pan: right * 0.8 };
  }

  return function cues(shown) {
    const { fight } = shown;
    if (fight.events !== events || fight.events.length < read) {
      events = fight.events;
      read = 0;
      ahead = new Map();
    }
    const heard = [];
    for (; read < events.length; read++) {
      const event = events[read];
      if (event.type === 'shot') {
        if (event.by === 'player') heard.push({ name: 'shot' });
        else if (event.step > 0) heard.push({ name: 'theirShot', ...at(shown, event.from) });
      } else if (event.type === 'end' && event.on === 'wall') heard.push({ name: 'wall', ...at(shown, event.at) });
      else if (event.type === 'fall') {
        const bot = fight.bots[event.bot];
        heard.push({ name: 'ember', ...at(shown, [bot.x, 1, bot.z]) });
      } else if (event.type === 'dead') heard.push({ name: 'hit' });
    }
    for (const bullet of fight.bullets) {
      if (bullet.by === 'player') continue;
      const [dx, , dz] = bullet.dir;
      const to = (shown.x - bullet.at[0]) * dx + (shown.z - bullet.at[2]) * dz;
      const miss = Math.abs((shown.x - bullet.at[0]) * dz - (shown.z - bullet.at[2]) * dx) / (Math.hypot(dx, dz) || 1);
      if (ahead.get(bullet.id) > 0 && to <= 0 && miss < CLOSE) heard.push({ name: 'pass', gain: 1 - (miss / CLOSE) * 0.6, pan: at(shown, bullet.at).pan });
      ahead.set(bullet.id, to);
    }
    return heard;
  };
}
