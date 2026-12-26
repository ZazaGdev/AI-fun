// The page over the game until its first finished picture, because while loading every hidden thing is drawn once so
// that nothing has to be built in the middle of a game.
export function createCover() {
  const cover = document.getElementById('cover');
  const message = document.getElementById('message');
  let failed = false;
  const show = (text) => {
    message.textContent = text;
    cover.classList.remove('gone');
  };
  return {
    async say(text) {
      performance.mark(text);
      if (!failed) show(text);
      await new Promise((done) => setTimeout(done, 0));
    },
    // Final, because the loading goes on after the card is lost and would write over why there is no game.
    fail(text) {
      if (failed) return;
      failed = true;
      show(text);
    },
    lift({ atOnce = false } = {}) {
      if (failed) return;
      performance.mark('Loading: done');
      cover.style.transition = atOnce ? 'none' : '';
      cover.classList.add('gone');
    },
  };
}
