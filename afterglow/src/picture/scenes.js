const unit = ([x, y, z]) => {
  const long = Math.hypot(x, y, z);
  return [x / long, y / long, z / long];
};

export function trail(id, by, from, to, time, age = 0, flying = false) {
  const way = [to[0] - from[0], to[1] - from[1], to[2] - from[2]];
  const speed = by === 'player' ? 26 : 15;
  const born = time - age - Math.hypot(...way) / speed;
  const events = [{ type: 'shot', id, by: by === 'player' ? 'player' : 0, from, dir: unit(way), speed, time: born, step: 1 }];
  if (!flying) events.push({ type: 'end', id, at: to, on: 'wall', time: time - age, step: 2 });
  return events;
}

export function sixteenTrails(time = 20) {
  const events = [];
  for (let i = 0; i < 16; i++) {
    const a = i * 2.399;
    const from = [Math.cos(a) * 6.5, 0.7 + (i % 5) * 0.35, Math.sin(a) * 4.5];
    const to = [Math.cos(a + 2.4) * 6.5, 0.5 + (i % 7) * 0.3, Math.sin(a + 2.4) * 4.5];
    events.push(...trail(i, i % 3 ? 'bot' : 'player', from, to, time, 0.05 * i));
  }
  const bots = [[1.2, -4.2], [-6.2, -0.4], [6.4, -0.8], [-0.4, 1], [-3.8, -4.4]].map(([x, z]) => ({ x, z }));
  return { time, events, bots, x: 0.4, z: 4.8, yaw: 0, pitch: -0.08 };
}

export function shownOfScene(scene) {
  const fight = {
    events: scene.events ?? [],
    bullets: scene.bullets ?? [],
    bots: (scene.bots ?? []).map((bot, id) => ({ id, alive: true, state: 'wait', facing: 0, ...bot })),
    player: { cooldown: scene.cooldown ?? 0, sinceShot: scene.sinceShot ?? 10 },
    time: scene.time,
    rate: 0.03,
  };
  const { time, x, z, yaw, pitch } = scene;
  return { fight, time, x, z, yaw, pitch, bots: fight.bots.map((bot) => ({ x: bot.x, z: bot.z })) };
}
