// Two materials for one mesh, because even a skipped branch in every blade's every corner costs time while nothing has gone off.
export function twinned(quiet, struck) {
  quiet.userData.twin = struck;
  struck.userData.twin = quiet;
  struck.userData.struck = true;
  return quiet;
}

export function createTwins(scene) {
  let on = false;
  return {
    set(wanted) {
      if (wanted === on) return;
      on = wanted;
      scene.traverse((object) => {
        const other = object.material?.userData.twin;
        if (other && Boolean(object.material.userData.struck) !== on) object.material = other;
      });
    },
  };
}
