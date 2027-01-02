// Course content: stages (content/etappen/NN.json), grammar (content/grammatik.json), extra cards (content/extras.json),
// and the plan of the five learning days of a stage.
import { S, save } from './store.js';
import { dayKey, addDays } from './scheduler.js';

const params = new URLSearchParams(location.search);
/** ?datum=YYYY-MM-DD simulates another day (testing only). */
export function today() {
  const d = params.get('datum');
  if (d && /^\d{4}-\d{2}-\d{2}$/.test(d)) {
    const [y, m, dd] = d.split('-').map(Number);
    return new Date(y, m - 1, dd, new Date().getHours(), new Date().getMinutes());
  }
  return new Date();
}
export const todayKey = () => dayKey(today().getTime());

const get = (path, fallback) => fetch(path).then((r) => (r.ok ? r.json() : fallback)).catch(() => fallback);
let index = { etappen: [], route: [] };
export let GRAM = {}; // id → pattern
export let EXTRAS = [];
export let AUCH = { wort: {}, satz: {} }; // other correct answers: slug → [...], „sentence|gap“ → [...] (tools/inhalt/auch.py)
export let ECHT = {}; // word of an answer → real English words one letter away, to tell a typo from another word (tools/build.py)
export let RUNDE = {}; // tasks of the grammar round: pattern id → [...] (tools/inhalt/runde.py)
export let ITEMS = null; // placement test
const cache = {};

export async function loadContent() {
  get('content/echt.json', {}).then((e) => (ECHT = e)); // in the background, never holds up the start
  const [i, g, x, a, r] = await Promise.all([get('content/index.json', index), get('content/grammatik.json', { patterns: [] }), get('content/extras.json', []), get('content/auch.json', AUCH), get('content/runde.json', {})]);
  RUNDE = r;
  index = i;
  GRAM = Object.fromEntries(g.patterns.map((p) => [p.id, p]));
  EXTRAS = x;
  AUCH = a;
}
export const loadTest = async () => (ITEMS ??= await get('content/test.json', null));
export const loadIndex = async () => index;
export async function loadStage(nr) {
  const e = index.etappen.find((x) => x.nr === nr);
  if (!e) return null;
  return (cache[nr] ??= await get('content/' + e.file, null));
}

// ---------- Learning days instead of weekdays ----------
// A stage has five learning days. A day counts from the first finished block; whoever pauses goes on with the next one.
export const DAYS_PER_STAGE = 5;
export const STAGES = () => index.etappen.map((e) => e.nr);
const hasStage = (nr) => index.etappen.some((e) => e.nr === nr);
/** The order of the course is the order in index.json: 101, 102 (beginners), 1, 2 … 24. */
const after = (nr) => STAGES()[STAGES().indexOf(nr) + 1] ?? null;
export const stageLevel = (nr) => index.route.find((r) => r.nr === nr)?.level ?? null;
const bumpCourse = () => {
  S.course.updatedAt = Date.now();
  (S.sync.dirtyMeta ??= {})['en-profil'] = true;
  save();
};
/** Moves on to the next stage once all five days are done and a new day has begun. */
function advance() {
  const c = S.course;
  if (c.days.length < DAYS_PER_STAGE || c.days.includes(todayKey()) || !after(c.stage)) return;
  c.history[c.stage] = c.days;
  c.stage = after(c.stage);
  c.days = [];
  bumpCourse();
}
/** Index (0–4) of today's learning day. */
export function dayIndex() {
  advance();
  const { days } = S.course;
  const i = days.indexOf(todayKey());
  return i >= 0 ? i : Math.min(days.length, DAYS_PER_STAGE - 1);
}
/** Called when a block is finished: today becomes a learning day of the stage. */
export function commitDay() {
  advance();
  const c = S.course;
  if (c.days.includes(todayKey()) || c.days.length >= DAYS_PER_STAGE) return;
  c.days.push(todayKey());
  bumpCourse();
}
export function goToStage(nr) {
  if (!hasStage(nr)) return;
  const c = S.course;
  if (c.days.length) c.history[c.stage] = c.days;
  c.stage = nr;
  c.days = [];
  bumpCourse();
}
export async function currentStage() {
  advance();
  return loadStage(S.course.stage);
}

export const EXERCISES = {
  words: 'Neue Wörter',
  dialog: 'Hördialog',
  cloze: 'Lückentext',
  workshop: 'Eigene Sätze',
  choice: 'Wortwahl',
  shadow: 'Nachsprechen',
  talk: 'Frei erzählen',
};
/** Workshop steps of a learning day, new words every day (cards.js, wordsOfToday) (order and amounts are a proposal, not evidence). */
export function stepsFor(i = dayIndex()) {
  return [
    [['words', 0], ['dialog']],
    [['words', 1], ['cloze'], ['workshop', 1]],
    [['words', 2], ['choice'], ['workshop', 2]],
    [['words', 3], ['cloze', 'fehler'], ['talk']],
    [['words', 4], ['dialog'], ['shadow']],
  ][i];
}
export { addDays };
