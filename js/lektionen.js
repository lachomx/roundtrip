// Personal lessons: written by Claude from the learning data (tools/lernstand.py) and sent into this account as rows
// „en-lektion|<id>“ (text, words, grammar, talk topics, plan) and „en-ton|<id>“ (voice clips, see audio.js).
// Lesson: { id, nr, createdAt, title, text, gut[], ueben[], words[], grammar[], topics[], plan: { newCards, gramFirst[], repeat[], stage, stageWhy } }
import { S, save } from './store.js';
import { GRAM, AUCH, goToStage } from './content.js';
import { hasWord, slug } from './cards.js';
import { markMeta, markChanged } from './sync.js';
import { startWords } from './werkstatt.js';
import { startGrammatik } from './grammatik.js';
import { textUrl, play } from './audio.js';
import { esc, toast } from './ui.js';
import { stageLabel } from './niveau.js';

export const LESSON = 'en-lektion|';
export const lessons = () => Object.values(S.lessons ?? {}).sort((a, b) => b.createdAt - a.createdAt);
const latest = () => lessons()[0] ?? null;
const seen = () => (S.lessonSeen ??= {});
export const newLesson = () => { const l = latest(); return l && !seen()[l.id] ? l : null; };
/** Personal grammar joins the course patterns. Called after loading and whenever a lesson arrives. */
export function registerLessons() {
  for (const l of lessons()) for (const p of l.grammar ?? []) GRAM[p.id] ??= { ...p, nr: 500, personal: true };
  for (const l of lessons()) for (const w of l.words ?? []) if (w.auch?.length) (AUCH.satz[`${w.ex}|${w.gap}`.replace(/'/g, '’')] ??= w.auch), (AUCH.wort[slug(w.en)] ??= w.auch);
}
export const plan = () => latest()?.plan ?? {};
export const lessonTopics = () => latest()?.topics ?? [];
/** Words of the lessons that are not a card yet, newest lesson first. */
export const openWords = () => lessons().flatMap((l) => l.words ?? []).filter((w) => !hasWord(w));

export function mergeLesson(l) {
  if (!l?.id || (S.lessons?.[l.id]?.createdAt ?? 0) >= l.createdAt) return false;
  (S.lessons ??= {})[l.id] = l;
  registerLessons();
  // patterns to repeat become due now, once: a card rated after the lesson was written stays as it is
  for (const gid of l.plan?.repeat ?? []) {
    const c = S.cards['g-' + gid];
    if (c && c.state !== 'new' && c.updatedAt < l.createdAt) {
      c.due = Math.min(c.due, Date.now());
      c.updatedAt = Date.now();
      markChanged(c.id);
    }
  }
  return true;
}
export function mergeSeen(r) {
  let changed = false;
  for (const [k, v] of Object.entries(r ?? {})) if (!seen()[k]) (seen()[k] = v), (changed = true);
  return changed;
}

export function renderLektionen(root, arg) {
  const all = lessons();
  const l = S.lessons?.[decodeURIComponent(arg || '')];
  const bar = (t, back = '#/') => `<header class="bar"><a class="back" href="${back}" aria-label="Zurück">‹</a><div class="bar-title">${t}</div><div class="bar-meta"></div></header>`;
  if (!l) {
    root.innerHTML = `${bar('Deine Lektionen', '#/konto')}<main class="ws">
      <p class="cando">Claude schaut sich regelmäßig an, was schon sitzt und wo es hakt, und schreibt dir dazu neue Wörter und Übungen.</p>
      ${all.length ? `<div class="stack">${all.map((x) => `<a class="pc-link" href="#/lektionen/${encodeURIComponent(x.id)}">${esc(x.title)} ›</a>`).join('')}</div>` : '<p class="small">Noch keine Lektion. Die erste kommt, wenn du angemeldet bist und ein paar Tage geübt hast.</p>'}
    </main>`;
    return;
  }
  if (!seen()[l.id]) { seen()[l.id] = Date.now(); save(); markMeta('en-lektion-status'); }
  const open = l.words.filter((w) => !hasWord(w));
  const gram = (l.grammar ?? []).filter((p) => GRAM[p.id]);
  const say = (t) => (textUrl(t) ? `<button class="icon-btn small" data-say="${esc(t)}" aria-label="Anhören">▶︎</button>` : '');
  const box = (t, xs) => (xs?.length ? `<section class="panel"><p><b>${t}</b></p><ul class="plain">${xs.map((x) => `<li>${esc(x)}</li>`).join('')}</ul></section>` : '');
  root.innerHTML = `${bar('Lektion', '#/lektionen')}<main class="ws">
      <h2>${esc(l.title)}</h2>
      <p class="cando">${esc(l.text)}</p>
      ${box('Das klappt schon', l.gut)}${box('Daran arbeiten wir', l.ueben)}
      <section class="panel"><p><b>${l.words.length} neue Wörter</b></p>
        <ul class="wordlist">${l.words.map((w) => `<li>${say(w.en)}<div><b class="en">${esc(w.en)}</b> ${esc(w.de)}<br><span class="small en">${esc(w.ex)}</span></div></li>`).join('')}</ul></section>
      ${open.length ? `<button class="btn primary wide" id="words">Wörter jetzt lernen</button><p class="small">Oder du wartest: Sie kommen auch nach und nach beim Abrufen.</p>` : '<p class="small">Diese Wörter sind alle in deinen Karten.</p>'}
      ${gram.length ? `<section class="panel"><p><b>Neues Grammatikthema</b></p>${gram.map((p) => `<p><span class="en">${esc(p.name)}</span><br><span class="small">${esc(p.kurz)}</span></p>`).join('')}<button class="btn ghost wide" id="gram">Zur Grammatik</button></section>` : ''}
      ${l.topics?.length ? `<section class="panel"><p><b>Gesprächsthemen für dich</b></p><ul class="plain">${l.topics.map((t) => `<li>${esc(t.title)}</li>`).join('')}</ul><a class="btn ghost wide" href="#/gespraeche">Gespräch beginnen</a></section>` : ''}
      ${l.plan?.stage && l.plan.stage !== S.course.stage && l.id === latest().id ? `<section class="panel"><p><b>Vorschlag: ${stageLabel(l.plan.stage)}</b></p><p>${esc(l.plan.stageWhy ?? '')}</p><button class="btn ghost wide" id="stage">Zu ${stageLabel(l.plan.stage)} wechseln</button></section>` : ''}
    </main>`;
  root.querySelectorAll('[data-say]').forEach((b) => b.addEventListener('click', () => play(textUrl(b.dataset.say))));
  root.querySelector('#words')?.addEventListener('click', () => startWords(open, l.title, `#/lektionen/${encodeURIComponent(l.id)}`));
  root.querySelector('#gram')?.addEventListener('click', () => startGrammatik());
  root.querySelector('#stage')?.addEventListener('click', () => (goToStage(l.plan.stage), toast('Etappe gewechselt'), (location.hash = '#/')));
}
