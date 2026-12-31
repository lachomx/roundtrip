// „Wörter“: learn on your own. Own words in own decks (typed in or pasted as a list), the words of the course by stage.
// Structure like a flashcard app: deck → numbers, learn, sort, search, list. There is only one kind of card: whatever is
// learned here is due in „Abrufen“ as well, and the other way round. Own cards: kind „eigen“, ids e-<word>-r / -p, field deck.
import { S, save } from './store.js';
import { markMeta, markChanged } from './sync.js';
import { loadStage, STAGES } from './content.js';
import { slug, hasWord, ownCard, reverse, isLearning, plain, setStatus } from './cards.js';
import { startRecall } from './recall.js';
import { startWords } from './werkstatt.js';
import { stageLabel } from './niveau.js';
import { textUrl, play } from './audio.js';
import { esc, toast } from './ui.js';

const ROW = 'en-decks', MAIN = 'eigene', PORTION = 10;
const decks = () => (S.decks ??= {});
export function mergeDecks(remote) {
  let changed = false;
  for (const [id, d] of Object.entries(remote ?? {})) if ((d?.updatedAt ?? 0) > (S.decks?.[id]?.updatedAt ?? 0)) (decks()[id] = d), (changed = true);
  return changed;
}
const deckList = () => [{ id: MAIN, name: decks()[MAIN]?.name ?? 'Meine Wörter' }, ...Object.values(decks()).filter((d) => d.id !== MAIN && !d.deleted).sort((a, b) => a.createdAt - b.createdAt)];
const isOwn = (id) => deckList().some((d) => d.id === id);
function setDeck(id, fields) {
  const now = Date.now();
  decks()[id] = { id, createdAt: now, ...decks()[id], ...fields, updatedAt: now };
  save();
  markMeta(ROW);
}

/** One entry per word: the „understand“ card. */
const all = () => Object.values(S.cards).filter((c) => c.id.endsWith('-r') && !c.deleted);
const ownCards = (deck) => all().filter((c) => c.kind === 'eigen' && ((isOwn(c.deck) ? c.deck : MAIN) === deck)).sort((a, b) => b.createdAt - a.createdAt);
const both = (r) => [r, reverse(r)].filter((c) => c && !c.deleted);
const STATE = { neu: 'Neu', dabei: 'Am Lernen', sicher: 'Sicher', bekannt: 'Kenne ich' };
function state(r) {
  if (r.suspended) return 'bekannt';
  if (r.state === 'new') return 'neu';
  return !isLearning(r) && both(r).every((c) => c.state === 'review' && (c.ivl ?? 0) >= 7) ? 'sicher' : 'dabei';
}
const dueIds = (rs, now = Date.now()) => rs.flatMap(both).filter((c) => !c.suspended && c.state !== 'new' && c.due <= now).sort((a, b) => a.due - b.due).map((c) => c.id);
const newIds = (rs, now = Date.now()) => rs.filter((r) => !r.suspended).sort((a, b) => a.createdAt - b.createdAt).flatMap((r) => both(r).filter((c) => c.state === 'new' && c.due <= now)).map((c) => c.id);
const head = (c, side) => plain((String(c?.[side] ?? '').match(/<b>(.*?)<\/b>/) ?? [])[1] ?? '');
const enOf = (c) => c.en ?? head(c, 'front'), deOf = (c) => c.de ?? head(c, 'back');

const bar = (t, back) => `<header class="bar"><a class="back" href="${back}" aria-label="Zurück">‹</a><div class="bar-title">${esc(t)}</div><div class="bar-meta"></div></header>`;
const go = (h) => (location.hash = h);
const words = (n) => `${n} ${n === 1 ? 'Wort' : 'Wörter'}`;

export async function renderStapel(root, arg = '') {
  const [a, b, c] = arg.split('/').filter(Boolean).map(decodeURIComponent);
  if (!a) return overview(root);
  if (a === 'neuer-stapel') return newDeck(root);
  if (a === 'wort') return edit(root, b);
  if (a.startsWith('etappe-')) return stageDeck(root, Number(a.slice(7)));
  if (a !== 'kurs' && !isOwn(a)) return go('#/woerter');
  if (b === 'neu') return quick(root, a);
  if (b === 'liste') return importList(root, a);
  if (b === 'sortieren') return sort(root, a);
  return deck(root, a);
}

// ---------- Overview ----------
let showAll = false;
async function overview(root) {
  const order = STAGES(), at = Math.max(0, order.indexOf(S.course.stage));
  const near = showAll ? order : order.slice(Math.max(0, at - 1), at + 4);
  const stages = await Promise.all(near.map(loadStage));
  if (!location.hash.startsWith('#/woerter')) return;
  const course = all().filter((c) => c.kind !== 'eigen' && c.kind !== 'gram');
  const row = (href, name, sub, due) => `<a class="deck" href="${href}"><span><b>${esc(name)}</b><small>${sub}</small></span>${due ? `<em aria-label="${due} fällig">${due}</em>` : ''}<i aria-hidden="true">›</i></a>`;
  root.innerHTML = `${bar('Wörter', '#/')}
    <main class="ws">
      <p class="cando">Hier lernst du auf eigene Faust weiter. Alles, was du hier lernst, kommt auch beim täglichen Abrufen dran.</p>
      <a class="btn primary wide" href="#/woerter/${MAIN}/neu">Eigenes Wort eingeben</a>
      <section><h3 class="sec">Deine Stapel</h3>
        <div class="decks">${deckList().map((d) => { const cs = ownCards(d.id); return row(`#/woerter/${d.id}`, d.name, cs.length ? words(cs.length) : 'noch leer', dueIds(cs).length); }).join('')}</div>
        <a class="btn ghost wide" href="#/woerter/neuer-stapel">Neuer Stapel</a>
      </section>
      <section><h3 class="sec">Aus deinem Kurs</h3>
        <div class="decks">${row('#/woerter/kurs', 'Schon gelernt', words(course.length), dueIds(course).length)}
        ${stages.filter(Boolean).map((s) => { const ws = [...s.words.flat(), ...s.more]; return row(`#/woerter/etappe-${s.nr}`, `${stageLabel(s.nr)}: ${s.name}`, `${s.level}, ${ws.filter(hasWord).length} von ${ws.length} Wörtern begonnen`); }).join('')}</div>
        ${showAll ? '' : '<button class="btn ghost wide" id="all">Alle Etappen zeigen</button>'}
      </section>
    </main>`;
  root.querySelector('#all')?.addEventListener('click', () => ((showAll = true), overview(root)));
}

function newDeck(root) {
  root.innerHTML = `${bar('Neuer Stapel', '#/woerter')}
    <main class="ws"><form class="stack" id="f"><label for="n">Wie soll der Stapel heißen?</label>
      <input class="input" id="n" maxlength="40" placeholder="Zum Beispiel: Garten" autocomplete="off" />
      <button class="btn primary wide">Anlegen</button></form></main>`;
  const n = root.querySelector('#n');
  root.querySelector('#f').addEventListener('submit', (e) => {
    e.preventDefault();
    const name = n.value.trim();
    if (!name) return n.focus();
    const same = deckList().find((d) => d.name.toLowerCase() === name.toLowerCase());
    if (same) return toast('Diesen Stapel gibt es schon'), go(`#/woerter/${same.id}`);
    const id = `s${Date.now().toString(36)}`;
    setDeck(id, { name });
    go(`#/woerter/${id}`);
  });
}

// ---------- One deck ----------
let filter = '', search = '';
function deck(root, id) {
  const own = id !== 'kurs';
  const name = own ? deckList().find((d) => d.id === id).name : 'Schon gelernt';
  const cs = own ? ownCards(id) : all().filter((c) => c.kind !== 'eigen' && c.kind !== 'gram').sort((a, b) => b.createdAt - a.createdAt);
  const due = dueIds(cs), fresh = own ? newIds(cs) : [];
  const freshWords = cs.filter((c) => state(c) === 'neu').length;
  const n = (s) => cs.filter((c) => state(c) === s).length;
  const session = [...due, ...fresh.slice(0, 2 * PORTION)];
  root.innerHTML = `${bar(name, '#/woerter')}
    <main class="ws">
      ${cs.length ? `<section class="panel deck-top"><p class="deck-due"><b>${due.length}</b><span>${due.length === 1 ? 'Karte fällig' : 'Karten fällig'}</span></p>
        <ul class="deck-nums">${Object.entries(STATE).map(([k, t]) => `<li><b>${n(k)}</b>${t}</li>`).join('')}</ul>
        ${session.length ? `<button class="btn primary wide" id="learn">${due.length ? 'Jetzt lernen' : `${words(Math.min(freshWords, PORTION))} neu lernen`}</button>` : '<p class="small">Gerade ist nichts fällig. Die Wörter kommen von selbst wieder, wenn es Zeit ist.</p>'}</section>` : ''}
      ${own ? `<div class="stack">
        <a class="btn ${cs.length ? 'ghost' : 'primary'} wide" href="#/woerter/${id}/neu">Wort eingeben</a>
        <a class="btn ghost wide" href="#/woerter/${id}/liste">Ganze Liste einfügen</a>
        ${freshWords > 2 ? `<a class="btn ghost wide" href="#/woerter/${id}/sortieren">${freshWords} neue Wörter sortieren</a>` : ''}</div>` : ''}
      ${cs.length ? `<section><h3 class="sec">Alle Wörter</h3>
        <input class="input" id="q" type="search" placeholder="Suchen" aria-label="Wörter durchsuchen" value="${esc(search)}" />
        <div class="chips">${[['', 'Alle'], ...Object.entries(STATE)].map(([k, t]) => `<button class="chip ${filter === k ? 'on' : ''}" data-f="${k}" aria-pressed="${filter === k}">${t}</button>`).join('')}</div>
        <ul class="deck-list" id="list"></ul></section>` : ''}
      ${own && id !== MAIN ? '<details class="more"><summary>Stapel ändern</summary><div class="stack"><button class="btn ghost wide" id="rename">Umbenennen</button><button class="btn ghost wide" id="drop">Stapel löschen</button><p class="small">Beim Löschen wandern die Wörter in „Meine Wörter“.</p></div></details>' : ''}
    </main>`;
  root.querySelector('#learn')?.addEventListener('click', () => startRecall(0, { ids: session, title: name, back: `#/woerter/${id}` }));
  root.querySelector('#rename')?.addEventListener('click', (e) => {
    const box = document.createElement('form');
    box.className = 'stack';
    box.innerHTML = `<input class="input" id="rn" maxlength="40" aria-label="Neuer Name" value="${esc(name)}" /><button class="btn primary">Speichern</button>`;
    e.currentTarget.replaceWith(box);
    box.querySelector('#rn').focus();
    box.addEventListener('submit', (ev) => { ev.preventDefault(); const v = box.querySelector('#rn').value.trim(); if (v) setDeck(id, { name: v }), deck(root, id); });
  });
  root.querySelector('#drop')?.addEventListener('click', (e) => {
    const b = e.currentTarget;
    if (!b.dataset.sure) return (b.dataset.sure = '1'), void (b.textContent = 'Wirklich löschen? Noch einmal tippen');
    cs.flatMap(both).forEach((c) => touch(c, { deck: MAIN }));
    setDeck(id, { deleted: true });
    toast('Stapel gelöscht');
    go('#/woerter');
  });
  if (!cs.length) return;
  let shown = 60;
  const list = root.querySelector('#list');
  const draw = () => {
    const q = search.trim().toLowerCase();
    const hit = cs.filter((c) => (!filter || state(c) === filter) && (!q || `${enOf(c)} ${deOf(c)}`.toLowerCase().includes(q)));
    list.innerHTML = hit.slice(0, shown).map((c) => `<li><button class="deck-word" data-id="${esc(c.id)}"><span><b class="en">${esc(enOf(c))}</b><small>${esc(deOf(c))}</small></span><em class="s-${state(c)}">${STATE[state(c)]}</em></button></li>`).join('')
      || '<li class="small">Nichts gefunden.</li>';
    if (hit.length > shown) list.insertAdjacentHTML('beforeend', `<li><button class="btn ghost wide" id="mehr">Weitere ${hit.length - shown} zeigen</button></li>`);
    list.querySelector('#mehr')?.addEventListener('click', () => ((shown += 100), draw()));
    list.querySelectorAll('[data-id]').forEach((b) => b.addEventListener('click', () => go(`#/woerter/wort/${encodeURIComponent(b.dataset.id)}`)));
  };
  root.querySelector('#q').addEventListener('input', (e) => ((search = e.target.value), draw()));
  root.querySelectorAll('[data-f]').forEach((b) => b.addEventListener('click', () => {
    filter = b.dataset.f;
    root.querySelectorAll('[data-f]').forEach((x) => { x.classList.toggle('on', x === b); x.setAttribute('aria-pressed', x === b); });
    draw();
  }));
  draw();
}
function touch(c, fields) {
  Object.assign(c, fields, { updatedAt: Date.now() });
  markChanged(c.id);
}

/** Words of a stage, also of later ones: learn the next ten with the exercise of the workshop. */
async function stageDeck(root, nr) {
  const s = await loadStage(nr);
  if (!s) return go('#/woerter');
  const ws = [...s.words.flat(), ...s.more], open = ws.filter((w) => !hasWord(w));
  const next = open.slice(0, PORTION);
  root.innerHTML = `${bar(stageLabel(nr), '#/woerter')}
    <main class="ws"><p class="eyebrow">${s.level}</p><h2>${esc(s.name)}</h2>
      <p class="cando">${ws.length - open.length} von ${ws.length} Wörtern hast du begonnen.</p>
      ${next.length ? `<button class="btn primary wide" id="learn">${next.length === 1 ? 'Das letzte Wort' : `Nächste ${next.length} Wörter`} lernen</button>` : '<p>Alle Wörter dieser Etappe sind in deinen Karten.</p>'}
      <ul class="deck-list">${ws.map((w) => `<li><div class="deck-word"><span><b class="en">${esc(w.en)}</b><small>${esc(w.de)}</small></span>${hasWord(w) ? '<em class="s-dabei">Begonnen</em>' : ''}${textUrl(w.en) ? `<button class="icon-btn small" data-say="${esc(w.en)}" aria-label="${esc(w.en)} anhören">▶︎</button>` : ''}</div></li>`).join('')}</ul></main>`;
  root.querySelector('#learn')?.addEventListener('click', () => startWords(next, s.name, `#/woerter/etappe-${nr}`));
  root.querySelectorAll('[data-say]').forEach((b) => b.addEventListener('click', () => play(textUrl(b.dataset.say))));
}

// ---------- Type in a word ----------
const fields = (c = {}) => `
  <label for="en">Englisch</label><input class="input" id="en" lang="en" autocapitalize="off" autocomplete="off" value="${esc(c.en)}" maxlength="120" />
  <label for="de">Deutsch</label><input class="input" id="de" lang="de" autocomplete="off" value="${esc(c.de)}" maxlength="160" />
  <label for="ex">Beispielsatz auf Englisch, wenn du magst</label><input class="input" id="ex" lang="en" autocomplete="off" value="${esc(c.ex)}" maxlength="200" />
  <label for="exDe">Der Satz auf Deutsch, wenn du magst</label><input class="input" id="exDe" lang="de" autocomplete="off" value="${esc(c.exDe)}" maxlength="200" />`;
const read = (root) => Object.fromEntries(['en', 'de', 'ex', 'exDe'].map((k) => [k, root.querySelector('#' + k).value.trim()]));
/** Text of the word if it is a card already, otherwise null. */
const known = (en) => (hasWord({ en }) ? en : null);

function quick(root, id) {
  let n = 0;
  root.innerHTML = `${bar('Wort eingeben', `#/woerter/${id}`)}
    <main class="ws"><form class="stack" id="f">${fields()}
      <p class="small">Mehrere Bedeutungen trennst du mit einem Komma. Beim Abrufen zählt dann jede.</p>
      <button class="btn primary wide">Speichern</button></form>
      <p class="msg" id="msg" role="status"></p>
      <a class="btn ghost wide" href="#/woerter/${id}">Fertig</a></main>`;
  const msg = root.querySelector('#msg'), en = root.querySelector('#en');
  en.focus({ preventScroll: true });
  root.querySelector('#f').addEventListener('submit', (e) => {
    e.preventDefault();
    const w = read(root);
    if (!w.en || !w.de) { msg.className = 'msg err'; msg.textContent = 'Bitte fülle Englisch und Deutsch aus.'; return root.querySelector(w.en ? '#de' : '#en').focus(); }
    if (known(w.en)) { msg.className = 'msg err'; msg.textContent = `„${w.en}“ ist schon in deinen Karten.`; return en.focus(); }
    ownCard(w, id);
    n += 1;
    msg.className = 'msg ok';
    msg.textContent = `„${w.en}“ gespeichert.${n > 1 ? ` Das waren ${n} Wörter.` : ''}`;
    e.target.reset();
    en.focus({ preventScroll: true });
  });
}

function edit(root, cardId) {
  const r = S.cards[cardId];
  if (!r || r.deleted) return go('#/woerter');
  const own = r.kind === 'eigen', back = own ? `#/woerter/${isOwn(r.deck) ? r.deck : MAIN}` : '#/woerter/kurs';
  const s = state(r);
  root.innerHTML = `${bar('Wort', back)}
    <main class="ws">
      ${own ? `<form class="stack" id="f">${fields(r)}${deckList().length > 1 ? `<label for="dk">Stapel</label><select class="input" id="dk">${deckList().map((d) => `<option value="${d.id}" ${d.id === r.deck ? 'selected' : ''}>${esc(d.name)}</option>`).join('')}</select>` : ''}
        <button class="btn primary wide">Änderungen speichern</button></form>`
      : `<div class="word-card"><div class="w-en en">${esc(enOf(r))}</div><div class="w-de">${esc(deOf(r))}</div><div class="w-ex en">${esc(r.say ?? '')}</div></div>`}
      <section class="panel stack"><p><b>${STATE[s]}</b></p>
        ${s === 'bekannt' ? '<button class="btn ghost wide" data-s="neu">Wieder abfragen</button>' : '<button class="btn ghost wide" data-s="bekannt">Kenne ich schon, nicht mehr abfragen</button>'}
        ${s === 'dabei' || s === 'sicher' ? '<button class="btn ghost wide" data-s="neu">Von vorn lernen</button>' : ''}
        ${own ? '<button class="btn ghost wide" id="del">Wort löschen</button>' : ''}</section>
    </main>`;
  root.querySelectorAll('[data-s]').forEach((b) => b.addEventListener('click', () => (setStatus(r, b.dataset.s), toast('Gespeichert'), go(back))));
  root.querySelector('#del')?.addEventListener('click', (e) => {
    const b = e.currentTarget;
    if (!b.dataset.sure) return (b.dataset.sure = '1'), void (b.textContent = 'Wirklich löschen? Noch einmal tippen');
    both(r).forEach((c) => touch(c, { deleted: true, suspended: true })); // stays as a marker, so that other devices delete it too
    toast('Gelöscht');
    go(back);
  });
  root.querySelector('#f')?.addEventListener('submit', (e) => {
    e.preventDefault();
    const w = read(root);
    if (!w.en || !w.de) return toast('Englisch und Deutsch dürfen nicht leer sein');
    ownCard(w, root.querySelector('#dk')?.value ?? r.deck, r); // the learning state stays
    toast('Gespeichert');
    go(back);
  });
}

// ---------- Paste a list ----------
/** One word per line: „English <separator> German <separator> example“. Separator: tab, ; or = or „ - “ (from the flashcard app). */
export function parseList(text) {
  const lines = String(text ?? '').split(/\r?\n/).map((l) => l.trim()).filter((l) => l && !l.startsWith('#'));
  const seps = ['\t', ';', ' = ', ' – ', ' - ', '=', ','];
  const sep = seps.find((s) => lines.filter((l) => l.includes(s)).length >= Math.ceil(lines.length * 0.6));
  const ok = [], bad = [];
  for (const l of lines) {
    const [en, de, ex = '', exDe = ''] = (sep ? l.split(sep) : [l]).map((x) => x.trim().replace(/^"|"$/g, ''));
    if (en && de) ok.push({ en, de, ex, exDe });
    else bad.push(l);
  }
  return { ok, bad };
}
function importList(root, id) {
  root.innerHTML = `${bar('Liste einfügen', `#/woerter/${id}`)}
    <main class="ws"><p class="cando">Ein Wort pro Zeile: erst Englisch, dann ein Semikolon, dann Deutsch. Auch Listen aus Excel klappen.</p>
      <form class="stack" id="f"><textarea class="input ta" id="t" rows="8" aria-label="Liste" placeholder="hedgehog; Igel&#10;to weed; Unkraut jäten"></textarea>
        <p class="msg" id="msg" role="status"></p><button class="btn primary wide">Übernehmen</button></form></main>`;
  const t = root.querySelector('#t'), msg = root.querySelector('#msg');
  const check = () => {
    const { ok, bad } = parseList(t.value), fresh = [], names = new Set();
    for (const w of ok) { const k = slug(w.en) || w.en; if (!known(w.en) && !names.has(k)) names.add(k), fresh.push(w); }
    return { fresh, bad, twice: ok.length - fresh.length };
  };
  t.addEventListener('input', () => {
    const { fresh, bad, twice } = check();
    msg.className = 'msg';
    msg.textContent = t.value.trim() ? [`${words(fresh.length)} erkannt.`, twice ? `${twice} schon vorhanden.` : '', bad.length ? `${bad.length} Zeilen ohne Übersetzung, zum Beispiel „${bad[0].slice(0, 40)}“.` : ''].filter(Boolean).join(' ') : '';
  });
  root.querySelector('#f').addEventListener('submit', (e) => {
    e.preventDefault();
    const { fresh } = check();
    if (!fresh.length) { msg.className = 'msg err'; msg.textContent = 'Ich finde keine neuen Wörter in der Liste.'; return; }
    fresh.forEach((w) => ownCard(w, id));
    toast(`${words(fresh.length)} übernommen`);
    go(fresh.length > 2 ? `#/woerter/${id}/sortieren` : `#/woerter/${id}`);
  });
}

// ---------- Sort new words ----------
function sort(root, id) {
  const queue = ownCards(id).filter((c) => state(c) === 'neu').sort((a, b) => a.createdAt - b.createdAt), total = queue.length, undo = [];
  const draw = () => {
    if (!location.hash.endsWith('/sortieren')) return;
    const c = queue[0];
    if (!c) {
      root.innerHTML = `${bar('Sortieren', `#/woerter/${id}`)}<main class="ws center"><p class="big">Alles sortiert</p><p class="small">${total ? 'Die neuen Wörter kommen jetzt nach und nach dran.' : 'Hier gibt es gerade nichts zu sortieren.'}</p><a class="btn primary" href="#/woerter/${id}">Zum Stapel</a></main>`;
      return;
    }
    root.innerHTML = `${bar('Sortieren', `#/woerter/${id}`)}
      <main class="ws"><p class="eyebrow">Noch ${words(queue.length)}</p>
        <div class="word-card"><div class="w-en en">${esc(c.en)}</div><div class="w-de">${esc(c.de)}</div>${c.ex ? `<div class="w-ex en">${esc(c.ex)}</div>` : ''}</div>
        <button class="btn primary wide" data-s="neu">Neu für mich</button>
        <button class="btn ghost wide" data-s="eingeschlafen">Kannte ich mal, auffrischen</button>
        <button class="btn ghost wide" data-s="bekannt">Kenne ich schon</button>
        ${undo.length ? '<button class="btn ghost wide" id="undo">Letztes zurücknehmen</button>' : ''}</main>`;
    root.querySelectorAll('[data-s]').forEach((b) => b.addEventListener('click', () => {
      if (b.dataset.s !== 'neu') setStatus(c, b.dataset.s);
      undo.push(queue.shift());
      draw();
    }));
    root.querySelector('#undo')?.addEventListener('click', () => { const x = undo.pop(); setStatus(x, 'neu'); queue.unshift(x); draw(); });
  };
  draw();
}
