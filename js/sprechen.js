// Station „Sprechen“, all inside the app, no AI account needed.
// Day 1 and 3: play a part in the dialogue. Day 2 and 4: answer questions, compare with a model answer.
// Day 5: stage check without help, then self-assessment (4 of 5 points = stamp).
// The same conversation comes back with less help each time (task repetition, R20). Nothing is graded automatically:
// recordings stay in memory for comparing and are never stored or uploaded.
import { S, save, block } from './store.js';
import { currentStage, dayIndex, commitDay, todayKey } from './content.js';
import { textUrl, play, stop, playSequence } from './audio.js';
import { canRecord, startRecording } from './recorder.js';
import { giveStamp } from './reise.js';
import { esc, toast } from './ui.js';
import { mountCheer } from './pip.js';

const MODES = [
  { title: 'Rolle übernehmen', intro: 'Du spielst eine Rolle im Dialog. Lies, was du auf Deutsch sagen willst, sprich es laut auf Englisch und vergleiche dann.', src: 'dialog', text: true },
  { title: 'Fragen beantworten', intro: 'Hör dir jede Frage an und antworte laut. Der Hinweis sagt dir, was du sagen kannst.', src: 'turns', text: true, hint: true },
  { title: 'Rolle übernehmen, nur hören', intro: 'Derselbe Dialog wie an Tag 1. Diesmal siehst du die Sätze der anderen Person nicht, du hörst sie nur.', src: 'dialog', text: false },
  { title: 'Fragen beantworten, nur hören', intro: 'Dieselben Fragen wie an Tag 2, diesmal nur zum Hören. Versuch, etwas mehr zu erzählen.', src: 'turns', text: false, hint: true },
  { title: 'Etappen-Check', intro: 'Das ganze Gespräch ohne Hilfe. Danach schätzt du ein, was schon klappt.', src: 'turns', text: false, hint: false, exam: true },
];

const head = (meta = '') => `<header class="bar"><a class="back" href="#/" aria-label="Zurück">‹</a><div class="bar-title">Sprechen</div><div class="bar-meta">${meta}</div></header>`;

/** Turns of the dialogue: everything the others say before one of his lines belongs to the cue. */
function dialogTurns(stage) {
  const out = [];
  let cue = [];
  for (const l of stage.dialog.lines) {
    if (l.who === 'You') {
      out.push({ cue, de: l.de, model: l.en });
      cue = [];
    } else cue.push(l);
  }
  return out;
}

export async function renderSprechen(root) {
  const stage = await currentStage();
  if (!stage) return void (location.hash = '#/');
  const day = dayIndex();
  const mode = MODES[day];
  root.innerHTML = `${head()}
    <main class="ws">
      <p class="eyebrow">Etappe ${stage.nr}, Lerntag ${day + 1}</p>
      <h2>${mode.title}</h2>
      <p class="cando">${esc(stage.speak.situation)}</p>
      <div class="panel"><p>${mode.intro}</p>${canRecord ? '<p class="small">Wenn du willst, nimm dich auf und hör dir den Vergleich an. Aufnahmen werden nicht gespeichert.</p>' : ''}</div>
      <button class="btn primary wide" id="go">Gespräch beginnen</button>
      <details class="more"><summary>Lieber frei mit einer KI sprechen</summary>
        <p class="small">Falls du Claude oder ChatGPT auf dem Handy hast: Text kopieren, dort einfügen, abschicken und in den Sprachmodus wechseln.</p>
        <button class="btn ghost wide" id="copy">Text kopieren</button>
        <pre class="prompt" id="ptext">${esc(prompt(stage))}</pre>
        <button class="btn ghost wide" id="did">Gespräch geführt, abhaken</button>
      </details>
    </main>`;
  root.querySelector('#go').addEventListener('click', () => run(root, stage, mode));
  root.querySelector('#copy').addEventListener('click', async (e) => {
    const b = e.currentTarget;
    try {
      await navigator.clipboard.writeText(prompt(stage));
      b.textContent = 'Kopiert';
    } catch {
      toast('Bitte den Text unten markieren und kopieren');
    }
  });
  root.querySelector('#did').addEventListener('click', () => (finish(), (location.hash = '#/')));
}

function finish() {
  block(todayKey(), 'sprechen').done = true;
  commitDay();
  save();
}

function run(root, stage, mode) {
  const turns = mode.src === 'dialog' ? dialogTurns(stage) : stage.speak.turns.map((t) => ({ cue: [{ en: t.q, de: t.qDe }], hint: t.hint, model: t.model }));
  let i = 0;
  let stopRec = null;
  const step = () => {
    stop();
    const t = turns[i];
    if (!t) return mode.exam ? check(root, stage) : done(root, mode);
    window.scrollTo(0, 0);
    const voiced = t.cue.some((l) => textUrl(l.en));
    root.innerHTML = `${head(`${i + 1}/${turns.length}`)}
      <main class="ws">
        ${t.cue.length ? `<div class="panel cue">
          ${voiced ? '<button class="btn ghost" id="hear">▶︎ Anhören</button>' : ''}
          <div id="cue" class="${mode.text || !voiced ? '' : 'hidden'}">${t.cue.map((l) => `<p class="en">${esc(l.en)}</p>`).join('')}</div>
          ${mode.text ? `<details class="more"><summary>Auf Deutsch</summary><p class="small">${t.cue.map((l) => esc(l.de)).join(' ')}</p></details>` : '<button class="link" id="show">Text zeigen</button>'}
        </div>` : '<p class="small">Du fängst an.</p>'}
        ${t.de ? `<p class="hint">Sag auf Englisch:</p><div class="card-face gram-de">${esc(t.de)}</div>` : mode.hint ? `<p class="hint">Darauf kannst du eingehen:</p><div class="card-face gram-de">${esc(t.hint)}</div>` : '<p class="hint">Antworte laut auf Englisch.</p>'}
        <div class="row">
          ${canRecord ? '<button class="btn ghost" id="rec">● Aufnehmen</button><button class="btn ghost hidden" id="mine">▶︎ Meine Aufnahme</button>' : ''}
        </div>
        <div id="model"></div>
        <button class="btn primary wide" id="n">${mode.exam ? 'Weiter' : 'Gesagt, vergleichen'}</button>
      </main>`;
    const cueUrls = t.cue.map((l) => textUrl(l.en)).filter(Boolean);
    // several lines of the others in a row are played one after another
    const playCue = () => playSequence(cueUrls, () => {}, 400);
    root.querySelector('#hear')?.addEventListener('click', playCue);
    if (cueUrls.length) playCue();
    root.querySelector('#show')?.addEventListener('click', (e) => (root.querySelector('#cue').classList.remove('hidden'), e.currentTarget.remove()));
    let mine = null;
    root.querySelector('#rec')?.addEventListener('click', async (e) => {
      const b = e.currentTarget;
      if (!stopRec) {
        stop();
        try {
          stopRec = await startRecording();
          b.textContent = '■ Stopp';
        } catch {
          b.textContent = 'Mikrofon nicht erlaubt';
        }
        return;
      }
      mine = await stopRec();
      stopRec = null;
      b.textContent = '● Noch einmal';
      root.querySelector('#mine').classList.remove('hidden');
    });
    root.querySelector('#mine')?.addEventListener('click', () => mine && play(mine));
    const n = root.querySelector('#n');
    let shown = mode.exam;
    n.addEventListener('click', async () => {
      if (stopRec) {
        mine = await stopRec();
        stopRec = null;
        root.querySelector('#rec').textContent = '● Noch einmal';
        root.querySelector('#mine').classList.remove('hidden');
      }
      if (shown) return (i += 1), step();
      shown = true;
      n.textContent = 'Weiter';
      const u = textUrl(t.model);
      root.querySelector('#model').innerHTML = `<div class="card-back gram-sol"><p class="small">So könnte es klingen:</p><div class="en">${esc(t.model)}</div>${u ? '<button class="btn ghost" id="mh">▶︎ Anhören</button>' : ''}</div>`;
      root.querySelector('#mh')?.addEventListener('click', () => play(u));
      if (u) play(u);
      n.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
    });
  };
  step();
}

function done(root, mode) {
  finish();
  root.innerHTML = `${head()}<main class="ws center"><div class="pip-slot"></div><p class="big">Gespräch geschafft</p><p class="small">${esc(mode.title)}</p><a class="btn primary" href="#/">Zurück zu Heute</a></main>`;
  mountCheer(root);
}

/** Self-assessment: honest label, no automatic grade. */
function check(root, stage) {
  root.innerHTML = `${head('Check')}
    <main class="ws">
      <h2>Was klappt schon?</h2>
      <p class="cando">Kreuz an, was du eben sagen oder verstehen konntest. Ab vier Punkten gibt es den Stempel.</p>
      <div class="stack">${stage.speak.check.map((c, i) => `<label class="tick"><input type="checkbox" data-c="${i}" /><span>${esc(c)}</span></label>`).join('')}</div>
      <button class="btn primary wide" id="ok">Fertig</button>
      <details class="more"><summary>Antworten zum Vergleich ansehen</summary>${stage.speak.turns.map((t) => `<p class="small"><span class="en">${esc(t.q)}</span></p><p class="en">${esc(t.model)}</p>`).join('')}</details>
    </main>`;
  window.scrollTo(0, 0);
  root.querySelector('#ok').addEventListener('click', () => {
    const n = root.querySelectorAll('[data-c]:checked').length;
    finish();
    if (n >= 4) {
      giveStamp(stage.nr, 'selbst');
      return (location.hash = `#/reise/stempel/${stage.nr}`);
    }
    root.innerHTML = `${head()}<main class="ws center"><p class="big">${n} von 5 Punkten</p><p class="small">Noch kein Stempel, aber das Gespräch zählt. Du kannst den Check jederzeit auf der Startseite wiederholen.</p><a class="btn primary" href="#/">Zurück zu Heute</a></main>`;
  });
}

function prompt(stage) {
  const p = S.profile ?? {};
  const words = stage.words.flat().map((w) => w.en).join(', ');
  return `You are Emma, a friendly and patient English tutor. I am ${p.name || 'a German learner'}, my level is about ${p.level ?? 'A2 to B1'}. Speak slowly and clearly, use short sentences, and ask one question at a time.
Role play: ${stage.speak.situationEn}
Try to use some of these words with me: ${words}.
Rules: Correct only real mistakes, at most one per answer. Say the correct sentence and let me repeat it once. If I am stuck, give me a small hint in German.
Play the situation once, then again with a small change. When I say "finish", tell me in German at most three things to practise.
Start now with a short greeting and your first question.`;
}
