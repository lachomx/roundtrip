// Block „Abrufen“: due cards with an answer field. First type (or think) the answer, then reveal, then rate.
// Retrieval before reveal (P1: R28, R55).
import { S, save, recordReview, block } from './store.js';
import { schedule, formatInterval, MIN } from './scheduler.js';
import { vocabDue as dueCards, vocabNew as newToday, addExtras, isLearning, checkWithAlso, alsoCard, setStatus } from './cards.js';
import { markChanged } from './sync.js';
import { audioUrl, play, stop } from './audio.js';
import { esc, focusTop } from './ui.js';
import { todayKey, commitDay } from './content.js';
import { mountCheer } from './eule.js';

let ses = null;
let waitTimer = null;
let tick = null;

/** free = { ids, title, back }: a deck from „Wörter“, no time limit, does not count as the block of the day. */
export function startRecall(minutes, free = null) {
  if (!free) addExtras();
  const queue = free ? [...free.ids] : [...dueCards(), ...newToday()].map((c) => c.id);
  ses = { minutes, free, total: queue.length, start: Date.now(), queue, learning: [], current: null, revealed: false, typed: '', verdict: null, done: 0, ratings: { 1: 0, 2: 0, 3: 0, 4: 0 }, ended: false };
  if (location.hash === '#/abrufen') window.dispatchEvent(new HashChangeEvent('hashchange'));
  else location.hash = '#/abrufen';
}

const elapsed = () => Date.now() - ses.start;
const timeUp = () => !ses.free && elapsed() >= ses.minutes * MIN;
const home = () => ses.free?.back ?? '#/';

function nextCard() {
  const now = Date.now();
  const learnDue = ses.learning.map((id) => S.cards[id]).filter((c) => c && c.due <= now).sort((a, b) => a.due - b.due);
  if (learnDue.length) return learnDue[0];
  while (ses.queue.length) {
    const c = S.cards[ses.queue[0]];
    if (c && !c.suspended && c.due <= now) return c;
    ses.queue.shift(); // changed meanwhile (e.g. rated in „Lernen“)
  }
  return null;
}
const nextWaiting = () => ses.learning.map((id) => S.cards[id]).filter(Boolean).sort((a, b) => a.due - b.due)[0] ?? null;

export function renderRecall(root) {
  clearTimeout(waitTimer);
  clearInterval(tick);
  if (!ses) {
    location.hash = '#/';
    return;
  }
  if (!ses.current && !ses.ended) {
    if (timeUp()) ses.ended = true;
    else {
      ses.current = nextCard();
      ses.revealed = false;
      ses.typed = '';
      ses.verdict = null;
      if (!ses.current) {
        const w = nextWaiting();
        if (w && !ses.free && w.due - Date.now() < ses.minutes * MIN - elapsed()) return renderWait(root, w);
        ses.ended = true;
      }
    }
  }
  if (ses.ended) return renderSummary(root);
  renderCard(root);
}

function header() {
  if (ses.free) {
    const open = ses.queue.length;
    return `<header class="bar"><a class="back" href="${home()}" aria-label="Zurück">‹</a><div class="bar-title">${esc(ses.free.title)}</div><div class="bar-meta">noch ${open}</div></header>
      <div class="progress"><span style="width:${ses.total ? ((ses.total - open) / ses.total) * 100 : 0}%"></span></div>`;
  }
  const pct = Math.min(100, (elapsed() / (ses.minutes * MIN)) * 100);
  const left = Math.max(0, Math.ceil((ses.minutes * MIN - elapsed()) / MIN));
  return `
    <header class="bar">
      <a class="back" href="#/" aria-label="Zurück">‹</a>
      <div class="bar-title">Abrufen</div>
      <div class="bar-meta" id="left">${left} Min</div>
    </header>
    <div class="progress"><span id="prog" style="width:${pct}%"></span></div>`;
}

function startTick() {
  tick = setInterval(() => {
    const p = document.getElementById('prog');
    const l = document.getElementById('left');
    if (!p) return clearInterval(tick);
    p.style.width = Math.min(100, (elapsed() / (ses.minutes * MIN)) * 100) + '%';
    l.textContent = Math.max(0, Math.ceil((ses.minutes * MIN - elapsed()) / MIN)) + ' Min';
  }, 5000);
}

function renderCard(root) {
  const c = ses.current;
  const enFront = c.dir === 'en-de';
  const url = audioUrl(c);
  const prompt = enFront ? 'Was heißt das?' : 'Wie sagst du das auf Englisch?';
  window.scrollTo(0, 0);
  root.innerHTML = `
    ${header()}
    <main class="recall">
      <p class="hint">${prompt}</p>
      <div class="card-face ${enFront ? 'en' : ''}">${c.front}</div>
      ${enFront && url ? `<button class="icon-btn" id="hear" aria-label="Anhören">▶︎ Anhören</button>` : ''}
      ${ses.revealed ? revealed(c, enFront, url) : `
        <form id="ans" class="answer" autocomplete="off">
          <input id="typed" class="input" ${enFront ? 'lang="de"' : 'lang="en"'} placeholder="${enFront ? 'Bedeutung auf Deutsch' : 'Auf Englisch'}" value="${esc(ses.typed)}" autocapitalize="off" autocorrect="off" spellcheck="false" enterkeyhint="done" />
          <button class="btn primary" type="submit">Aufdecken</button>
          <button class="btn ghost" type="button" id="skip">Weiß ich nicht</button>
          ${c.state === 'new' ? '<button class="btn ghost" type="button" id="known">Kenne ich schon</button>' : ''}
          <p class="small">Du kannst die Antwort auch laut sagen und dann aufdecken.</p>
        </form>`}
    </main>`;
  startTick();
  root.querySelector('#hear')?.addEventListener('click', () => play(url));
  if (!ses.revealed) {
    const inp = root.querySelector('#typed');
    setTimeout(() => focusTop(inp), 50);
    const reveal = (typed) => {
      ses.typed = typed;
      ses.verdict = checkWithAlso(typed, c.answer, alsoCard(c));
      ses.revealed = true;
      renderRecall(root);
      const u = audioUrl(c);
      if (u) play(u);
    };
    root.querySelector('#ans').addEventListener('submit', (e) => (e.preventDefault(), reveal(inp.value)));
    root.querySelector('#skip').addEventListener('click', () => reveal(''));
    root.querySelector('#known')?.addEventListener('click', () => {
      setStatus(c, 'bekannt');
      ses.current = null;
      renderRecall(root);
    });
  } else {
    root.querySelectorAll('[data-rate]').forEach((b) => b.addEventListener('click', () => rate(Number(b.dataset.rate), root)));
    root.querySelector('#again')?.addEventListener('click', () => play(url));
  }
}

const VERDICT = {
  match: ['ok', 'Stimmt.'],
  also: ['ok', 'Auch richtig. Auf der Karte steht ein anderes Wort dafür.'],
  typo: ['ok', 'Richtig, nur vertippt.'],
  close: ['near', 'Fast. Vergleich genau.'],
  miss: ['off', 'Anders als auf der Karte. Vergleich selbst: Ein anderes passendes Wort zählt auch.'],
  empty: ['', ''],
};

function revealed(c, enFront, url) {
  const [cls, text] = VERDICT[ses.verdict] ?? VERDICT.empty;
  const s = S.settings;
  const labels = [1, 2, 3, 4].map((r) => formatInterval(schedule(c, r, s)));
  const suggest = ['match', 'also', 'typo'].includes(ses.verdict) ? 3 : ses.verdict === 'close' ? 2 : ses.verdict === 'miss' || ses.verdict === 'empty' ? 1 : 0;
  return `
    <div class="card-back ${!enFront ? 'en' : ''}">${c.back}</div>
    ${!enFront && url ? `<button class="icon-btn" id="again" aria-label="Nochmal anhören">▶︎ Nochmal hören</button>` : ''}
    ${ses.typed ? `<p class="yours ${cls}"><span>Deine Antwort:</span> ${esc(ses.typed)}${text ? ` <em>${text}</em>` : ''}</p>` : ''}
    <div class="rates">
      ${[['Schlecht', 1], ['Geht so', 2], ['Gut', 3], ['Sehr gut', 4]]
        .map(([l, r]) => `<button class="rate r${r} ${suggest === r ? 'suggest' : ''}" data-rate="${r}"><b>${l}</b><small>${labels[r - 1]}</small></button>`)
        .join('')}
    </div>`;
}

function rate(r, root) {
  if (!ses.current) return;
  // A sync while the card was on screen may have replaced the card object in S.cards; rate the live one,
  // otherwise the rating lands on a stale copy and the card comes straight back (bug 11.12.2026).
  const c = S.cards[ses.current.id] ?? ses.current;
  stop();
  const wasNew = c.state === 'new';
  const plan = schedule(c, r, S.settings);
  const now = Date.now();
  Object.assign(c, plan, { updatedAt: now });
  recordReview(c, wasNew, plan.state === 'review', r);
  const b = block(todayKey(), 'recall'); // same day key as Werkstatt/Sprechen (matters only with ?datum=)
  b.reviews += 1;
  if (r >= 3) b.right = (b.right ?? 0) + 1;
  markChanged(c.id);
  ses.ratings[r] += 1;
  ses.done += 1;
  ses.queue = ses.queue.filter((id) => id !== c.id);
  if (isLearning(c)) {
    if (!ses.learning.includes(c.id)) ses.learning.push(c.id);
  } else ses.learning = ses.learning.filter((id) => id !== c.id);
  ses.current = null;
  save();
  renderRecall(root);
}

function renderWait(root, w) {
  const at = new Date(w.due).toLocaleTimeString('de-DE', { hour: '2-digit', minute: '2-digit' });
  root.innerHTML = `${header()}
    <main class="recall center">
      <p class="big">Gerade nichts fällig.</p>
      <p class="small">Die nächste Karte kommt um ${at}. Es geht dann von selbst weiter.</p>
      <button class="btn ghost" id="stop">Für heute beenden</button>
    </main>`;
  startTick();
  root.querySelector('#stop').addEventListener('click', () => ((ses.ended = true), renderRecall(root)));
  waitTimer = setTimeout(() => renderRecall(root), Math.max(1000, w.due - Date.now() + 500));
}

function renderSummary(root) {
  const b = block(todayKey(), 'recall');
  const mins = Math.max(1, Math.round(elapsed() / MIN));
  if (!ses.saved && !ses.free) {
    b.minutes += mins;
    if (b.minutes >= 5 || !dueCards().length) (b.done = true), commitDay();
    ses.saved = true;
    save();
  }
  const left = ses.free ? 0 : dueCards().length;
  const rt = ses.ratings;
  root.innerHTML = `
    <header class="bar"><a class="back" href="${home()}" aria-label="Zurück">‹</a><div class="bar-title">${esc(ses.free?.title ?? 'Abrufen')}</div><div class="bar-meta"></div></header>
    <main class="recall center">
      ${b.done || ses.free ? '<div class="owl-slot"></div>' : '<div class="stamp">…</div>'}
      <p class="big">${ses.done} Karten in ${mins} Min</p>
      <p class="small">Schlecht ${rt[1]} · Geht so ${rt[2]} · Gut ${rt[3]} · Sehr gut ${rt[4]}</p>
      <p class="small">${ses.free ? 'Was noch wackelt, kommt beim nächsten Abrufen wieder.' : left ? `Noch ${left} fällig. Die laufen nicht weg.` : 'Alles Fällige ist erledigt.'}</p>
      <div class="row">
        ${left ? `<button class="btn ghost" id="more">Noch 5 Minuten</button>` : ''}
        <a class="btn primary" href="${home()}">${ses.free ? 'Zurück zum Stapel' : 'Zurück zu Heute'}</a>
      </div>
    </main>`;
  root.querySelector('#more')?.addEventListener('click', () => startRecall(5));
  mountCheer(root);
}

export const recallActive = () => !!ses;
