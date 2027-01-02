// Placement test (31.12.2026): five parts from A1 to C2 – words, grammar, writing, listening, reading. Every part rises
// level by level and stops where it gets too hard, so a beginner is not worn out and an advanced learner reaches C2.
// Guessing costs points, „Weiß ich nicht“ does not. Every level gives 0 to 1 point per part, the sum is the level of the
// part; the result is the mean of the parts, at most one level above the weaker of grammar and writing.
// The items have not been calibrated with other learners: a starting point, not a certificate. Saved after every answer.
import { S, save } from './store.js';
import { loadTest, GRAM, todayKey } from './content.js';
import { createProfile } from './start.js';
import { markMeta } from './sync.js';
import { checkWithAlso, isRight } from './cards.js';
import { textUrl, play, stop } from './audio.js';
import { esc, focusTop } from './ui.js';
import { LEVELS, NAME, START, stageLabel } from './niveau.js';

export const VERSION = 2;
export const PARTS = [
  { id: 'words', name: 'Wörter', h: 'Was bedeutet das Wort?', p: 'Es beginnt leicht und wird immer schwerer. Wenn du ein Wort nicht kennst, tipp auf „Weiß ich nicht“. Raten verfälscht das Ergebnis.' },
  { id: 'grammar', name: 'Grammatik', h: 'Was passt in die Lücke?', p: 'Auch hier werden die Sätze immer schwerer. Der Teil endet von selbst, wenn es zu schwierig wird.' },
  { id: 'writing', name: 'Schreiben', h: 'Ergänze die Lücke selbst', p: 'Jetzt gibt es keine Auswahl. Die deutsche Zeile sagt dir, was gemeint ist.' },
  { id: 'listening', name: 'Hören', h: 'Was hörst du?', p: 'Du kannst jede Aufnahme zweimal anhören. Bitte schalte den Ton ein.' },
  { id: 'reading', name: 'Lesen', h: 'Was steht im Text?', p: 'Kurze Texte mit je zwei Fragen, vom einfachen Zettel bis zur Buchkritik.' },
];
const shuffle = (a) => a.map((x) => [Math.random(), x]).sort((p, q) => p[0] - q[0]).map((p) => p[1]);
/** Items of a part as one list; a reading text gives one item per question. */
export const items = (T, id) => (id === 'reading' ? T.reading.flatMap((r) => r.fragen.map((f) => ({ ...f, level: r.level, text: r.text }))) : T[id]);

/** Points of one level in one part, 0–1. a = answers: 1 right, 0 wrong, null „don't know“. Wrong picks cost what guessing brings. */
function credit(list, ans, level, minus) {
  const own = list.map((x, i) => [x, ans[i]]).filter(([x]) => x.level === level);
  const pts = own.reduce((n, [x, a]) => n + (a === 1 ? 1 : a === 0 && minus ? -1 / (x.options.length - 1) : 0), 0) / own.length;
  return Math.max(0, pts);
}
/** After the last item of a level: too hard to go on? */
export function tooHard(list, ans, level, minus) {
  const k = LEVELS.indexOf(level);
  if (k === 0) return false; // one or two slips at the start never end a part
  const c = credit(list, ans, level, minus);
  const few = list.filter((x) => x.level === level).length < 6; // with two or three items a single slip says little
  return c < (few ? 0.1 : 0.34) || (c < 0.55 && credit(list, ans, LEVELS[k - 1], minus) < 0.55);
}
const toLevel = (v) => Math.min(6, Math.max(1, Math.floor((v + 0.15) * 2) / 2));

export function score(T, st) {
  const parts = {}, raw = {};
  for (const { id } of PARTS) {
    raw[id] = LEVELS.reduce((n, l) => n + Math.min(1, credit(items(T, id), st.ans[id] ?? {}, l, id !== 'writing') / 0.8), 0);
    parts[id] = toLevel(raw[id]);
  }
  const mean = Object.values(raw).reduce((a, b) => a + b, 0) / PARTS.length;
  const overall = toLevel(Math.min(mean, Math.min(raw.grammar, raw.writing) + 1));
  // topics that went wrong, easiest first, at most one level above the result
  const weak = [...T.grammar.map((x, i) => [x, st.ans.grammar?.[i]]), ...T.writing.map((x, i) => [x, st.ans.writing?.[i]])]
    .filter(([x, a]) => a !== 1 && a !== undefined && LEVELS.indexOf(x.level) + 1 <= overall + 1 && GRAM[x.gid])
    .sort(([a], [b]) => LEVELS.indexOf(a.level) - LEVELS.indexOf(b.level)).map(([x]) => x.gid);
  return { v: VERSION, parts, raw, overall, weak: [...new Set(weak)] };
}

/** Once per person: whoever still has a result of version 1 gets the new test from the start. Noted in the synced row „en-neu“. */
export const freshTestWaiting = () => !!S.profile?.result && S.profile.result.v !== VERSION && !S.newsSeen?.[FRESH];
const FRESH = 'test-neustart';
export function freshTest() {
  (S.newsSeen ??= {})[FRESH] = Date.now();
  S.test = { v: VERSION, part: 0, i: 0, intro: true, ans: {}, again: !!S.test };
  save();
  markMeta('en-neu');
}

export async function renderTest(root) {
  const T = await loadTest();
  if (!T) return void (root.innerHTML = '<main class="ws"><p>Der Test konnte nicht geladen werden. Bitte prüfe die Internetverbindung.</p></main>');
  if (S.test?.v !== VERSION) S.test = { v: VERSION, part: 0, i: 0, intro: true, ans: {} };
  const st = S.test;
  const go = () => (save(), renderTest(root));
  stop();
  if (st.part >= PARTS.length) return result(root, T, st);
  const P = PARTS[st.part];
  const list = items(T, P.id);
  const ans = (st.ans[P.id] ??= {});
  const nextPart = () => ((st.part += 1), (st.i = 0), (st.intro = true), go());
  if (st.i >= list.length) return nextPart();
  window.scrollTo(0, 0);
  const x = list[st.i];
  root.innerHTML = `
    <header class="bar"><a class="back" href="${S.profile ? '#/konto' : '#/start'}" aria-label="Unterbrechen">‹</a><div class="bar-title">${P.name}</div><div class="bar-meta">Teil ${st.part + 1}/${PARTS.length}</div></header>
    <div class="progress"><span style="width:${((st.part + st.i / list.length) / PARTS.length) * 100}%"></span></div>
    <main class="recall" id="m"></main>`;
  const m = root.querySelector('#m');
  if (st.intro) {
    const before = st.part ? `<p class="lead">Teil ${st.part} ist fertig. Jetzt kommt Teil ${st.part + 1} von ${PARTS.length}: ${P.name}.</p>`
      : st.again ? '<p class="lead">Beim letzten Mal ist der Test nicht bis zum Ende gelaufen. Bitte mach ihn noch einmal von vorn.</p>' : '';
    const note = st.part ? '' : '<p class="small">Der Test hat fünf Teile. Jeder Teil hört auf, sobald es zu schwer wird, das ist so gewollt. Am Ende siehst du dein Ergebnis. Du kannst jederzeit unterbrechen und später weitermachen.</p>';
    m.innerHTML = `${before}<h2>${P.h}</h2><p class="cando">${P.p}</p>${note}<button class="btn primary wide" id="go">Beginnen</button>`;
    return m.querySelector('#go').addEventListener('click', () => ((st.intro = false), go()));
  }
  let answered = false; // a double tap must not answer the next item too
  const answer = (a) => {
    if (answered) return;
    answered = true;
    ans[st.i] = a;
    const last = list[st.i + 1]?.level !== x.level;
    if (last && tooHard(list, ans, x.level, P.id !== 'writing')) return nextPart();
    st.i += 1;
    go();
  };
  const options = (dunno = 'Weiß ich nicht') => {
    const opts = shuffle(x.options);
    m.insertAdjacentHTML('beforeend', `<div class="gram-opts">${opts.map((o, k) => `<button class="gram-opt" data-o="${k}">${esc(o)}</button>`).join('')}</div><button class="btn ghost wide" id="dunno">${dunno}</button>`);
    m.querySelectorAll('[data-o]').forEach((b) => b.addEventListener('click', () => answer(opts[Number(b.dataset.o)] === x.answer ? 1 : 0)));
    m.querySelector('#dunno').addEventListener('click', () => answer(null));
  };
  const gap = (s) => esc(s).replace('___', '<span class="gap">＿＿＿</span>');

  if (P.id === 'words') {
    m.innerHTML = `<div class="card-face en gram-head">${esc(x.en)}</div><p class="en center">${esc(x.ex)}</p>`;
    options();
  } else if (P.id === 'grammar') {
    m.innerHTML = `<div class="card-face en gram-en">${gap(x.en)}</div>`;
    options();
  } else if (P.id === 'writing') {
    m.innerHTML = `<div class="card-face en gram-en">${gap(x.en)}</div><p class="gr-de">${esc(x.de)}</p>${x.hint ? `<p class="gr-cues en"><span>${esc(x.hint)}</span></p>` : ''}
      <form id="f" class="answer" autocomplete="off"><input id="t" class="input" lang="en" aria-label="Deine Antwort" placeholder="Nur das fehlende Stück" autocapitalize="off" autocorrect="off" spellcheck="false" enterkeyhint="done" /><button class="btn primary" type="submit">Weiter</button></form>
      <button class="btn ghost wide" id="dunno">Weiß ich nicht</button>`;
    const t = m.querySelector('#t');
    setTimeout(() => focusTop(t), 50);
    m.querySelector('#dunno').addEventListener('click', () => answer(null));
    m.querySelector('#f').addEventListener('submit', (e) => {
      e.preventDefault();
      if (!t.value.trim()) return t.focus();
      const whole = [x.answer, ...x.auch].some((a) => isRight(checkWithAlso(t.value, x.en.replace('___', a).replace(/ (?=[’'])/g, '')))); // the whole sentence counts too
      answer(whole || isRight(checkWithAlso(t.value, x.answer, x.auch)) ? 1 : 0);
    });
  } else if (P.id === 'listening') {
    const u = textUrl(x.text);
    let left = 2;
    m.innerHTML = `<button class="btn ghost wide" id="hear" ${u ? '' : 'disabled'}>${u ? '▶︎ Anhören' : 'Aufnahme fehlt'}</button><p class="hint">${esc(x.frage)}</p>`;
    m.querySelector('#hear').addEventListener('click', (e) => {
      if (!left) return;
      left -= 1;
      play(u);
      e.currentTarget.textContent = left ? '▶︎ Noch einmal anhören' : 'Zweimal gehört';
      if (!left) e.currentTarget.disabled = true;
    });
    options('Nicht verstanden');
  } else {
    m.innerHTML = `<div class="panel"><p class="en read">${esc(x.text)}</p></div><p class="hint">${esc(x.frage)}</p>`;
    options();
  }
}

const TEXT = {
  1: 'Du stehst am Anfang. Wir beginnen mit den Grundlagen und gehen Schritt für Schritt weiter.',
  2: 'Einfache Situationen klappen schon. Darauf bauen wir auf.',
  3: 'Auf Reisen und in Gesprächen über Vertrautes kommst du zurecht.',
  4: 'Du verstehst auch längere Texte und kannst dich in den meisten Gesprächen gut ausdrücken.',
  5: 'Du verstehst anspruchsvolle Texte und Zwischentöne. Jetzt geht es um Feinheiten.',
  6: 'Du verstehst fast alles, auch Ironie und seltene Wendungen.',
};
/** One row per part with a bar from A1 to C2. */
export const partRows = (parts) => PARTS.map(({ id, name }) => `<div class="lv-row"><span>${name}</span><i aria-hidden="true"><u style="width:${(parts[id] / 6) * 100}%"></u></i><b>${NAME[parts[id]]}</b></div>`).join('');

function result(root, T, st) {
  const r = (st.result ??= score(T, st));
  const start = START[r.overall];
  const running = !!S.profile && (S.course.days.length > 0 || Object.keys(S.course.history ?? {}).length > 0); // test repeated in the middle of the course
  const sorted = PARTS.map((p) => [p.name, r.raw[p.id]]).sort((a, b) => b[1] - a[1]);
  root.innerHTML = `
    <main class="welcome">
      <p class="lead">Dein Ergebnis</p>
      <h1 class="level">${NAME[r.overall]}</h1>
      <p class="lead">${TEXT[Math.floor(r.overall)]}</p>
      <section class="panel"><p class="eyebrow">Von A1 bis C2</p>${partRows(r.parts)}</section>
      ${sorted[0][1] - sorted.at(-1)[1] >= 0.75 ? `<p>Am sichersten bist du beim Teil ${sorted[0][0]}. Am meisten bringt dir gerade Übung beim Teil ${sorted.at(-1)[0]}.</p>` : ''}
      ${r.weak.length ? `<section class="panel"><p><b>Diese Grammatik kommt zuerst dran:</b></p><ul class="plain">${r.weak.slice(0, 5).map((id) => `<li>${esc(GRAM[id].name)}</li>`).join('')}</ul></section>` : ''}
      <button class="btn primary wide" id="ok">${running ? `${stageLabel(S.course.stage)} fortsetzen` : `Mit ${stageLabel(start)} beginnen`}</button>
      ${running && start !== S.course.stage ? `<button class="btn ghost wide" id="jump">Zu ${stageLabel(start)} wechseln</button><p class="small">Deine Karten und dein Fortschritt bleiben in beiden Fällen erhalten.</p>` : ''}
      <p class="small">Der Test zeigt eine Richtung und ist kein Zertifikat. Sprechen misst er nicht. Ist eine Etappe zu leicht oder zu schwer, kannst du auf der Reisekarte wechseln.</p>
    </main>`;
  window.scrollTo(0, 0);
  const take = (keep) => {
    createProfile({ level: NAME[r.overall], startStage: start, gramFirst: r.weak, result: { ...r, day: todayKey() } }, keep);
    S.test = null;
    save();
    location.hash = '#/';
  };
  root.querySelector('#ok').addEventListener('click', () => take(running));
  root.querySelector('#jump')?.addEventListener('click', () => take(false));
}
