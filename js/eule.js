// The mascot: a young snowy owl, made of four photo-like pictures in eule/ (standing, eyes closed, happy, wings spread).
// createOwl(el) puts it into el and returns controls: hop(ms), cheer(), wiggle(), drop(), nod(), face(dir), destroy().
// Every action resolves by timer, so nothing waits forever in a hidden tab.

const POSES = { steh: 'eule.webp', zu: 'eule-zu.webp', froh: 'eule-froh.webp', flug: 'eule-jubel.webp' };
const calm = () => matchMedia('(prefers-reduced-motion: reduce)').matches;
const wait = (ms) => new Promise((r) => setTimeout(r, ms));

/** Just the standing owl, for loading states. */
export const owlStill = () => `<img class="owl-still" src="eule/${POSES.steh}" alt="">`;

export async function createOwl(el, opts = {}) {
  el.innerHTML = `<div class="owl" aria-hidden="true"><i class="owl-shadow"></i><div class="owl-body">${
    Object.entries(POSES).map(([k, f]) => `<img data-pose="${k}" src="eule/${f}" alt="" draggable="false">`).join('')}</div></div>`;
  const body = el.querySelector('.owl-body'), shadow = el.querySelector('.owl-shadow');
  const imgs = [...el.querySelectorAll('img')];
  let alive = true, busy = false, lean = 0, blinkT = 0;
  const show = (pose) => imgs.forEach((i) => i.classList.toggle('on', i.dataset.pose === pose));
  show('steh');
  await Promise.race([Promise.all(imgs.map((i) => i.decode().catch(() => {}))), wait(2500)]); // offline or slow: go on anyway

  const move = (frames, ms, easing = 'ease-in-out') => { if (!calm()) body.animate(frames, { duration: ms, easing }); };
  const jump = (ms, h) => {
    const r = `rotate(${lean}deg)`;
    move([
      { transform: `translateY(0) ${r} scale(1)`, easing: 'ease-in' },
      { transform: `translateY(0) ${r} scale(1.05,.92)`, offset: 0.18, easing: 'cubic-bezier(.2,.7,.4,1)' },
      { transform: `translateY(${-h}%) ${r} scale(.98,1.03)`, offset: 0.5, easing: 'cubic-bezier(.6,0,.8,.4)' },
      { transform: `translateY(0) ${r} scale(1.05,.93)`, offset: 0.82, easing: 'ease-out' },
      { transform: `translateY(0) ${r} scale(1)` },
    ], ms);
    if (!calm()) shadow.animate([{ opacity: 1, transform: 'scale(1)' }, { opacity: 0.4, transform: 'scale(.7)', offset: 0.5 }, { opacity: 1, transform: 'scale(1)' }], { duration: ms });
  };
  const act = async (fn) => { busy = true; try { await fn(); } finally { busy = false; if (alive) show('steh'); } };

  const blink = async () => {
    if (!alive) return;
    if (!busy) { show('zu'); await wait(140); if (!busy) show('steh'); }
    blinkT = setTimeout(blink, 2600 + Math.random() * 3800);
  };
  blinkT = setTimeout(blink, 1800);

  const api = {
    hop: (ms = 560) => act(async () => { jump(ms, 16); await wait(ms); }),
    /** two wing beats in the air, then a happy face */
    cheer: () => act(async () => {
      for (let i = 0; i < 2; i++) { jump(560, 14); await wait(110); show('flug'); await wait(340); show('froh'); await wait(130); }
      await wait(700);
    }),
    /** happy nod */
    nod: () => act(async () => {
      show('froh');
      move([{ transform: 'none' }, { transform: 'translateY(2%) scale(1.02,.97)' }, { transform: 'none' }, { transform: 'translateY(2%) scale(1.02,.97)' }, { transform: 'none' }], 900);
      await wait(1500);
    }),
    /** tilts to both sides, as owls do when they look closely */
    wiggle: () => act(async () => {
      move([{ transform: 'none' }, { transform: 'rotate(-7deg)', offset: 0.25 }, { transform: 'rotate(-7deg)', offset: 0.42 }, { transform: 'rotate(7deg)', offset: 0.68 }, { transform: 'rotate(7deg)', offset: 0.82 }, { transform: 'none' }], 1000);
      await wait(1000);
    }),
    /** flies in from above and lands */
    drop: () => act(async () => {
      show('flug');
      move([{ transform: 'translateY(-70%)', opacity: 0 }, { opacity: 1, offset: 0.3 }, { transform: 'translateY(0)', opacity: 1 }], 620, 'cubic-bezier(.3,.6,.4,1)');
      await wait(600); show('steh');
      move([{ transform: 'scale(1.05,.93)' }, { transform: 'none' }], 220);
      await wait(230);
    }),
    /** leans towards where it is going: -1 left, 0 straight, 1 right */
    face(dir) { lean = dir * 5; },
    destroy() { alive = false; clearTimeout(blinkT); el.innerHTML = ''; },
  };
  if (opts.tap !== false) el.addEventListener('click', (e) => { e.stopPropagation(); if (busy || !alive) return; [api.nod, api.cheer, api.wiggle][Math.floor(Math.random() * 3)](); });
  return api;
}

/** End screens: <div class="owl-slot"></div> gets the owl, which flies in and is happy. */
export async function mountCheer(root) {
  const slot = root.querySelector('.owl-slot');
  if (!slot) return;
  const p = await createOwl(slot);
  const off = () => setTimeout(() => { if (!slot.isConnected) { p.destroy(); window.removeEventListener('hashchange', off); } }, 0);
  window.addEventListener('hashchange', off); off();
  if (!slot.isConnected) return;
  await p.drop();
  if (slot.isConnected) await p.cheer();
}
