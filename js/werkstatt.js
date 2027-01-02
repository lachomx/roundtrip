// Station „Werkstatt“: new words with first-day retrieval (P3: R69), cloze with typed answers (P1, P5),
// own sentences (P4: R12, R14), word choice, listening dialogue (P8), shadowing (R25 C) and self-talk 3/2/1 (P6: R41, R42).
// Amounts and order are a proposal (Vorschlag, nicht belegt), see the plan, sections 3 and 4.
import { mountCheer } from './eule.js';
import { S, save, recordReview, block } from './store.js';
import { schedule, MIN } from './scheduler.js';
import { checkAnswer, checkWithAlso, isRight, typoOf, alsoGap, realMistake, wordCard, wordsOfToday, knownWord, slowed } from './cards.js';
import { markChanged, markMeta } from './sync.js';
import { textUrl, play, stop, playSequence } from './audio.js';
import { canRecord, startRecording } from './recorder.js';
import { currentStage, stepsFor, dayIndex, commitDay, EXERCISES, todayKey } from './content.js';
import { esc, focusTop } from './ui.js';
import { stageLabel } from './niveau.js';

const WS_ROW = 'en-werkstatt'; // own sentences + mistakes, synced as one row

let ses = null;
let cleanup = () => {};

export async function startWerkstatt(only) {
  const stage = await currentStage();
  if (!stage) return;
  const today = await wordsOfToday(stage, dayIndex());
  const steps = only ? [only] : stepsFor().filter(([n]) => n !== 'words' || today.length);
  ses = { today, stage, steps, i: -1, start: Date.now(), results: [], ended: false };
  go('#/werkstatt');
}

/** Words of a personal lesson with the same exercise; does not count as the workshop of the day. */
export function startWords(words, title, back) {
  ses = { today: words, stage: { nr: S.course.stage, name: title, cando: '', words: [words] }, steps: [['words', 0]], i: 0, start: Date.now(), results: [], ended: false, back };
  go('#/werkstatt');
}

function go(hash) {
  if (location.hash === hash) window.dispatchEvent(new HashChangeEvent('hashchange'));
  else location.hash = hash;
}

const elapsedMin = () => Math.round((Date.now() - ses.start) / MIN);

export function renderWerkstatt(root) {
  cleanup();
  cleanup = () => {};
  stop();
  if (!ses) {
    location.hash = '#/';
    return;
  }
  if (ses.i < 0) return overview(root);
  if (ses.i >= ses.steps.length) return summary(root);
  const [name, arg] = ses.steps[ses.i];
  const done = (result) => {
    ses.results.push({ name, arg, ...result });
    ses.i += 1;
    renderWerkstatt(root);
  };
  const frame = (title, inner) => `
    <header class="bar"><a class="back" href="#/" aria-label="Zurück">‹</a>
      <div class="bar-title">${esc(title)}</div>
      <div class="bar-meta">${ses.i + 1}/${ses.steps.length}</div></header>
    <main class="ws">${inner}</main>`;
  EX[name](root, ses.stage, arg, done, frame);
}

// ---------- Overview ----------
function overview(root) {
  const st = ses.stage;
  const plan = ses.steps.map(([n, a]) => `<li>${EXERCISES[n]}${n === 'words' ? `, ${ses.today.length} Stück` : ''}</li>`).join('');
  const all = Object.entries(EXERCISES)
    .map(([k, v]) => `<button class="chip" data-only="${k}">${v}</button>`)
    .join('');
  root.innerHTML = `
    <header class="bar"><a class="back" href="#/" aria-label="Zurück">‹</a><div class="bar-title">Werkstatt</div><div class="bar-meta"></div></header>
    <main class="ws">
      <p class="eyebrow">${stageLabel(st.nr)}, Lerntag ${dayIndex() + 1}</p>
      <h2>${esc(st.name)}</h2>
      <p class="cando">Ziel der Etappe: ${esc(st.cando)}</p>
      <div class="panel"><p class="small">Heute in der Werkstatt, etwa 15 Minuten:</p><ol class="steps">${plan}</ol>${slowed() ? '<p class="small">Heute kommen weniger neue Wörter, weil viele Karten zum Abrufen warten.</p>' : ''}</div>
      <button class="btn primary wide" id="go">Los geht's</button>
      <details class="more"><summary>Andere Übung wählen</summary><div class="chips">${all}</div></details>
    </main>`;
  root.querySelector('#go').addEventListener('click', () => ((ses.i = 0), renderWerkstatt(root)));
  root.querySelectorAll('[data-only]').forEach((b) =>
    b.addEventListener('click', () => {
      const k = b.dataset.only;
      ses.steps = [[k, k === 'words' || k === 'workshop' ? Math.min(2, dayIndex()) : undefined]];
      ses.i = 0;
      renderWerkstatt(root);
    }),
  );
}

// ---------- Summary ----------
function summary(root) {
  const day = todayKey();
  const b = block(day, 'werkstatt');
  if (ses.back) ses.saved = true;
  if (!ses.saved) {
    b.minutes += Math.max(1, elapsedMin());
    b.done = true;
    commitDay();
    (S.werkstatt ??= {})[day] = [...(S.werkstatt[day] ?? []), ...ses.results.map((r) => ({ ...r, stage: ses.stage.nr }))];
    ses.saved = true;
    save();
  }
  const lines = ses.results.map((r) => `<li>${EXERCISES[r.name]}${r.score ? ` · ${r.score}` : ''}</li>`).join('');
  root.innerHTML = `
    <header class="bar"><a class="back" href="#/" aria-label="Zurück">‹</a><div class="bar-title">Werkstatt</div><div class="bar-meta"></div></header>
    <main class="ws center">
      <div class="owl-slot"></div>
      <p class="big">${ses.back ? 'Neue Wörter gelernt' : 'Werkstatt erledigt'}</p>
      <ul class="plain">${lines}</ul>
      <p class="small">${Math.max(1, elapsedMin()) === 1 ? '1 Minute' : Math.max(1, elapsedMin()) + ' Minuten'}.${ses.results.some((r) => r.name === 'words') ? ' Die neuen Wörter kommen morgen beim Abrufen wieder.' : ''}</p>
      ${ses.back ? `<a class="btn ghost" href="${ses.back}">${ses.back.includes('woerter') ? 'Zurück zu den Wörtern' : 'Zurück zur Lektion'}</a>` : ''}
      <a class="btn primary" href="#/">Zurück zu Heute</a>
    </main>`;
  mountCheer(root);
}

// ---------- Helpers ----------
const audioBtn = (text, label = '▶︎') => (textUrl(text) ? `<button class="icon-btn" data-say="${esc(text)}" aria-label="Anhören">${label}</button>` : '');
function wireAudio(root) {
  root.querySelectorAll('[data-say]').forEach((b) => b.addEventListener('click', () => play(textUrl(b.dataset.say))));
}
const blank = (sentence, gap) => esc(sentence).replace(esc(gap), '<span class="gap">＿＿＿</span>');

/** Typed answer for a gap: exact form counts, also mistyped; the dictionary form or a near miss counts as „fast“. */
function judge(typed, gap, base, also) {
  const v = checkWithAlso(typed, gap, also);
  if (isRight(v)) return v;
  if (base && checkAnswer(typed, base) === 'match') return 'close';
  return v;
}

/** Rate a word card after a first-day retrieval with the scheduler of „Lernen“ (only cards that are new or still learning). */
function rateWord(card, ok) {
  card = card && (S.cards[card.id] ?? card); // live object, see rate() in recall.js
  if (!card || (card.state !== 'new' && card.state !== 'learning')) return;
  const wasNew = card.state === 'new';
  const plan = schedule(card, ok ? 3 : 1, S.settings);
  Object.assign(card, plan, { updatedAt: Date.now() });
  recordReview(card, wasNew, plan.state === 'review', ok ? 3 : 1);
  markChanged(card.id);
}

function noteMistake(kind, wrong, right, context) {
  (S.mistakes ??= []).push({ day: todayKey(), kind, wrong, right, context, stage: ses.stage.nr });
  markMeta(WS_ROW);
}

const EX = {};

// ---------- New words: show → gap at once → second round at the end ----------
EX.words = (root, st, idx = 0, done, frame) => {
  const words = [...((ses.today?.length ? ses.today : st.words[Math.min(idx, 2)]) ?? [])];
  const queue = words.map((w, i) => ({ w, i, phase: 'show' }));
  const round2 = [];
  const result = { right1: 0, right2: 0, n: words.length };
  let busy = false;
  const cards = {};
  const step = () => {
    const item = queue.shift() ?? round2.shift();
    if (!item) {
      return done({ score: `${result.right2}/${result.n} am Ende richtig`, words: words.filter(Boolean).map((w) => w.en) });
    }
    const { w } = item;
    if (item.phase === 'show') {
      cards[item.i] = wordCard(w);
      root.innerHTML = frame(EXERCISES.words, `
        <p class="eyebrow">Neues Wort ${item.i + 1} von ${words.length}</p>
        <div class="word-card">
          <div class="w-en en">${esc(w.en)} ${audioBtn(w.en)}</div>
          <div class="w-de">${esc(w.de)}</div>
          <div class="w-ex en">${esc(w.ex)} ${audioBtn(w.ex)}</div>
          <div class="w-exde">${esc(w.exDe)}</div>
        </div>
        <button class="btn primary wide" id="next">Gemerkt, abfragen</button>
        <button class="btn ghost wide" id="known">Kenne ich schon</button>`);
      wireAudio(root);
      play(textUrl(w.en));
      root.querySelector('#next').addEventListener('click', () => (queue.unshift({ ...item, phase: 'gap1' }), step()));
      root.querySelector('#known').addEventListener('click', async () => {
        if (busy) return;
        busy = true;
        const other = await knownWord(w, st, idx);
        busy = false;
        if (other) (words[item.i] = other), queue.unshift({ w: other, i: item.i, phase: 'show' });
        else words[item.i] = null, (result.n -= 1);
        if (root.querySelector('#known')) step();
      });
      return;
    }
    // gap phases
    const first = item.phase === 'gap1';
    root.innerHTML = frame(EXERCISES.words, `
      <p class="eyebrow">${first ? 'Sofort abrufen' : 'Zweite Runde: nochmal abrufen'}</p>
      <div class="gap-sentence en">${blank(w.ex, w.gap)}</div>
      <p class="small">${esc(w.exDe)}</p>
      <form id="f" class="answer" autocomplete="off">
        <input id="t" class="input" lang="en" placeholder="Fehlendes Wort" autocapitalize="off" autocorrect="off" spellcheck="false" enterkeyhint="done" />
        <button class="btn primary" type="submit">Prüfen</button>
      </form>
      <div id="fb"></div>`);
    const inp = root.querySelector('#t');
    setTimeout(() => focusTop(inp), 50);
    root.querySelector('#f').addEventListener('submit', (e) => {
      e.preventDefault();
      if (root.querySelector('#fb').dataset.done) return;
      const v = judge(inp.value, w.gap, w.en, alsoGap(w.ex, w.gap));
      const ok = v !== 'miss' && v !== 'empty';
      if (first) {
        if (ok) result.right1 += 1;
        round2.push({ ...item, phase: 'gap2' });
      } else if (ok) result.right2 += 1;
      if (!ok) noteMistake('word', inp.value, w.gap, w.ex);
      rateWord(cards[item.i], ok);
      const fb = root.querySelector('#fb');
      fb.dataset.done = '1';
      fb.innerHTML = `
        <p class="yours ${ok ? 'ok' : 'off'}">${ok ? (v === 'close' ? `Fast: im Satz heißt es <b class="en">${esc(w.gap)}</b>.` : v === 'typo' ? `Richtig, nur vertippt. So schreibt man es: <b class="en">${esc(typoOf(inp.value, w.gap, alsoGap(w.ex, w.gap)))}</b>.` : v === 'also' ? `Auch richtig. Neu im Kurs ist <b class="en">${esc(w.gap)}</b>.` : 'Richtig.') : `Gesucht ist <b class="en">${esc(w.gap)}</b>.`}</p>
        <div class="gap-sentence en small-en">${esc(w.ex)} ${audioBtn(w.ex)}</div>
        <button class="btn primary wide" id="n">Weiter</button>`;
      wireAudio(root);
      play(textUrl(w.ex));
      root.querySelector('#n').addEventListener('click', step);
    });
  };
  step();
};

// ---------- Cloze over the stage dialogue ----------
EX.cloze = (root, st, mode, done, frame) => {
  let lines = st.dialog.lines;
  let gaps = st.cloze.gaps;
  let title = st.cloze.title;
  // Thursday: cloze from own mistakes of earlier days (up to 8, newest first); falls back to the dialogue
  if (mode === 'fehler') {
    const seen = new Set();
    const own = [...(S.mistakes ?? [])]
      .reverse()
      .filter((m) => m.day < todayKey() && m.context && m.context.includes(m.right) && realMistake(m) && !seen.has(m.right) && seen.add(m.right))
      .slice(0, 8);
    if (own.length >= 3) {
      lines = own.map((m) => ({ who: '', en: m.context, de: '' }));
      gaps = own.map((m, i) => [i, m.right]);
      title = 'Aus deinen Fehlern';
    }
  }
  const used = {};
  const html = lines
    .map((l, i) => {
      let t = esc(l.en);
      gaps.forEach(([li, g], gi) => {
        if (li !== i || used[gi]) return;
        const eg = esc(g);
        if (!t.includes(eg)) return;
        t = t.replace(eg, `<input class="gap-in" data-g="${gi}" lang="en" style="width:${Math.max(3, g.length * 1.15 + 1)}em" autocapitalize="off" autocorrect="off" spellcheck="false" />`);
        used[gi] = true;
      });
      return `<div class="dl"><span class="who en">${esc(l.who)}</span><span class="en">${t}</span>${audioBtn(l.en)}</div>`;
    })
    .join('');
  root.innerHTML = frame(EXERCISES.cloze, `
    <p class="eyebrow">${esc(title)} · ${gaps.length} Lücken</p>
    <p class="small">Tippe die fehlenden Wörter. Mit ▶︎ hörst du die Zeile, falls du hängst.</p>
    <div class="dialog">${html}</div>
    <button class="btn primary wide" id="check">Prüfen</button>`);
  wireAudio(root);
  focusTop(root.querySelector('.gap-in'));
  root.querySelector('#check').addEventListener('click', (e) => {
    const btn = e.currentTarget;
    if (btn.dataset.checked) return done({ score: btn.dataset.score });
    let right = 0;
    root.querySelectorAll('.gap-in').forEach((inp) => {
      const g = gaps[Number(inp.dataset.g)][1];
      const also = alsoGap(lines[gaps[Number(inp.dataset.g)][0]].en, g);
      const v = checkWithAlso(inp.value, g, also);
      const ok = isRight(v);
      if (ok) right += 1;
      else noteMistake('cloze', inp.value, g, lines[gaps[Number(inp.dataset.g)][0]].en);
      inp.classList.add(ok ? 'ok' : 'off');
      if (v !== 'match') inp.insertAdjacentHTML('afterend', `<span class="fix">${v === 'typo' ? '✓ vertippt: ' : ok ? '✓ auch: ' : ''}<span class="en">${esc(v === 'typo' ? typoOf(inp.value, g, also) : g)}</span></span>`);
      inp.disabled = true;
    });
    btn.dataset.checked = '1';
    btn.dataset.score = `${right}/${gaps.length}`;
    btn.textContent = `${right} von ${gaps.length} richtig · Weiter`;
  });
};

// ---------- Own sentences: go into the next conversation prompt ----------
EX.workshop = (root, st, idx = 0, done, frame) => {
  const pool = st.words[idx] ?? st.words[0];
  const pick = [pool[0], pool[2], pool[4]].filter(Boolean);
  root.innerHTML = frame(EXERCISES.workshop, `
    <p class="small">Schreib oder diktiere zu jedem Wort einen Satz, der auf dich zutrifft. Fehler sind in Ordnung. Danach siehst du zum Vergleich je einen richtigen Beispielsatz.</p>
    ${pick.map((w, i) => `
      <label class="ws-item"><span class="en w-en small-en">${esc(w.en)}</span> <span class="small">${esc(w.de)}</span>
        <textarea class="input ta" lang="en" data-i="${i}" rows="2" placeholder="Auf Englisch"></textarea></label>`).join('')}
    <button class="btn primary wide" id="save">Sätze speichern</button>`);
  root.querySelector('#save').addEventListener('click', () => {
    const list = [];
    root.querySelectorAll('textarea').forEach((ta) => {
      const text = ta.value.trim();
      if (text) list.push({ day: todayKey(), stage: st.nr, word: pick[Number(ta.dataset.i)].en, text, feedback: null });
    });
    (S.sentences ??= []).push(...list);
    markMeta(WS_ROW);
    const fin = () => done({ score: `${list.length} ${list.length === 1 ? 'Satz' : 'Sätze'}`, sentences: list.map((s) => s.text) });
    if (!list.length) return fin();
    root.innerHTML = frame(EXERCISES.workshop, `
      <p class="small">Vergleich: Steht das Wort an der richtigen Stelle? Stimmt die Zeitform? Lies deinen Satz danach einmal laut.</p>
      ${list.map((s) => { const w = pick.find((x) => x.en === s.word); return `<div class="panel"><p class="en">${esc(s.text)}</p><p class="small">Beispiel: <span class="en">${esc(w.ex)}</span> ${audioBtn(w.ex)}</p></div>`; }).join('')}
      <button class="btn primary wide" id="n">Weiter</button>`);
    wireAudio(root);
    root.querySelector('#n').addEventListener('click', fin);
  });
};

// ---------- Word choice: pick, then say the sentence aloud ----------
EX.choice = (root, st, _a, done, frame) => {
  const items = [...st.choice];
  let right = 0;
  let n = 0;
  const step = () => {
    const it = items.shift();
    if (!it) return done({ score: `${right}/${n}` });
    n += 1;
    const opts = [...it.options].sort(() => Math.random() - 0.5);
    root.innerHTML = frame(EXERCISES.choice, `
      <p class="eyebrow">Welches Wort passt?</p>
      <div class="gap-sentence en">${esc(it.en).replace('___', '<span class="gap">＿＿＿</span>')}</div>
      ${it.de ? `<p class="gr-de">${esc(it.de)}</p>` : ''}
      <div class="opts">${opts.map((o) => `<button class="opt en" data-o="${esc(o)}">${esc(o)}</button>`).join('')}</div>
      <div id="fb"></div>`);
    root.querySelectorAll('.opt').forEach((b) =>
      b.addEventListener('click', () => {
        if (root.querySelector('#fb').dataset.done) return;
        const ok = b.dataset.o === it.answer;
        if (ok) right += 1;
        else noteMistake('choice', b.dataset.o, it.answer, it.en);
        b.classList.add(ok ? 'ok' : 'off');
        const full = it.en.replace('___', it.answer);
        const fb = root.querySelector('#fb');
        fb.dataset.done = '1';
        fb.innerHTML = `
          <p class="yours ${ok ? 'ok' : 'off'}">${ok ? 'Richtig.' : `Richtig ist <b class="en">${esc(it.answer)}</b>.`}</p>
          <div class="gap-sentence en small-en">${esc(full)} ${audioBtn(full)}</div>
          <p class="small">${esc(it.de)}</p>
          <p class="say">Sag den Satz jetzt einmal laut.</p>
          <button class="btn primary wide" id="n">Weiter</button>`;
        wireAudio(root);
        play(textUrl(full));
        root.querySelector('#n').addEventListener('click', step);
      }),
    );
  };
  step();
};

// ---------- Listening dialogue: text folded, word glosses on tap ----------
EX.dialog = (root, st, _a, done, frame) => {
  const lines = st.dialog.lines;
  const gloss = st.dialog.glossary ?? {};
  const keys = Object.keys(gloss).sort((a, b) => b.length - a.length);
  const lookup = (tok) => {
    const t = tok.toLowerCase().replace(/[.,!?“”"]/g, '');
    const k = keys.find((k) => k.toLowerCase() === t) ?? keys.find((k) => t.length > 3 && k.toLowerCase().split(' ').includes(t)) ?? keys.find((k) => k.length > 3 && t.startsWith(k.toLowerCase()));
    return k ? `${k}: ${gloss[k]}` : null;
  };
  const voiced = lines.some((l) => textUrl(l.en));
  root.innerHTML = frame(EXERCISES.dialog, `
    <p class="eyebrow">${esc(st.dialog.title)}</p>
    <p class="small">Erst nur hören. Dann den Text aufklappen und Wörter antippen, die du nicht kennst.</p>
    <div class="row left">
      ${voiced ? '<button class="btn primary" id="all">▶︎ Ganzen Dialog hören</button>' : '<span class="small">Audio kommt noch.</span>'}
      <button class="btn ghost" id="txt">Text zeigen</button>
    </div>
    <div class="dialog folded" id="dlg">
      ${lines
        .map(
          (l, i) => `<div class="dl" data-l="${i}"><span class="who en">${esc(l.who)}</span>
          <span class="en toks">${l.en.split(' ').map((w) => `<span class="tok">${esc(w)}</span>`).join(' ')}</span>
          ${audioBtn(l.en)}<button class="icon-btn tr" data-tr="${i}" aria-label="Übersetzung">DE</button>
          <div class="de hidden" id="de${i}">${esc(l.de)}</div></div>`,
        )
        .join('')}
    </div>
    <div class="gloss hidden" id="gloss"></div>
    <button class="btn ghost wide" id="done">Gehört, weiter</button>`);
  wireAudio(root);
  let stopSeq = () => {};
  cleanup = () => stopSeq();
  const dlg = root.querySelector('#dlg');
  root.querySelector('#all')?.addEventListener('click', () => {
    stopSeq();
    stopSeq = playSequence(lines.map((l) => textUrl(l.en)), (i) => {
      dlg.querySelectorAll('.dl').forEach((d) => d.classList.toggle('now', Number(d.dataset.l) === i));
    });
  });
  root.querySelector('#txt').addEventListener('click', (e) => {
    dlg.classList.toggle('folded');
    e.currentTarget.textContent = dlg.classList.contains('folded') ? 'Text zeigen' : 'Text verbergen';
  });
  root.querySelectorAll('[data-tr]').forEach((b) => b.addEventListener('click', () => root.querySelector('#de' + b.dataset.tr).classList.toggle('hidden')));
  const g = root.querySelector('#gloss');
  root.querySelectorAll('.tok').forEach((t) =>
    t.addEventListener('click', () => {
      const hit = lookup(t.textContent);
      g.textContent = hit ?? `${t.textContent}: nicht im Glossar, tipp auf DE für die ganze Zeile`;
      g.classList.remove('hidden');
      clearTimeout(g._t);
      g._t = setTimeout(() => g.classList.add('hidden'), 3500);
    }),
  );
  root.querySelector('#done').addEventListener('click', () => (stopSeq(), done({})));
};

// ---------- Shadowing: listen, say it along, compare with own recording ----------
EX.shadow = (root, st, _a, done, frame) => {
  const lines = (st.shadowing ?? []).map((i) => st.dialog.lines[i]).filter(Boolean);
  let k = 0;
  const step = () => {
    const l = lines[k];
    if (!l) return done({ score: `${lines.length} ${lines.length === 1 ? "Satz" : "Sätze"}` });
    root.innerHTML = frame(EXERCISES.shadow, `
      <p class="eyebrow">Satz ${k + 1} von ${lines.length}</p>
      <div class="gap-sentence en">${esc(l.en)}</div>
      <p class="small">${esc(l.de)}</p>
      <p class="small">Hör zu und sprich direkt mit, zwei- bis dreimal. Dann nimm dich einmal auf und vergleiche.</p>
      <div class="row">
        ${textUrl(l.en) ? '<button class="btn ghost" id="hear">▶︎ Original</button>' : ''}
        ${canRecord ? '<button class="btn ghost" id="rec">● Aufnehmen</button>' : ''}
        <button class="btn ghost hidden" id="mine">▶︎ Meine Aufnahme</button>
      </div>
      <button class="btn primary wide" id="n">Nächster Satz</button>`);
    let stopRec = null;
    let mine = null;
    root.querySelector('#hear')?.addEventListener('click', () => play(textUrl(l.en)));
    root.querySelector('#rec')?.addEventListener('click', async (e) => {
      const b = e.currentTarget;
      if (b.disabled) return;
      if (!stopRec) {
        b.disabled = true;
        try {
          stopRec = await startRecording();
          b.textContent = '■ Stopp';
        } catch {
          b.textContent = 'Mikrofon nicht erlaubt';
        }
        b.disabled = false;
      } else {
        mine = await stopRec();
        stopRec = null;
        b.textContent = '● Nochmal';
        root.querySelector('#mine').classList.remove('hidden');
      }
    });
    root.querySelector('#mine').addEventListener('click', () => mine && play(mine));
    root.querySelector('#n').addEventListener('click', async () => {
      if (stopRec) await stopRec();
      k += 1;
      step();
    });
  };
  step();
};

// ---------- Self-talk 3/2/1: same talk three times, less time each round ----------
EX.talk = (root, st, _a, done, frame) => {
  const rounds = [90, 60, 45]; // seconds; shorter than the usual 3/2/1 minutes (proposal for A2/B1)
  let r = 0;
  const durations = [];
  const step = () => {
    if (r >= rounds.length) return done({ score: durations.map((d) => `${d}s`).join(' / ') });
    const secs = rounds[r];
    root.innerHTML = frame(EXERCISES.talk, `
      <p class="eyebrow">Runde ${r + 1} von 3, ${rounds[r]} Sekunden</p>
      <div class="panel"><p>${esc(st.talk.de)}</p><p class="en small-en">${esc(st.talk.en)}</p></div>
      <p class="small">${r === 0 ? 'Erzähl es einmal laut auf Englisch. Fehler sind egal.' : 'Dasselbe noch einmal, jetzt in kürzerer Zeit.'}</p>
      <div class="clock" id="clock">${fmt(secs)}</div>
      <button class="btn primary wide" id="go">Start${canRecord ? ' (mit Aufnahme)' : ''}</button>
      <button class="btn ghost hidden" id="mine">▶︎ Runde anhören</button>`);
    const go = root.querySelector('#go');
    let timer = null;
    let stopRec = null;
    let started = 0;
    cleanup = () => {
      clearInterval(timer);
      stopRec?.();
    };
    let finished = false;
    const finish = async () => {
      if (finished) return;
      finished = true;
      clearInterval(timer);
      durations.push(Math.round((Date.now() - started) / 1000));
      if (stopRec) {
        const url = await stopRec();
        stopRec = null;
        const m = root.querySelector('#mine');
        m.classList.remove('hidden');
        m.onclick = () => play(url);
      }
      go.textContent = r < 2 ? 'Nächste Runde' : 'Fertig';
      go.onclick = () => ((r += 1), step());
    };
    go.onclick = async () => {
      go.onclick = null; // no second start while the browser asks for the microphone
      if (canRecord) {
        try {
          stopRec = await startRecording();
        } catch {
          stopRec = null;
        }
      }
      started = Date.now();
      go.textContent = 'Fertig, stoppen';
      go.onclick = finish;
      timer = setInterval(() => {
        const left = secs - Math.floor((Date.now() - started) / 1000);
        root.querySelector('#clock').textContent = fmt(Math.max(0, left));
        if (left <= 0) finish();
      }, 250);
    };
  };
  step();
};

const fmt = (s) => `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;

