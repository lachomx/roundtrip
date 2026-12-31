// Daily reminder as a push message, also while the app is closed. This device registers in the row „en-push“;
// the Supabase function roundtrip-reminder sends at the chosen hour, only on days without any practice.
import { isTest } from './store.js';
import { account } from './sync.js';
import { toast } from './ui.js';

const PUBLIC_KEY = 'BJtwOdDUXkgsiQnYvNyfrC6y7M_LqRegI8XO8lAcKENuA_ar90sUb_4KqKaS9G4txIiTW3jySG61ebEMnk92XsY'; // public by design
const ROW = 'en-push', LOCAL = 'roundtrip-push';
const HOURS = [8, 9, 10, 11, 12, 13, 14, 15, 16, 17, 18, 19, 20, 21];
const mine = () => { try { return JSON.parse(localStorage.getItem(LOCAL)) ?? {}; } catch { return {}; } };
const keep = (v) => localStorage.setItem(LOCAL, JSON.stringify({ ...mine(), ...v }));
const possible = () => 'serviceWorker' in navigator && 'PushManager' in window && 'Notification' in window;
const active = () => !!mine().on && possible() && Notification.permission === 'granted';
const bytes = (s) => Uint8Array.from(atob((s + '='.repeat((4 - (s.length % 4)) % 4)).replace(/-/g, '+').replace(/_/g, '/')), (c) => c.charCodeAt(0));

/** tone: 'freundlich' (default for new devices) | 'frech'. A row from before 31.12.2026 has none and stays „frech“. */
const toneOf = () => mine().tone ?? (mine().endpoint ? 'frech' : 'freundlich');
async function store(on, hour, tone = toneOf()) {
  const { client, user } = await account();
  if (!user) throw new Error('Bitte melde dich zuerst an.');
  const reg = await navigator.serviceWorker.ready;
  let sub = await reg.pushManager.getSubscription();
  if (on) sub ??= await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: bytes(PUBLIC_KEY) });
  const { data, error } = await client.from('items').select('data').eq('kind', 'meta').eq('id', ROW).maybeSingle();
  if (error) throw error;
  const old = data?.data ?? {};
  const subs = (old.subs ?? []).filter((x) => x.endpoint !== sub?.endpoint && x.endpoint !== mine().endpoint);
  if (on) subs.push(sub.toJSON());
  const next = { ...old, on: subs.length > 0, hour, tone, tz: Intl.DateTimeFormat().resolvedOptions().timeZone || 'Europe/Berlin', subs: subs.slice(-6) };
  const r = await client.from('items').upsert([{ id: ROW, kind: 'meta', data: next, updated_at: Date.now(), deleted: false, user_id: user.id }], { onConflict: 'user_id,kind,id' });
  if (r.error) throw r.error;
  if (!on) await sub?.unsubscribe();
  keep({ on, hour, tone, endpoint: on ? sub.endpoint : null, day: new Date().toDateString() });
}
/** The browser may change the address of a device: register again once a day. */
export async function refreshReminder() {
  if (isTest || !active() || mine().day === new Date().toDateString()) return;
  try { await store(true, mine().hour ?? 18); } catch { /* next start */ }
}
const sample = async () => (await navigator.serviceWorker.ready).active.postMessage({ type: 'probe', tone: toneOf() });

export function mountReminder(box, signedIn) {
  if (!box) return;
  const on = active(), hour = mine().hour ?? 18, tone = toneOf();
  const denied = possible() && Notification.permission === 'denied';
  const why = isTest ? 'Im Testmodus gibt es keine Erinnerung.'
    : !possible() ? 'Dieser Browser kann keine Nachrichten schicken. Öffne die App auf dem Handy in Chrome oder vom Startbildschirm.'
    : !signedIn ? 'Dafür musst du angemeldet sein.'
    : denied ? 'Benachrichtigungen sind für diese Seite gesperrt. In Chrome: auf das Symbol links neben der Adresse tippen, dann „Berechtigungen“ und „Benachrichtigungen“ erlauben.' : '';
  box.innerHTML = `<p><b>Tägliche Erinnerung</b></p>
    <p class="small">${on ? `An. Wenn du bis ${hour} Uhr noch nicht geübt hast, meldet sich die Eule.` : 'Wenn du an einem Tag noch nicht geübt hast, meldet sich die Eule.'}</p>
    ${why ? `<p class="small"><b>${why}</b></p>` : `
      <label for="rh">Uhrzeit</label>
      <select class="input" id="rh">${HOURS.map((h) => `<option value="${h}" ${h === hour ? 'selected' : ''}>${h} Uhr</option>`).join('')}</select>
      <label for="rt">Ton</label>
      <select class="input" id="rt"><option value="freundlich" ${tone === 'freundlich' ? 'selected' : ''}>Freundlich</option><option value="frech" ${tone === 'frech' ? 'selected' : ''}>Frech, mit Stinkefinger</option></select>
      ${on ? '<button class="btn ghost wide" id="rtest">Probe anzeigen</button><button class="btn ghost wide" id="roff">Erinnerung ausschalten</button>' : '<button class="btn primary wide" id="ron">Erinnerung einschalten</button>'}`}
    <p class="msg" id="rmsg" role="status"></p>`;
  const sel = box.querySelector('#rh'), ton = box.querySelector('#rt'), msg = box.querySelector('#rmsg');
  const run = async (fn, done) => {
    box.querySelectorAll('button, select').forEach((b) => (b.disabled = true));
    msg.className = 'msg'; msg.textContent = 'Einen Moment …';
    try { await fn(); mountReminder(box, signedIn); toast(done); }
    catch (e) {
      console.warn(e);
      mountReminder(box, signedIn);
      const m = box.querySelector('#rmsg'); m.className = 'msg err'; m.textContent = 'Das hat nicht geklappt. Prüf die Internetverbindung und versuch es noch einmal.';
    }
  };
  box.querySelector('#ron')?.addEventListener('click', async () => {
    const h = Number(sel.value), t = ton.value;
    if ((await Notification.requestPermission()) !== 'granted') { mountReminder(box, signedIn); if (Notification.permission !== 'denied') box.querySelector('#rmsg').textContent = 'Ohne deine Erlaubnis kann die Eule sich nicht melden.'; return; }
    run(async () => { await store(true, h, t); await sample(); }, 'Erinnerung ist an');
  });
  box.querySelector('#roff')?.addEventListener('click', () => run(() => store(false, Number(sel.value)), 'Erinnerung ist aus'));
  box.querySelector('#rtest')?.addEventListener('click', sample);
  if (on) ton.addEventListener('change', () => run(() => store(true, Number(sel.value), ton.value), ton.value === 'frech' ? 'Die Eule wird frech' : 'Die Eule bleibt freundlich'));
  if (on) sel.addEventListener('change', () => run(() => store(true, Number(sel.value)), `Erinnerung um ${sel.value} Uhr`));
}
