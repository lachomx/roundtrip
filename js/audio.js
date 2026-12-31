// Audio: every clip is a file under content/audio/<key>.mp3 (tools/audio.py). No browser speech synthesis:
// it sounds different on every device and stops music on the iPhone.
const params = new URLSearchParams(location.search);
const planKey = (t) => String(t ?? '').replace(/<[^>]*>/g, '').replace(/\s+/g, '');

/** 64-bit FNV-1a over the plan key, like audioKey() in „Lernen“ and tools/audio.mjs */
function audioKey(text) {
  let a = 0x811c9dc5, b = 0x050c5d1f;
  for (let i = 0; i < text.length; i++) {
    const c = text.charCodeAt(i);
    a = Math.imul(a ^ c, 0x01000193) >>> 0;
    b = Math.imul(b ^ c, 0x01000193) >>> 0;
  }
  return a.toString(16).padStart(8, '0') + b.toString(16).padStart(8, '0');
}

/** Clip of a card = its English text. */
export const audioUrl = (card) => (card?.say ? textUrl(card.say) : null);

let player = null;
export function play(url) {
  stop();
  if (!url) return false;
  player = new Audio(url);
  player.play().catch(() => {});
  return true;
}
export function stop() {
  if (player) {
    player.pause();
    player = null;
  }
}

let contentIndex = new Set();
export const audioReady = fetch('content/audio/index.json')
  .then((r) => (r.ok ? r.json() : []))
  .then((keys) => (contentIndex = new Set(keys)))
  .catch(() => {});

/** URL of a content sentence or word, or null if it has not been voiced yet. */
export function textUrl(text) {
  const t = planKey(text), k = audioKey(t.replace(/’/g, "'")); // old cards have straight apostrophes, the content curly ones
  return contentIndex.has(k) ? `content/audio/${k}.mp3` : clips.get(k) ?? clips.get(audioKey(t)) ?? null;
}

// ---------- Clips of the personal lessons: come with the sync, stay on the device in their own database ----------
const clips = new Map(); // key → blob URL
const CLIP_DB = params.get('db') ? `roundtrip-ton-${params.get('db')}` : 'roundtrip-ton';
let dbp = null;
const db = () => (dbp ??= new Promise((res, rej) => {
  const r = indexedDB.open(CLIP_DB, 1);
  r.onupgradeneeded = () => r.result.createObjectStore('clips');
  r.onsuccess = () => res(r.result);
  r.onerror = () => rej(r.error);
}));
export async function loadClips() {
  try {
    const st = (await db()).transaction('clips').objectStore('clips');
    await new Promise((res, rej) => {
      const q = st.openCursor();
      q.onsuccess = () => {
        const c = q.result;
        if (!c) return res();
        clips.set(c.key, URL.createObjectURL(new Blob([c.value], { type: 'audio/mpeg' })));
        c.continue();
      };
      q.onerror = () => rej(q.error);
    });
  } catch (e) {
    console.error('Aufnahmen nicht geladen', e);
  }
}
/** data = { key: base64 mp3 }. Resolves once the clips are stored. */
export async function storeClips(data) {
  const list = Object.entries(data ?? {}).map(([k, b]) => [k, Uint8Array.from(atob(b), (c) => c.charCodeAt(0)).buffer]);
  const tx = (await db()).transaction('clips', 'readwrite');
  list.forEach(([k, buf]) => {
    tx.objectStore('clips').put(buf, k);
    if (!clips.has(k)) clips.set(k, URL.createObjectURL(new Blob([buf], { type: 'audio/mpeg' })));
  });
  await new Promise((res, rej) => ((tx.oncomplete = res), (tx.onerror = () => rej(tx.error))));
}

/** Play several clips one after another; onLine(i) is called when clip i starts. Returns a stop function. */
export function playSequence(urls, onLine = () => {}, gapMs = 600) {
  let i = -1;
  let stopped = false;
  const next = () => {
    if (stopped) return;
    i += 1;
    while (i < urls.length && !urls[i]) i += 1;
    if (i >= urls.length) return onLine(-1);
    onLine(i);
    stop();
    player = new Audio(urls[i]);
    player.onended = () => setTimeout(next, gapMs);
    player.play().catch(() => setTimeout(next, gapMs));
  };
  next();
  return () => {
    stopped = true;
    stop();
  };
}
