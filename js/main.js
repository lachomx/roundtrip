// Round Trip – entry point and router.
import { load, S, isTest, resetTo, save } from './store.js';
import { initSync, onStatus, signIn, signUp, signOut, getStatus, forgotPassword, newPassword, isRecovery, getLinkNote } from './sync.js';
import { loadContent } from './content.js';
import { renderHome } from './home.js';
import { renderRecall } from './recall.js';
import { renderGrammatik } from './grammatik.js';
import { renderWerkstatt } from './werkstatt.js';
import { renderSprechen } from './sprechen.js';
import { renderStatistik } from './statistik.js';
import { mountReminder, refreshReminder } from './erinnerung.js';
import { renderReise, renderAnker } from './reise.js';
import { renderStart, renderLevel } from './start.js';
import { renderTest, freshTest, freshTestWaiting } from './test.js';
import { renderGespraeche } from './gespraeche.js';
import { renderLektionen, registerLessons } from './lektionen.js';
import { renderStapel } from './stapel.js';
import { renderNeues, newsWaiting } from './neues.js';
import { stop, audioReady, loadClips } from './audio.js';
import { abortRecording } from './recorder.js';
import { esc, toast } from './ui.js';

const root = document.getElementById('app');
const path = () => location.hash.replace(/^#/, '') || '/';

/** A page that fails shows a way back instead of a blank screen. */
function crashed(e) {
  console.error(e);
  root.innerHTML = `<main class="ws center"><p class="big">Da hat etwas nicht geklappt</p><p class="small">Dein Lernstand ist gespeichert.</p><button class="btn primary" id="re">Neu laden</button></main>`;
  root.querySelector('#re').addEventListener('click', () => ((location.hash = '#/'), location.reload()));
}
async function route() {
  try {
    await show();
  } catch (e) {
    crashed(e);
  }
}
async function show() {
  const r = path();
  document.querySelector('.tabbar')?.remove();
  document.body.classList.remove('has-tabs');
  stop();
  abortRecording();
  if (r !== '/') window.scrollTo(0, 0); // the path page scrolls itself to the figure
  if (r === '/test') return renderTest(root);
  if (r === '/niveau') return renderLevel(root);
  if (r === '/start') return renderStart(root);
  let page;
  if (r === '/konto') renderAccount();
  else if (!S.profile) return renderStart(root);
  else if (r === '/abrufen') page = renderRecall(root);
  else if (r === '/werkstatt') page = renderWerkstatt(root);
  else if (r === '/grammatik') page = renderGrammatik(root);
  else if (r === '/sprechen') page = renderSprechen(root);
  else if (r === '/gespraeche' || r.startsWith('/gespraeche/')) page = renderGespraeche(root, r.slice(12));
  else if (r === '/lektionen' || r.startsWith('/lektionen/')) page = renderLektionen(root, r.slice(11));
  else if (r === '/reise' || r.startsWith('/reise/')) page = renderReise(root, r.slice(7));
  else if (r === '/woerter' || r.startsWith('/woerter/')) page = renderStapel(root, r.slice(9));
  else if (r === '/neu') renderNeues(root);
  else if (r === '/' && newsWaiting()) return void (location.hash = '#/neu');
  else if (r === '/' && freshTestWaiting()) return freshTest(), void (location.hash = '#/test');
  else if (r === '/statistik') renderStatistik(root);
  else if (r === '/anker') renderAnker(root);
  else renderHome(root);
  if (S.profile && !BUSY.includes(r)) tabbar(r);
  await page;
}

const BUSY = ['/abrufen', '/werkstatt', '/grammatik', '/sprechen']; // exercises use the whole screen
const TABS = [
  ['/', 'Heute', '<svg viewBox="0 0 24 24"><path d="M6 19c0-4 3-4 3-8s-3-4-3-6"/><circle cx="6" cy="19.5" r="1.5"/><circle cx="18" cy="5" r="2.5"/><path d="M9 11c3 0 9 0 9-6"/></svg>'],
  ['/woerter', 'Wörter', '<svg viewBox="0 0 24 24"><rect x="3.5" y="7" width="13" height="13" rx="3"/><path d="M8 4h9.5A3 3 0 0 1 20.5 7v9.5"/><path d="M7.5 13.5h5M10 11v5"/></svg>'],
  ['/reise', 'Reise', '<svg viewBox="0 0 24 24"><path d="M9 4.5l-5 2v13l5-2 6 2 5-2v-13l-5 2z"/><path d="M9 4.5v13M15 6.5v13"/></svg>'],
  ['/gespraeche', 'Gespräche', '<svg viewBox="0 0 24 24"><path d="M4 6.5A2.5 2.5 0 0 1 6.5 4h11A2.5 2.5 0 0 1 20 6.5v7a2.5 2.5 0 0 1-2.5 2.5H10l-4.5 4v-4A1.5 1.5 0 0 1 4 14.5z"/><path d="M8.5 9.5h7M8.5 12.5h4"/></svg>'],
  ['/statistik', 'Statistik', '<svg viewBox="0 0 24 24"><path d="M4 20h16"/><path d="M7 16v-4M12 16V5M17 16V9" stroke-width="2.6"/></svg>'],
  ['/konto', 'Konto', '<svg viewBox="0 0 24 24"><circle cx="12" cy="8.5" r="3.5"/><path d="M5 20c1-3.5 3.8-5 7-5s6 1.5 7 5"/></svg>'],
];
function tabbar(r) {
  const cur = r.startsWith('/woerter') ? '/woerter' : r.startsWith('/reise') || r === '/anker' ? '/reise' : r.startsWith('/gespraeche') ? '/gespraeche' : r === '/statistik' ? r : r === '/konto' || r === '/neu' || r.startsWith('/lektionen') ? '/konto' : '/';
  const nav = document.createElement('nav');
  nav.className = 'tabbar';
  nav.innerHTML = TABS.map(([h, t, ic]) => `<a class="tab ${h === cur ? 'on' : ''}" href="#${h}" ${h === cur ? 'aria-current="page"' : ''}>${ic}<span>${t}</span></a>`).join('');
  document.body.append(nav);
  document.body.classList.add('has-tabs');
}

function renderAccount() {
  const st = getStatus();
  const p = S.profile;
  const note = getLinkNote();
  root.innerHTML = `
    <header class="bar"><a class="back" href="#/" aria-label="Zurück">‹</a><div class="bar-title">Konto</div><div class="bar-meta"></div></header>
    <main class="account">
      ${isTest ? '<p>Im Testmodus gibt es keine Anmeldung.</p><button class="btn ghost" id="reset">Testdaten löschen</button>' : st.email ? `
        <p>Angemeldet als <b>${esc(st.email)}</b>. Dein Lernstand wird auf allen Geräten abgeglichen.</p>
        <form id="newpw" class="stack${isRecovery() ? '' : ' hidden'}">
          <label for="np">Neues Passwort, mindestens 6 Zeichen</label><input class="input" id="np" type="text" autocomplete="new-password" autocapitalize="off" autocorrect="off" spellcheck="false" minlength="6" required />
          <button class="btn primary" type="submit">Neues Passwort speichern</button>
          <p class="msg" id="npmsg" role="status"></p>
        </form>
        <button class="btn ghost wide${isRecovery() ? ' hidden' : ''}" id="chpw">Neues Passwort festlegen</button>
        <button class="btn ghost wide" id="out">Abmelden</button>` : `
        <p>Mit einem Konto ist dein Lernstand gesichert und auf Handy, Tablet und Computer gleich.</p>
        <form id="login" class="stack">
          <label for="em">E-Mail</label><input class="input" id="em" name="email" type="email" autocomplete="username" required />
          <label for="pw">Passwort, mindestens 6 Zeichen</label><input class="input" id="pw" name="pw" type="password" autocomplete="current-password" minlength="6" required />
          <label class="showpw"><input type="checkbox" id="see" /> Passwort anzeigen</label>
          <button class="btn primary" type="submit" data-mode="in">Anmelden</button>
          <button class="btn ghost" type="submit" data-mode="up">Neues Konto erstellen</button>
          <button class="btn ghost" type="button" id="forgot">Passwort vergessen</button>
          <p class="msg${note ? ' err' : ''}" id="msg" role="status">${esc(note)}</p>
        </form>`}
      ${p ? `<section class="panel"><p><b>${p.name ? esc(p.name) + ', ' : ''}Niveau ${esc(p.level)}</b></p>${p.result ? `<p class="small">Einstufung vom ${p.result.day.split('-').reverse().join('.')}</p>` : ''}<button class="btn ghost wide" id="again">${S.test?.result ? 'Testergebnis ansehen' : `Einstufungstest ${S.test ? 'fortsetzen' : p.result ? 'wiederholen' : 'machen'}`}</button></section><a class="btn ghost wide" href="#/lektionen">Deine Lektionen</a><a class="btn ghost wide" href="#/neu">Neu in der App</a>` : ''}
      ${p ? '<section class="panel stack" id="reminder"></section>' : ''}
    </main>`;
  mountReminder(root.querySelector('#reminder'), !!st.email);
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
  root.querySelector('#see')?.addEventListener('change', (e) => (root.querySelector('#pw').type = e.target.checked ? 'text' : 'password'));
  root.querySelector('#forgot')?.addEventListener('click', async (e) => {
    const em = root.querySelector('#em'), msg = root.querySelector('#msg'), b = e.currentTarget;
    if (!em.value.trim() || !em.checkValidity()) { msg.className = 'msg err'; msg.textContent = 'Bitte gib oben zuerst deine E-Mail-Adresse ein.'; return em.focus(); }
    b.disabled = true; msg.className = 'msg'; msg.textContent = 'E-Mail wird verschickt …';
    try {
      await forgotPassword(em.value.trim());
      msg.className = 'msg ok'; msg.textContent = 'Wenn es zu dieser Adresse ein Konto gibt, kommt gleich eine E-Mail. Tipp dort auf den Link, dann kannst du hier ein neues Passwort festlegen. Schau auch im Spam-Ordner nach.';
    } catch (err) { msg.className = 'msg err'; msg.textContent = err.message; }
    b.disabled = false;
    msg.scrollIntoView({ block: 'center', behavior: 'smooth' });
  });
  root.querySelector('#chpw')?.addEventListener('click', (e) => { e.currentTarget.classList.add('hidden'); root.querySelector('#newpw').classList.remove('hidden'); root.querySelector('#np').focus(); });
  root.querySelector('#newpw')?.addEventListener('submit', async (e) => {
    e.preventDefault();
    const msg = root.querySelector('#npmsg'), b = e.target.querySelector('button');
    b.disabled = true; msg.className = 'msg'; msg.textContent = 'Wird gespeichert …';
    try { await newPassword(root.querySelector('#np').value); msg.className = 'msg ok'; msg.textContent = 'Gespeichert. Ab jetzt gilt das neue Passwort. Schreib es dir am besten auf.'; }
    catch (err) { msg.className = 'msg err'; msg.textContent = err.message; }
    b.disabled = false;
  });
  root.querySelector('#out')?.addEventListener('click', async () => (await signOut(), route()));
  root.querySelector('#again')?.addEventListener('click', () => (location.hash = '#/test'));
  root.querySelector('#reset')?.addEventListener('click', () => (resetTo({}), toast('Gelöscht'), (location.hash = '#/')));
}

(async () => {
  await Promise.all([load(), loadContent(), audioReady, loadClips()]);
  registerLessons();
  window.addEventListener('hashchange', route);
  const refresh = () => path() === '/' && route(); // never redraw a running exercise
  onStatus(refresh);
  await initSync(refresh);
  route();
  refreshReminder();
})().catch(crashed);

if ('serviceWorker' in navigator && location.protocol !== 'file:' && !isTest) navigator.serviceWorker.register('sw.js').catch(() => {});
