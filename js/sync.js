// Sync with Supabase (same project as „Lernen“, table „items“, row level security: everyone sees only their own rows).
// All rows are kind „meta“ with ids starting „en-“. „Lernen“ and 서울행 ignore them, so even with the same account
// the English data never shows up there, and this app never reads their rows.
// Conflicts: the newer change wins; done blocks, sentences and stamps are united.
import { S, save, isTest, onSave } from './store.js';
import { mergeReise } from './reise.js';
import { TALK, mergeTalk } from './gespraeche.js';
import { LESSON, mergeLesson, mergeSeen } from './lektionen.js';
import { storeClips } from './audio.js';
import { mergeGram } from './gramrunde.js';
import { mergeDecks } from './stapel.js';
import { mergeNews } from './neues.js';

const SUPABASE_URL = 'https://pjearscszkvvbxipgrkm.supabase.co';
const SUPABASE_KEY = 'sb_publishable_KcXfeuzOgTd4HpSuHsF5EA_QgDJMV8H';
const SUPABASE_LIB = 'https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2.45.4/+esm';
const AUTH_KEY = 'roundtrip-auth'; // own login, not shared with „Lernen“
const PAGE = 1000;
const OVERLAP_MS = 60 * 1000;
const CARD = 'en-card|';
const BLOCKS_ROW = 'en-blocks';
const PROFILE_ROW = 'en-profil';
const recentBlocks = () => Object.fromEntries(Object.keys(S.blocks ?? {}).sort().slice(-60).map((d) => [d, S.blocks[d]]));
onSave(() => {
  if (isTest || !S.sync || S.sync.dirtyMeta?.[BLOCKS_ROW]) return;
  if (JSON.stringify(recentBlocks()) === S.sync.blocksSent) return;
  (S.sync.dirtyMeta ??= {})[BLOCKS_ROW] = true;
  later(3000);
});

let client = null;
let recovery = false; // came back from the „forgotten password“ mail: the account page opens the form at once
let linkNote = '';
export const isRecovery = () => recovery;
export const getLinkNote = () => linkNote; // stays until the next try
let user = null;
let running = null;
let again = false;
let timer = null;
const status = { state: 'signedOut', lastSync: null, error: null };
const listeners = new Set();
export const onStatus = (fn) => (listeners.add(fn), () => listeners.delete(fn));
const setStatus = (p) => (Object.assign(status, p), listeners.forEach((fn) => fn({ ...status })));
export const getStatus = () => ({ ...status, email: user?.email ?? null });

async function sb() {
  if (client) return client;
  const { createClient } = await import(SUPABASE_LIB);
  client = createClient(SUPABASE_URL, SUPABASE_KEY, { auth: { persistSession: true, autoRefreshToken: true, storageKey: AUTH_KEY } });
  return client;
}

export async function initSync(onRemote) {
  remoteChanged = onRemote;
  if (isTest) return setStatus({ state: 'test' });
  window.addEventListener('online', () => user && later(500));
  document.addEventListener('visibilitychange', () => document.visibilityState === 'visible' && user && later(500));
  // links from e-mails (confirm address, forgotten password) come back with the login or an error behind the #
  const link = new URLSearchParams(location.hash.slice(1));
  if (link.has('error_code')) {
    linkNote = /expired|denied/.test(link.get('error_code') + link.get('error')) ? 'Der Link ist abgelaufen oder wurde schon benutzt. Bitte fordere einen neuen an.' : 'Der Link hat nicht funktioniert. Bitte fordere einen neuen an.';
    location.hash = '#/konto';
  }
  const fromMail = link.has('access_token');
  if (!fromMail && !localStorage.getItem(AUTH_KEY)) return;
  try {
    const { data } = await (await sb()).auth.getSession();
    user = data.session?.user ?? null;
    if (fromMail) {
      if (user && link.get('type') === 'recovery') recovery = true;
      location.hash = recovery || !user ? '#/konto' : '#/';
    }
    setStatus({ state: user ? 'idle' : 'signedOut' });
    if (user && fromMail) syncNow(true).catch(() => {});
    else if (user) later(0);
  } catch {
    setStatus({ state: 'offline', error: 'Keine Verbindung zum Sync-Server' });
  }
}
let remoteChanged = () => {};
/** Client and signed-in user, for the reminder (erinnerung.js). */
export const account = async () => ({ client: await sb(), user });

export async function signIn(email, password) {
  if (isTest) throw new Error('Im Testmodus (?db=…) gibt es keine Anmeldung.');
  linkNote = '';
  const { data, error } = await (await sb()).auth.signInWithPassword({ email, password });
  if (error) throw new Error(translate(error.message));
  user = data.user;
  setStatus({ state: 'idle', error: null });
  await syncNow(true);
}

export async function signUp(email, password) {
  if (isTest) throw new Error('Im Testmodus (?db=…) gibt es keine Anmeldung.');
  const { data, error } = await (await sb()).auth.signUp({ email, password, options: { emailRedirectTo: location.origin + location.pathname } });
  if (error) throw new Error(translate(error.message));
  if (!data.session) return 'confirmEmail';
  user = data.user;
  setStatus({ state: 'idle', error: null });
  markAll();
  await syncNow();
  return 'signedIn';
}

/** Sends the mail with the link for a new password. The server gives the same answer whether or not the account exists. */
export async function forgotPassword(email) {
  if (isTest) throw new Error('Im Testmodus (?db=…) gibt es keine Anmeldung.');
  linkNote = '';
  const { error } = await (await sb()).auth.resetPasswordForEmail(email, { redirectTo: location.origin + location.pathname });
  if (error) throw new Error(translate(error.message));
}
/** Sets a new password for the account that is signed in. */
export async function newPassword(password) {
  const { error } = await (await sb()).auth.updateUser({ password });
  if (error) throw new Error(translate(error.message));
  recovery = false;
}

export async function signOut() {
  await (await sb()).auth.signOut();
  user = null;
  setStatus({ state: 'signedOut' });
}

function translate(msg) {
  if (/invalid login/i.test(msg)) return 'E-Mail oder Passwort ist falsch.';
  if (/not confirmed/i.test(msg)) return 'Bitte bestätige zuerst deine E-Mail-Adresse. Der Link steht in der Mail.';
  if (/already registered/i.test(msg)) return 'Für diese E-Mail gibt es schon ein Konto. Bitte anmelden.';
  if (/different from the old/i.test(msg)) return 'Das ist schon dein jetziges Passwort. Es gilt also bereits.';
  if (/reauthentication|session.*missing/i.test(msg)) return 'Bitte melde dich ab und nutze „Passwort vergessen“.';
  if (/not authorized|sending .*mail/i.test(msg)) return 'Die E-Mail konnte nicht verschickt werden. Bitte sag Bescheid, das liegt nicht an dir.';
  if (/security purposes/i.test(msg)) return 'Gerade wurde schon eine E-Mail verschickt. Bitte eine Minute warten.';
  if (/at least/i.test(msg)) return 'Das Passwort muss mindestens 6 Zeichen lang sein.';
  if (/rate limit/i.test(msg)) return 'Zu viele Versuche. Bitte kurz warten.';
  if (/fetch|network/i.test(msg)) return 'Keine Internetverbindung.';
  return msg;
}

/** Everything learned before signing in goes up with the first sync. */
function markAll() {
  for (const id of Object.keys(S.cards)) S.sync.dirty[id] = true;
  const m = (S.sync.dirtyMeta ??= {});
  if (S.profile) m[PROFILE_ROW] = true;
  if (S.reise) m['en-reise'] = true;
  if (S.sentences || S.mistakes) m['en-werkstatt'] = true;
  if (S.gram) m['en-gram'] = true;
  if (S.decks) m['en-decks'] = true;
  if (S.newsSeen) m['en-neu'] = true;
  if (S.lessonSeen) m['en-lektion-status'] = true;
  for (const id of Object.keys(S.talks ?? {})) m[TALK + id] = true;
}

export function later(ms = 3000) {
  if (isTest || !user) return;
  clearTimeout(timer);
  timer = setTimeout(() => syncNow().catch(() => {}), ms);
}

/** first = first sync after signing in: pull before pushing, so an existing account wins over a fresh device. */
export async function syncNow(first = false) {
  if (isTest || !user) return;
  if (running) {
    again = true;
    return running;
  }
  running = (async () => {
    setStatus({ state: 'syncing', error: null });
    try {
      const c = await sb();
      let changed = false;
      if (first === true) {
        S.sync.lastPulled = null;
        changed = await pull(c);
        markAll();
      }
      await push(c);
      changed = (await pull(c)) || changed;
      setStatus({ state: 'idle', lastSync: Date.now() });
      if (changed) remoteChanged();
    } catch (e) {
      console.error(e);
      setStatus({ state: navigator.onLine ? 'error' : 'offline', error: navigator.onLine ? 'Abgleich fehlgeschlagen' : 'Offline' });
    }
  })();
  try {
    await running;
  } finally {
    running = null;
    if (again) {
      again = false;
      later(500);
    }
  }
}

async function pull(c) {
  const since = S.sync.lastPulled ? new Date(new Date(S.sync.lastPulled).getTime() - OVERLAP_MS).toISOString() : null;
  let changed = false;
  let maxSeen = S.sync.lastPulled;
  for (let from = 0; ; from += PAGE) {
    let q = c.from('items').select('kind,id,data,deleted,updated_at,server_updated_at').eq('kind', 'meta').like('id', 'en-%').order('server_updated_at').range(from, from + PAGE - 1);
    if (since) q = q.gte('server_updated_at', since);
    const { data, error } = await q;
    if (error) throw error;
    for (const row of data) {
      if (row.id.startsWith('en-ton|')) await storeClips(row.data?.clips);
      else if (apply(row)) changed = true;
      if (!maxSeen || row.server_updated_at > maxSeen) maxSeen = row.server_updated_at;
    }
    if (data.length < PAGE) break;
  }
  S.sync.lastPulled = maxSeen;
  save();
  return changed;
}

function apply(row) {
  const d = row.data;
  if (!d) return false;
  if (row.id.startsWith(CARD)) {
    const id = row.id.slice(CARD.length);
    if ((S.cards[id]?.updatedAt ?? 0) >= Number(d.updatedAt ?? 0)) return false;
    // keep the object, an exercise may hold it
    S.cards[id] = Object.assign(S.cards[id] ?? {}, d);
    delete S.sync.dirty[id];
    return true;
  }
  if (row.id === PROFILE_ROW) {
    let changed = false;
    if (d.profile && (d.profile.updatedAt ?? 0) > (S.profile?.updatedAt ?? 0)) (S.profile = d.profile), (changed = true);
    if (d.course && (d.course.updatedAt ?? 0) > (S.course?.updatedAt ?? 0)) (S.course = d.course), (changed = true);
    return changed;
  }
  if (row.id.startsWith(TALK)) return mergeTalk(row.id.slice(TALK.length), d);
  if (row.id.startsWith(LESSON)) return mergeLesson(d);
  if (row.id === 'en-lektion-status') return mergeSeen(d);
  if (row.id === 'en-reise') return mergeReise(d);
  if (row.id === 'en-gram') return mergeGram(d);
  if (row.id === 'en-decks') return mergeDecks(d);
  if (row.id === 'en-neu') return mergeNews(d);
  if (row.id === 'en-werkstatt') return mergeWerkstatt(d);
  if (row.id === BLOCKS_ROW) return mergeBlocks(d);
  return false;
}

async function push(c) {
  const rows = [];
  const ids = Object.keys(S.sync.dirty);
  const sent = {};
  for (const id of ids) {
    const card = S.cards[id];
    if (card) rows.push({ id: CARD + id, data: card, updated_at: (sent[id] = card.updatedAt) });
  }
  const metaIds = Object.keys(S.sync.dirtyMeta ?? {});
  for (const id of metaIds) {
    const data = metaData(id);
    if (data) rows.push({ id, data, updated_at: Date.now() });
  }
  if (!rows.length) return;
  for (let i = 0; i < rows.length; i += 400) {
    const part = rows.slice(i, i + 400).map((r) => ({ ...r, kind: 'meta', deleted: false, user_id: user.id }));
    const { error } = await c.from('items').upsert(part, { onConflict: 'user_id,kind,id' });
    if (error) throw error;
  }
  for (const id of ids) if (S.cards[id]?.updatedAt === sent[id]) delete S.sync.dirty[id];
  for (const id of metaIds) delete S.sync.dirtyMeta[id];
  if (metaIds.includes(BLOCKS_ROW)) S.sync.blocksSent = JSON.stringify(recentBlocks());
  save();
}

/** Mark a card for upload and sync soon. */
export function markChanged(cardId) {
  S.sync.dirty[cardId] = true;
  save();
  later(2000);
}

const metaData = (id) => (id.startsWith(TALK) ? S.talks?.[id.slice(TALK.length)] ?? null : ({
  'en-lektion-status': () => S.lessonSeen ?? {},
  [BLOCKS_ROW]: recentBlocks,
  [PROFILE_ROW]: () => (S.profile ? { profile: S.profile, course: S.course } : null),
  'en-werkstatt': () => ({ sentences: S.sentences ?? [], mistakes: S.mistakes ?? [] }),
  'en-reise': () => S.reise ?? null,
  'en-gram': () => S.gram ?? null,
  'en-decks': () => S.decks ?? null,
  'en-neu': () => S.newsSeen ?? null,
})[id]?.() ?? null);

export function markMeta(id) {
  (S.sync.dirtyMeta ??= {})[id] = true;
  save();
  later(1000);
}

/** Done stations from other devices: done if done anywhere, minutes/reviews the larger value, other fields (e.g. today's grammar pattern) only if missing here. */
function mergeBlocks(r) {
  let changed = false;
  for (const [day, blocks] of Object.entries(r ?? {})) {
    for (const [name, x] of Object.entries(blocks ?? {})) {
      const mine = ((S.blocks[day] ??= {})[name] ??= { done: false, minutes: 0, reviews: 0 });
      for (const [k, v] of Object.entries(x ?? {})) {
        const nv = k === 'done' ? mine.done || !!v : k === 'minutes' || k === 'reviews' || k === 'right' ? Math.max(mine[k] ?? 0, v ?? 0) : mine[k] ?? v;
        if (nv !== mine[k]) {
          mine[k] = nv;
          changed = true;
        }
      }
    }
  }
  return changed;
}

/** Union of sentences and mistakes from other devices (key: day + text / day + kind + wrong + right). */
function mergeWerkstatt(r) {
  let changed = false;
  const add = (list, items, key) => {
    const have = new Set(list.map(key));
    for (const x of items ?? []) {
      const k = key(x);
      const mine = list.find((y) => key(y) === k);
      if (!have.has(k)) {
        list.push(x);
        have.add(k);
        changed = true;
      } else if (mine && x.session && !mine.session) {
        mine.session = x.session;
        changed = true;
      }
    }
  };
  add((S.sentences ??= []), r.sentences, (s) => `${s.day}|${s.text}`);
  add((S.mistakes ??= []), r.mistakes, (m) => `${m.day}|${m.kind}|${m.wrong}|${m.right}`);
  return changed;
}
