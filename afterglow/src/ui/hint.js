export function createThrowHint() {
  let shown = false;
  let done = false;
  return (playing, held) => {
    if (done || !playing) return false;
    const empty = held?.rounds === 0;
    if (empty) shown = true;
    else if (shown) done = true;
    return empty;
  };
}
