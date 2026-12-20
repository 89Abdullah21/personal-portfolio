/* Ink preloader: holds the page until it has loaded and the drawing has finished,
   sends the football up to dot the last "i", then lifts the sheet away.
   Fires "portfolio:preloader-complete" on window when done. */

const DRAW_MS = 3900; // full drawing plus a short pause to read it
const MAX_MS = 5600; // leave by now even if the page is still loading
const BALL_AT = 2150; // when the football starts rolling
const BALL_MS = 1250;

class InkPreloader {
  constructor(root) {
    this.root = root;
    this.reduced = matchMedia("(prefers-reduced-motion: reduce)").matches;
    this.mounted = true;
    this.destroyed = false;
    this.leaving = false;
    this.timers = [];
    this.ball = root.querySelector("[data-ink-ball]");
    this.target = root.querySelector("[data-ink-target]");
    this.skipBtn = root.querySelector("[data-ink-skip]");
    this.skip = this.skip.bind(this);
    this.onKey = (e) => e.key === "Escape" && this.skip();
    this.onResize = () => this.ballDone && this.placeBall();
  }

  mount() {
    this.lock();
    this.skipBtn.addEventListener("click", this.skip);
    addEventListener("keydown", this.onKey);
    addEventListener("resize", this.onResize);

    // The CSS drawing began at first paint, possibly before this module ran.
    const first = this.root.querySelector(".ink-name path").getAnimations()[0];
    const elapsed = (first && first.currentTime) || 0;
    const after = (ms, fn) => this.timers.push(setTimeout(fn, Math.max(0, ms - elapsed)));
    const wait = (ms) => new Promise((resolve) => after(ms, resolve));

    if (this.reduced) this.placeBall();
    else after(BALL_AT, () => this.kick());

    const loaded = new Promise((resolve) => {
      if (document.readyState === "complete") resolve();
      else addEventListener("load", resolve, { once: true });
    });
    const drawn = wait(this.reduced ? 900 : DRAW_MS);
    Promise.race([Promise.all([loaded, drawn]), wait(MAX_MS)]).then(() => this.leave("complete"));
  }

  /* Where the dot of the final "i" is, in screen pixels. */
  dot() {
    const r = this.target.getBoundingClientRect();
    return { x: r.left + r.width / 2, y: r.top + r.height / 2, size: r.width };
  }

  placeBall() {
    const { x, y, size } = this.dot();
    this.ball.style.width = `${size}px`;
    this.ball.style.transform = `translate(${x - size / 2}px, ${y - size / 2}px)`;
    this.ball.style.visibility = "visible";
    this.ballDone = true;
  }

  /* Roll along the ground in front of the gate, get chipped up, settle on the "i". */
  kick() {
    if (this.leaving) return;
    const end = this.dot();
    const ground = this.root.querySelector(".ink-ground").getBoundingClientRect();
    const size = end.size * 1.5;
    const groundY = ground.top + ground.height / 2 - size / 2;
    const startX = -size;
    const kickX = end.x - Math.min(innerWidth * 0.16, 190);
    const peakY = end.y - end.size * 1.7;
    const spin = ((kickX - startX) / (Math.PI * size)) * 360;
    const rollPart = 0.46;

    const frames = [];
    for (let i = 0; i <= 50; i++) {
      const t = i / 50;
      let x, y, scale, turn;
      if (t < rollPart) {
        const p = t / rollPart;
        x = startX + (kickX - startX) * p;
        y = groundY;
        scale = 1.5;
        turn = spin * p;
      } else {
        const p = (t - rollPart) / (1 - rollPart);
        x = kickX + (end.x - kickX) * p;
        const up = 0.7; // rise, then drop onto the stem
        y =
          p < up
            ? peakY + (groundY - peakY) * (1 - p / up) ** 2
            : peakY + (end.y - peakY) * ((p - up) / (1 - up)) ** 2;
        scale = 1.5 - 0.5 * p;
        turn = spin + (Math.ceil(spin / 360) * 360 + 360 - spin) * p;
      }
      frames.push({
        offset: t,
        transform: `translate(${x - end.size / 2}px, ${y - end.size / 2}px) scale(${scale}) rotate(${turn}deg)`,
      });
    }
    this.placeBall();
    this.ballDone = false;
    this.ball.animate(frames, { duration: BALL_MS, easing: "linear" }).finished.then(
      () => {
        this.placeBall();
        const { x, y, size: s } = this.dot();
        const at = (dy, squash) =>
          `translate(${x - s / 2}px, ${y - s / 2 + dy}px) scale(${2 - squash}, ${squash})`;
        this.ball.animate(
          { transform: [at(s * 0.06, 0.86), at(-s * 0.3, 1), at(0, 1)], easing: ["ease-out", "ease-in", "linear"] },
          { duration: 260 },
        );
      },
      () => {},
    );
  }

  skip() {
    this.leave("skip");
  }

  leave(reason) {
    if (this.leaving) return;
    this.leaving = true;
    this.timers.forEach(clearTimeout);
    this.root.classList.add("is-leaving");
    setTimeout(() => this.finish(reason), this.reduced ? 200 : 620);
    setTimeout(() => this.root.remove(), this.reduced ? 220 : 850);
  }

  finish(reason) {
    this.destroyed = true;
    this.mounted = false;
    this.unlock();
    removeEventListener("keydown", this.onKey);
    removeEventListener("resize", this.onResize);
    dispatchEvent(new CustomEvent("portfolio:preloader-complete", { detail: { reason, reduced: this.reduced } }));
  }

  lock() {
    document.documentElement.classList.add("ink-loading");
    for (const el of document.querySelectorAll("main, header.site-header, #mobileMenu")) {
      if (el.inert) continue;
      el.inert = true;
      el.dataset.inkInert = "1";
    }
  }

  unlock() {
    document.documentElement.classList.remove("ink-loading");
    for (const el of document.querySelectorAll("[data-ink-inert]")) {
      el.inert = false;
      delete el.dataset.inkInert;
    }
  }
}

const root = document.getElementById("preloader");
if (root && !window.__preloader) {
  window.__preloader = new InkPreloader(root);
  window.__preloader.mount();
}
