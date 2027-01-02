// Local state of Round Trip in IndexedDB. Own database, device id and auth key, so nothing collides with
// „Lernen“ or 서울행, which run on the same origin (lachomx.github.io).
import { dayKey } from './scheduler.js';

const params = new URLSearchParams(location.search);
export const TEST = params.get('db'); // ?db=test → own test database, no Supabase
export const isTest = !!TEST;
const DB_NAME = isTest ? `roundtrip-${TEST}` : 'roundtrip';
const STORE = 'state';
const KEY = 'main';

export const uid = () => (crypto.randomUUID ? crypto.randomUUID() : String(Date.now()) + Math.random().toString(16).slice(2));

/** Device id of this app. Must differ from the one of „Lernen“, otherwise both apps overwrite each other's day log. */
export const deviceId = (() => {
  const k = isTest ? 'roundtrip-deviceId-test' : 'roundtrip-deviceId';
  try {
    let id = localStorage.getItem(k);
    if (!id) localStorage.setItem(k, (id = 'rt-' + uid()));
    return id;
  } catch {
    return 'rt-' + uid();
  }
})();

export const DEFAULT_SETTINGS = { learnSteps: [1, 8, 15], levels: [1, 2, 4, 7, 14, 30, 60, 120, 240, 365] };

function empty() {
  return {
    profile: null, // { name, goals[], level, startStage, gramFirst[], result, createdAt, updatedAt }
    talks: {}, // conversations from ChatGPT (js/gespraeche.js)
    decks: {}, // own decks (js/stapel.js)
    gram: {}, // memory of the grammar round per pattern (js/gramrunde.js)
    lessons: {}, // personal lessons (js/lektionen.js)
    course: { stage: 1, days: [], history: {}, updatedAt: 0 }, // days = dates of the learning days of the current stage (max 5)
    test: null, // placement test in progress
    cards: {},
    settings: { ...DEFAULT_SETTINGS },
    sync: { lastPulled: null, dirty: {}, dirtyMeta: {} },
    log: { days: {}, ratings: {}, finished: {}, newIntroduced: {} },
    blocks: {}, // blocks[day] = { recall: {done, minutes, reviews}, ... }
  };
}

export let S = empty();

let dbp = null;
function db() {
  dbp ??= new Promise((res, rej) => {
    const r = indexedDB.open(DB_NAME, 1);
    r.onupgradeneeded = () => r.result.createObjectStore(STORE);
    r.onsuccess = () => ((r.result.onclose = () => (dbp = null)), res(r.result));
    r.onerror = () => ((dbp = null), rej(r.error));
  });
  return dbp;
}

export async function load() {
  try {
    const d = await db();
    const data = await new Promise((res, rej) => {
      const q = d.transaction(STORE).objectStore(STORE).get(KEY);
      q.onsuccess = () => res(q.result);
      q.onerror = () => rej(q.error);
    });
    if (data) S = { ...empty(), ...data };
  } catch (e) {
    console.error('Laden fehlgeschlagen', e);
  }
  return S;
}

const listeners = new Set();
export const onSave = (fn) => listeners.add(fn);
let t = null;
export function save() {
  listeners.forEach((fn) => fn());
  clearTimeout(t);
  t = setTimeout(write, 150);
}
const put = async () => {
  const tx = (await db()).transaction(STORE, 'readwrite');
  tx.objectStore(STORE).put(S, KEY);
  await new Promise((res, rej) => ((tx.oncomplete = res), (tx.onerror = tx.onabort = () => rej(tx.error))));
};
/** Phones cut the connection to the database while the app is in the background: open it again and repeat once. */
async function write() {
  t = null;
  try {
    await put().catch(() => ((dbp = null), put()));
  } catch (e) {
    console.error('Speichern fehlgeschlagen', e);
  }
}
// leaving the app: write at once, the phone may close it
const flush = () => t && (clearTimeout(t), write());
document.addEventListener('visibilitychange', () => document.visibilityState === 'hidden' && flush());
window.addEventListener('pagehide', flush);

export function resetTo(state) {
  S = { ...empty(), ...state };
  save();
}

/** Review log of this device (statistics, active days). */
export function recordReview(card, wasNew, finished, rating) {
  const k = dayKey();
  const L = S.log;
  L.days[k] = (L.days[k] ?? 0) + 1;
  (L.ratings[k] ??= {})[rating] = (L.ratings[k][rating] ?? 0) + 1;
  if (wasNew) card.firstAt ??= Date.now(); // day of the first answer, for the statistics
  // own words have their own counter, so they never use up the new words of the course
  if (wasNew) { const n = card.kind === 'eigen' ? (L.newOwn ??= {}) : L.newIntroduced; n[k] = (n[k] ?? 0) + 1; }
}

export const block = (day, name) => ((S.blocks[day] ??= {})[name] ??= { done: false, minutes: 0, reviews: 0 });
