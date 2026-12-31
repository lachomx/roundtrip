// Cards of the course. Every word gives two cards: EN → DE (understand) and DE → EN (say it, from the next day on).
// Ids are fixed (w-<en>-r / -p, x-…, g-<pattern>), so two devices never create duplicates.
import { S, save, block } from './store.js';
import { newCardFields, addDays, dayKey } from './scheduler.js';
import { markChanged } from './sync.js';
import { GRAM, EXTRAS, AUCH, todayKey, loadStage, STAGES } from './content.js';
import { openWords, plan } from './lektionen.js';

const NEW_WORDS = 10; // new words a day (decided 28.12.2026); a personal lesson may change it
export const wordGoal = () => Math.min(14, Math.max(4, Number(plan().newWords) || NEW_WORDS));
const perDay = () => 2 * wordGoal(); // cards: every word gives one card today and one from tomorrow on
const PERSONAL_PER_DAY = 4;
const EXTRAS_PER_DAY = 3;

export const slug = (s) => s.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
export const isLearning = (c) => c.state === 'learning' || c.state === 'relearning';
export const isGrammar = (c) => c?.kind === 'gram';

function make(id, fields) {
  if (S.cards[id]) return S.cards[id];
  const now = Date.now();
  S.cards[id] = { id, createdAt: now, updatedAt: now, ...newCardFields(), suspended: false, ...fields };
  markChanged(id);
  return S.cards[id];
}
function pair(prefix, w, kind) {
  const esc = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;');
  const en = `<div><b>${esc(w.en)}</b><br>${esc(w.ex)}</div>`;
  const de = `<div><b>${esc(w.de)}</b><br><i>${esc(w.exDe)}</i></div>`;
  const say = w.ex;
  const key = `${prefix}-${slug(w.en)}`;
  const r = make(key + '-r', { kind, dir: 'en-de', front: en, back: de, say, answer: w.de });
  make(key + '-p', { kind, dir: 'de-en', front: de, back: en, say, answer: w.en, due: addDays(Date.now(), 1) });
  return r;
}
export const wordCard = (w) => pair('w', w, 'word');
export const hasWord = (w) => ['w', 'x'].some((k) => S.cards[`${k}-${slug(w.en)}-r`]);
export const gramCard = (id) => make('g-' + id, { kind: 'gram', gid: id, say: GRAM[id]?.beispiel.en });

const vocab = () => Object.values(S.cards).filter((c) => !isGrammar(c) && !c.suspended);
/** Cards to retrieve now: started and due. Learning cards first. */
export const vocabDue = (now = Date.now()) =>
  vocab().filter((c) => c.state !== 'new' && c.due <= now).sort((a, b) => isLearning(b) - isLearning(a) || a.due - b.due);
/** New cards of today, limited per day. */
export function vocabNew(now = Date.now()) {
  const left = Math.max(0, perDay() - (S.log.newIntroduced[dayKey()] ?? 0));
  return vocab().filter((c) => c.state === 'new' && c.due <= now).sort((a, b) => (a.kind === 'extra') - (b.kind === 'extra') || a.createdAt - b.createdAt).slice(0, left);
}

// ---------- About ten new words a day ----------
/** One entry per word: the „understand“ card, which is always the first one. */
export const words = () => vocab().filter((c) => c.id.endsWith('-r'));
export const learnedOn = (c) => (c.state === 'new' ? null : dayKey(c.firstAt ?? c.createdAt));
export const reverse = (c) => S.cards[c.id.replace(/-r$/, '-p')];
/** Words still free today: the goal minus words learned today, begun cards that wait, and the open rest of today's list. */
export function wordsLeft() {
  const t = dayKey();
  const used = words().filter((c) => c.state === 'new' || learnedOn(c) === t).length;
  const open = S.dayWords?.day === todayKey() ? S.dayWords.list.filter((w) => !hasWord(w)).length : 0;
  return Math.max(0, wordGoal() - used - open);
}
/** Words for the workshop of today: words of the stage first, then its further words, then those of the other stages. Same list all day. */
export async function wordsOfToday(stage, idx) {
  const d = S.dayWords;
  if (d?.day === todayKey() && d.stage === stage.nr && d.list.length) return d.list;
  if (d?.day === todayKey()) S.dayWords = null; // stage changed today: the open rest of the old list is free again
  const n = wordsLeft();
  const list = [];
  const take = (ws) => { for (const w of ws ?? []) if (list.length < n && !hasWord(w) && !list.some((x) => x.en === w.en)) list.push(w); };
  take(stage.words.slice(0, idx + 1).flat());
  take(stage.more);
  const later = STAGES().filter((x) => x > stage.nr), before = STAGES().filter((x) => x < stage.nr).reverse();
  for (const nr of [...later, ...before]) if (list.length < n) take((await loadStage(nr))?.more);
  if (list.length < n) take(EXTRAS);
  S.dayWords = { day: todayKey(), stage: stage.nr, list };
  save();
  return list;
}

/** Once a day: words of the personal lessons first; without any, three cards from the extra list (false friends, useful sentences). */
export function addExtras() {
  const b = block(todayKey(), 'recall');
  if (b.extras) return;
  b.extras = true;
  const own = openWords().slice(0, Math.min(PERSONAL_PER_DAY, wordsLeft()));
  own.forEach(wordCard);
  if (!own.length) EXTRAS.filter((x) => !hasWord(x)).slice(0, Math.min(EXTRAS_PER_DAY, wordsLeft())).forEach((x) => pair('x', x, 'extra'));
  save();
}

// ---------- Text helpers ----------
const ENT = { amp: '&', lt: '<', gt: '>', quot: '"', '#39': "'", nbsp: ' ' };
const decode = (s) => s.replace(/&(#?\w+);/g, (m, e) => ENT[e] ?? m);
export const plain = (html) => decode(String(html ?? '').replace(/<br\s*\/?>/gi, ' ').replace(/<[^>]*>/g, '')).replace(/\s+/g, ' ').trim();

const SPELL = { tire: 'tyre', color: 'colour', favorite: 'favourite', neighbor: 'neighbour', center: 'centre', theater: 'theatre', traveling: 'travelling', traveled: 'travelled', canceled: 'cancelled', apologize: 'apologise', realize: 'realise', organize: 'organise', recognize: 'recognise', program: 'programme', license: 'licence' };
/** Same text for „I'm“ and „I am“, British and American spelling, with or without punctuation. */
export function norm(s) {
  return plain(s).toLowerCase().replace(/[’‘`´]/g, "'")
    .replace(/\([^)]*\)|\[[^\]]*\]/g, ' ')
    .replace(/\bcan't\b/g, 'cannot').replace(/\bcan not\b/g, 'cannot').replace(/\bwon't\b/g, 'will not').replace(/n't\b/g, ' not')
    .replace(/'m\b/g, ' am').replace(/'re\b/g, ' are').replace(/'ll\b/g, ' will').replace(/'ve\b/g, ' have')
    .replace(/[.,!?;:"„“”…\-–—~/]/g, ' ')
    .split(/\s+/).filter(Boolean).map((w) => SPELL[w] ?? w).join(' ');
}
const LEAD = /^(to|a|an|the|der|die|das|den|dem|ein|eine|einen|sich) (?=\S)/;
const bare = (s) => { let t = norm(s); while (LEAD.test(t)) t = t.replace(LEAD, ''); return t; };

/** Rough check: 'match' | 'close' | 'miss' | 'empty'. The answer may hold several meanings, split at , ; / or „oder“. */
export function checkAnswer(typed, answer) {
  const a = bare(typed);
  if (!a) return 'empty';
  const raw = plain(answer).replace(/\([^)]*\)/g, ' ');
  const variants = [raw, ...raw.split(/[,;/]| oder /)].map(bare).filter(Boolean);
  if (variants.includes(a)) return 'match';
  if (variants.some((v) => similarity(a, v) >= 0.8)) return 'close';
  if (variants.some((v) => v.length > 3 && a.length > 3 && (` ${v} `.includes(` ${a} `) || ` ${a} `.includes(` ${v} `)))) return 'close';
  return 'miss';
}
/** Other correct answers for a gap and for a card. Looked up live, because a card keeps the text of the day it was made. */
export const alsoGap = (sentence, gap) => AUCH.satz[`${sentence}|${gap}`] ?? [];
export const alsoCard = (c) => (c.dir === 'de-en' ? AUCH.wort[c.id.slice(2, -2)] ?? [] : []);
/** Like checkAnswer, plus 'also' = a different answer that is right too. */
export function checkWithAlso(typed, answer, also = []) {
  const v = checkAnswer(typed, answer);
  return v !== 'match' && also.some((a) => checkAnswer(typed, a) === 'match') ? 'also' : v;
}
/** A saved mistake that was none: the answer is on the list of other correct answers. */
export const realMistake = (m) => checkWithAlso(m.wrong, m.right, alsoGap(m.context, m.right)) !== 'also';
function similarity(a, b) {
  const d = Array.from({ length: a.length + 1 }, (_, i) => [i]);
  for (let j = 1; j <= b.length; j++) d[0][j] = j;
  for (let i = 1; i <= a.length; i++)
    for (let j = 1; j <= b.length; j++) d[i][j] = Math.min(d[i - 1][j] + 1, d[i][j - 1] + 1, d[i - 1][j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
  return 1 - d[a.length][b.length] / Math.max(a.length, b.length);
}

// ---------- Grammar ----------
const parts = (p) => p && { id: p.id, pattern: p.name, meaning: p.kurz, example: p.beispiel.en, translation: p.beispiel.de, forms: p.formen ?? '' };
export const grammarParts = (c) => parts(GRAM[c?.gid]);
export const grammarPool = () => Object.values(GRAM).map(parts);
