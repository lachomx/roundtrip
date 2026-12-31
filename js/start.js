// First visit: name, goals, then the placement test (js/test.js) or choosing the level by hand.
import { S, save } from './store.js';
import { markMeta } from './sync.js';
import { esc } from './ui.js';
import { START, levelNumber } from './niveau.js';
import { NEWS_VERSION } from './neues.js';

const GOALS = ['Reisen', 'Familie und Freunde', 'Beruf', 'Filme, Serien, Bücher', 'Im Kopf fit bleiben'];

export function renderStart(root) {
  const d = (S.draft ??= { name: '', goals: [] });
  root.innerHTML = `
    <main class="welcome">
      <h1>Englisch,<br>Etappe für Etappe</h1>
      <p class="lead">Eine Reise durch Großbritannien und Irland, jeden Tag ein paar Minuten. Zuerst zeigt ein Test, wo du stehst.</p>
      <form class="stack" id="f">
        <label for="name">Wie heißt du?</label>
        <input class="input" id="name" autocomplete="given-name" value="${esc(d.name)}" placeholder="Vorname" />
        <fieldset><legend>Wofür möchtest du Englisch können?</legend>
          <div class="chips">${GOALS.map((g) => `<button type="button" class="chip big-chip ${d.goals.includes(g) ? 'on' : ''}" aria-pressed="${d.goals.includes(g)}" data-g="${g}">${g}</button>`).join('')}</div>
        </fieldset>
        <button class="btn primary wide" type="submit">Zum Einstufungstest</button>
      </form>
      <p class="small">Der Test dauert 10 bis 25 Minuten, je nachdem, wie weit du kommst. Du kannst ihn unterbrechen und später weitermachen.</p>
      <p class="small"><a href="#/niveau">Niveau selbst wählen</a><br><a href="#/konto">Ich habe schon ein Konto</a></p>
    </main>`;
  const keep = () => ((d.name = root.querySelector('#name').value.trim()), save());
  root.querySelector('#name').addEventListener('input', keep);
  root.querySelectorAll('[data-g]').forEach((b) => b.addEventListener('click', () => {
    const g = b.dataset.g;
    d.goals = d.goals.includes(g) ? d.goals.filter((x) => x !== g) : [...d.goals, g];
    b.classList.toggle('on');
    b.setAttribute('aria-pressed', d.goals.includes(g));
    save();
  }));
  root.querySelector('#f').addEventListener('submit', (e) => (e.preventDefault(), keep(), (location.hash = '#/test')));
}

const LEVELS = [
  ['A1', 'Ich möchte ganz von vorn anfangen.'],
  ['A1+', 'Ich kenne einzelne Wörter und einfache Sätze.'],
  ['A2', 'Ich kann mich in einfachen Situationen verständigen, brauche aber oft Hilfe.'],
  ['A2+', 'Einfache Gespräche klappen, bei längeren Sätzen und Vergangenheit wird es schwierig.'],
  ['B1', 'Auf Reisen komme ich zurecht und kann von Erlebnissen erzählen.'],
  ['B1+', 'Ich führe längere Gespräche, mir fehlen aber oft die genauen Wörter.'],
  ['B2', 'Ich kann diskutieren und verstehe die meisten Filme und Artikel.'],
  ['C1', 'Ich spreche fließend und möchte an den Feinheiten arbeiten.'],
  ['C2', 'Ich verstehe praktisch alles und suche die letzten Kniffe.'],
];
export function renderLevel(root) {
  root.innerHTML = `
    <header class="bar"><a class="back" href="#/" aria-label="Zurück">‹</a><div class="bar-title">Niveau wählen</div><div class="bar-meta"></div></header>
    <main class="ws"><p class="cando">Was trifft am ehesten zu? Du kannst später jede Etappe auf der Reisekarte antippen und dorthin wechseln.</p>
      <div class="gram-opts">${LEVELS.map(([l, t], i) => `<button class="gram-opt" data-i="${i}"><b>${l}</b><br>${t}</button>`).join('')}</div>
    </main>`;
  root.querySelectorAll('[data-i]').forEach((b) => b.addEventListener('click', () => {
    const [level] = LEVELS[Number(b.dataset.i)];
    createProfile({ level, startStage: START[levelNumber(level)], gramFirst: [], result: null });
    location.hash = '#/';
  }));
}

/** keep = repeated test: level and weak spots are new, the current stage and its days stay. */
export function createProfile(p, keep = false) {
  const now = Date.now();
  const old = S.profile;
  S.profile = { name: S.draft?.name || old?.name || '', goals: S.draft?.goals ?? old?.goals ?? [], createdAt: old?.createdAt ?? now, app: NEWS_VERSION, ...p, updatedAt: now };
  if (!keep) S.course = { stage: p.startStage, days: [], history: S.course?.history ?? {}, updatedAt: now };
  save();
  markMeta('en-profil');
}
