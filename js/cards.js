// Cards of the course. Every word gives two cards: EN → DE (understand) and DE → EN (say it, from the next day on).
// Ids are fixed (w-<en>-r / -p, x-…, g-<pattern>), so two devices never create duplicates.
import { S, save, block } from './store.js';
import { newCardFields, addDays, dayKey, statusFields } from './scheduler.js';
import { markChanged } from './sync.js';
import { GRAM, EXTRAS, AUCH, ECHT, todayKey, loadStage, STAGES, stageLevel } from './content.js';
import { openWords, plan } from './lektionen.js';
import { levelNumber, myLevel } from './niveau.js';

const NEW_WORDS = 10; // new words a day (decided 28.12.2026); a personal lesson may change it
/** Many cards due: the course brings fewer new words that day (fixed in the morning, so the goal does not jump). */
function pace() {
  if (S.pace?.day !== todayKey()) {
    const n = vocabDue().length;
    S.pace = { day: todayKey(), n, f: n > 180 ? 0.3 : n > 120 ? 0.5 : 1 };
  }
  return S.pace.f;
}
export const slowed = () => pace() < 1;
export const wordGoal = () => Math.round(Math.min(14, Math.max(4, Number(plan().newWords) || NEW_WORDS)) * pace());
export const OWN_PER_DAY = 10; // own words in „Abrufen“ each day, on top of the course; without limit in „Wörter“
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
/** Is the word a card already? Own words count too, with or without „to“. */
export function hasWord(w) {
  const s = slug(w.en), t = s.startsWith('to-') ? s.slice(3) : `to-${s}`;
  return !!s && (['w', 'x', 'e'].some((k) => alive(S.cards[`${k}-${s}-r`])) || alive(S.cards[`e-${t}-r`]) || false);
}
const alive = (c) => !!c && !c.deleted;
/** Own word (js/stapel.js): the same two cards as a word of the course. old = card being changed, keeps its learning state. */
export function ownCard(w, deck, old = null) {
  const h = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;');
  const face = (b, i) => `<div><b>${h(b)}</b>${i ? `<br>${i}` : ''}</div>`;
  const en = face(w.en, w.ex && h(w.ex)), de = face(w.de, w.exDe && `<i>${h(w.exDe)}</i>`);
  const key = old ? old.id.slice(0, -2) : `e-${slug(w.en) || Date.now().toString(36)}`;
  const base = { kind: 'eigen', deck, say: w.ex || w.en, en: w.en, de: w.de, ex: w.ex, exDe: w.exDe, deleted: false };
  const now = Date.now();
  for (const [end, f] of [['-r', { dir: 'en-de', front: en, back: de, answer: w.de }], ['-p', { dir: 'de-en', front: de, back: en, answer: w.en }]]) {
    const id = key + end, had = S.cards[id];
    if (had && !had.deleted) Object.assign(had, base, f, { updatedAt: now });
    else S.cards[id] = Object.assign(had ?? {}, { id, createdAt: now, suspended: false, firstAt: undefined }, newCardFields(), { due: end === '-p' ? addDays(now, 1) : 0 }, base, f, { updatedAt: now });
    markChanged(id);
  }
  return S.cards[key + '-r'];
}
/** Status for both cards of a word: 'neu' | 'eingeschlafen' | 'bekannt' (not asked any more). */
export function setStatus(card, status) {
  const now = Date.now(), key = card.id.slice(0, -2);
  for (const end of ['-r', '-p']) {
    const c = S.cards[key + end];
    if (!c) continue;
    Object.assign(c, statusFields(status, S.settings), { updatedAt: now });
    if (status === 'neu' && end === '-p') c.due = addDays(now, 1);
    markChanged(c.id);
  }
}
export const gramCard = (id) => make('g-' + id, { kind: 'gram', gid: id, say: GRAM[id]?.beispiel.en });

const vocab = () => Object.values(S.cards).filter((c) => !isGrammar(c) && !c.suspended);
/** Cards to retrieve now: started and due. Learning cards first. */
export const vocabDue = (now = Date.now()) =>
  vocab().filter((c) => c.state !== 'new' && c.due <= now).sort((a, b) => isLearning(b) - isLearning(a) || a.due - b.due);
/** New cards of today, limited per day. */
export function vocabNew(now = Date.now()) {
  const left = Math.max(0, perDay() - (S.log.newIntroduced[dayKey()] ?? 0));
  const ownLeft = Math.max(0, 2 * OWN_PER_DAY - (S.log.newOwn?.[dayKey()] ?? 0));
  const fresh = vocab().filter((c) => c.state === 'new' && c.due <= now).sort((a, b) => (a.kind === 'extra') - (b.kind === 'extra') || a.createdAt - b.createdAt);
  return [...fresh.filter((c) => c.kind === 'eigen').slice(0, ownLeft), ...fresh.filter((c) => c.kind !== 'eigen').slice(0, left)];
}

// ---------- About ten new words a day ----------
/** One entry per word: the „understand“ card, which is always the first one. */
export const words = () => vocab().filter((c) => c.id.endsWith('-r'));
export const learnedOn = (c) => (c.state === 'new' ? null : dayKey(c.firstAt ?? c.createdAt));
export const reverse = (c) => S.cards[c.id.replace(/-r$/, '-p')];
/** Words still free today: the goal minus words learned today, begun cards that wait, and the open rest of today's list. */
export function wordsLeft() {
  const t = dayKey();
  const used = words().filter((c) => c.kind !== 'eigen' && (c.state === 'new' || learnedOn(c) === t)).length;
  const open = S.dayWords?.day === todayKey() ? S.dayWords.list.filter((w) => !hasWord(w)).length : 0;
  return Math.max(0, wordGoal() - used - open);
}
/** Where further words come from once the stage has none left: stages of the same and the next level, then the level below,
    then up to two levels below (only when all else is used up), never far above the learner. */
function sources(nr) {
  const order = STAGES(), at = order.indexOf(nr), lv = levelNumber(stageLevel(nr)) || myLevel();
  const near = (lo, hi) => (x) => { const d = levelNumber(stageLevel(x)) - lv; return d >= lo && d <= hi; };
  return [...order.slice(at + 1).filter(near(-1, 1)), ...order.slice(0, at).reverse().filter(near(-1, 1)), ...order.slice(0, at).reverse().filter(near(-2, -1.5))];
}
/** Words for the workshop of today: words of the stage first, then its further words, then those of stages nearby. Same list all day. */
export async function wordsOfToday(stage, idx) {
  const d = S.dayWords;
  if (d?.day === todayKey() && d.stage === stage.nr && d.list.length) return d.list;
  if (d?.day === todayKey()) S.dayWords = null; // stage changed today: the open rest of the old list is free again
  const n = wordsLeft();
  const list = await fill(stage, idx, n);
  S.dayWords = { day: todayKey(), stage: stage.nr, list };
  save();
  return list;
}
async function fill(stage, idx, n, not = []) {
  const list = [];
  const take = (ws) => { for (const w of ws ?? []) if (list.length < n && !hasWord(w) && ![...list, ...not].some((x) => x.en === w.en)) list.push(w); };
  take(stage.words.slice(0, idx + 1).flat());
  take(stage.more);
  const order = STAGES(), at = order.indexOf(stage.nr);
  for (const nr of sources(stage.nr)) {
    if (list.length >= n) break;
    const s = await loadStage(nr);
    take(s?.more);
    if (order.indexOf(nr) < at) take(s?.words.flat()); // skipped stages: their main words would never come otherwise
  }
  if (list.length < n) take(EXTRAS);
  return list;
}
/** „Kenne ich schon“: the word is not asked any more, another one takes its place in today's list. Returns it or null. */
export async function knownWord(w, stage, idx) {
  setStatus(wordCard(w), 'bekannt');
  const d = S.dayWords, at = d?.list.findIndex((x) => x.en === w.en) ?? -1;
  if (at < 0) return null;
  const [other] = stage.words?.length > 1 ? await fill(stage, idx, 1, d.list) : [];
  d.list.splice(at, 1, ...(other ? [other] : []));
  save();
  return other ?? null;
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

const SPELL = { tire: 'tyre', color: 'colour', favorite: 'favourite', neighbor: 'neighbour', center: 'centre', theater: 'theatre', traveling: 'travelling', traveled: 'travelled', canceled: 'cancelled', apologize: 'apologise', realize: 'realise', organize: 'organise', recognize: 'recognise', program: 'programme', license: 'licence', cozy: 'cosy', offense: 'offence', candor: 'candour', savor: 'savour', epitomize: 'epitomise', defense: 'defence', theaters: 'theatres', colors: 'colours', neighbors: 'neighbours', neighborhood: 'neighbourhood', humor: 'humour', rumor: 'rumour', memorize: 'memorise', labor: 'labour', behavior: 'behaviour', honor: 'honour', gray: 'grey', practicing: 'practising', learned: 'learnt', burned: 'burnt', dreamed: 'dreamt' };
// Typed on a phone without the apostrophe. Only forms that are no other word (not „its“, „were“, „well“, „ill“).
const NOAPO = { dont: "don't", doesnt: "doesn't", didnt: "didn't", isnt: "isn't", arent: "aren't", wasnt: "wasn't", werent: "weren't", wont: "won't", cant: "can't", couldnt: "couldn't", wouldnt: "wouldn't", shouldnt: "shouldn't", mustnt: "mustn't", neednt: "needn't", havent: "haven't", hasnt: "hasn't", hadnt: "hadn't", im: "i'm", ive: "i've", youre: "you're", youve: "you've", youll: "you'll", theyre: "they're", theyve: "they've", theyll: "they'll", weve: "we've", hes: "he's", shes: "she's", thats: "that's", whats: "what's", whos: "who's", theres: "there's", heres: "here's", wheres: "where's" };
/** Same text for „I'm“ and „I am“, British and American spelling, with or without punctuation. */
export function norm(s) {
  return plain(s).toLowerCase().replace(/[’‘`´]/g, "'").replace(/[äöüß]/g, (x) => ({ ä: 'ae', ö: 'oe', ü: 'ue', ß: 'ss' })[x])
    .replace(/\([^)]*\)|\[[^\]]*\]/g, ' ')
    .replace(/\b[a-z]+\b(?!')/g, (w) => (Object.hasOwn(NOAPO, w) ? NOAPO[w] : w))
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
// ---------- Typos (02.01.2027): grammar and meaning decide, a slip of the finger is never a mistake ----------
/** One letter missing, added, changed, or two neighbours swapped? Returns 'swap' | 'sub' | 'len' | null and the place. */
function oneSlip(a, b) {
  if (a === b || Math.abs(a.length - b.length) > 1) return null;
  let i = 0;
  while (i < a.length && a[i] === b[i]) i++;
  let j = 0;
  while (j < Math.min(a.length, b.length) - i && a.at(-1 - j) === b.at(-1 - j)) j++;
  const x = a.slice(i, a.length - j), y = b.slice(i, b.length - j);
  if (x.length === 2 && y.length === 2 && x[0] === y[1] && x[1] === y[0]) return { kind: 'swap', i };
  if (x.length > 1 || y.length > 1) return null;
  return { kind: x.length === y.length ? 'sub' : 'len', i };
}
/** typed is a typo of right, not another word or another form. ECHT lists the real words one letter away (tools/build.py):
 *  „swum“ for „swam“ or „informations“ stays a mistake, „recieve“ does not. Words outside the course: only slips inside the word. */
function wordTypo(typed, right) {
  if (/[ds]$/.test(typed) && typed.slice(0, -1) === right && right.at(-1) !== typed.at(-1)) return false; // „workd“ for „work“ looks like a wrong ending
  const single = (w) => w.replace(/(.)\1/g, '$1'); // „tommorow“, „accomodation“: double letters in the wrong place
  if (right.length > 4 && typed !== right && single(typed) === single(right)) return !(` ${ECHT[right] ?? ''} `).includes(` ${typed} `) && !Object.hasOwn(ECHT, typed);
  const s = right.length >= 3 && /^\p{L}+$/u.test(right) && /^\p{L}+$/u.test(typed) && oneSlip(typed, right);
  if (!s || (right.length === 3 && s.kind !== 'swap')) return false;
  if (Object.hasOwn(ECHT, right)) return !(` ${ECHT[right]} `).includes(` ${typed} `);
  if (Object.hasOwn(ECHT, typed) || right.length < 5 || s.i === 0) return false;
  return s.kind === 'swap' || (s.i < right.length - 2 && !(s.kind === 'sub' && /[aeiouäöü]/.test(typed[s.i]) && /[aeiouäöü]/.test(right[s.i])));
}
const onlyTypos = (a, b) => {
  if (a === b) return false;
  if (b.length > 4 && a.replace(/ /g, '') === b.replace(/ /g, '')) return true; // „alot“, „week end“
  const x = a.split(' '), y = b.split(' ');
  return x.length === y.length && x.every((w, i) => w === y[i] || wordTypo(w, y[i]));
};
/** The whole sentence is right except for typos. Articles count here, they are grammar. */
export const sentenceTypo = (typed, right) => onlyTypos(norm(typed), norm(right));
/** The answer he meant when he only mistyped it, otherwise null. */
export function typoOf(typed, answer, also = []) {
  const a = bare(typed);
  if (!a) return null;
  for (const v of [answer, ...also]) {
    const raw = plain(v).replace(/\([^)]*\)/g, ' ');
    const hit = [raw, ...raw.split(/[,;/]| oder /)].find((x) => bare(x) && onlyTypos(a, bare(x)));
    if (hit) return hit.trim();
  }
  return null;
}
/** Other correct answers for a gap and for a card. Looked up live, because a card keeps the text of the day it was made. */
export const alsoGap = (sentence, gap) => AUCH.satz[`${sentence}|${gap}`.replace(/'/g, '’')] ?? [];
export const alsoCard = (c) => (c.dir === 'de-en' ? AUCH.wort[c.id.slice(2, -2)] ?? [] : []);
/** Like checkAnswer, plus 'also' = a different answer that is right too, 'typo' = right, only mistyped. */
export function checkWithAlso(typed, answer, also = []) {
  const v = checkAnswer(typed, answer);
  if (v === 'match' || v === 'empty') return v;
  if (also.some((a) => checkAnswer(typed, a) === 'match')) return 'also';
  return typoOf(typed, answer, also) ? 'typo' : v;
}
export const isRight = (v) => v === 'match' || v === 'also' || v === 'typo';
/** A saved mistake that was none: on the list of other correct answers or only mistyped. */
export const realMistake = (m) => checkWithAlso(m.wrong, m.right, alsoGap(m.context, m.right)) !== 'also' && !typoOf(m.wrong, m.right, alsoGap(m.context, m.right));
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
