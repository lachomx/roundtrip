// Station „Grammatik“: new pattern (explanation, exercises) → round of mixed tasks, due patterns first (gramrunde.js) → one own sentence.
// First come the patterns that went wrong in the placement test (S.profile.gramFirst), then the order of the course.
import { S, save, recordReview, block } from './store.js';
import { schedule, statusFields } from './scheduler.js';
import { isGrammar, gramCard, grammarParts, checkWithAlso, norm, isRight, typoOf, sentenceTypo } from './cards.js';
import { markChanged, markMeta } from './sync.js';
import { audioUrl, play, stop, textUrl } from './audio.js';
import { esc, focusTop } from './ui.js';
import { todayKey, commitDay, GRAM } from './content.js';
import { mountCheer } from './eule.js';
import { plan } from './lektionen.js';
import { gramLevel, levelNumber } from './niveau.js';
import { buildRound, gramRound, canRound } from './gramrunde.js';

const WS_ROW = 'en-werkstatt';
const MAX_REVIEWS = 8;
let ses = null;

// ---------- Which cards ----------
const grammarCards = () => Object.values(S.cards).filter((c) => isGrammar(c) && !c.suspended && GRAM[c.gid]);
export function dueGrammar(now = Date.now()) {
  return grammarCards().filter((c) => c.state !== 'new' && c.due <= now).sort((a, b) => a.due - b.due);
}
/** Order: what the newest personal lesson puts first, for beginners (below B1) the basics (A1), weak spots of the placement test,
    personal topics, then the course from the level below the learner's own upwards; what lies further below comes last. */
export function grammarOrder() {
  const all = Object.values(GRAM).sort((a, b) => a.nr - b.nr);
  const byId = (ids) => (ids ?? []).map((id) => GRAM[id]).filter(Boolean);
  const lv = gramLevel(), from = lv < 3 ? 1 : Math.floor(lv) - 1;
  const course = all.filter((p) => !p.personal), num = (p) => levelNumber(p.level) || 3;
  return [...new Set([...byId(plan().gramFirst), ...(lv < 3 ? course.filter((p) => p.level === 'A1') : []), ...byId(S.profile?.gramFirst), ...all.filter((p) => p.personal), ...course.filter((p) => num(p) >= from), ...course.reverse()])];
}
/** Today's new pattern id (one per day, fixed once started). */
export function newGrammarToday() {
  const b = S.blocks?.[todayKey()]?.grammatik;
  const open = (id) => !S.cards['g-' + id] || (S.cards['g-' + id].state === 'new' && !S.cards['g-' + id].suspended);
  if (b?.newId) return open(b.newId) ? b.newId : null;
  return grammarOrder().find((p) => open(p.id))?.id ?? null;
}

export function startGrammatik() {
  const id = newGrammarToday();
  const fresh = id ? gramCard(id) : null;
  const due = dueGrammar().slice(0, MAX_REVIEWS);
  ses = { fresh, queue: [], nNew: fresh ? 1 : 0, due, idx: 0, step: fresh ? 'intro' : 'round', ex: 0, round: null, wrong: [], done: 0, written: false, ended: false };
  if (fresh) block(todayKey(), 'grammatik').newId ??= id;
  if (location.hash === '#/grammatik') window.dispatchEvent(new HashChangeEvent('hashchange'));
  else location.hash = '#/grammatik';
}

export async function renderGrammatik(root) {
  if (!ses) return void (location.hash = '#/');
  stop();
  window.scrollTo(0, 0);
  if (ses.step === 'intro') return intro(root);
  if (ses.step === 'ex') return exercise(root);
  if (ses.step === 'round') return round(root);
  if (ses.step === 'write') return write(root);
  return summary(root);
}

const header = (sub) => `
  <header class="bar">
    <a class="back" href="#/" aria-label="Zurück">‹</a>
    <div class="bar-title">Grammatik</div>
    <div class="bar-meta">${esc(sub ?? '')}</div>
  </header>`;

const next = (root, step) => ((ses.step = step), renderGrammatik(root));

// ---------- 1. New pattern: what it does ----------
function intro(root) {
  const c = ses.fresh;
  const g = grammarParts(c);
  const e = GRAM[c.gid];
  const examples = [{ en: g.example, de: g.translation }, ...(e?.beispiele ?? [])]
    .filter((x, i, all) => all.findIndex((y) => y.en.replace(/\s/g, '') === x.en.replace(/\s/g, '')) === i);
  const nr = ses.nNew - ses.queue.length;
  root.innerHTML = `${header(ses.nNew > 1 ? `Neu ${nr}/${ses.nNew}` : 'Neu')}
    <main class="recall gram">
      <p class="gram-tag">${e?.personal ? 'Neues Thema, für dich' : e?.level === 'A1' ? 'Grundlagen' : (S.profile?.gramFirst ?? []).includes(c.gid) ? 'Neues Thema, aus deinem Test' : 'Neues Thema'}</p>
      <div class="card-face en gram-head">${esc(g.pattern)}</div>
      <p class="gram-meaning">${esc(g.meaning)}</p>
      <section class="gram-box">
        <h4>Wann du es brauchst</h4>
        ${e?.erklaerung ? `<p>${esc(e.erklaerung).replace(/\n/g, '<br>')}</p>` : `<p class="muted">Erklärung fehlt noch.</p>`}
      </section>
      ${g.forms || e?.formen ? `<section class="gram-box"><h4>So wird es gebildet</h4><p class="gram-forms">${esc(e?.formen ?? g.forms).replace(/\n/g, '<br>')}</p></section>` : ''}
      <section class="gram-box">
        <h4>Beispiel${examples.length > 1 ? 'e' : ''}</h4>
        ${examples.map((x, i) => `<div class="gram-ex"><button class="icon-btn small" data-say="${i}" aria-label="Anhören">▶︎</button><div><div class="en">${esc(x.en)}</div>${x.de ? `<div class="muted">${esc(x.de)}</div>` : ''}</div></div>`).join('')}
      </section>
      ${e?.hinweis ? `<section class="gram-box warn"><h4>Typischer Fehler</h4><p>${esc(e.hinweis)}</p></section>` : ''}
      <button class="btn primary wide" id="go">${(e?.uebungen ?? []).length ? `Üben (${e.uebungen.length})` : 'Weiter'}</button>
      <button class="btn ghost wide" id="known">Kann ich schon</button>
    </main>`;
  const urls = examples.map((x, i) => (i === 0 ? audioUrl(c) : null) ?? textUrl(x.en));
  root.querySelectorAll('[data-say]').forEach((b) => {
    const u = urls[Number(b.dataset.say)];
    if (!u) b.style.visibility = 'hidden'; // keep the sentences aligned
    else b.addEventListener('click', () => play(u));
  });
  if (urls[0]) play(urls[0]);
  // „Kann ich schon“: this topic does not come again, the next open one takes its place today
  root.querySelector('#known').addEventListener('click', () => {
    const card = S.cards[c.id] ?? c;
    Object.assign(card, statusFields('bekannt', S.settings), { updatedAt: Date.now() });
    markChanged(card.id);
    delete block(todayKey(), 'grammatik').newId;
    save();
    startGrammatik();
  });
  root.querySelector('#go').addEventListener('click', () => {
    ses.ex = 0;
    if ((e?.uebungen ?? []).length) next(root, 'ex');
    else learned(root);
  });
}

/** The new card counts as learned once: it gets its first rating and enters the review cycle. */
function learned(root) {
  rateCard(ses.fresh, 3);
  ses.fresh = ses.queue.shift() ?? null;
  ses.ex = 0;
  if (ses.fresh) return next(root, 'intro');
  next(root, 'round');
}

// ---------- 2. Exercises of the new pattern (from the textbook, later) ----------

function exercise(root) {
  const g = grammarParts(ses.fresh);
  const list = GRAM[ses.fresh.gid]?.uebungen ?? [];
  const x = list[ses.ex];
  if (!x) return learned(root);
  const n = `${ses.ex + 1}/${list.length}`;
  const goOn = () => ((ses.ex += 1), renderGrammatik(root));
  const frame = (task, body) => {
    root.innerHTML = `${header(n)}
      <main class="recall gram">
        <p class="gram-tag">Übung · ${esc(g.pattern)}</p>
        <p class="hint">${esc(task)}</p>
        ${body}
      </main>`;
  };
  const solution = (ok, extra = '') => `
    <div class="card-back gram-sol">${ok === null ? '' : `<p class="gram-verdict ${ok ? 'ok' : 'off'}">${ok ? 'Richtig.' : (x.type === 'gap' ? 'Gesucht ist:' : 'So ist es richtig:')}</p>`}${extra}<div class="en">${esc(x.loesung ?? x.answer ?? '')}</div>${x.de ? `<div><i>${esc(x.de)}</i></div>` : ''}</div>
    <button class="btn primary wide" id="next">Weiter</button>`;
  const showSolution = (ok, extra) => {
    root.querySelector('#ans').innerHTML = solution(ok, extra);
    const u = textUrl(x.loesung ?? x.answer ?? '');
    if (u) play(u);
    root.querySelector('#next').addEventListener('click', goOn);
  };

  if (x.type === 'choice') {
    // { type, aufgabe?, en: "… ___ …", options: [...], answer, loesung?, de? }
    const opts = [...x.options].sort(() => Math.random() - 0.5);
    frame(x.aufgabe ?? 'Was passt in die Lücke?', `
      <div class="card-face en gram-en">${esc(x.en)}</div>
      ${x.de ? `<p class="gr-de">${esc(x.de)}</p>` : ''}
      <div class="gram-opts en">${opts.map((o, i) => `<button class="gram-opt" data-o="${i}">${esc(o)}</button>`).join('')}</div>
      <div id="ans"></div>`);
    root.querySelectorAll('.gram-opt').forEach((b) => b.addEventListener('click', () => {
      const pick = opts[Number(b.dataset.o)];
      root.querySelectorAll('.gram-opt').forEach((y) => {
        const o = opts[Number(y.dataset.o)];
        y.disabled = true;
        y.classList.add(o === x.answer ? 'right' : o === pick ? 'wrong' : 'dim');
      });
      x.loesung ??= x.en.replace('___', x.answer);
      showSolution(pick === x.answer);
    }));
  } else if (x.type === 'gap') {
    // { type, aufgabe?, en: "… ___ …", answer, tipp?, de? } – one short word or ending, not a translation
    frame(x.aufgabe ?? 'Ergänze die Lücke.', `
      <div class="card-face en gram-en">${esc(x.en)}</div>
      ${x.de ? `<p class="gr-de">${esc(x.de)}</p>` : ''}
      ${x.tipp ? `<p class="small">Tipp: ${esc(x.tipp)}</p>` : ''}
      <form id="f" class="answer" autocomplete="off">
        <input id="t" class="input" lang="en" placeholder="Auf Englisch" autocapitalize="off" autocorrect="off" spellcheck="false" enterkeyhint="done" />
        <button class="btn primary" type="submit">Prüfen</button>
      </form>
      <div id="ans"></div>`);
    const inp = root.querySelector('#t');
    setTimeout(() => focusTop(inp), 50);
    root.querySelector('#f').addEventListener('submit', (ev) => {
      ev.preventDefault();
      root.querySelector('#f').remove();
      x.loesung ??= x.en.replace('___', x.answer);
      const v = checkWithAlso(inp.value, x.answer, x.auch);
      const wholes = [x.answer, ...(x.auch ?? [])].map((a) => x.en.replace('___', a)); // the whole sentence counts too
      const whole = wholes.some((s) => norm(s) === norm(inp.value)), slip = typoOf(inp.value, x.answer, x.auch) ?? wholes.find((s) => sentenceTypo(inp.value, s));
      const ok = isRight(v) || whole || !!slip;
      showSolution(ok, ok && !whole && !['match', 'also'].includes(v) ? `<p class="small">Nur vertippt, das zählt nicht als Fehler. So schreibt man es: <b class="en">${esc(slip)}</b></p>` : '');
    });
  } else if (x.type === 'order') {
    // { type, aufgabe?, parts: [in the right order], de? } – tap the pieces into a sentence
    const pool = x.parts.map((p, i) => ({ p, i })).sort(() => Math.random() - 0.5);
    const built = [];
    frame(x.aufgabe ?? 'Bring die Teile in die richtige Reihenfolge.', `
      ${x.de ? `<div class="card-face gram-de">${esc(x.de)}</div>` : ''}
      <div class="gram-built en" id="built"></div>
      <div class="gram-tiles en" id="tiles"></div>
      <div id="ans"></div>`);
    const draw = () => {
      root.querySelector('#built').innerHTML = built.map((t, k) => `<button class="gram-tile on" data-k="${k}">${esc(t.p)}</button>`).join('') || '<span class="muted">Tippe die Teile an</span>';
      root.querySelector('#tiles').innerHTML = pool.map((t, k) => `<button class="gram-tile" data-p="${k}">${esc(t.p)}</button>`).join('');
      root.querySelectorAll('[data-p]').forEach((b) => b.addEventListener('click', () => {
        built.push(pool.splice(Number(b.dataset.p), 1)[0]);
        draw();
        if (!pool.length) {
          x.loesung ??= x.parts.join(' ');
          showSolution(built.every((t, k) => t.p === x.parts[k])); // by text: two equal pieces may be swapped
        }
      }));
      root.querySelectorAll('[data-k]').forEach((b) => b.addEventListener('click', () => {
        if (!pool.length) return;
        pool.push(built.splice(Number(b.dataset.k), 1)[0]);
        draw();
      }));
    };
    draw();
  } else if (x.type === 'dialog') {
    // { type, aufgabe?, a: "question", hinweis?: "Stichwörter", options: [3 answers], answer, de? }
    // You pick the fitting answer instead of typing it.
    const opts = [...x.options].sort(() => Math.random() - 0.5);
    frame(x.aufgabe ?? 'Welche Antwort passt?', `
      <div class="gram-chat"><span class="gram-who">A</span><p class="en">${esc(x.a)}</p></div>
      ${x.hinweis ? `<p class="small">Stichwörter: <span class="en">${esc(x.hinweis)}</span></p>` : ''}
      <div class="gram-opts en">${opts.map((o, i) => `<button class="gram-opt" data-o="${i}"><span class="gram-who">B</span> ${esc(o)}</button>`).join('')}</div>
      <div id="ans"></div>`);
    root.querySelectorAll('.gram-opt').forEach((b) => b.addEventListener('click', () => {
      const pick = opts[Number(b.dataset.o)];
      root.querySelectorAll('.gram-opt').forEach((y) => {
        const o = opts[Number(y.dataset.o)];
        y.disabled = true;
        y.classList.add(o === x.answer ? 'right' : o === pick ? 'wrong' : 'dim');
      });
      x.loesung ??= x.answer;
      showSolution(pick === x.answer);
    }));
  } else {
    // „transform“ and anything else from the book: do it in your head or on paper, then compare
    // { type: "transform", aufgabe, en, loesung, de? }
    frame(x.aufgabe ?? 'Bilde den Satz, dann vergleiche.', `
      <div class="card-face en gram-en">${esc(x.en ?? '')}</div>
      <p class="small">Sag den neuen Satz laut, dann vergleiche.</p>
      <div id="ans"><button class="btn primary wide" id="show">Lösung zeigen</button></div>`);
    root.querySelector('#show').addEventListener('click', () => showSolution(null));
  }
}

// ---------- 3. Round: mixed tasks, due patterns first ----------
function round(root) {
  if (!ses.round) {
    const tasks = buildRound(ses.due.map((c) => c.gid));
    ses.round = { tasks, n: tasks.length, i: 0, right: 0, results: {} };
  }
  gramRound(root, ses.round, {
    frame: (sub, html) => `${header(sub)}<main class="recall gram">${html}</main>`,
    done: () => {
      for (const c of ses.due) {
        const r = ses.round.results[c.gid];
        if (!r) continue;
        const right = r.filter(Boolean).length;
        rateCard(c, right === r.length ? 3 : right ? 2 : 1);
        if (right < r.length) ses.wrong.push(c.id);
      }
      ses.due = [];
      next(root, ses.extra ? 'summary' : 'write');
    },
  });
}

function rateCard(card, r) {
  const c = S.cards[card.id] ?? card; // the live object, see recall.js (bug 11.12.2026)
  const wasNew = c.state === 'new';
  const plan = schedule(c, r, S.settings);
  Object.assign(c, plan, { updatedAt: Date.now() });
  recordReview(c, wasNew, plan.state === 'review', r);
  block(todayKey(), 'grammatik').reviews += 1;
  markChanged(c.id);
  ses.done += 1;
  save();
}

// ---------- 4. Own sentence with a pattern ----------
/** Is the pattern in the sentence? Each pattern may carry a regular expression; without one there is no verdict. */
const hasPattern = (text, gid) => (GRAM[gid]?.probe ? new RegExp(GRAM[gid].probe, 'i').test(text.replace(/[’‘`]/g, "'")) : null);

function sentencePattern() {
  const id = block(todayKey(), 'grammatik').newId;
  const pick = (id && S.cards['g-' + id]) || (ses.wrong[0] && S.cards[ses.wrong[0]]) || ses.due[0];
  if (pick) return pick;
  const learned = grammarCards().filter((c) => c.state !== 'new');
  return learned[Math.floor(Math.random() * learned.length)] ?? null;
}

function write(root) {
  const c = ses.sentenceCard ??= sentencePattern();
  if (!c) return next(root, 'summary');
  const g = grammarParts(c);
  root.innerHTML = `${header('Eigener Satz')}
    <main class="recall gram">
      <p class="gram-tag">Eigener Satz</p>
      <p class="hint">Schreib einen eigenen Satz dazu, am besten etwas Wahres aus deinem Leben.</p>
      <div class="gram-mini"><b class="en">${esc(g.pattern)}</b><span>${esc(g.meaning)}</span></div>
      <form id="f" class="answer" autocomplete="off">
        <textarea id="t" class="input ta" lang="en" rows="3" placeholder="Auf Englisch"></textarea>
        <button class="btn primary" type="submit">Prüfen</button>
        <button class="btn ghost" type="button" id="skip">Heute überspringen</button>
      </form>
      <div id="ans"></div>
    </main>`;
  const inp = root.querySelector('#t');
  setTimeout(() => focusTop(inp), 50);
  root.querySelector('#skip').addEventListener('click', () => next(root, 'summary'));
  root.querySelector('#f').addEventListener('submit', (ev) => {
    ev.preventDefault();
    const text = inp.value.trim();
    if (!text) return;
    const found = hasPattern(text, c.gid);
    (S.sentences ??= []).push({ day: todayKey(), stage: null, word: g.pattern, kind: 'grammatik', text, feedback: null });
    markMeta(WS_ROW);
    save();
    ses.written = true;
    inp.disabled = true;
    root.querySelector('#f').querySelectorAll('button').forEach((b) => b.remove());
    root.querySelector('#ans').innerHTML = `
      <p class="yours ${found === false ? 'near' : 'ok'}"><em>${found === false
        ? `Ich finde „${esc(g.pattern)}“ nicht im Satz. Vergleich mit dem Beispiel.`
        : 'Gespeichert. Vergleich deinen Satz mit dem Beispiel. Die App prüft nur, ob das Thema vorkommt, nicht den ganzen Satz.'}</em></p>
      <div class="card-back gram-sol"><div class="muted small">Zum Vergleich</div><div class="en">${esc(g.example)}</div>${g.translation ? `<div><i>${esc(g.translation)}</i></div>` : ''}${g.forms ? `<div class="gram-forms">${esc(g.forms)}</div>` : ''}</div>
      <div class="row"><button class="btn ghost" id="again">Noch ein Satz</button><button class="btn primary" id="end">Fertig</button></div>`;
    root.querySelector('#again').addEventListener('click', () => write(root));
    root.querySelector('#end').addEventListener('click', () => next(root, 'summary'));
  });
}

// ---------- 5. Done ----------
function summary(root) {
  const b = block(todayKey(), 'grammatik');
  if (!ses.saved) {
    b.done = true;
    commitDay();
    ses.saved = true;
    save();
  }
  const left = dueGrammar().length;
  root.innerHTML = `${header('')}
    <main class="recall center">
      <div class="owl-slot"></div>
      <p class="big">Grammatik geschafft</p>
      <p class="small">${[ses.nNew ? `${ses.nNew} neues Thema` : '', ses.round?.n ? `${ses.round.right} von ${ses.round.n} Aufgaben richtig` : '', ses.written ? 'ein eigener Satz' : ''].filter(Boolean).join(' · ') || 'Für heute erledigt'}</p>
      ${left ? `<p class="small">Noch ${left} fällig, die kommen morgen dran.</p>` : ''}
      <a class="btn primary" href="#/">Zurück zu Heute</a>
      ${canRound() ? '<button class="btn ghost" id="more">Noch eine Übungsrunde</button>' : ''}
    </main>`;
  root.querySelector('#more')?.addEventListener('click', () => ((ses.round = null), (ses.due = []), (ses.extra = true), next(root, 'round')));
  mountCheer(root);
}
