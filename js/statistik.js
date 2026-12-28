// Statistics: new words per day against the goal, how firmly the words sit, answers, grammar, hard words.
// Everything is counted from cards and blocks, which are synced, so all devices show the same numbers.
import { S } from './store.js';
import { words, learnedOn, reverse, wordGoal, isGrammar, isLearning, plain } from './cards.js';
import { GRAM, today, todayKey } from './content.js';
import { addDays } from './scheduler.js';
import { week, weekCount, activeDay, stamps, GOAL } from './reise.js';
import { esc } from './ui.js';

let back = 0; // weeks before the current one
let picked = null; // day whose words are listed

const SAFE = 7; // days
const nice = (key) => new Date(key + 'T12:00').toLocaleDateString('de-DE', { day: 'numeric', month: 'numeric' });
const long = (key) => new Date(key + 'T12:00').toLocaleDateString('de-DE', { weekday: 'long', day: 'numeric', month: 'long' });
const plural = (n, one, many) => `${n} ${n === 1 ? one : many}`;
const head = (c, side) => esc(plain((String(c?.[side] ?? '').match(/<b>(.*?)<\/b>/) ?? [])[1] ?? ''));
const pair = (c) => `<li><b class="en" lang="en">${head(c, 'front')}</b><span>${head(c, 'back')}</span></li>`;

/** 1 = just begun, 2 = on the way, 3 = safe: both directions rest for at least seven days. */
function level(c) {
  if (isLearning(c)) return 1;
  const p = reverse(c);
  return [c, p].every((x) => x?.state === 'review' && (x.ivl ?? 0) >= SAFE) ? 3 : 2;
}

export function renderStatistik(root) {
  const known = words().filter((c) => c.state !== 'new');
  const byDay = {};
  for (const c of known) (byDay[learnedOn(c)] ??= []).push(c);
  const now = todayKey();
  const lv = [1, 2, 3].map((n) => known.filter((c) => level(c) === n).length);
  const days = Object.keys({ ...S.blocks, ...S.log.days }).filter(activeDay).length;
  const all = (byDay[now] ?? []).length;

  // answers of the last four weeks
  const from = addDays(today().getTime(), -28);
  const rec = Object.entries(S.blocks).filter(([d, b]) => new Date(d + 'T12:00').getTime() >= from && b.recall?.reviews).map(([, b]) => b.recall);
  const reviews = rec.reduce((n, b) => n + b.reviews, 0);
  const right = rec.reduce((n, b) => n + (b.right ?? 0), 0);

  const gram = Object.values(S.cards).filter((c) => isGrammar(c) && c.state !== 'new');
  const gramSafe = gram.filter((c) => c.state === 'review' && (c.ivl ?? 0) >= SAFE).length;
  const hard = known.map((c) => [c, (c.lapses ?? 0) + (reverse(c)?.lapses ?? 0)]).filter(([, n]) => n).sort((a, b) => b[1] - a[1]).slice(0, 6);
  const oldest = Object.keys(byDay).sort()[0];

  root.innerHTML = `
    <header class="bar"><a class="back" href="#/" aria-label="Zurück">‹</a><div class="bar-title">Statistik</div><div class="bar-meta"></div></header>
    <main class="ws">
      <section class="st-nums" aria-label="Überblick">
        <div class="st-num"><b>${all}</b><span>neue Wörter heute, Ziel ${wordGoal()}</span></div>
        <div class="st-num"><b>${known.length}</b><span>${known.length === 1 ? 'Wort' : 'Wörter'} insgesamt</span></div>
        <div class="st-num"><b>${weekCount()}</b><span>${weekCount() === 1 ? 'Lerntag' : 'Lerntage'} diese Woche, Ziel ${GOAL}</span></div>
        <div class="st-num"><b>${days}</b><span>${days === 1 ? 'Lerntag' : 'Lerntage'} insgesamt</span></div>
      </section>
      <section class="panel" id="wk"></section>
      <section class="panel">
        <p class="eyebrow">Wie gut die Wörter sitzen</p>
        ${known.length ? `
        <div class="st-bar" aria-hidden="true">${lv.map((n, i) => (n ? `<i class="st-c${i + 1}" style="flex:${n}"></i>` : '')).join('')}</div>
        <ul class="st-key">
          ${['Gerade gelernt', 'Auf dem Weg', 'Sicher'].map((t, i) => `<li><i class="st-c${i + 1}"></i>${t}<b>${lv[i]}</b></li>`).join('')}
        </ul>
        <p class="small">Sicher ist ein Wort, wenn du es in beide Richtungen kannst und es erst nach einer Woche oder später wiederkommt.</p>` : '<p class="small">Sobald du die ersten Wörter gelernt hast, siehst du hier, wie gut sie sitzen.</p>'}
      </section>
      <section class="panel">
        <p class="eyebrow">Abrufen und Grammatik</p>
        <ul class="st-key">
          <li>Gewusst in den letzten vier Wochen<b>${reviews ? `${Math.round((right / reviews) * 100)} %` : '–'}</b></li>
          <li>Beantwortete Karten in dieser Zeit<b>${reviews}</b></li>
          <li>Begonnene Grammatikthemen<b>${gram.length} von ${Object.keys(GRAM).length}</b></li>
          <li>Davon sicher<b>${gramSafe}</b></li>
          <li>Gespräche mit ChatGPT<b>${Object.values(S.talks ?? {}).filter((t) => !t.deleted).length}</b></li>
          <li>Stempel<b>${Object.keys(stamps()).length}</b></li>
        </ul>
      </section>
      ${hard.length ? `<section class="panel"><p class="eyebrow">Diese Wörter vergisst du öfter</p><ul class="st-list">${hard.map(([c]) => pair(c)).join('')}</ul></section>` : ''}
    </main>`;

  const box = root.querySelector('#wk');
  const draw = () => {
    const w = week(new Date(addDays(today().getTime(), -7 * back)));
    const goal = wordGoal();
    const n = (d) => (byDay[d.key] ?? []).length;
    const max = Math.max(goal * 1.25, ...w.map(n)); // the goal line never touches the top edge
    const pct = (v) => (v / max) * 86; // room for the number above the bar
    const sum = w.reduce((a, d) => a + n(d), 0);
    const list = picked && w.some((d) => d.key === picked) ? byDay[picked] ?? [] : null;
    box.innerHTML = `
      <div class="st-head">
        <button class="st-nav" id="prev" aria-label="Woche davor" ${oldest && oldest < w[0].key ? '' : 'disabled'}>‹</button>
        <p><b>Neue Wörter pro Tag</b><br><span class="small">${back ? `${nice(w[0].key)} bis ${nice(w[6].key)}` : 'Diese Woche'}: ${sum}</span></p>
        <button class="st-nav" id="fwd" aria-label="Woche danach" ${back ? '' : 'disabled'}>›</button>
      </div>
      <div class="st-chart">
        ${w.map((d) => `<button class="st-day" data-day="${d.key}" aria-pressed="${d.key === picked}" aria-label="${long(d.key)}: ${plural(n(d), 'neues Wort', 'neue Wörter')}" ${d.future ? 'disabled' : ''}>${n(d) ? `<b>${n(d)}</b><i style="height:${pct(n(d))}%"></i>` : ''}</button>`).join('')}
        <div class="st-goal" style="bottom:${pct(goal)}%"><span>Ziel<br>${goal}</span></div>
      </div>
      <div class="st-days" aria-hidden="true">${w.map((d) => `<span class="${d.today ? 'now' : ''}">${d.label}</span>`).join('')}</div>
      ${list ? `<p style="margin:18px 0 0"><b>${long(picked)}</b></p>${list.length ? `<ul class="st-list">${list.map(pair).join('')}</ul>` : '<p class="small">An diesem Tag kamen keine neuen Wörter dazu.</p>'}` : '<p class="small">Tipp auf einen Tag, dann siehst du seine Wörter.</p>'}`;
    box.querySelector('#prev').addEventListener('click', () => ((back += 1), (picked = null), draw()));
    box.querySelector('#fwd').addEventListener('click', () => ((back -= 1), (picked = null), draw()));
    box.querySelectorAll('[data-day]').forEach((b) => b.addEventListener('click', () => ((picked = picked === b.dataset.day ? null : b.dataset.day), draw())));
  };
  back = 0;
  picked = null;
  draw();
}
