export function prime(scenes, draw) {
  const undo = [];
  const set = (object, key, value) => {
    const was = object[key];
    if (was === value) return;
    object[key] = value;
    undo.push(() => { object[key] = was; });
  };
  for (const scene of scenes) {
    scene.traverse((object) => {
      set(object, 'visible', true);
      set(object, 'frustumCulled', false);
      if (object.isInstancedMesh && object.count === 0) set(object, 'count', 1);
    });
  }
  draw();
  for (const back of undo.reverse()) back();
}
