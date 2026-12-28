// The path on the start page follows the season: snow in winter, blossoms in spring, sand and daisies in summer, leaves in autumn.
// Seasons start on 1 March, 1 June, 1 September and 1 December. Checked at every drawing, so the change comes by itself.
import { isTest } from './store.js';

const NAMES = ['winter', 'fruehling', 'sommer', 'herbst'];
export function season(d = new Date()) {
  const forced = isTest && new URLSearchParams(location.search).get('jahreszeit'); // only for tests: ?db=test&jahreszeit=herbst
  return NAMES.includes(forced) ? forced : NAMES[Math.floor(((d.getMonth() + 1) % 12) / 3)];
}

const dots = (list) => list.map(([x, y, r, c]) => `<circle cx="${x}" cy="${y}" r="${r}" fill="${c}"/>`).join('');
const GRAIN = {
  winter: [23, dots([[4, 5, 0.8, '#c3d3df'], [15, 3, 0.6, '#d5e1ea'], [10, 13, 0.7, '#ccdae5'], [20, 17, 0.9, '#c3d3df'], [3, 19, 0.6, '#d5e1ea']])],
  fruehling: [13, dots([[2, 3, 0.7, '#c4b89c'], [9, 6, 0.6, '#f6f2e8'], [5, 10, 0.6, '#cfc4ab']])],
  sommer: [9, dots([[1.5, 2, 0.7, '#c9ad7c'], [6, 5.5, 0.55, '#fffaf0'], [3.5, 7.5, 0.5, '#bfa06c'], [7.5, 1, 0.45, '#d8bf92']])],
  herbst: [13, dots([[2, 3, 0.8, '#b3967a'], [9, 6, 0.6, '#efe3d3'], [5, 10, 0.7, '#bfa489']])],
};

// small things beside the path, drawn around 0,0 with the ground at y = 0
const grass = (c) => `<path d="M-5 0Q-6 -6 -8 -8M-2 0Q-2 -8 -3 -12M1 0Q2 -8 4 -11M4 0Q6 -4 9 -6" fill="none" stroke="${c}" stroke-width="1.8" stroke-linecap="round"/>`;
const petals = (n, r, d, c, mid) => Array.from({ length: n }, (_, i) => { const a = (i / n) * Math.PI * 2 - Math.PI / 2; return `<circle cx="${(Math.cos(a) * d).toFixed(1)}" cy="${(Math.sin(a) * d - 9).toFixed(1)}" r="${r}" fill="${c}"/>`; }).join('') + `<circle cy="-9" r="${mid[0]}" fill="${mid[1]}"/>`;
const stem = '<path d="M0 0V-8" stroke="#7d9f69" stroke-width="1.6" stroke-linecap="round"/>';
const leaf = (c, v) => `<path d="M0 -8C5 -5 6 2 0 8C-6 2 -5 -5 0 -8Z" fill="${c}"/><path d="M0 -5V10" stroke="${v}" stroke-width="1" stroke-linecap="round"/>`;
const flake = '<g stroke="#a9bfcf" stroke-width="1.4" stroke-linecap="round" fill="none"><path d="M0 -7V7M-6 -3.5L6 3.5M-6 3.5L6 -3.5M-2 -5.6L0 -3.8L2 -5.6M-2 5.6L0 3.8L2 5.6"/></g>';
const mound = '<path d="M-19 4C-15 -4 -9 -7 -3 -7C5 -7 13 -3 19 4Z" fill="#fff"/><path d="M-19 4C-9 1 9 1 19 4C10 6.5 -10 6.5 -19 4Z" fill="#c9d9e5"/>';
const fir = '<ellipse cy="3" rx="13" ry="3" fill="#cbdae6"/><path d="M-1.5 3V-2H1.5V3Z" fill="#7a5f4a"/><path d="M0 -30L-6 -20H-3.5L-9 -11H-5.5L-12 -1H12L5.5 -11H9L3.5 -20H6Z" fill="#4f7565"/><path d="M0 -30L-4.6 -22.3Q-2 -20.5 0 -22.5Q2 -20.5 4.6 -22.3ZM-5.6 -16.5L-9 -11Q-5 -9.5 -2 -13ZM5.6 -16.5L9 -11Q6 -10 4 -12.500ZM-8.500 -6.500L-12 -1Q-6 0 -3 -4ZM8.500 -6.500L12 -1Q8 -.5 6 -3Z" fill="#fff"/>';
const DECO = {
  winter: { flat: [], stand: [fir, mound, flake, mound, fir, flake, mound] },
  fruehling: { flat: [], stand: [grass('#86aa70'), stem + petals(5, 2.6, 3, '#e9a9bd', [1.7, '#f3d27a']), grass('#9bbb84'), stem + petals(5, 2.4, 2.8, '#a896d2', [1.6, '#f3d27a'])] },
  sommer: { flat: [], stand: [grass('#93a866'), stem + petals(8, 1.9, 3.7, '#ffffff', [2.4, '#eebb45']), grass('#a9b878'), stem + petals(4, 3.1, 2.5, '#d9604f', [1.6, '#3a2a26'])] },
  herbst: { flat: [leaf('#c9742f', '#8f4c1b'), leaf('#dba63f', '#a3741d'), leaf('#a64d2d', '#6f2f19')], stand: [grass('#b3a06a')] },
};

export function groundDefs(s) {
  const [n, g] = GRAIN[s];
  return `<pattern id="grain" width="${n}" height="${n}" patternUnits="userSpaceOnUse">${g}</pattern>`;
}

/** The ground as three layers; the part still ahead is a little paler. */
export const groundPaths = (d, ahead) => `<g class="ground${ahead ? ' ahead' : ''}"><path class="g-edge" d="${d}"/><path class="g-top" d="${d}"/><path class="g-grain" d="${d}"/></g>`;

/**
 * Soft snow banks and the small things beside the path. line: svg path of the whole way.
 * free(x, y, room) says whether the place is not taken by a field, a label or the edge of the screen.
 */
export function decorate(s, line, banks, deco, free, seed) {
  let n = seed * 7919 + 13;
  const rnd = () => (n = (n * 16807) % 2147483647) / 2147483647;
  const total = line.getTotalLength();
  const at = (l, off) => { const a = line.getPointAtLength(l), b = line.getPointAtLength(Math.min(total, l + 1)); const k = Math.hypot(b.x - a.x, b.y - a.y) || 1; return { x: a.x - ((b.y - a.y) / k) * off, y: a.y + ((b.x - a.x) / k) * off }; };
  if (s === 'winter') { // uneven edge, as if the snow was pushed aside: a shaded layer below, the white one a little higher
    let shade = '', white = '';
    for (let l = 0; l < total; l += 9) for (const side of [-1, 1]) {
      const p = at(l + rnd() * 5, side * (13 + rnd() * 4)), r = 6 + rnd() * 5;
      shade += `<circle cx="${p.x.toFixed(1)}" cy="${(p.y + 2.5).toFixed(1)}" r="${(r + 0.6).toFixed(1)}"/>`; white += `<circle cx="${p.x.toFixed(1)}" cy="${p.y.toFixed(1)}" r="${r.toFixed(1)}"/>`;
    }
    banks.innerHTML = `<g fill="#bccfdd">${shade}</g><g fill="#fff">${white}</g>`;
  }
  let html = '', side = 1, i = 0;
  const { flat, stand } = DECO[s];
  const kinds = [...stand, ...flat];
  for (let l = 20; l < total; l += 30 + rnd() * 22) {
    side = -side;
    for (const sd of [side, -side]) {
      const p = at(l, sd * (34 + rnd() * 24));
      if (!(s === 'winter' ? free(p.x, p.y - 11, 24) : free(p.x, p.y, 17))) continue; // firs are taller
      const k = kinds[i++ % kinds.length];
      const turn = flat.includes(k) ? rnd() * 360 : (rnd() - 0.5) * 10;
      html += `<g transform="translate(${p.x.toFixed(1)} ${p.y.toFixed(1)}) rotate(${turn.toFixed(0)}) scale(${(0.85 + rnd() * 0.4).toFixed(2)})">${k}</g>`;
      break;
    }
    if (s === 'herbst' && rnd() < 0.55) { const p = at(l + 12, (rnd() - 0.5) * 26); html += `<g transform="translate(${p.x.toFixed(1)} ${p.y.toFixed(1)}) rotate(${(rnd() * 360).toFixed(0)}) scale(.72)">${flat[Math.floor(rnd() * 3)]}</g>`; }
  }
  deco.innerHTML = html;
}
