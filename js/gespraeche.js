// Conversations with ChatGPT: build a prompt, copy it, talk there, paste the result back. Saved talks are synced
// (rows „en-talk|<id>“) and are what the personal lessons are built from (tools/lernstand.py, js/lektionen.js).
import { S, save, block } from './store.js';
import { currentStage, commitDay, todayKey, GRAM } from './content.js';
import { norm, sentenceTypo } from './cards.js';
import { markMeta } from './sync.js';
import { lessonTopics } from './lektionen.js';
import { esc, toast } from './ui.js';
import { levelNumber } from './niveau.js';

export const TALK = 'en-talk|';
export const talks = () => Object.values(S.talks ?? {}).filter((t) => !t.deleted).sort((a, b) => (a.savedAt < b.savedAt ? 1 : -1));
const date = (d) => d.split('-').reverse().slice(0, 2).join('.') + '.';

// ---------- Topics ----------
/** Last real mistakes, newest first, as „wrong → right“ (whole sentences from talks only). */
export function knownErrors(n = 5) {
  return [...new Set(talks().flatMap((t) => t.errors.filter((e) => !e.unsure).map((e) => `${e.wrong} → ${e.right}`)))].slice(0, n);
}
/** Grammar he has already met, newest first. Before the first topic: the very first pattern. */
function knownGrammar(n = 4) {
  const met = Object.values(S.cards).filter((c) => c.kind === 'gram' && c.state !== 'new' && GRAM[c.gid]).sort((a, b) => b.createdAt - a.createdAt).map((c) => GRAM[c.gid]);
  return (met.length ? met : [GRAM.be].filter(Boolean)).slice(0, n);
}

export function topics(stage) {
  const list = lessonTopics().map((t) => ({ id: t.id, title: t.title, de: t.situation, en: t.situationEn, words: t.words ?? [], personal: true }));
  list.push(
    { id: 'rolle', title: 'Rollenspiel: ' + stage.name, de: stage.speak.situation, en: `Role play. ${stage.speak.situationEn}`, words: stage.words.flat().map((w) => w.en).slice(0, 10) },
    { id: 'fragen', title: 'Fünf Fragen', de: 'Emma stellt dir einfache Fragen zum Thema der Etappe.', en: `A short interview about the topic "${stage.en}: ${stage.speak.situationEn}" Ask me these questions one by one and react to my answers: ${stage.speak.turns.map((t) => t.q).join(' / ')}`, words: [] },
    { id: 'alltag', title: 'Dein Tag', de: 'Ein lockeres Gespräch darüber, was du heute gemacht hast und was du noch vorhast.', en: 'Relaxed small talk about my day: what I did today, what I am doing later, food, weather, family, hobbies.', words: [] },
  );
  const err = knownErrors();
  if (err.length >= 2) list.push({ id: 'fehler', title: 'Deine Stolperstellen', de: 'Ein Gespräch, in dem genau die Sätze vorkommen, die zuletzt schwierig waren.', en: 'Friendly small talk. Ask questions that make me use the corrected sentences listed below, one after another.', words: [] });
  return list;
}

// ---------- Prompt ----------
const LEVEL = {
  A1: ['Use only very simple English: short sentences of up to 8 words, present tense, everyday words.', 6],
  'A1+': ['Use very simple English: short sentences of up to 9 words, mostly present tense, everyday words.', 7],
  A2: ['Use simple English: sentences of up to 10 words, present and simple past, everyday words.', 8],
  'A2+': ['Use simple everyday English with short sentences. You may use past and future.', 8],
  B1: ['Use clear everyday English. Sentences may be a little longer, but no rare words or idioms.', 10],
  'B1+': ['Use clear, natural everyday English. Use a common phrasal verb or idiom now and then and explain it in easy words.', 10],
  B2: ['Use natural everyday English at a calm speed.', 10],
  'B2+': ['Speak naturally, with common idioms. Ask me to give reasons and examples.', 10],
  C1: ['Speak as you would to another native speaker. Challenge my opinions politely, use idioms, and offer a more precise or more natural wording when mine is correct but clumsy.', 12],
  'C1+': ['Speak as you would to another native speaker, with irony and understatement. Push me to be precise, and offer more elegant wordings.', 12],
  C2: ['Speak as you would to an eloquent native speaker, with irony, wordplay and rare expressions. Comment on nuance, tone and register.', 12],
};
/** The id stays the same until a talk with it is saved, so copying twice does not create two talks. */
function draft(stage, t) {
  const old = S.talkDraft;
  if (old && old.topic === t.id && old.day === todayKey() && !S.talks?.[old.id]) return old;
  const base = `E${stage.nr}-${todayKey().slice(5).replace('-', '')}`;
  let i = 1;
  while (S.talks?.[`${base}-${i}`]) i += 1;
  S.talkDraft = { id: `${base}-${i}`, topic: t.id, title: t.title, stage: stage.nr, day: todayKey() };
  save();
  return S.talkDraft;
}

export function buildPrompt(stage, t, id) {
  const p = S.profile ?? {};
  const [style, turns] = LEVEL[p.level] ?? LEVEL.A2;
  const err = knownErrors();
  const high = levelNumber(p.level) >= 4;
  return `You are Emma, a friendly and patient English teacher from England. I am ${p.name ? p.name + ', ' : ''}a German speaker. My level is ${p.level ?? 'A2'}. We are having a short spoken conversation of about 5 minutes.

TOPIC
${t.en}

HOW YOU SPEAK
- ${style}
- ${high ? 'Speak at a normal speed' : 'Speak slowly'}. Ask one question at a time and then wait for my answer.
- Say no more than ${high ? 'three' : 'two'} sentences at a time.
- If I do not understand, say it again with easier words.${high ? '' : ' If I am still stuck, help me with one short sentence in German.'}

WHAT I AM PRACTISING
- Grammar: ${knownGrammar().map((g) => `${g.name} (${g.beispiel.en})`).join('; ')}
${t.words.length ? `- Words, use some of them: ${t.words.join(', ')}\n` : ''}${err.length ? `- Mistakes I made before: ${err.join('; ')}\n` : ''}
CORRECTIONS
- You hear me through speech recognition. If a word only sounds similar to the right word, assume I said it correctly. Never correct my pronunciation or my accent.
- Correct only real grammar or word mistakes, at most one per answer. Say the correct sentence and let me repeat it once. Then go on.
- Only grammar and meaning decide. Spelling, capital letters, punctuation or another correct wording are never mistakes, also not in the list at the end.

END
- After about ${turns} questions, or when I say "stop", finish. Tell me in German one thing that went well and at most two things to practise.
- When I then write "speichern", answer with ONE code block and nothing else. Write down our real conversation, with my sentences exactly as I said them, mistakes included. Use exactly this form:

Gespräch: ${id}
Emma: (what you said)
Ich: (what I said)
Fehler:
(my wrong sentence) → (correct sentence)
Wörter:
(English word I did not know) = (German)

Write "(unsicher)" after a mistake that could also come from speech recognition. If there were no mistakes or no new words, write "keine".

Start now: greet me in one short sentence and ask your first question.`;
}

// ---------- Reading the pasted text ----------
const reEsc = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
export function parseTalk(raw, prompt = '') {
  let text = String(raw ?? '').replace(/\r/g, '').trim();
  if (!text) return { error: 'Das Feld ist noch leer. Kopiere zuerst das Gespräch aus ChatGPT.' };
  // whole chat copied: the prompt itself is not part of the talk
  if (prompt) text = text.replace(prompt, '');
  if (/HOW YOU SPEAK/.test(text) && !/Start now: greet me[^\n]*\n[\s\S]*\S/.test(text)) return { error: 'Das ist der Text für ChatGPT, noch nicht euer Gespräch. Füge ihn dort ein und sprich zuerst mit Emma.' };
  text = text.replace(/[\s\S]*Start now: greet me[^\n]*\n/, '').replace(/```[a-z]*/gi, '').trim();
  if (!text) return { error: 'Das ist der Text für ChatGPT, noch nicht euer Gespräch. Füge ihn dort ein und sprich zuerst mit Emma.' };
  const at = text.lastIndexOf('Gespräch:');
  if (at > 0 && (text.slice(at).match(/^\W*(Ich|Emma)\W*:/gm) ?? []).length >= 2) text = text.slice(at);
  const id = text.match(/Gespräch:\s*([A-Za-z0-9-]+)/)?.[1] ?? null;
  const name = S.profile?.name ? '|' + reEsc(S.profile.name) : '';
  const me = new RegExp(`^(ich|me|i|you|du|user|you said|du hast gesagt|sie sagten${name})\\s*:\\s*(.*)$`, 'i');
  const other = /^(emma|chatgpt|assistant|tutor|teacher|chatgpt said|chatgpt hat gesagt|chatgpt sagte)\s*:\s*(.*)$/i;
  const lines = [], errors = [], words = [], loose = [];
  let part = 'talk';
  for (const l0 of text.split('\n')) {
    const l = l0.replace(/\*\*/g, '').replace(/^[\s>•*-]+/, '').trim();
    if (!l || /^Gespräch:/.test(l)) continue;
    if (/^(fehler|mistakes)\s*:/i.test(l)) { part = 'err'; continue; }
    if (/^(neue )?(wörter|words)\s*:/i.test(l)) { part = 'words'; continue; }
    if (part === 'err') {
      const unsure = /\(unsicher\)/i.test(l);
      const [wrong, right] = l.replace(/\(unsicher\)/gi, '').split(/→|->|=>/).map((x) => x.trim().replace(/^["„“]|["“”]$/g, ''));
      if (wrong && right && norm(wrong) !== norm(right) && !sentenceTypo(wrong, right)) errors.push({ wrong, right, unsure });
      continue;
    }
    if (part === 'words') {
      const [en, de] = l.split(/\s+[=–-]\s+|=/).map((x) => x.trim());
      if (en && de) words.push({ en, de });
      continue;
    }
    const m = l.match(me), o = m ? null : l.match(other);
    if (m || o) lines.push({ who: m ? 'Ich' : 'Emma', text: (m ?? o)[2] });
    else if (lines.length) lines[lines.length - 1].text = (lines[lines.length - 1].text + ' ' + l).trim();
    else loose.push(l);
  }
  let clean = lines.filter((x) => x.text);
  if (!clean.length && loose.join(' ').length >= 40) clean = loose.map((text) => ({ who: '', text }));
  if (!clean.length || (clean.length < 2 && clean[0].who)) return { error: 'Darin finde ich kein Gespräch. Schreib in ChatGPT „speichern“, kopiere die ganze Antwort und füge sie hier ein.' };
  return { id, lines: clean, errors, words, raw: text.slice(0, 20000) };
}

/** First word of the corrected sentence that is missing in the wrong one: a gap for the exercise „Aus deinen Fehlern“. */
function gapWord(wrong, right) {
  const bare = (s) => s.split(/\s+/).map((x) => x.replace(/^[^\w']+|[^\w']+$/g, '')).filter(Boolean);
  const had = new Set(bare(wrong).map((x) => x.toLowerCase()));
  const g = bare(right.replace(/’/g, "'")).find((t) => !had.has(t.toLowerCase()));
  if (!g) return null;
  const m = right.replace(/’/g, "'").search(new RegExp(`(?<![\\w'])${reEsc(g)}(?![\\w'])`));
  return m >= 0 && right.replace(/’/g, "'").indexOf(g) === m ? g : null;
}

export function saveTalk(res) {
  const d = S.talkDraft ?? {};
  const same = talks().find((t) => t.raw === res.raw);
  if (same) return { id: same.id, again: true };
  let id = res.id && !S.talks?.[res.id] ? res.id : null;
  if (!id) { const base = res.id ?? d.id ?? `E${S.course.stage}-${todayKey().slice(5).replace('-', '')}`; let i = 2; id = base; while (S.talks?.[id]) id = `${base}-${i++}`; }
  const day = todayKey();
  (S.talks ??= {})[id] = { id, day, stage: d.stage ?? S.course.stage, topic: d.topic ?? null, title: d.title ?? 'Gespräch', lines: res.lines, errors: res.errors, words: res.words, raw: res.raw, savedAt: new Date().toISOString() };
  for (const e of res.errors) {
    const gap = e.unsure ? null : gapWord(e.wrong, e.right);
    if (gap) (S.mistakes ??= []).push({ day, kind: 'talk', wrong: e.wrong, right: gap, context: e.right.replace(/’/g, "'"), stage: S.course.stage });
  }
  S.talkDraft = null;
  block(day, 'sprechen').done = true;
  commitDay();
  save();
  markMeta(TALK + id);
  markMeta('en-werkstatt');
  return { id };
}
export function mergeTalk(id, t) {
  const mine = S.talks?.[id];
  if (mine && (mine.deleted || !t.deleted)) return false;
  (S.talks ??= {})[id] = t;
  return true;
}

// ---------- Pages ----------
let pick = null;
let pasted = '';
export async function renderGespraeche(root, arg) {
  if (arg) return detail(root, decodeURIComponent(arg));
  const stage = await currentStage();
  if (!stage) throw new Error('Etappe nicht geladen');
  if (!location.hash.startsWith('#/gespraeche')) return; // left while loading
  const list = topics(stage);
  const t = list.find((x) => x.id === pick) ?? list.find((x) => x.id === S.talkDraft?.topic) ?? list[0];
  const d = draft(stage, t);
  const prompt = buildPrompt(stage, t, d.id);
  const saved = talks();
  root.innerHTML = `
    <header class="bar"><a class="back" href="#/" aria-label="Zurück">‹</a><div class="bar-title">Gespräche</div><div class="bar-meta"></div></header>
    <main class="ws">
      <h2>Mit ChatGPT sprechen</h2>
      <p class="cando">Ein Gespräch von etwa fünf Minuten. Du brauchst dafür nur die ChatGPT-App.</p>
      <section class="step"><h3><i>1</i>Thema wählen</h3>
        <div class="gram-opts">${list.map((x) => `<button class="gram-opt topic ${x.id === t.id ? 'on' : ''}" aria-pressed="${x.id === t.id}" data-t="${esc(x.id)}"><b>${esc(x.title)}</b>${x.personal ? '<span class="tag">für dich</span>' : ''}<br><span class="small">${esc(x.de)}</span></button>`).join('')}</div>
      </section>
      <section class="step"><h3><i>2</i>Text kopieren und in ChatGPT einfügen</h3>
        <button class="btn primary wide" id="copy">Text kopieren</button>
        <a class="btn ghost wide" id="open" href="https://chatgpt.com/" target="_blank" rel="noopener">ChatGPT öffnen</a>
        <p class="small">Dort einfügen und abschicken. Dann auf das Sprachsymbol neben dem Eingabefeld tippen und laut antworten.</p>
        <details class="more"><summary>Text ansehen</summary><pre class="prompt" id="ptext">${esc(prompt)}</pre></details>
      </section>
      <section class="step"><h3><i>3</i>Gespräch hier speichern</h3>
        <p class="small">Beende den Sprachmodus und schreib in ChatGPT <b>speichern</b>. Kopiere die Antwort und füge sie hier ein.</p>
        <textarea class="input ta" id="paste" rows="5" aria-label="Gespräch aus ChatGPT" placeholder="Hier einfügen">${esc(pasted)}</textarea>
        <button class="btn ghost wide" id="clip">Aus der Zwischenablage einfügen</button>
        <button class="btn primary wide" id="save">Gespräch speichern</button>
        <p class="msg err" id="err" role="alert"></p>
        <p class="small">Gespeicherte Gespräche liegen in deinem Konto. Claude wertet sie aus und macht daraus neue Wörter und Übungen für dich.</p>
      </section>
      <h3 class="sec">Deine Gespräche</h3>
      ${saved.length ? `<div class="stack">${saved.map((x) => `<a class="pc-link" href="#/gespraeche/${encodeURIComponent(x.id)}">${date(x.day)} ${esc(x.title)} ›</a>`).join('')}</div>` : '<p class="small">Noch keins gespeichert.</p>'}
    </main>`;
  const ta = root.querySelector('#paste');
  ta.addEventListener('input', () => (pasted = ta.value));
  root.querySelectorAll('[data-t]').forEach((b) => b.addEventListener('click', () => {
    pick = b.dataset.t;
    const y = scrollY;
    renderGespraeche(root).then(() => window.scrollTo(0, y));
  }));
  root.querySelector('#copy').addEventListener('click', async (e) => {
    const b = e.currentTarget;
    try {
      await navigator.clipboard.writeText(prompt);
      b.textContent = 'Kopiert, jetzt ChatGPT öffnen';
    } catch {
      root.querySelector('details.more').open = true;
      const r = document.createRange();
      r.selectNodeContents(root.querySelector('#ptext'));
      getSelection().removeAllRanges();
      getSelection().addRange(r);
      toast('Der Text ist markiert. Lange drücken und „Kopieren“ wählen.');
    }
  });
  root.querySelector('#clip').addEventListener('click', async () => {
    try {
      pasted = ta.value = await navigator.clipboard.readText();
      if (!pasted) toast('Die Zwischenablage ist leer.');
    } catch {
      ta.focus();
      toast('Bitte lange in das Feld drücken und „Einfügen“ wählen.');
    }
  });
  root.querySelector('#save').addEventListener('click', () => {
    const res = parseTalk(ta.value, prompt);
    if (res.error) return void (root.querySelector('#err').textContent = res.error);
    const r = saveTalk(res);
    pasted = '';
    pick = null;
    toast(r.again ? 'Dieses Gespräch war schon gespeichert' : 'Gespräch gespeichert');
    location.hash = '#/gespraeche/' + encodeURIComponent(r.id);
  });
}

function detail(root, id) {
  const t = S.talks?.[id];
  if (!t || t.deleted) return void (location.hash = '#/gespraeche');
  root.innerHTML = `
    <header class="bar"><a class="back" href="#/gespraeche" aria-label="Zurück">‹</a><div class="bar-title">Gespräch</div><div class="bar-meta">${date(t.day)}</div></header>
    <main class="ws">
      <h2>${esc(t.title)}</h2>
      ${t.errors.length ? `<section class="panel"><p><b>Das üben wir weiter</b></p>${t.errors.map((e) => `<p class="fixline"><s class="en">${esc(e.wrong)}</s><br><b class="en">${esc(e.right)}</b>${e.unsure ? ' <span class="small">vielleicht nur falsch gehört</span>' : ''}</p>`).join('')}</section>` : '<section class="panel"><p>Keine Fehler notiert.</p></section>'}
      ${t.words.length ? `<section class="panel"><p><b>Wörter, die gefehlt haben</b></p><ul class="plain">${t.words.map((w) => `<li><b class="en">${esc(w.en)}</b> ${esc(w.de)}</li>`).join('')}</ul></section>` : ''}
      <details class="more" ${t.errors.length ? '' : 'open'}><summary>Ganzes Gespräch</summary><div class="dialog">${t.lines.map((l) => `<div class="dl"><span class="who">${esc(l.who)}</span><span class="en">${esc(l.text)}</span></div>`).join('')}</div></details>
      <a class="btn primary wide" href="#/">Zurück zu Heute</a>
      <button class="btn ghost wide" id="del">Gespräch löschen</button>
    </main>`;
  root.querySelector('#del').addEventListener('click', (e) => {
    const b = e.currentTarget;
    if (!b.dataset.sure) return (b.dataset.sure = '1'), void (b.textContent = 'Wirklich löschen? Noch einmal tippen');
    S.talks[id] = { id, deleted: true, savedAt: t.savedAt };
    save();
    markMeta(TALK + id);
    toast('Gelöscht');
    location.hash = '#/gespraeche';
  });
}
