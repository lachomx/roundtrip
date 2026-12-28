// Cards of the course. Every word gives two cards: EN → DE (understand) and DE → EN (say it, from the next day on).
// Ids are fixed (w-<en>-r / -p, x-…, g-<pattern>), so two devices never create duplicates.
import { S, save, block } from './store.js';
import { newCardFields, addDays, dayKey } from './scheduler.js';
import { markChanged } from './sync.js';
import { GRAM, EXTRAS, todayKey } from './content.js';
import { openWords, plan } from './lektionen.js';

const NEW_PER_DAY = 12; // cards, not words (proposal); a personal lesson may change it
const perDay = () => Math.min(20, Math.max(4, Number(plan().newCards) || NEW_PER_DAY));
const PERSONAL_PER_DAY = 4;
const EXTRAS_PER_DAY = 3;

const slug = (s) => s.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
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
export const hasWord = (w) => !!S.cards[`w-${slug(w.en)}-r`];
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
/** Once a day: words of the personal lessons first; without any, three cards from the extra list (false friends, useful sentences). */
export function addExtras() {
  const b = block(todayKey(), 'recall');
  if (b.extras) return;
  b.extras = true;
  const own = openWords().slice(0, PERSONAL_PER_DAY);
  own.forEach(wordCard);
  if (!own.length) EXTRAS.filter((x) => !S.cards[`x-${slug(x.en)}-r`]).slice(0, EXTRAS_PER_DAY).forEach((x) => pair('x', x, 'extra'));
  save();
}

// ---------- Text helpers ----------
const ENT = { amp: '&', lt: '<', gt: '>', quot: '"', '#39': "'", nbsp: ' ' };
const decode = (s) => s.replace(/&(#?\w+);/g, (m, e) => ENT[e] ?? m);
export const plain = (html) => decode(String(html ?? '').replace(/<br\s*\/?>/gi, ' ').replace(/<[^>]*>/g, '')).replace(/\s+/g, ' ').trim();

const SPELL = { color: 'colour', favorite: 'favourite', neighbor: 'neighbour', center: 'centre', theater: 'theatre', traveling: 'travelling', traveled: 'travelled', canceled: 'cancelled', apologize: 'apologise', realize: 'realise', organize: 'organise', recognize: 'recognise', program: 'programme', license: 'licence' };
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
