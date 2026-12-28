// Round Trip – entry point and router.
import { load, S, isTest, resetTo, save } from './store.js';
import { initSync, onStatus, signIn, signUp, signOut, getStatus } from './sync.js';
import { loadContent } from './content.js';
import { renderHome } from './home.js';
import { renderRecall } from './recall.js';
import { renderGrammatik } from './grammatik.js';
import { renderWerkstatt } from './werkstatt.js';
import { renderSprechen } from './sprechen.js';
import { renderReise, renderAnker } from './reise.js';
import { renderStart, renderLevel } from './start.js';
import { renderTest } from './test.js';
import { stop } from './audio.js';
import { esc, toast } from './ui.js';

const root = document.getElementById('app');
const path = () => location.hash.replace(/^#/, '') || '/';

function route() {
  const r = path();
  document.querySelector('.tabbar')?.remove();
  document.body.classList.remove('has-tabs');
  stop();
  if (r !== '/') window.scrollTo(0, 0); // the path page scrolls itself to the figure
  if (r === '/test') return renderTest(root);
  if (r === '/niveau') return renderLevel(root);
  if (r === '/start') return renderStart(root);
  if (r === '/konto') renderAccount();
  else if (!S.profile) return renderStart(root);
  else if (r === '/abrufen') return renderRecall(root);
  else if (r === '/werkstatt') return renderWerkstatt(root);
  else if (r === '/grammatik') return renderGrammatik(root);
  else if (r === '/sprechen') return renderSprechen(root);
  else if (r === '/reise' || r.startsWith('/reise/')) renderReise(root, r.slice(7));
  else if (r === '/anker') renderAnker(root);
  else renderHome(root);
  if (S.profile) tabbar(r);
}

const TABS = [
  ['/', 'Heute', '<svg viewBox="0 0 24 24"><path d="M6 19c0-4 3-4 3-8s-3-4-3-6"/><circle cx="6" cy="19.5" r="1.5"/><circle cx="18" cy="5" r="2.5"/><path d="M9 11c3 0 9 0 9-6"/></svg>'],
  ['/reise', 'Reise', '<svg viewBox="0 0 24 24"><path d="M9 4.5l-5 2v13l5-2 6 2 5-2v-13l-5 2z"/><path d="M9 4.5v13M15 6.5v13"/></svg>'],
  ['/konto', 'Konto', '<svg viewBox="0 0 24 24"><circle cx="12" cy="8.5" r="3.5"/><path d="M5 20c1-3.5 3.8-5 7-5s6 1.5 7 5"/></svg>'],
];
function tabbar(r) {
  const cur = r.startsWith('/reise') || r === '/anker' ? '/reise' : r === '/konto' ? '/konto' : '/';
  const nav = document.createElement('nav');
  nav.className = 'tabbar';
  nav.innerHTML = TABS.map(([h, t, ic]) => `<a class="tab ${h === cur ? 'on' : ''}" href="#${h}" ${h === cur ? 'aria-current="page"' : ''}>${ic}<span>${t}</span></a>`).join('');
  document.body.append(nav);
  document.body.classList.add('has-tabs');
}

function renderAccount() {
  const st = getStatus();
  const p = S.profile;
  root.innerHTML = `
    <header class="bar"><a class="back" href="#/" aria-label="Zurück">‹</a><div class="bar-title">Konto</div><div class="bar-meta"></div></header>
    <main class="account">
      ${isTest ? '<p>Im Testmodus gibt es keine Anmeldung.</p><button class="btn ghost" id="reset">Testdaten löschen</button>' : st.email ? `
        <p>Angemeldet als <b>${esc(st.email)}</b>. Dein Lernstand wird auf allen Geräten abgeglichen.</p>
        <button class="btn ghost" id="out">Abmelden</button>` : `
        <p>Mit einem Konto ist dein Lernstand gesichert und auf Handy, Tablet und Computer gleich.</p>
        <form id="login" class="stack">
          <label for="em">E-Mail</label><input class="input" id="em" name="email" type="email" autocomplete="username" required />
          <label for="pw">Passwort, mindestens 6 Zeichen</label><input class="input" id="pw" name="pw" type="password" autocomplete="current-password" minlength="6" required />
          <button class="btn primary" type="submit" data-mode="in">Anmelden</button>
          <button class="btn ghost" type="submit" data-mode="up">Neues Konto erstellen</button>
          <p class="msg" id="msg" role="status"></p>
        </form>`}
      ${p ? `<section class="panel"><p><b>${p.name ? esc(p.name) + ', ' : ''}Niveau ${esc(p.level)}</b></p>${p.result ? `<p class="small">Einstufung vom ${p.result.day.split('-').reverse().join('.')}</p>` : ''}<button class="btn ghost wide" id="again">Einstufungstest ${p.result ? 'wiederholen' : 'machen'}</button></section>` : ''}
    </main>`;
  let mode = 'in';
  root.querySelectorAll('[data-mode]').forEach((b) => b.addEventListener('click', () => (mode = b.dataset.mode)));
  root.querySelector('#login')?.addEventListener('submit', async (e) => {
    e.preventDefault();
    const f = new FormData(e.target);
    const msg = root.querySelector('#msg');
    const btns = root.querySelectorAll('#login button');
    msg.className = 'msg';
    msg.textContent = mode === 'up' ? 'Konto wird erstellt …' : 'Anmelden …';
    btns.forEach((b) => (b.disabled = true));
    try {
      const r = await (mode === 'up' ? signUp : signIn)(String(f.get('email')).trim(), String(f.get('pw')));
      if (r === 'confirmEmail') {
        msg.className = 'msg ok';
        msg.textContent = 'Fast geschafft. Öffne die E-Mail, die wir dir geschickt haben, und tipp auf den Link. Danach kannst du dich hier anmelden.';
      } else {
        toast('Angemeldet');
        location.hash = '#/';
      }
    } catch (err) {
      msg.className = 'msg err';
      msg.textContent = err.message;
    }
    btns.forEach((b) => (b.disabled = false));
  });
  root.querySelector('#out')?.addEventListener('click', async () => (await signOut(), route()));
  root.querySelector('#again')?.addEventListener('click', () => ((S.test = null), save(), (location.hash = '#/test')));
  root.querySelector('#reset')?.addEventListener('click', () => (resetTo({}), toast('Gelöscht'), (location.hash = '#/')));
}

(async () => {
  await Promise.all([load(), loadContent()]);
  window.addEventListener('hashchange', route);
  const refresh = () => path() === '/' && route(); // never redraw a running exercise
  onStatus(refresh);
  await initSync(refresh);
  route();
})();

if ('serviceWorker' in navigator && location.protocol !== 'file:' && !isTest) navigator.serviceWorker.register('sw.js').catch(() => {});
