// Grammar round: about ten mixed tasks with the patterns already met (task forms, 31.12.2026).
// Three levels of help per pattern: 0 choose, order, rewrite · 1 cue words, rewrite, translate · 2 ask, react, table, translate.
// Three right answers in a row lead one level up, a mistake one down. The start depends on the level of the learner.
// A typed sentence that differs from the solution is never counted as wrong by the app: the learner compares and decides.
import { S, save } from './store.js';
import { GRAM, RUNDE, todayKey } from './content.js';
import { isGrammar, norm, checkWithAlso, isRight, typoOf, sentenceTypo } from './cards.js';
import { gramLevel, levelNumber } from './niveau.js';
import { markMeta } from './sync.js';
import { textUrl, play } from './audio.js';
import { esc, focusTop } from './ui.js';

const N = 10;
const ROW = 'en-gram';
const STEPS = [['luecke', 'muster', 'u'], ['s', 'u', 'satz'], ['f', 'r', 't', 'satz', 's']];
const NAME = { luecke: 'Lücke', muster: 'Reihenfolge', u: 'Umformen', s: 'Stichwörter', satz: 'Übersetzen', f: 'Frage finden', r: 'Reagieren', t: 'Aus Angaben' };
const TASK = {
  luecke: 'Ergänze die Lücke.', muster: 'Bring die Wörter in die richtige Reihenfolge.', u: 'Schreib den Satz neu.', s: 'Bilde aus den Stichwörtern einen Satz.',
  satz: 'Schreib den Satz auf Englisch.', f: 'Schreib die Frage, die zu dieser Antwort passt.', r: 'Was sagst du auf Englisch?', t: 'Mach aus den Angaben einen Satz.',
};
const shuffle = (a) => a.map((x) => [Math.random(), x]).sort((p, q) => p[0] - q[0]).map((p) => p[1]);
const met = () => Object.values(S.cards).filter((c) => isGrammar(c) && !c.suspended && c.state !== 'new' && GRAM[c.gid]);
export const canRound = () => met().length > 0;

/** Memory of a pattern: r = last six results, s = level of help, day = last day, seen = last tasks, u = time of change. */
function mem(gid) {
  const d = gramLevel() - (levelNumber(GRAM[gid].level) || 3);
  return ((S.gram ??= {})[gid] ??= { r: [], s: d >= 2 ? 2 : d >= 1 ? 1 : 0, day: null, seen: [], u: 0 });
}
export function mergeGram(remote) {
  let changed = false;
  for (const [id, m] of Object.entries(remote ?? {})) if ((m?.u ?? 0) > (S.gram?.[id]?.u ?? 0)) ((S.gram ??= {})[id] = m), (changed = true);
  return changed;
}

// ---------- Tasks of a pattern ----------
/** All tasks of a pattern as { key, type, … }. The written ones come from tools/inhalt/runde.py, the others from the pattern itself. */
export function tasksOf(gid) {
  const p = GRAM[gid], list = [];
  (p.uebungen ?? []).forEach((x, i) => {
    if (x.type === 'gap' || x.type === 'choice') list.push({ key: `l${i}`, type: 'luecke', q: x.en, de: x.de, hint: x.tipp, options: x.options, a: [x.answer, ...(x.auch ?? [])], full: x.loesung ?? x.en.replace('___', x.answer) });
  });
  [p.beispiel, ...(p.beispiele ?? [])].forEach((x, i) => {
    if (!x?.de) return;
    list.push({ key: `z${i}`, type: 'satz', q: x.de, a: [x.en] });
    const n = x.en.split(' ').length;
    if (n >= 4 && n <= 10 && !/[.?!] /.test(x.en)) list.push({ key: `m${i}`, type: 'muster', q: '', de: x.de, a: [x.en] });
  });
  (RUNDE[gid] ?? []).forEach((x, i) => list.push({ key: `r${i}`, type: x.t, q: x.q, hint: x.hint, de: x.de, a: x.a }));
  return list.map((x) => ({ gid, full: x.a[0], ...x }));
}
function pickTask(gid, used) {
  const m = mem(gid);
  const free = tasksOf(gid).filter((t) => !used.has(gid + t.key));
  const fresh = free.filter((t) => !(m.seen ?? []).includes(t.key));
  for (const pool of [fresh, free]) for (const s of [m.s, m.s - 1, m.s + 1, m.s - 2, m.s + 2]) {
    const types = shuffle(STEPS[s] ?? []).filter((t) => pool.some((x) => x.type === t));
    if (types.length) return shuffle(pool.filter((x) => x.type === types[0]))[0];
  }
  return null;
}
const daysAgo = (day) => (day ? Math.min(6, Math.max(0, (new Date(todayKey()) - new Date(day)) / 864e5)) : 6);
/** Due patterns first, then drawn by weight: many mistakes and long ago come more often, never the same one twice in a row. */
export function buildRound(due = [], n = N) {
  const ids = met().map((c) => c.gid), used = new Set(), out = [];
  const add = (gid) => { const t = pickTask(gid, used); if (t) used.add(gid + t.key), out.push(t); return !!t; };
  due.filter((g) => ids.includes(g)).forEach(add);
  const goal = Math.min(Math.max(n, out.length), ids.length * 3);
  for (let tries = 0; out.length < goal && tries < 80; tries++) {
    const pool = ids.filter((g) => ids.length < 2 || g !== out.at(-1)?.gid);
    const w = pool.map((g) => { const m = mem(g), r = m.r; return 1 + (r.length ? (3 * r.filter((x) => !x).length) / r.length : 1) + 0.3 * daysAgo(m.day); });
    let x = Math.random() * w.reduce((a, b) => a + b, 0);
    add(pool[Math.max(0, w.findIndex((v) => (x -= v) < 0))]);
  }
  return out;
}

// ---------- Check ----------
const loose = (s) => norm(String(s).replace(/[’‘`]/g, "'"));
/** „I'd“ is „I would“ or „I had“, „she's“ is „she is“ or „she has“: every reading of a sentence. */
function readings(s) {
  let out = [loose(s)];
  for (const [short, long] of [[/\b(\w+)'d\b/, ['would', 'had']], [/\b(\w+)'s\b/, ["is", 'has', "'S"]]])
    for (let n = 0; n < 3; n++) out = out.flatMap((x) => (short.test(x) ? long.map((l) => x.replace(short, l === "'S" ? "$1'S" : `$1 ${l}`)) : [x]));
  return out.map((x) => x.toLowerCase());
}
const same = (a, b) => { const r = readings(b); return readings(a).some((x) => r.includes(x)); };
export function judge(t, typed) {
  if (!String(typed).trim()) return false;
  if (t.type === 'luecke') return isRight(checkWithAlso(typed, t.a[0], t.a.slice(1))) || same(typed, t.full) || sentenceTypo(typed, t.full) ? true : null;
  return t.a.some((a) => same(typed, a) || sentenceTypo(typed, a)) ? true : null; // null = not clear, compare
}
/** Right, but mistyped: the correct spelling, otherwise null. */
export function slipOf(t, typed) {
  if (!typed || t.options || t.type === 'muster') return null;
  if (t.type === 'luecke') return ['match', 'also'].includes(checkWithAlso(typed, t.a[0], t.a.slice(1))) || same(typed, t.full) ? null : typoOf(typed, t.a[0], t.a.slice(1)) ?? (sentenceTypo(typed, t.full) ? t.full : null);
  return t.a.some((a) => same(typed, a)) ? null : t.a.find((a) => sentenceTypo(typed, a)) ?? null;
}
function remember(t, ok, typed) {
  const m = mem(t.gid);
  m.r = [...m.r, ok ? 1 : 0].slice(-6);
  if (!ok) m.s = Math.max(0, m.s - 1), (m.run = 0);
  else if ((m.run = (m.run ?? 0) + 1) >= 3) (m.s = Math.min(2, m.s + 1)), (m.run = 0);
  m.day = todayKey();
  m.seen = [...(m.seen ?? []), t.key].slice(-4);
  m.u = Date.now();
  markMeta(ROW);
  if (!ok && typed) {
    (S.mistakes ??= []).push({ day: todayKey(), kind: 'grammatik', wrong: typed, right: t.full, context: '', gid: t.gid, stage: S.course.stage });
    markMeta('en-werkstatt');
  }
  save();
}

// ---------- Screen ----------
/** round = { tasks, i, results: { gid: [true, false …] }, right }. frame(sub, html) draws the page, done() goes on. */
export function gramRound(root, round, { frame, done }) {
  const t = round.tasks[round.i];
  if (!t) return done();
  const total = round.tasks.length;
  const p = GRAM[t.gid];
  const typedForm = (ph) => `<form id="f" class="answer" autocomplete="off"><textarea id="t" class="input ta" rows="2" lang="en" aria-label="Deine Antwort" placeholder="${ph}" autocapitalize="off" autocorrect="off" spellcheck="false" enterkeyhint="done"></textarea>
    <button class="btn primary" type="submit">Prüfen</button><button class="btn ghost" type="button" id="dunno">Weiß ich nicht</button></form>`;
  const cues = (xs) => `<p class="gr-cues en">${xs.map((x) => `<span>${esc(x)}</span>`).join('')}</p>`;
  const body = {
    luecke: () => `<div class="card-face en gram-en">${esc(t.q).replace('___', '<span class="gap">＿＿＿</span>')}</div>${t.de ? `<p class="gr-de">${esc(t.de)}</p>` : ''}${t.hint ? cues([t.hint]) : ''}`,
    muster: () => `<div class="card-face gram-de">${esc(t.de)}</div>`,
    satz: () => `<div class="card-face gram-de">${esc(t.q)}</div>`,
    u: () => `<div class="card-face en gram-en">${esc(t.q)}</div><p class="gr-why"><b>${esc(t.hint)}</b></p>${t.de ? `<p class="gr-de">${esc(t.de)}</p>` : ''}`,
    s: () => `${cues(t.q.split(' / '))}<p class="gr-de">${esc(t.de)}</p>`,
    f: () => `<div class="gram-chat"><span class="gram-who">B</span><p class="en">${esc(t.q)}</p></div><p class="gr-de">Gesucht: ${esc(t.de)}</p>`,
    r: () => `<div class="card-face gram-de">${esc(t.q)}</div><p class="gr-why"><b>${esc(t.hint)}</b></p>`,
    t: () => `<div class="gr-table">${t.q.split(' / ').map((x) => { const [k, v] = x.split('='); return `<div><span>${esc(k)}</span><b class="en">${esc(v)}</b></div>`; }).join('')}</div><p class="gr-why"><b>${esc(t.hint)}</b></p><p class="gr-de">${esc(t.de)}</p>`,
  }[t.type]();
  root.innerHTML = frame(`${round.i + 1}/${total}`, `
    <p class="gram-tag">${t.again ? 'Noch einmal' : 'Übungsrunde'} · ${NAME[t.type]}</p>
    <p class="hint">${TASK[t.type]}</p>${body}
    <div id="do">${t.type === 'muster' ? '<div class="gram-built en" id="built"></div><div class="gram-tiles en" id="tiles"></div><button class="btn ghost wide" id="dunno">Weiß ich nicht</button>'
      : t.options ? '' : typedForm(t.type === 'luecke' ? 'Nur das fehlende Stück' : 'Auf Englisch')}</div>
    <div id="ans"></div>`);
  window.scrollTo(0, 0);
  const box = root.querySelector('#do'), ans = root.querySelector('#ans');

  let settled = false;
  const settle = (ok, typed) => {
    if (settled) return;
    settled = true;
    if (!t.again) {
      remember(t, ok, typed);
      (round.results[t.gid] ??= []).push(ok);
      if (ok) round.right += 1;
      else round.tasks.push({ ...t, again: true });
    }
  };
  const next = () => ((round.i += 1), gramRound(root, round, { frame, done }));
  const others = t.a.slice(1).filter((x) => t.type !== 'luecke' && x !== t.full);
  /** ok: true, false or null = the learner compares and decides. */
  const show = (ok, typed = '') => {
    const u = textUrl(t.full), slip = ok ? slipOf(t, typed) : null;
    if (ok !== null) settle(ok, typed);
    ans.innerHTML = `<div class="card-back gram-sol">
        <p class="gram-verdict ${ok ? 'ok' : ok === false ? 'off' : ''}">${ok ? 'Richtig.' : ok === false ? 'So ist es richtig:' : 'Vergleich mit der Lösung:'}</p>
        ${slip ? `<p class="small">Nur vertippt, das zählt nicht als Fehler. So schreibt man es: <b class="en">${esc(slip)}</b></p>` : ''}
        ${ok === null ? `<div class="gr-line"><span>Dein Satz</span><div class="en">${esc(typed)}</div></div><div class="gr-line"><span>Lösung</span><div class="en">${esc(t.full)}</div></div>` : `<div class="en">${esc(t.full)}</div>`}
        ${others.length ? `<div class="gr-line"><span>Auch richtig</span>${others.map((x) => `<div class="en gr-also">${esc(x)}</div>`).join('')}</div>` : ''}
        <details><summary>${esc(p.name)}</summary><p>${esc(p.erklaerung ?? p.kurz)}</p></details>
      </div>
      ${u ? '<button class="btn ghost" id="hear">▶︎ Anhören</button>' : ''}
      ${ok === null ? '<p class="small">Es zählen die Grammatik und der Sinn. Ein Tippfehler oder ein anderes passendes Wort ist kein Fehler.</p><div class="row"><button class="btn ghost" id="no">War falsch</button><button class="btn primary" id="yes">War richtig</button></div>' : '<button class="btn primary wide" id="next">Weiter</button>'}`;
    if (u && ok !== null) play(u);
    ans.querySelector('#hear')?.addEventListener('click', () => play(u));
    ans.querySelector('#next')?.addEventListener('click', next);
    ans.querySelector('#yes')?.addEventListener('click', () => (settle(true, typed), next()));
    ans.querySelector('#no')?.addEventListener('click', () => (settle(false, typed), next()));
    ans.scrollIntoView({ block: 'nearest' });
  };

  if (t.options) {
    const opts = shuffle(t.options);
    box.innerHTML = `<div class="gram-opts en">${opts.map((o, i) => `<button class="gram-opt" data-o="${i}">${esc(o)}</button>`).join('')}</div>`;
    box.querySelectorAll('[data-o]').forEach((b) => b.addEventListener('click', () => {
      const pick = opts[Number(b.dataset.o)];
      box.querySelectorAll('[data-o]').forEach((y) => { const o = opts[Number(y.dataset.o)]; y.disabled = true; y.classList.add(o === t.a[0] ? 'right' : o === pick ? 'wrong' : 'dim'); });
      show(pick === t.a[0], pick === t.a[0] ? '' : t.q.replace('___', pick));
    }));
    return;
  }
  const giveUp = () => (box.remove(), show(false));
  box.querySelector('#dunno').addEventListener('click', giveUp);
  if (t.type === 'muster') {
    const words = t.full.split(' ');
    const pool = shuffle(words.map((w) => ({ w }))), built = [];
    const draw = () => {
      box.querySelector('#built').innerHTML = built.map((x, k) => `<button class="gram-tile on" data-k="${k}">${esc(x.w)}</button>`).join('') || '<span class="muted">Tippe die Wörter an</span>';
      box.querySelector('#tiles').innerHTML = pool.map((x, k) => `<button class="gram-tile" data-p="${k}">${esc(x.w)}</button>`).join('');
      box.querySelectorAll('[data-k]').forEach((b) => b.addEventListener('click', () => (pool.push(built.splice(Number(b.dataset.k), 1)[0]), draw())));
      box.querySelectorAll('[data-p]').forEach((b) => b.addEventListener('click', () => {
        built.push(pool.splice(Number(b.dataset.p), 1)[0]);
        if (pool.length) return draw();
        const typed = built.map((x) => x.w).join(' ');
        box.remove();
        show(judge(t, typed), typed);
      }));
    };
    return draw();
  }
  const inp = box.querySelector('#t');
  setTimeout(() => focusTop(inp), 50);
  inp.addEventListener('keydown', (e) => { if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); box.querySelector('#f').requestSubmit(); } });
  box.querySelector('#f').addEventListener('submit', (e) => {
    e.preventDefault();
    const v = inp.value.trim();
    if (!v) return inp.focus();
    box.remove();
    show(judge(t, v), v);
  });
}
