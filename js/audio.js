// Audio: every clip is a file under content/audio/<key>.mp3 (tools/audio.py). No browser speech synthesis:
// it sounds different on every device and stops music on the iPhone.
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
fetch('content/audio/index.json')
  .then((r) => (r.ok ? r.json() : []))
  .then((keys) => (contentIndex = new Set(keys)))
  .catch(() => {});

/** URL of a content sentence or word, or null if it has not been voiced yet. */
export function textUrl(text) {
  const k = audioKey(planKey(text));
  return contentIndex.has(k) ? `content/audio/${k}.mp3` : null;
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
