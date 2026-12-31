// Travel map: one stop per stage. A stamp needs the check on learning day 5 (speaking station, self-assessment).
// Weekly goal instead of a daily streak; a missed day costs nothing (R60, R61).
import { S, save } from './store.js';
import { loadIndex, loadStage, currentStage, goToStage, today, todayKey } from './content.js';
import { dayKey, addDays } from './scheduler.js';
import { markMeta } from './sync.js';
import { esc, toast } from './ui.js';
import { stageLabel, stageShort } from './niveau.js';

export const GOAL = 4;
const R = () => (S.reise ??= { stamps: {}, reviews: {}, anchors: {}, updatedAt: 0 });
const touch = () => {
  R().updatedAt = Date.now();
  save();
  markMeta('en-reise');
};

/** Monday (day key) of the week of d. */
export function weekKey(d = today()) {
  const t = d.getTime();
  return dayKey(addDays(t, -((d.getDay() + 6) % 7)));
}

/** A day counts when any block is done or any card was reviewed (the 5-minute version counts too). */
export function activeDay(day) {
  const b = S.blocks?.[day] ?? {};
  return Object.values(b).some((x) => x.done) || (S.log?.days?.[day] ?? 0) > 0;
}

/** Days Mon–Sun of the week with their state. */
export function week(d = today()) {
  const mon = new Date(weekKey(d) + 'T12:00');
  const now = todayKey();
  return Array.from({ length: 7 }, (_, i) => {
    const key = dayKey(addDays(mon.getTime(), i));
    return { key, label: ['Mo', 'Di', 'Mi', 'Do', 'Fr', 'Sa', 'So'][i], active: activeDay(key), today: key === now, future: key > now };
  });
}
export const weekCount = (d) => week(d).filter((x) => x.active).length;

export const stamps = () => R().stamps;
export const anchors = () => R().anchors;

export function setAnchors(a) {
  R().anchors = a;
  touch();
}

/** Called by the speaking station after a passed stage check. */
export function giveStamp(stageNr, session) {
  if (R().stamps[stageNr]) return false;
  R().stamps[stageNr] = { day: todayKey(), session };
  touch();
  return true;
}

export function saveReview(good, change) {
  R().reviews[weekKey()] = { good, change, day: todayKey(), count: weekCount() };
  touch();
}
export const reviewDone = () => !!R().reviews[weekKey()];

/** Merge the synced meta row: stamps and reviews are united, anchors follow the newer side. */
export function mergeReise(remote) {
  const r = R();
  let changed = false;
  for (const k of ['stamps', 'reviews'])
    for (const [id, v] of Object.entries(remote?.[k] ?? {}))
      if (!r[k][id]) {
        r[k][id] = v;
        changed = true;
      }
  if ((remote?.updatedAt ?? 0) > r.updatedAt && remote.anchors) {
    r.anchors = remote.anchors;
    r.updatedAt = remote.updatedAt;
    changed = true;
  }
  return changed;
}

// ---------- pages ----------

export async function renderReise(root, arg) {
  const idx = await loadIndex();
  const cur = await currentStage();
  const whole = idx.route ?? [];
  // the map begins where this learner began; easier stages are one tap away
  const first = Math.max(0, Math.min(...[S.profile?.startStage, cur?.nr, ...Object.keys(stamps()).map(Number)].map((nr) => whole.findIndex((r) => r.nr === nr)).filter((i) => i >= 0)));
  const from = arg === 'alle' || !Number.isFinite(first) ? 0 : first;
  const route = whole.slice(from);
  if (!location.hash.startsWith('#/reise')) return; // left while loading
  const st = stamps();
  if (arg?.startsWith('stempel/')) return renderNewStamp(root, Number(arg.split('/')[1]));

  const w = week();
  const n = weekCount();
  const weeks = [0, 1, 2, 3].map((i) => weekKey(new Date(addDays(today().getTime(), -7 * i))));
  const goalWeek = (wk) => weekCount(new Date(wk + 'T12:00'));
  const fri = today().getDay() >= 5 || today().getDay() === 0;

  root.innerHTML = `
    <header class="bar"><a class="back" href="#/" aria-label="Zurück">‹</a><div class="bar-title">Deine Reise</div><div class="bar-meta">${Object.keys(st).length}/${route.length}</div></header>
    <main class="ws">
      <section class="panel">
        <p class="eyebrow">Diese Woche, Ziel ${GOAL} Tage</p>
        <div class="weekdots">${w.map((d) => `<span class="wd ${d.active ? 'on' : ''} ${d.today ? 'now' : ''}"><i></i>${d.label}</span>`).join('')}</div>
        <p class="small">${n >= GOAL ? `Wochenziel geschafft: ${n} Tage.` : `${n} von ${GOAL} Tagen. Auch „Nur 5 Minuten“ zählt, ein Fehltag kostet nichts.`}</p>
      </section>

      ${fri && !reviewDone() ? reviewForm() : ''}

      <section>
        <p class="eyebrow">Route: fünf Lerntage pro Etappe</p>
        ${mapSvg(route, st, cur?.nr)}
        <div class="panel hidden" id="stopbox"></div>
        ${from ? '<a class="btn ghost wide" href="#/reise/alle">Auch leichtere Etappen zeigen</a>' : ''}
      </section>

      ${postcards(route, st)}

      <section class="panel">
        <p class="eyebrow">Fortschritt</p>
        <ul class="plain">
          <li>Stempel: <b>${Object.keys(st).length}</b> von ${route.length}</li>
          <li>Aktive Tage der letzten vier Wochen: ${weeks.map((wk) => `<b>${goalWeek(wk)}</b>`).join(', ')}</li>
        </ul>
        <a class="btn ghost wide" href="#/statistik">Mehr in der Statistik</a>
      </section>

      ${reviewList()}
      <a class="btn ghost wide" href="#/anker">Wenn-dann-Pläne ${Object.values(anchors()).some(Boolean) ? 'ändern' : 'festlegen'}</a>
    </main>`;

  root.querySelectorAll('[data-stop]').forEach((g) => g.addEventListener('click', () => openStop(root, Number(g.dataset.stop), cur?.nr)));
  root.querySelector('#rv')?.addEventListener('submit', (e) => {
    e.preventDefault();
    const good = root.querySelector('#good').value.trim();
    const change = root.querySelector('#change').value.trim();
    if (!good && !change) return toast('Schreib wenigstens einen Satz.');
    saveReview(good, change);
    shareWeek(good, change, cur);
    renderReise(root);
  });
  root.querySelector('#share')?.addEventListener('click', () => {
    const r = R().reviews[weekKey()];
    shareWeek(r?.good, r?.change, cur);
  });
}

/** Tap a stop: go there. Lets him repeat a stage or skip an easy one. */
async function openStop(root, nr, curNr) {
  const s = await loadStage(nr);
  if (!s) return;
  const box = root.querySelector('#stopbox');
  box.innerHTML = `<p class="eyebrow">${stageLabel(nr)}, ${s.level}</p><h3>${esc(s.name)}</h3><p>${esc(s.cando)}</p>${nr === curNr ? '<p class="small">Hier bist du gerade.</p>' : '<button class="btn ghost wide" id="goto">Mit dieser Etappe weitermachen</button><p class="small">Dein Lernstand und deine Karten bleiben erhalten.</p>'}`;
  box.classList.remove('hidden');
  box.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
  box.querySelector('#goto')?.addEventListener('click', () => (goToStage(nr), toast('Etappe gewechselt'), (location.hash = '#/')));
}

function reviewForm() {
  return `<form class="panel stack" id="rv">
    <p class="eyebrow">Wochenrückblick</p>
    <label class="small" for="good">Was lief diese Woche gut?</label>
    <textarea class="input ta" id="good" rows="2"></textarea>
    <label class="small" for="change">Was änderst du nächste Woche?</label>
    <textarea class="input ta" id="change" rows="2"></textarea>
    <button class="btn primary wide">Speichern und teilen</button>
  </form>`;
}

function reviewList() {
  const r = R().reviews[weekKey()];
  if (!r) return '';
  return `<section class="panel">
    <p class="eyebrow">Rückblick dieser Woche</p>
    ${r.good ? `<p>Gut: ${esc(r.good)}</p>` : ''}${r.change ? `<p>Nächste Woche: ${esc(r.change)}</p>` : ''}
    <button class="btn ghost" id="share">Nochmal teilen</button>
  </section>`;
}

/** Share text (R64: progress told to someone works better than private progress). */
async function shareWeek(good, change, cur) {
  const n = weekCount();
  const s = Object.keys(stamps()).length;
  const text = [
    `Round Trip, Woche ab ${weekKey().split('-').reverse().slice(0, 2).join('.')}.`,
    `${n} Tage geübt${n >= GOAL ? ', Wochenziel geschafft' : ''}. Stempel: ${s}${cur ? `, gerade ${stageLabel(cur.nr)}: ${cur.name}` : ''}.`,
    good ? `Gut lief: ${good}` : '',
    change ? `Nächste Woche: ${change}` : '',
  ].filter(Boolean).join('\n');
  try {
    if (navigator.share) return await navigator.share({ text });
    await navigator.clipboard.writeText(text);
    toast('Text kopiert.');
  } catch {
    /* share sheet closed */
  }
}

/** Winding route, one stop per stage. */
function mapSvg(route, st, curNr) {
  const W = 335;
  const step = 64;
  const top = 56;
  const H = top + route.length * step + 40;
  const x = (i) => (i % 2 ? W - 92 : 92) + (i % 4 === 1 ? -20 : i % 4 === 3 ? 20 : 0);
  const y = (i) => top + 34 + i * step;
  let d = `M 167 30 C 167 52, ${x(0)} 40, ${x(0)} ${y(0)}`;
  for (let i = 1; i < route.length; i++) d += ` C ${x(i - 1)} ${y(i - 1) + step / 2}, ${x(i)} ${y(i) - step / 2}, ${x(i)} ${y(i)}`;
  const passedIdx = route.reduce((m, r, i) => (st[r.nr] ? i : m), -1);
  const stops = route
    .map((r, i) => {
      const done = !!st[r.nr];
      const now = r.nr === curNr && !done;
      const right = i % 2 === 0;
      const tx = right ? x(i) + 26 : x(i) - 26;
      return `<g data-stop="${r.nr}" tabindex="0" role="button" aria-label="${esc(r.name)}" class="stop ${done ? 'done' : ''} ${now ? 'now' : ''}">
        <circle cx="${x(i)}" cy="${y(i)}" r="${done ? 17 : 13}"/>
        <text class="sn" x="${x(i)}" y="${y(i) + 5}" text-anchor="middle">${done ? '✓' : stageShort(r.nr)}</text>
        <text class="sl" x="${tx}" y="${y(i) - 2}" text-anchor="${right ? 'start' : 'end'}">${esc(r.en)}</text>
        <text class="sd" x="${tx}" y="${y(i) + 15}" text-anchor="${right ? 'start' : 'end'}">${esc(r.name)}${now ? ' (jetzt)' : ''}</text>
      </g>`;
    })
    .join('');
  return `<svg class="map" viewBox="0 0 ${W} ${H}" role="img" aria-label="Reisekarte, ${Object.keys(st).length} von ${route.length} Etappen geschafft">
    <text class="city" x="167" y="22" text-anchor="middle">Start</text>
    <path d="${d}" class="road"/>
    ${passedIdx >= 0 ? `<path d="${d}" class="road done" pathLength="${route.length}" style="stroke-dasharray: ${passedIdx + 1} ${route.length}"/>` : ''}
    ${stops}
    <text class="city" x="167" y="${H - 8}" text-anchor="middle">Ziel</text>
  </svg>`;
}

function postcards(route, st) {
  const got = route.filter((r) => st[r.nr]);
  if (!got.length) return '<p class="small center">Zu jedem Stempel gibt es eine Postkarte auf Englisch.</p>';
  return `<section><p class="eyebrow">Postkarten</p>${got.map((r) => `<a class="pc-link" href="#/reise/stempel/${r.nr}">Postkarte aus ${esc(r.en)} ›</a>`).join('')}</section>`;
}

async function renderNewStamp(root, nr) {
  const stage = await loadStage(nr);
  const s = stamps()[nr];
  const pc = stage?.postcard;
  root.innerHTML = `
    <header class="bar"><a class="back" href="#/reise" aria-label="Zurück">‹</a><div class="bar-title">${stageLabel(nr)}</div><div class="bar-meta"></div></header>
    <main class="ws center">
      ${s ? `<div class="stamp big-stamp">✓</div><h2>${stageLabel(nr)} geschafft</h2><p class="cando">${esc(stage?.cando ?? '')}</p>` : `<p>${stageLabel(nr)} hat noch keinen Stempel.</p>`}
      ${s && pc ? `<article class="postcard">
          <p class="eyebrow">Postkarte aus ${esc(pc.place)}</p>
          <p class="pc-en">${esc(pc.en)}</p>
          <details class="more"><summary>Auf Deutsch</summary><p class="small">${esc(pc.de)}</p></details>
          <ul class="plain small">${pc.words.map((w) => `<li><b>${esc(w.en)}</b> ${esc(w.de)}</li>`).join('')}</ul>
        </article>` : ''}
      <a class="btn primary wide" href="#/reise">Zur Karte</a>
    </main>`;
}

export function renderAnker(root) {
  const a = anchors();
  const f = (id, label, ph) => `<label class="small" for="${id}">${label}</label><input class="input" id="${id}" value="${esc(a[id] ?? '')}" placeholder="${ph}">`;
  root.innerHTML = `
    <header class="bar"><a class="back" href="#/reise" aria-label="Zurück">‹</a><div class="bar-title">Wenn-dann-Pläne</div><div class="bar-meta"></div></header>
    <main class="ws">
      <p class="cando">Ein fester Moment mit Ort und Zeit pro Block hilft mehr als nur eine Uhrzeit. Schreib, wann und wo, z. B. „Wenn ich nach dem Frühstück am Tisch sitze“.</p>
      <form class="stack" id="af">
        ${f('recall', '1. Abrufen: Wenn …', 'ich nach dem Frühstück am Tisch sitze')}
        ${f('grammatik', '2. Grammatik: Wenn …', 'ich nachmittags Kaffee trinke')}
        ${f('werkstatt', '3. Werkstatt: Wenn …', 'ich nach dem Abendessen auf dem Sofa sitze')}
        ${f('sprechen', '4. Sprechen: Wenn …', 'ich allein im Auto oder zu Hause bin')}
        <button class="btn primary wide">Speichern</button>
      </form>
      <p class="small">Die Pläne stehen dann auf der Startseite bei jedem Block. Eine Erinnerung zur passenden Zeit kann eine iPhone-Kurzbefehl-Automation übernehmen.</p>
    </main>`;
  root.querySelector('#af').addEventListener('submit', (e) => {
    e.preventDefault();
    setAnchors(Object.fromEntries(['recall', 'grammatik', 'werkstatt', 'sprechen'].map((k) => [k, root.querySelector('#' + k).value.trim()])));
    toast('Gespeichert');
    location.hash = '#/';
  });
}

