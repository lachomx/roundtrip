// Start page: the five learning days of the current stage as a path, four blocks a day, the stage check on day 5
// leads to the station with the stamp. The figure (js/owl.js) stands on the last finished field and hops on.
import { S, block, isTest } from './store.js';
import { vocabDue as dueCards, vocabNew as newToday } from './cards.js';
import { startGrammatik, dueGrammar, newGrammarToday } from './grammatik.js';
import { startRecall } from './recall.js';
import { startWerkstatt } from './werkstatt.js';
import { currentStage, stepsFor, dayIndex, DAYS_PER_STAGE, EXERCISES, GRAM, todayKey, today } from './content.js';
import { getStatus, syncNow } from './sync.js';
import { weekCount, GOAL, anchors, reviewDone, stamps } from './reise.js';
import { createOwl, owlStill } from './eule.js';
import { season, groundDefs, groundPaths, decorate } from './weg.js';
import { newLesson } from './lektionen.js';
import { esc, toast } from './ui.js';
import { stageLabel, stageShort } from './niveau.js';

const DAYS = ['So', 'Mo', 'Di', 'Mi', 'Do', 'Fr', 'Sa'];
const dateTxt = (key) => { const d = new Date(key + 'T12:00'); return `${DAYS[d.getDay()]} ${d.getDate()}.${d.getMonth() + 1}.`; };
const FOCUS = ['Die Etappe beginnt', 'Neue Wörter und eigene Sätze', 'Neue Wörter und Wortwahl', 'Üben, was noch hakt', 'Etappen-Check'];
const KIND = { recall: 'Abrufen', grammatik: 'Grammatik', werkstatt: 'Werkstatt', sprechen: 'Sprechen' };
/** Many cards due (ten new words a day add up after about two weeks): five minutes more. */
const minutesFor = (kind, due) => MINUTES[kind] + (kind === 'recall' && due > 50 ? 5 : 0);
const MINUTES = { recall: 10, grammatik: 10, werkstatt: 15, sprechen: 5 };
const BLOCKS = ['recall', 'grammatik', 'werkstatt', 'sprechen'];

export const ICON = {
  recall: '<svg viewBox="0 0 24 24"><rect x="3.5" y="7" width="13" height="13" rx="3"/><path d="M8 4h9.5A3 3 0 0 1 20.5 7v9.5"/></svg>',
  werkstatt: '<svg viewBox="0 0 24 24"><path d="M4 20l1.2-4.6L15.8 4.8a2 2 0 0 1 2.8 0l.6.6a2 2 0 0 1 0 2.8L8.6 18.8z"/><path d="M13.5 7l3.5 3.5"/></svg>',
  sprechen: '<svg viewBox="0 0 24 24"><path d="M4 6.5A2.5 2.5 0 0 1 6.5 4h11A2.5 2.5 0 0 1 20 6.5v7a2.5 2.5 0 0 1-2.5 2.5H10l-4.5 4v-4A1.5 1.5 0 0 1 4 14.5z"/><path d="M8.5 9.5h7M8.5 12.5h4"/></svg>',
  grammatik: '<svg viewBox="0 0 24 24"><path d="M5 5.5A1.5 1.5 0 0 1 6.5 4H18v14H6.5A1.5 1.5 0 0 0 5 19.5z"/><path d="M5 19.5A1.5 1.5 0 0 0 6.5 21H18v-3"/><path d="M9 8.5h5M9 11.5h3"/></svg>',
  flag: '<svg viewBox="0 0 24 24"><path d="M6 21V4"/><path d="M6 4.5c4-2 6 2 12 0v8c-6 2-8-2-12 0"/></svg>',
  check: '<svg viewBox="0 0 24 24"><path d="M5 12.5l4.5 4.5L19 7.5"/></svg>',
  stamp: '<svg viewBox="0 0 24 24"><circle cx="12" cy="12" r="8.5"/><path d="M8.5 12.2l2.3 2.3 4.7-4.8"/></svg>',
  cards: '<svg viewBox="0 0 24 24"><rect x="3.5" y="7" width="13" height="13" rx="3"/><path d="M8 4h9.5A3 3 0 0 1 20.5 7v9.5"/></svg>',
  info: '<svg viewBox="0 0 24 24"><circle cx="12" cy="12" r="8.5"/><path d="M12 11v5M12 8h.01"/></svg>',
};

const OWL_KEY = isTest ? 'roundtrip-owl-test' : 'roundtrip-owl';
const readOwl = () => { try { return JSON.parse(localStorage.getItem(OWL_KEY)) ?? null; } catch { return null; } };
const writeOwl = (v) => { try { localStorage.setItem(OWL_KEY, JSON.stringify(v)); } catch {} };

let owl = null; // live the owl of the home page
let owlEl = null;

/** Fields of the stage in path order: five learning days. Finished days keep their date, coming days have none. */
function buildNodes(stage) {
  const tKey = todayKey();
  const cur = dayIndex();
  const days = S.course.days;
  const over = days.length >= DAYS_PER_STAGE && !days.includes(tKey); // last stage finished: today is extra practice
  const nodes = [{ kind: 'start', done: true }];
  const groups = [];
  for (let i = 0; i < DAYS_PER_STAGE; i++) {
    const isToday = !over && i === cur;
    const key = days[i] ?? (isToday ? tKey : null);
    groups.push({ nr: i + 1, key, today: isToday, at: nodes.length });
    const isDone = (k) => !!key && !!S.blocks?.[key]?.[k]?.done;
    // done blocks of a day come first, so the figure always stands at the front of what is done
    for (const k of [...BLOCKS].sort((a, b) => isDone(b) - isDone(a))) {
      const done = isDone(k);
      nodes.push({ kind: k, i, day: key, isToday, done, state: done ? 'done' : isToday ? 'today' : key ? 'missed' : 'future', exam: k === 'sprechen' && i === DAYS_PER_STAGE - 1 });
    }
  }
  nodes.push({ kind: 'station', done: !!stamps()[stage.nr] });
  return { nodes, groups };
}

export function renderHome(root) {
  owl?.destroy();
  owl = null;
  const now = today();
  const tKey = todayKey();
  const st = getStatus();
  const nNew = newToday().length;
  const nDue = dueCards().length;
  const wn = weekCount(now);
  const nStamps = Object.keys(stamps()).length;
  const todayDone = BLOCKS.filter((k) => block(tKey, k).done).length;
  const reviewDue = (now.getDay() >= 5 || now.getDay() === 0) && !reviewDone();
  const an = anchors();
  const lesson = newLesson();

  root.innerHTML = `
    <div class="topbar">
      <div class="brand">Round Trip</div>
      <div class="stats">
        <a class="stat" href="#/reise" aria-label="Aktive Tage diese Woche">${ring(wn, GOAL)}<b>${wn}</b><small>/${GOAL}</small></a>
        <a class="stat" href="#/reise" aria-label="Stempel">${ICON.stamp}<b>${nStamps}</b></a>
        <span class="stat" aria-label="Fällige Karten">${ICON.cards}<b>${nDue + nNew}</b></span>
      </div>
    </div>
    <main class="home in-${season()}">
      <section class="stage-card" id="stage">
        <div class="sc-eyebrow">Etappe …</div>
        <div class="sc-title">&nbsp;</div>
      </section>
      <div class="today-line">
        <span><b>Lerntag ${dayIndex() + 1}</b> ${FOCUS[dayIndex()]}</span>
        <span class="tl-count">${todayDone}/${BLOCKS.length}</span>
      </div>
      ${S.test ? '<a class="nudge" href="#/test">' + (S.test.result ? 'Testergebnis ansehen' : 'Einstufungstest fortsetzen') + ' ›</a>' : !S.profile.result ? '<a class="nudge" href="#/test">Einstufungstest machen, 10 bis 25 Minuten ›</a>' : S.profile.result.v !== 2 ? '<a class="nudge" href="#/test">Neuer Einstufungstest für dich ›</a>' : ''}
      ${lesson ? `<a class="nudge" href="#/lektionen/${encodeURIComponent(lesson.id)}">Neu für dich: ${esc(lesson.title)} ›</a>` : ''}
      ${reviewDue ? '<a class="nudge" href="#/reise">Wochenrückblick ist offen, 2 Minuten ›</a>' : ''}
      ${Object.values(an).some(Boolean) || S.profile.result?.v !== 2 || lesson || reviewDue ? '' : '<a class="nudge soft" href="#/anker">Wann übst du am liebsten? Feste Momente festlegen ›</a>'}
      <div class="path" id="path"><div class="path-loading">${owlStill()}</div></div>
      <footer class="foot">${isTest ? '<span class="pill">Testmodus, keine echten Daten</span>' : syncLine(st)}</footer>
    </main>`;
  root.querySelector('#sync')?.addEventListener('click', () => syncNow());

  currentStage().then((stage) => {
    if (!root.querySelector('#path')) return;
    if (!stage) return void (root.querySelector('#path').innerHTML = '<p class="small center">Die Etappe konnte nicht geladen werden. Prüf die Internetverbindung und öffne die App noch einmal.</p>');
    const { nodes, groups } = buildNodes(stage);
    const blocksDone = nodes.filter((n) => KIND[n.kind] && n.done).length;
    const blocksAll = nodes.filter((n) => KIND[n.kind]).length;
    const sc = root.querySelector('#stage');
    sc.innerHTML = `
      <div class="sc-eyebrow">${stageLabel(stage.nr)}, ${stage.level}</div>
      <div class="sc-title"><span class="en">${esc(stage.name)}</span><span class="sc-de">${esc(stage.en)}</span></div>
      <div class="sc-row"><div class="sc-bar"><span style="width:${Math.round((blocksDone / blocksAll) * 100)}%"></span></div><span class="sc-num">${blocksDone}/${blocksAll}</span>
      <button class="sc-info" aria-label="Was du in dieser Etappe lernst">${ICON.info}</button></div>
      <p class="sc-cando hidden">${esc(stage.cando ?? '')}</p>`;
    sc.querySelector('.sc-info').addEventListener('click', () => sc.querySelector('.sc-cando').classList.toggle('hidden'));
    drawPath(root, stage, nodes, groups, { nDue: nDue + nNew, nNew, an });
  });
}

function ring(n, goal) {
  const p = Math.min(1, n / goal);
  const c = 2 * Math.PI * 9;
  return `<svg class="ring" viewBox="0 0 24 24"><circle cx="12" cy="12" r="9" class="ring-bg"/><circle cx="12" cy="12" r="9" class="ring-fg" stroke-dasharray="${(c * p).toFixed(1)} ${c.toFixed(1)}" transform="rotate(-90 12 12)"/></svg>`;
}

// ---------------- Path ----------------
const SIZE = { start: 46, station: 92, block: 66, bonus: 54 };

function drawPath(root, stage, nodes, groups, info) {
  const box = root.querySelector('#path');
  const W = box.clientWidth || 360;
  const cx = W / 2;
  const A = Math.min(96, W * 0.26);
  const pos = [];
  const labels = [];
  const owlAtStart = nodes.every((n, i) => i === 0 || !n.done);
  let y = owlAtStart ? 140 : 50; // room for the owl above the first field only while he stands there
  nodes.forEach((n, i) => {
    const g = groups.find((x) => x.at === i);
    if (g) {
      y += 76;
      labels.push({ g, y: y - 142 }); // above the owl's head when he stands on the first field of the day
    }
    const size = n.kind === 'start' ? SIZE.start : n.kind === 'station' ? SIZE.station : n.bonus ? SIZE.bonus : SIZE.block;
    if (n.kind === 'station') y += 40;
    const x = n.kind === 'station' ? cx : cx + A * Math.sin(i * 0.82 + 0.2);
    pos.push({ x, y, size });
    y += n.kind === 'station' ? 160 : 102;
  });
  const H = y + 10;
  const owlIdx = nodes.reduce((m, n, i) => (n.done ? i : m), 0);
  const nextIdx = nodes.findIndex((n) => n.state === 'today' && !n.done);

  const curve = (pts) => {
    if (pts.length < 2) return '';
    let d = `M${pts[0].x.toFixed(1)},${pts[0].y.toFixed(1)}`;
    for (let i = 0; i < pts.length - 1; i++) {
      const p0 = pts[i - 1] ?? pts[i], p1 = pts[i], p2 = pts[i + 1], p3 = pts[i + 2] ?? p2;
      const c1 = { x: p1.x + (p2.x - p0.x) / 6, y: p1.y + (p2.y - p0.y) / 6 };
      const c2 = { x: p2.x - (p3.x - p1.x) / 6, y: p2.y - (p3.y - p1.y) / 6 };
      d += ` C${c1.x.toFixed(1)},${c1.y.toFixed(1)} ${c2.x.toFixed(1)},${c2.y.toFixed(1)} ${p2.x.toFixed(1)},${p2.y.toFixed(1)}`;
    }
    return d;
  };

  const nodeHtml = (n, i) => {
    const p = pos[i];
    const cls = ['node', `k-${n.kind}`, n.state ?? '', n.done ? 'done' : '', n.bonus ? 'bonus' : '', n.exam ? 'exam' : '', i === nextIdx ? 'next' : ''].join(' ');
    let inner;
    if (n.kind === 'start') inner = ICON.flag;
    else if (n.kind === 'station') inner = `<span class="stamp-txt">${stageShort(stage.nr)}</span><span class="stamp-sub">${n.done ? 'Stempel' : 'Station'}</span>`;
    else inner = ICON[n.kind] + (n.done ? `<span class="badge">${ICON.check}</span>` : '');
    return `<button class="${cls}" data-i="${i}" style="left:${p.x - p.size / 2}px;top:${p.y - p.size / 2}px;width:${p.size}px;height:${p.size}px" aria-label="${esc(label(n, stage))}">${inner}</button>`;
  };

  const when = season();
  box.innerHTML = `
    <svg class="trail s-${when}" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}">
      <defs>
        ${groundDefs(when)}
        ${PRINT_DEFS}
      </defs>
      <g id="banks"></g>
      ${groundPaths(curve(pos), true)}
      ${groundPaths(curve(pos.slice(0, owlIdx + 1)))}
      <path id="line" d="${curve(pos)}" fill="none"/><path id="walked" d="${curve(pos.slice(0, owlIdx + 1))}" fill="none"/>
      <g id="deco"></g>
      <g id="prints"></g>
    </svg>
    ${labels.map(({ g, y: ly }) => `<div class="day-label ${g.today ? 'now' : ''}" style="top:${ly}px"><span class="dl-txt">Tag ${g.nr}${g.today ? ', heute' : g.key ? `, ${dateTxt(g.key)}` : ''}</span></div>`).join('')}
    ${nodes.map(nodeHtml).join('')}
    ${nextIdx >= 0 ? `<div class="go-chip" style="left:${pos[nextIdx].x}px;top:${pos[nextIdx].y + pos[nextIdx].size / 2 + 8}px">Los</div>` : ''}
    <div class="owl-stage" id="owl"></div>
    <div class="pop hidden" id="pop"></div>`;
  box.style.height = H + 'px';

  const free = (x, y, room) => x > room && x < W - room && y > 12 && y < H - 12 && !pos.some((p) => Math.hypot(p.x - x, p.y - y) < p.size / 2 + room + 4)
    && !labels.some((l) => Math.abs(l.y + 14 - y) < 14 + room) && !(nextIdx >= 0 && Math.abs(pos[nextIdx].x - x) < 34 + room && Math.abs(pos[nextIdx].y + pos[nextIdx].size / 2 + 22 - y) < 16 + room);
  decorate(when, box.querySelector('#line'), box.querySelector('#banks'), box.querySelector('#deco'), free, stage.nr);

  const freshFrom = stampPrints(box, pos, nodes, owlIdx);

  box.querySelectorAll('.node').forEach((b) => b.addEventListener('click', (e) => { e.stopPropagation(); openPop(box, stage, nodes, pos, Number(b.dataset.i), info); }));
  box.addEventListener('click', () => box.querySelector('#pop').classList.add('hidden'));

  // the owl: from where he stood last time, hop field by field to the newest one
  owlEl = box.querySelector('#owl');
  const saved = readOwl();
  const fromIdx = saved && saved.stage === stage.nr && saved.idx <= owlIdx ? saved.idx : owlIdx;
  placeOwl(pos[fromIdx]);
  // prints the owl has not walked yet stay hidden until he lands on them
  const hidden = [...box.querySelectorAll('.print')].filter((el) => Number(el.dataset.l) > freshFrom(fromIdx));
  hidden.forEach((el) => el.classList.add('hidden-print'));
  const focusIdx = nextIdx >= 0 ? nextIdx : owlIdx;
  const scrollTo = (i, smooth) => window.scrollTo({ top: Math.max(0, box.getBoundingClientRect().top + scrollY + pos[i].y - innerHeight * 0.5), behavior: smooth ? 'smooth' : 'auto' });
  // start with the owl and today's next field both in view where possible
  const focusY = box.getBoundingClientRect().top + scrollY + pos[focusIdx].y;
  if (focusY < innerHeight - 130) window.scrollTo({ top: 0 }); // first station fits on the screen: keep the stage card visible
  else window.scrollTo({ top: Math.max(0, box.getBoundingClientRect().top + scrollY + (pos[fromIdx].y + pos[focusIdx].y) / 2 - innerHeight * 0.5) });
  createOwl(owlEl).then(async (p) => {
    if (!owlEl?.isConnected) return p.destroy();
    owl = p;
    if (!saved) await p.drop();
    if (fromIdx < owlIdx) {
      await wait(350);
      const way = box.querySelector('#walked');
      for (let i = fromIdx + 1; i <= owlIdx; i++) {
        if (!owlEl?.isConnected) return;
        await walk(p, way, freshFrom(i - 1), freshFrom(i), pos[i - 1], pos[i], hidden, box);
        p.face(0);
        await wait(420); // short stop on every field
      }
      burst(box, pos[owlIdx]);
      const n = nodes[owlIdx];
      const hops = owlIdx - fromIdx;
      toast(n.kind === 'station' ? `Stempel für ${stageLabel(stage.nr)}!` : hops === 1 ? 'Geschafft, ein Feld weiter' : `Geschafft, ${hops} Felder weiter`);
      await p.cheer();
      scrollTo(focusIdx, true);
    }
    writeOwl({ stage: stage.nr, idx: owlIdx });
  });
}

// ---------------- owl tracks along the path ----------------
// One pair of feet per hop. Owls stand with two toes to the front, one to the side and one to the back.
const PRINT_DEFS = `
  <symbol id="owl-foot" viewBox="-10 -10 20 20" overflow="visible">
    <path d="M0 1.5L-2.6 -6.6M0 1.5L2.9 -6.2M0 1.5L6.4 1.2M0 1.5L-.8 7.4" fill="none" stroke="var(--print)" stroke-width="3" stroke-linecap="round"/>
  </symbol>`;
const STRIDE = 50; // px between two bounds

/** Draws the print groups along the path. Returns fn(idx) → path length at field idx (fresh prints start there). */
function stampPrints(box, pos, nodes, owlIdx) {
  const way = box.querySelector('#walked');
  const g = box.querySelector('#prints');
  const total = way?.getTotalLength?.() ?? 0;
  // path length at each field: walk the path and note where it passes closest to the field
  const lenAt = [0];
  let probe = 0;
  for (let i = 1; i <= owlIdx; i++) {
    let best = probe, bestD = Infinity;
    for (let l = probe; l <= total; l += 3) {
      const p = way.getPointAtLength(l);
      const d = Math.hypot(p.x - pos[i].x, p.y - pos[i].y);
      if (d < bestD) { bestD = d; best = l; }
      else if (d > bestD + 40) break;
    }
    lenAt[i] = probe = best;
  }
  let html = '';
  for (let l = STRIDE * 0.8; l < total - 18; l += STRIDE) {
    // keep the field circles clear
    if (pos.some((p, i) => i <= owlIdx && Math.abs(lenAt[i] - l) < p.size / 2 + 4)) continue;
    const a = way.getPointAtLength(l), b = way.getPointAtLength(Math.min(total, l + 1));
    const deg = (Math.atan2(b.y - a.y, b.x - a.x) * 180) / Math.PI + 90;
    const wob = (Math.sin(l * 0.37) * 6).toFixed(1); // not ruler-straight
    html += `<g class="print" data-l="${l.toFixed(0)}" transform="translate(${a.x.toFixed(1)} ${a.y.toFixed(1)}) rotate(${(deg + Number(wob)).toFixed(1)})">
      <use href="#owl-foot" x="1.5" y="-8" width="17" height="17"/><use href="#owl-foot" x="1.5" y="-8" width="17" height="17" transform="scale(-1 1)"/></g>`;
  }
  g.innerHTML = html;
  return (idx) => lenAt[idx] ?? 0;
}


const wait = (ms) => new Promise((r) => setTimeout(r, ms));
const easeInOut = (t) => (t < 0.5 ? 2 * t * t : 1 - (-2 * t + 2) ** 2 / 2);

/**
 * the owl walks from field a to field b along the path in small hops (about one print stride each),
 * with a breath between hops. He moves only while airborne, turns towards where he is going, and the prints
 * of each hop appear when he lands. Feet start on the top edge of field a and end on the top edge of field b.
 */
async function walk(p, way, l0, l1, a, b, hidden, box) {
  const dist = Math.max(1, l1 - l0);
  const steps = Math.max(2, Math.round(dist / STRIDE));
  const HOP = 640;
  for (let k = 0; k < steps; k++) {
    if (!owlEl?.isConnected) return;
    const from = l0 + (dist * k) / steps, to = l0 + (dist * (k + 1)) / steps;
    const lift0 = k === 0 ? a.size / 2 : 0, lift1 = k === steps - 1 ? b.size / 2 : 0;
    const pa = way.getPointAtLength(from), pb = way.getPointAtLength(to);
    const dx = pb.x - pa.x;
    if (Math.abs(dx) > 4) p.face(Math.sign(dx) * Math.min(1, Math.abs(dx) / 30));
    const r = box.getBoundingClientRect().top + pb.y;
    if (r < 150 || r > innerHeight - 170) window.scrollBy({ top: r - innerHeight * 0.5, behavior: 'smooth' }); // follow the owl
    const t0 = performance.now();
    const hop = p.hop(HOP, 0.7);
    await new Promise((res) => {
      const tick = (now) => {
        const q = Math.min(1, (now - t0) / HOP);
        const m = easeInOut(Math.min(1, Math.max(0, (q - 0.2) / 0.62))); // travel during the airborne part
        const pt = way.getPointAtLength(from + (to - from) * m);
        const lift = lift0 + (lift1 - lift0) * m;
        owlEl.style.transition = 'none';
        owlEl.style.transform = `translate(${pt.x - OWL_W / 2}px, ${pt.y - lift - OWL_H + 28}px)`;
        if (q < 1 && owlEl?.isConnected) requestAnimationFrame(tick);
        else res();
      };
      requestAnimationFrame(tick);
      setTimeout(res, HOP + 120); // hidden tab: no frames
    });
    await hop;
    owlEl.style.transform = `translate(${pb.x - OWL_W / 2}px, ${pb.y - lift1 - OWL_H + 28}px)`; // land exactly, even without frames
    hidden.filter((el) => Number(el.dataset.l) <= to + 4).forEach((el) => {
      if (el.classList.contains('hidden-print')) { el.classList.remove('hidden-print'); el.classList.add('fresh'); }
    });
    await wait(150 + Math.random() * 120); // little breath, a bit irregular
  }
}
const OWL_W = 100, OWL_H = 125;
function placeOwl(p) {
  owlEl.style.transition = 'none';
  owlEl.style.transform = owlXY(p);
}
// the owl's feet stand on the top edge of the field
const owlXY = (p) => `translate(${p.x - OWL_W / 2}px, ${p.y - p.size / 2 - OWL_H + 28}px)`;

function burst(box, p) {
  const colors = ['#3B5BDB', '#F0C983', '#E8594A', '#15171C', '#9DB2FF'];
  for (let i = 0; i < 18; i++) {
    const s = document.createElement('i');
    s.className = 'spark';
    const a = (i / 18) * Math.PI * 2 + Math.random() * 0.4;
    const r = 50 + Math.random() * 46;
    s.style.cssText = `left:${p.x}px;top:${p.y}px;background:${colors[i % colors.length]};--dx:${(Math.cos(a) * r).toFixed(0)}px;--dy:${(Math.sin(a) * r - 30).toFixed(0)}px;--rot:${Math.round(Math.random() * 360)}deg`;
    box.append(s);
    setTimeout(() => s.remove(), 1000);
  }
}

function label(n, stage) {
  if (n.kind === 'start') return `Start ${stageLabel(stage.nr)}`;
  if (n.kind === 'station') return `Station: ${stage.name}`;
  return `Tag ${n.i + 1}: ${KIND[n.kind]}${n.done ? ', erledigt' : ''}`;
}

function openPop(box, stage, nodes, pos, i, info) {
  const n = nodes[i];
  const p = pos[i];
  const pop = box.querySelector('#pop');
  const W = box.clientWidth;
  const anc = (k) => (info.an[k] ? `<p class="pop-anchor">Wenn ${esc(info.an[k])}</p>` : '');
  let html = '';
  if (n.kind === 'start') {
    html = `<p class="pop-eyebrow">${stageLabel(stage.nr)}, Start</p><h3>${esc(stage.name)}</h3><p>${esc(stage.cando ?? '')}</p>`;
  } else if (n.kind === 'station') {
    html = n.done
      ? `<p class="pop-eyebrow">Station erreicht</p><h3>${esc(stage.name)}</h3><p>Der Stempel ist im Pass, und es gibt eine Postkarte.</p><a class="btn primary wide" href="#/reise/stempel/${stage.nr}">Stempel und Postkarte</a>`
      : `<p class="pop-eyebrow">Station</p><h3>${esc(stage.name)}</h3><p>Nach dem Etappen-Check an Tag 5 gibt es hier den Stempel.</p>`;
  } else {
    const title = `<h3>${n.exam ? 'Etappen-Check' : KIND[n.kind]}</h3>`;
    const eyebrow = `<p class="pop-eyebrow">Tag ${n.i + 1}${n.isToday ? ', heute' : ''}, etwa ${minutesFor(n.kind, n.isToday ? info.nDue : 0)} Minuten</p>`;
    const rest = info.nDue - info.nNew;
    const sub = {
      recall: info.nDue ? [rest ? `${rest} fällig` : '', info.nNew ? `${info.nNew} neu` : ''].filter(Boolean).join(', ') : 'Neue Karten warten',
      werkstatt: stepsFor(n.i).map(([x]) => EXERCISES[x]).join(', '),
      grammatik: n.isToday ? grammatikSub() : 'Neues Thema, Wiederholung, eigener Satz',
      sprechen: n.exam ? 'Gespräch ohne Hilfe, danach schätzt du dich selbst ein' : 'Ein Gespräch laut mitspielen oder mit ChatGPT sprechen',
    }[n.kind];
    if (n.state === 'today') {
      html = `${eyebrow}${title}<p>${esc(sub)}</p>${anc(n.kind)}
        <button class="btn primary wide" id="go">Los geht's</button>
        ${n.kind === 'recall' ? '<button class="btn ghost wide" id="go5">Heute nur 5 Minuten</button>' : ''}`;
    } else if (n.done) {
      html = `${eyebrow}${title}<p class="ok-line">${ICON.check} Erledigt</p>${n.isToday ? `<button class="btn ghost wide" id="${n.kind === 'recall' ? 'go5' : 'go'}">${n.kind === 'recall' ? 'Noch 5 Minuten' : 'Noch einmal'}</button>` : ''}`;
    } else if (n.state === 'missed') {
      html = `${eyebrow}${title}<p>Ausgelassen. Macht nichts, heute geht es weiter.</p>`;
    } else {
      html = `${eyebrow}${title}<p>${esc(sub)}</p><p class="muted">Kommt an Lerntag ${n.i + 1}.</p>`;
    }
  }
  pop.innerHTML = `<span class="pop-arrow"></span>${html}`;
  const pw = Math.min(300, W - 24);
  const left = Math.max(12, Math.min(W - pw - 12, p.x - pw / 2));
  pop.style.cssText = `left:${left}px;top:${p.y + p.size / 2 + 14}px;width:${pw}px`;
  pop.querySelector('.pop-arrow').style.left = `${p.x - left - 9}px`;
  pop.classList.remove('hidden');
  pop.onclick = (e) => e.stopPropagation();
  pop.querySelector('#go')?.addEventListener('click', () => start(n.kind, minutesFor('recall', info.nDue)));
  pop.querySelector('#go5')?.addEventListener('click', () => start('recall', 5));
  const r = pop.getBoundingClientRect();
  if (r.bottom > innerHeight - 90) window.scrollBy({ top: r.bottom - innerHeight + 110, behavior: 'smooth' });
}

function start(kind, min) {
  if (kind === 'recall') return startRecall(min);
  if (kind === 'werkstatt') return startWerkstatt();
  if (kind === 'grammatik') return startGrammatik();
  location.hash = '#/sprechen';
}

function grammatikSub() {
  const id = newGrammarToday();
  const due = dueGrammar().length;
  return [id ? `Neu: ${GRAM[id].name}` : '', due ? `${due} wiederholen` : '', 'eigener Satz'].filter(Boolean).join(', ');
}

function syncLine(st) {
  if (st.state === 'signedOut') return `<a class="pill" href="#/konto">Anmelden, damit dein Lernstand gesichert ist</a>`;
  const when = st.lastSync ? new Date(st.lastSync).toLocaleTimeString('de-DE', { hour: '2-digit', minute: '2-digit' }) : '–';
  const lbl = { syncing: 'Gleicht ab …', error: 'Abgleich fehlgeschlagen', offline: 'Offline' }[st.state] ?? `Abgeglichen ${when}`;
  return `<button class="pill" id="sync">${lbl}</button>`;
}
