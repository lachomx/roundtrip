// Placement test: 1. words (yes/no with invented words), 2. grammar, 3. listening, 4. self-assessment of speaking.
// Vocabulary bands: Milton & Alexiou 2009 (A1 < 1500, A2 1500–2500, B1 2750–3250, B2 3250–3750 of the first 5000 words).
// Scoring like X-Lex: every invented word marked as known costs points. The bands of our words are an estimate, so the
// result is a starting point, not a certificate. Progress is saved after every answer.
import { S, save } from './store.js';
import { loadTest, GRAM, todayKey } from './content.js';
import { createProfile } from './start.js';
import { textUrl, play, stop } from './audio.js';
import { esc } from './ui.js';

const PARTS = ['Wörter', 'Grammatik', 'Hören', 'Sprechen'];
const shuffle = (a) => a.map((x) => [Math.random(), x]).sort((p, q) => p[0] - q[0]).map((p) => p[1]);

export async function renderTest(root) {
  const T = await loadTest();
  if (!T) return void (root.innerHTML = '<main class="ws"><p>Der Test konnte nicht geladen werden. Bitte prüfe die Internetverbindung.</p></main>');
  const st = (S.test ??= { part: 0, i: 0, intro: true, order: shuffle([...T.words.flatMap((b, k) => b.map((w) => [w, k])), ...T.fake.map((w) => [w, -1])]), words: {}, gram: {}, listen: {}, self: {} });
  const lists = [st.order, T.grammar, T.listening, T.self];
  const total = lists.reduce((n, l) => n + l.length, 0);
  const before = lists.slice(0, st.part).reduce((n, l) => n + l.length, 0);
  const go = () => (save(), renderTest(root));
  stop();
  if (st.part > 3) return result(root, T, st);
  if (st.i >= lists[st.part].length) {
    st.part += 1; st.i = 0; st.intro = true;
    return go();
  }
  window.scrollTo(0, 0);
  const frame = (inner) => (root.innerHTML = `
    <header class="bar"><a class="back" href="${S.profile ? '#/konto' : '#/start'}" aria-label="Unterbrechen">‹</a><div class="bar-title">${PARTS[st.part]}</div><div class="bar-meta">Teil ${st.part + 1}/4</div></header>
    <div class="progress"><span style="width:${((before + st.i) / total) * 100}%"></span></div>
    <main class="recall">${inner}</main>`);

  if (st.intro) {
    const txt = [
      ['Welche Wörter kennst du?', 'Du siehst 50 Wörter. Tipp „Kenne ich“ nur an, wenn du sagen könntest, was das Wort bedeutet. Einige Wörter sind erfunden.'],
      ['Was passt in die Lücke?', `${T.grammar.length} kurze Sätze. Wenn du es nicht weißt, tipp auf „Weiß ich nicht“. Raten verfälscht das Ergebnis.`],
      ['Was hörst du?', `${T.listening.length} kurze Aufnahmen. Du kannst jede zweimal anhören. Bitte den Ton einschalten.`],
      ['Wie gut kannst du sprechen?', 'Fünf Situationen. Schätz dich selbst ein.'],
    ][st.part];
    frame(`<h2>${txt[0]}</h2><p class="cando">${txt[1]}</p><button class="btn primary wide" id="go">Beginnen</button>`);
    return root.querySelector('#go').addEventListener('click', () => ((st.intro = false), go()));
  }

  const options = (opts, onPick) => {
    root.querySelector('.recall').insertAdjacentHTML('beforeend', `<div class="gram-opts">${opts.map((o, k) => `<button class="gram-opt" data-o="${k}">${esc(o)}</button>`).join('')}</div>`);
    root.querySelectorAll('[data-o]').forEach((b) => b.addEventListener('click', () => (onPick(Number(b.dataset.o)), (st.i += 1), go()), { once: true }));
  };

  if (st.part === 0) {
    const [w] = st.order[st.i];
    frame(`<div class="card-face en gram-head">${esc(w)}</div>
      <div class="opts"><button class="opt" data-k="0">Kenne ich nicht</button><button class="opt" data-k="1">Kenne ich</button></div>`);
    root.querySelectorAll('[data-k]').forEach((b) => b.addEventListener('click', () => ((st.words[w] = Number(b.dataset.k)), (st.i += 1), go()), { once: true }));
  } else if (st.part === 1) {
    const x = T.grammar[st.i];
    const opts = shuffle(x.options);
    frame(`<p class="hint">Was passt?</p><div class="card-face en gram-en">${esc(x.en).replace('___', '<span class="gap">＿＿＿</span>')}</div>`);
    options([...opts, 'Weiß ich nicht'], (k) => (st.gram[st.i] = opts[k] === x.answer));
  } else if (st.part === 2) {
    const x = T.listening[st.i];
    const u = textUrl(x.text);
    let left = 2;
    const opts = shuffle(x.options);
    frame(`<button class="btn ghost wide" id="hear" ${u ? '' : 'disabled'}>${u ? '▶︎ Anhören' : 'Aufnahme fehlt'}</button><p class="hint">${esc(x.frage)}</p>`);
    root.querySelector('#hear').addEventListener('click', (e) => {
      if (!left) return;
      left -= 1;
      play(u);
      e.currentTarget.textContent = left ? '▶︎ Noch einmal anhören' : 'Zweimal gehört';
      if (!left) e.currentTarget.disabled = true;
    });
    options([...opts, 'Nicht verstanden'], (k) => (st.listen[st.i] = opts[k] === x.answer));
  } else {
    const x = T.self[st.i];
    frame(`<div class="card-face gram-de">${esc(x.de)}</div>`);
    options(['Das kann ich gut', 'Das geht mit Mühe', 'Das kann ich noch nicht'], (k) => (st.self[st.i] = 2 - k));
  }
}

/** Points → level on one scale: 1 = A1, 2 = A2, 2.5 = A2+, 3 = B1, 4 = B2. */
export function score(T, st) {
  const hits = T.words.flat().filter((w) => st.words[w]).length;
  const fakes = T.fake.filter((w) => st.words[w]).length;
  const size = Math.max(0, Math.round((hits / T.words.flat().length - fakes / T.fake.length) * 5000));
  const vocab = size < 1500 ? 1 : size < 2250 ? 2 : size < 2750 ? 2.5 : size < 3250 ? 3 : 4;
  const share = (list, ans, l) => {
    const idx = list.map((x, i) => [x.level, i]).filter(([x]) => x === l).map(([, i]) => i);
    return idx.filter((i) => ans[i]).length / (idx.length || 1);
  };
  const ladder = (list, ans) => {
    const a = share(list, ans, 'A2'), b = share(list, ans, 'B1'), c = share(list, ans, 'B2');
    if (a < 0.5) return 1;
    if (b < 0.4 || a < 0.7) return 2;
    if (b < 0.65) return 2.5;
    return c < 0.65 ? 3 : 4;
  };
  const gram = ladder(T.grammar, st.gram);
  const listen = ladder(T.listening, st.listen);
  const overall = [vocab, gram, listen].sort((x, y) => x - y)[1]; // median: one lucky or unlucky part does not decide
  // weak spots: patterns with a wrong answer, at most one level above the result
  const weak = [...new Set(T.grammar.filter((x, i) => !st.gram[i] && (x.level === 'A2' || (x.level === 'B1' && overall >= 2.5))).map((x) => x.gid))].filter((id) => GRAM[id]);
  const self = Object.values(st.self).reduce((n, v) => n + v, 0);
  return { size, fakes, vocab, gram, listen, self, overall, weak };
}
const NAME = { 1: 'A1', 2: 'A2', 2.5: 'A2+', 3: 'B1', 4: 'B2' };
export const levelName = (n) => NAME[n];
const TEXT = {
  1: 'Die Grundlagen sind noch wackelig. Du beginnst bei Etappe 1 und wiederholst dort Schritt für Schritt das Wichtigste.',
  2: 'Einfache Situationen klappen. Du beginnst bei Etappe 1 und baust von dort aus.',
  2.5: 'Du stehst zwischen A2 und B1. Du beginnst bei Etappe 3.',
  3: 'Du kommst auf Reisen und in Gesprächen über Vertrautes schon zurecht. Du beginnst bei Etappe 5.',
  4: 'Du bist weiter als dieser Kurs. Du beginnst bei Etappe 5, vieles wird Wiederholung sein.',
};
const START = { 1: 1, 2: 1, 2.5: 3, 3: 5, 4: 5 };

function result(root, T, st) {
  const r = (st.result ??= score(T, st));
  const running = !!S.profile && (S.course.days.length > 0 || Object.keys(S.course.history ?? {}).length > 0); // test repeated in the middle of the course
  const row = (l, v, extra = '') => `<div class="res-row"><span>${l}</span><b>${v}</b>${extra ? `<small>${extra}</small>` : ''}</div>`;
  root.innerHTML = `
    <main class="welcome">
      <p class="lead">Dein Ergebnis</p>
      <h1 class="level">${NAME[r.overall]}</h1>
      <p class="lead">${TEXT[r.overall]}</p>
      <section class="panel">
        ${row('Wortschatz', NAME[r.vocab], `geschätzt ${(Math.round(r.size / 100) * 100).toLocaleString('de-DE')} der 5.000 häufigsten Wörter`)}
        ${row('Grammatik', NAME[r.gram], `${T.grammar.filter((_, i) => st.gram[i]).length} von ${T.grammar.length} richtig`)}
        ${row('Hören', NAME[r.listen], `${T.listening.filter((_, i) => st.listen[i]).length} von ${T.listening.length} richtig`)}
        ${row('Sprechen', `${r.self} von ${T.self.length * 2}`, 'deine eigene Einschätzung, zählt nicht mit')}
      </section>
      ${r.fakes > 2 ? '<p class="small">Du hast mehrere erfundene Wörter angekreuzt. Der Wortschatz ist deshalb vorsichtig geschätzt.</p>' : ''}
      ${r.weak.length ? `<section class="panel"><p><b>Die Grammatik beginnt mit den Grundlagen. Danach kommt:</b></p><ul class="plain">${r.weak.slice(0, 5).map((id) => `<li>${esc(GRAM[id].name)}</li>`).join('')}</ul></section>` : ''}
      <button class="btn primary wide" id="ok">${running ? `Etappe ${S.course.stage} fortsetzen` : 'Reise beginnen'}</button>
      ${running && START[r.overall] !== S.course.stage ? `<button class="btn ghost wide" id="jump">Zu Etappe ${START[r.overall]} wechseln</button>` : ''}
      <p class="small">Der Test gibt eine Richtung vor, er ist kein Zertifikat. Ist eine Etappe zu leicht oder zu schwer, kannst du auf der Reisekarte wechseln.</p>
    </main>`;
  window.scrollTo(0, 0);
  const take = (keep) => {
    createProfile({ level: NAME[r.overall], startStage: START[r.overall], gramFirst: r.weak, result: { ...r, day: todayKey() } }, keep);
    S.test = null;
    save();
    location.hash = '#/';
  };
  root.querySelector('#ok').addEventListener('click', () => take(running));
  root.querySelector('#jump')?.addEventListener('click', () => take(false));
}
