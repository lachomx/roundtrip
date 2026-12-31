// „Neu in dieser Version“: opens once per person and version when an existing profile meets a newer app. Later: account page.
// New version: raise NEWS_VERSION, write new entries. A profile created with this version does not see them (profile.app).
import { S, save } from './store.js';
import { markMeta } from './sync.js';
import { esc } from './ui.js';

export const NEWS_VERSION = 2;
const NEWS = [
  ['Neuer Einstufungstest', 'Der alte Test hat das Niveau zu hoch eingeschätzt. Der neue fängt ganz leicht an, wird langsam schwerer und hört auf, wenn es dir zu schwer wird. Er hat fünf Teile. Deine Karten und Stempel bleiben, egal was herauskommt.', '#/test', 'Neuen Test machen'],
  ['26 Etappen statt 12', 'Die Reise geht jetzt von den ersten Wörtern bis zu einer kleinen Rede am Ende. Nach dem Test schlägt dir die App vor, bei welcher Etappe du weitermachst.'],
  ['Grammatik zum Üben', 'Eine Runde hat zehn Aufgaben. Du baust Sätze aus Stichwörtern, formst Sätze um oder suchst die passende Frage. Wenn du etwas gut kannst, werden die Aufgaben dazu schwerer. Fehler kommen am Ende noch einmal.'],
  ['Deine eigenen Wörter', 'Unten findest du den neuen Bereich „Wörter“. Dort trägst du eigene Wörter ein und sortierst sie in Stapel. Du kannst dort so viel lernen, wie du magst. Beim täglichen Abrufen kommen sie auch dran.', '#/woerter', 'Bereich ansehen'],
  ['„Kenne ich schon“', 'Diesen Knopf gibt es jetzt bei neuen Wörtern und bei der Grammatik. Tipp ihn an, dann kommt dafür etwas anderes.'],
  ['Weniger neue Wörter an vollen Tagen', 'Wenn sehr viele Karten auf dich warten, gibt es an dem Tag weniger neue Wörter.'],
];
const seen = () => (S.newsSeen ??= {});
export const newsWaiting = () => !!S.profile && (S.profile.app ?? 1) < NEWS_VERSION && !seen()[NEWS_VERSION];
export function mergeNews(remote) {
  let changed = false;
  for (const [k, v] of Object.entries(remote ?? {})) if (!seen()[k]) (seen()[k] = v), (changed = true);
  return changed;
}
export function renderNeues(root) {
  if (newsWaiting()) { seen()[NEWS_VERSION] = Date.now(); save(); markMeta('en-neu'); }
  const oldTest = !!S.profile?.result && S.profile.result.v !== 2;
  root.innerHTML = `
    <header class="bar"><a class="back" href="#/" aria-label="Zurück">‹</a><div class="bar-title">Neu in der App</div><div class="bar-meta"></div></header>
    <main class="ws">
      <h2>${S.profile?.name ? esc(S.profile.name) + ', es' : 'Es'} gibt Neues</h2>
      ${NEWS.map(([t, p, href, label]) => `<section class="news"><h3>${t}</h3><p>${p}</p>${href && (href !== '#/test' || oldTest) ? `<a class="btn ghost" href="${href}">${label}</a>` : ''}</section>`).join('')}
      <a class="btn primary wide" href="#/">Weiter zu Heute</a>
      <p class="small">Du findest diese Seite später unter „Konto“.</p>
    </main>`;
}
