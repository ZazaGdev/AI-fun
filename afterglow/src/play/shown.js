export function keep(fight) {
  return {
    time: fight.time,
    x: fight.player.x,
    z: fight.player.z,
    bots: fight.bots.map((bot) => [bot.x, bot.z]),
    guns: new Map(fight.guns.map((gun) => [gun.id, [...gun.at]])),
  };
}

const mix = (a, b, k) => a + (b - a) * k;

export function shownOf(fight, before, share) {
  return {
    fight,
    time: mix(before.time, fight.time, share),
    x: mix(before.x, fight.player.x, share),
    z: mix(before.z, fight.player.z, share),
    bots: fight.bots.map((bot, i) => {
      const was = before.bots[i] ?? [bot.x, bot.z];
      return { x: mix(was[0], bot.x, share), z: mix(was[1], bot.z, share) };
    }),
    guns: fight.guns.map((gun) => {
      const was = before.guns.get(gun.id) ?? gun.at;
      return { id: gun.id, at: gun.at.map((value, axis) => mix(was[axis], value, share)) };
    }),
  };
}
