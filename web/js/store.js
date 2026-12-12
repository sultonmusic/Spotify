// Library (songs.json) + the listener's personal data (plays, favourites, history).
// Personal data lives in localStorage and, inside Telegram, is synced across the
// user's devices with Telegram CloudStorage.
import { CONFIG } from "./config.js";
import { indexSong } from "./search.js";
import { cloud, cloudAvailable } from "./tg.js";

// ------------------------------------------------------------------ events
const listeners = new Map();
export function on(evt, fn) {
  if (!listeners.has(evt)) listeners.set(evt, new Set());
  listeners.get(evt).add(fn);
  return () => listeners.get(evt).delete(fn);
}
export function emit(evt, data) {
  for (const fn of listeners.get(evt) || []) {
    try { fn(data); } catch (e) { console.error(e); }
  }
}

// ------------------------------------------------------------------ library
export const lib = { songs: [], byId: new Map(), byArtist: new Map(), artists: {}, site: {}, ads: [], updatedAt: null, loaded: false };

/** Ads (library/ads.json, managed with /add in the bot); a missing file just means no ads. */
async function loadAds() {
  try {
    const res = await fetch(`library/ads.json?t=${Date.now()}`, { cache: "no-store" });
    lib.ads = res.ok ? ((await res.json()).ads || []) : [];
  } catch { /* keep the previous list */ }
}

export async function loadLibrary() {
  const adsLoaded = loadAds();
  const res = await fetch(`${CONFIG.library}?t=${Date.now()}`, { cache: "no-store" });
  if (!res.ok) throw new Error(`songs.json: HTTP ${res.status}`);
  const data = await res.json();
  await adsLoaded;
  if (lib.loaded && data.updatedAt === lib.updatedAt) return [];
  const known = new Set(lib.byId.keys());
  lib.songs = (data.songs || []).filter((s) => s && s.id && s.src);
  lib.artists = data.artists || {};
  lib.site = data.site || {};
  lib.updatedAt = data.updatedAt;
  lib.byId = new Map();
  lib.byArtist = new Map();
  for (const s of lib.songs) {
    if (!s.artists || !s.artists.length) s.artists = [s.artist];
    indexSong(s);
    s._plays = user.plays[s.id] || 0;
    lib.byId.set(s.id, s);
    for (const a of s.artists) {
      if (!lib.byArtist.has(a)) lib.byArtist.set(a, []);
      lib.byArtist.get(a).push(s);
    }
  }
  const added = lib.loaded ? lib.songs.filter((s) => !known.has(s.id)) : [];
  lib.loaded = true;
  emit("library", { added });
  return added;
}

export const song = (id) => lib.byId.get(id);
export const songsOf = (artist) => lib.byArtist.get(artist) || [];
export const artistNames = () => [...lib.byArtist.keys()];

export function coverUrl(s) {
  if (!s?.cover) return null;
  return s.coverV ? `${s.cover}?v=${s.coverV}` : s.cover;
}

export function artistImage(name) {
  const a = lib.artists[name];
  if (a?.image) return a.image;
  const withCover = songsOf(name).find((s) => s.cover);
  return withCover ? coverUrl(withCover) : null;
}

export function artistColor(name) {
  return lib.artists[name]?.color || songsOf(name).find((s) => s.color)?.color || "#535353";
}

// ------------------------------------------------------------------ user data
const LS_KEY = "ms.user.v1";

function blankUser() {
  return { plays: {}, last: {}, skips: {}, favs: {}, favDel: {}, favOrder: [], favTs: 0, playlists: [], playlistDel: {}, history: [], listen: 0, since: Date.now() };
}

function loadUser() {
  try {
    const raw = localStorage.getItem(LS_KEY);
    if (raw) { const u = { ...blankUser(), ...JSON.parse(raw) }; u.favDel = u.favDel || {}; u.playlists = Array.isArray(u.playlists) ? u.playlists : []; u.playlistDel = u.playlistDel || {}; return u; }
  } catch { /* storage unavailable */ }
  return blankUser();
}

export const user = loadUser();

let saveTimer = null;
function saveUser() {
  clearTimeout(saveTimer);
  saveTimer = setTimeout(() => {
    try { localStorage.setItem(LS_KEY, JSON.stringify(user)); } catch { /* full or blocked */ }
    pushSoon();
    remoteSync();
  }, 600);
}

// ------------------------------------------------------------------ account sync (Firebase, see auth.js)
let remoteSync = () => {};
export function setRemoteSync(fn) { remoteSync = fn; }

/** Personal data as a plain object for the account document. */
export function exportUser() {
  return {
    plays: user.plays, last: user.last, skips: user.skips, favs: user.favs, favDel: user.favDel || {}, favOrder: user.favOrder || [],
    favTs: user.favTs || 0, playlists: user.playlists || [], playlistDel: user.playlistDel || {}, history: user.history.slice(0, 120), listen: Math.round(user.listen || 0), since: user.since,
  };
}

/** Favourites from another copy (account document or Telegram cloud) merged song by song: each song keeps
 *  its latest action (liked at / removed at), so no device can wipe the list by writing an older or empty copy. */
function mergeFavs(rFavs = {}, rDel = {}, rOrder = [], rTs = 0) {
  user.favDel = user.favDel || {};
  for (const [id, t] of Object.entries(rDel || {})) if (+t > (user.favDel[id] || 0)) user.favDel[id] = +t;
  for (const [id, t] of Object.entries(rFavs || {})) {
    const at = typeof t === "number" ? t : 1;
    if (at > (user.favs[id] || 0)) user.favs[id] = at;
  }
  for (const id of Object.keys(user.favs)) if ((user.favDel[id] || 0) >= user.favs[id]) delete user.favs[id];
  for (const id of Object.keys(user.favDel)) if (user.favs[id]) delete user.favDel[id];
  const old = Date.now() - 365 * 86400_000;
  for (const [id, t] of Object.entries(user.favDel)) if (t < old) delete user.favDel[id];
  // the order: the copy that was rearranged last leads, songs only the other one has follow
  const [first, second] = (rTs || 0) > (user.favTs || 0) ? [rOrder || [], user.favOrder || []] : [user.favOrder || [], rOrder || []];
  const seen = new Set();
  user.favOrder = [...first, ...second].filter((id) => user.favs[id] && !seen.has(id) && seen.add(id));
  user.favTs = Math.max(user.favTs || 0, rTs || 0);
}

/** Merges the account document into this device (nothing on either side is lost). */
export function importUser(r) {
  if (!r) return;
  for (const [id, n] of Object.entries(r.plays || {})) user.plays[id] = Math.max(user.plays[id] || 0, n);
  for (const [id, n] of Object.entries(r.last || {})) user.last[id] = Math.max(user.last[id] || 0, n);
  for (const [id, n] of Object.entries(r.skips || {})) user.skips[id] = Math.max(user.skips[id] || 0, n);
  mergeFavs(r.favs, r.favDel, r.favOrder, r.favTs);
  mergePlaylists(r.playlists, r.playlistDel);
  const seen = new Set(user.history.map((h) => `${h.id}:${Math.floor(h.t / 1000)}`));
  for (const h of r.history || []) {
    const k = `${h.id}:${Math.floor(h.t / 1000)}`;
    if (!seen.has(k)) { seen.add(k); user.history.push(h); }
  }
  user.history.sort((a, b) => b.t - a.t);
  user.history.length = Math.min(user.history.length, 400);
  user.listen = Math.max(user.listen || 0, r.listen || 0);
  if (r.since) user.since = Math.min(user.since, r.since);
  for (const s of lib.songs) s._plays = user.plays[s.id] || 0;
  try { localStorage.setItem(LS_KEY, JSON.stringify(user)); } catch { /* ignore */ }
  emit("user", {});
  emit("favs", { sync: true });
  emit("playlists", { sync: true });
}

/** Personal playlists. */
function mergePlaylists(incoming = [], deleted = {}) {
  user.playlists = Array.isArray(user.playlists) ? user.playlists : [];
  user.playlistDel = user.playlistDel || {};
  for (const [id, at] of Object.entries(deleted || {})) user.playlistDel[id] = Math.max(user.playlistDel[id] || 0, Number(at) || 0);
  const byId = new Map(user.playlists.map((p) => [p.id, p]));
  for (const p of incoming || []) {
    if (!p?.id || (user.playlistDel[p.id] || 0) >= (p.updatedAt || p.createdAt || 0)) continue;
    const old = byId.get(p.id);
    if (!old || (p.updatedAt || 0) > (old.updatedAt || 0)) byId.set(p.id, p);
  }
  user.playlists = [...byId.values()].filter((p) => (user.playlistDel[p.id] || 0) < (p.updatedAt || p.createdAt || 0));
}
const makePlaylistId = () => globalThis.crypto?.randomUUID?.() || ('pl-' + Date.now().toString(36) + '-' + Math.random().toString(36).slice(2, 9));
export const playlists = () => user.playlists.slice().sort((a, b) => (b.updatedAt || 0) - (a.updatedAt || 0));
export const getPlaylist = (id) => user.playlists.find((p) => p.id === id) || null;
export const playlistSongs = (id) => (getPlaylist(id)?.songs || []).map((sid) => lib.byId.get(sid)).filter(Boolean);
function savePlaylists() { saveUser(); emit("playlists", {}); }
export function createPlaylist(name) {
  name = String(name || "").trim().slice(0, 60);
  if (!name) return null;
  const now = Date.now(), p = { id: makePlaylistId(), name, songs: [], createdAt: now, updatedAt: now };
  user.playlists.unshift(p); delete user.playlistDel[p.id]; savePlaylists(); return p;
}
export function renamePlaylist(id, name) {
  const p = getPlaylist(id); name = String(name || "").trim().slice(0, 60);
  if (!p || !name) return false;
  p.name = name; p.updatedAt = Date.now(); savePlaylists(); return true;
}
export function deletePlaylist(id) {
  if (!getPlaylist(id)) return false;
  user.playlists = user.playlists.filter((p) => p.id !== id);
  user.playlistDel[id] = Date.now(); savePlaylists(); return true;
}
export function addSongToPlaylist(id, songId) {
  const p = getPlaylist(id);
  if (!p || !lib.byId.has(songId) || p.songs.includes(songId)) return false;
  p.songs.push(songId); p.updatedAt = Date.now(); savePlaylists(); return true;
}
export function removeSongFromPlaylist(id, songId) {
  const p = getPlaylist(id);
  if (!p || !p.songs.includes(songId)) return false;
  p.songs = p.songs.filter((x) => x !== songId); p.updatedAt = Date.now(); savePlaylists(); return true;
}
export const isFav = (id) => !!user.favs[id];
export const plays = (id) => user.plays[id] || 0;

export function toggleFav(id) {
  const fav = !user.favs[id];
  user.favDel = user.favDel || {};
  if (fav) { user.favs[id] = Date.now(); delete user.favDel[id]; }
  else {
    delete user.favs[id];
    user.favDel[id] = Date.now();
    user.favOrder = (user.favOrder || []).filter((x) => x !== id);
  }
  user.favTs = Date.now();
  saveUser();
  emit("favs", { id, fav });
  return fav;
}

/** Liked songs in the listener's own order; songs liked after the last rearrangement come first (newest on top). */
export function favSongs() {
  const pos = new Map((user.favOrder || []).map((id, i) => [id, i]));
  return Object.entries(user.favs)
    .sort((a, b) => {
      const pa = pos.get(a[0]), pb = pos.get(b[0]);
      if (pa == null && pb == null) return b[1] - a[1];
      if (pa == null) return -1;
      if (pb == null) return 1;
      return pa - pb;
    })
    .map(([id]) => lib.byId.get(id))
    .filter(Boolean);
}

/** Saves a new order of the liked songs (kept on this device and synced through Telegram). */
export function setFavOrder(ids) {
  user.favOrder = ids.filter((id) => user.favs[id]);
  user.favTs = Date.now();
  saveUser();
  emit("favs", { order: true });
}

export function recordPlay(id) {
  user.plays[id] = (user.plays[id] || 0) + 1;
  user.last[id] = Date.now();
  user.history.unshift({ id, t: Date.now() });
  if (user.history.length > 400) user.history.length = 400;
  const s = lib.byId.get(id);
  if (s) s._plays = user.plays[id];
  saveUser();
  emit("plays", { id, count: user.plays[id] });
}

export function recordSkip(id) {
  user.skips[id] = (user.skips[id] || 0) + 1;
  saveUser();
}

export function addListenTime(seconds) {
  if (seconds > 0 && seconds < 36000) { user.listen += seconds; saveUser(); }
}

/** Unique songs from listening history, most recent first. */
export function recentlyPlayed(limit = 20) {
  const seen = new Set();
  const out = [];
  for (const h of user.history) {
    if (seen.has(h.id)) continue;
    seen.add(h.id);
    const s = lib.byId.get(h.id);
    if (s) out.push(s);
    if (out.length >= limit) break;
  }
  return out;
}

export function totalPlays() {
  return Object.values(user.plays).reduce((a, b) => a + b, 0);
}

// ------------------------------------------------------------------ cloud sync (Telegram)
const CHUNK = 3900;
const b36 = (n) => Math.max(0, Math.floor(n)).toString(36);
const unb36 = (s) => parseInt(s, 36) || 0;
let lastPushed = {};
let pushTimer = null;
let pulled = false;

function chunk(prefix, entries, out) {
  let i = 0, cur = "";
  for (const e of entries) {
    if (cur && cur.length + e.length + 1 > CHUNK) { out[prefix + i++] = cur; cur = ""; }
    cur = cur ? `${cur},${e}` : e;
  }
  if (cur) out[prefix + i] = cur;
}

function snapshot() {
  const out = { m: JSON.stringify({ ft: user.favTs, ls: Math.round(user.listen), since: user.since }) };
  chunk("p", Object.entries(user.plays).map(([id, n]) => `${id}:${b36(n)}:${b36((user.last[id] || 0) / 1000)}`), out);
  chunk("s", Object.entries(user.skips).map(([id, n]) => `${id}:${b36(n)}`), out);
  chunk("f", Object.entries(user.favs).map(([id, t]) => `${id}:${b36(t / 1000)}`), out);
  chunk("o", (user.favOrder || []).filter((id) => user.favs[id]), out);
  chunk("d", Object.entries(user.favDel || {}).map(([id, t]) => `${id}:${b36(t / 1000)}`), out);
  chunk("l", (user.playlists || []).map((p) => encodeURIComponent(JSON.stringify(p))), out);
  chunk("x", Object.entries(user.playlistDel || {}).map(([id, t]) => `${id}:${b36(t / 1000)}`), out);
  chunk("h", user.history.slice(0, 120).map((h) => `${h.id}:${b36(h.t / 1000)}`), out);
  return out;
}

function entries(data, prefix) {
  return Object.keys(data)
    .filter((k) => new RegExp(`^${prefix}\\d+$`).test(k))
    .flatMap((k) => (data[k] || "").split(",").filter(Boolean).map((e) => e.split(":")));
}

async function pull() {
  if (!cloudAvailable()) return;
  try {
    const keys = (await cloud.keys()).filter((k) => /^(m|[psfhodlx]\d+)$/.test(k));
    const data = await cloud.getMany(keys);
    const meta = data.m ? JSON.parse(data.m) : {};
    for (const [id, n, t] of entries(data, "p")) {
      user.plays[id] = Math.max(user.plays[id] || 0, unb36(n));
      user.last[id] = Math.max(user.last[id] || 0, unb36(t) * 1000);
    }
    for (const [id, n] of entries(data, "s")) user.skips[id] = Math.max(user.skips[id] || 0, unb36(n));
    mergeFavs(Object.fromEntries(entries(data, "f").map(([id, t]) => [id, unb36(t) * 1000])),
      Object.fromEntries(entries(data, "d").map(([id, t]) => [id, unb36(t) * 1000])),
      entries(data, "o").map(([id]) => id), meta.ft || 0);
    const cloudLists = entries(data, "l").map(([v]) => { try { return JSON.parse(decodeURIComponent(v)); } catch { return null; } }).filter(Boolean);
    mergePlaylists(cloudLists, Object.fromEntries(entries(data, "x").map(([id, t]) => [id, unb36(t) * 1000])));
    const seen = new Set(user.history.map((h) => `${h.id}:${Math.floor(h.t / 1000)}`));
    for (const [id, t] of entries(data, "h")) {
      const k = `${id}:${unb36(t)}`;
      if (!seen.has(k)) { seen.add(k); user.history.push({ id, t: unb36(t) * 1000 }); }
    }
    user.history.sort((a, b) => b.t - a.t);
    user.history.length = Math.min(user.history.length, 400);
    user.listen = Math.max(user.listen || 0, meta.ls || 0);
    if (meta.since) user.since = Math.min(user.since, meta.since);
    lastPushed = data;
    pulled = true;
    for (const s of lib.songs) s._plays = user.plays[s.id] || 0;
    try { localStorage.setItem(LS_KEY, JSON.stringify(user)); } catch { /* ignore */ }
    emit("user", {});
    emit("favs", { sync: true });
    emit("playlists", { sync: true });
    pushSoon();
  } catch (e) {
    // never write over the cloud copy without having read it: try again later
    console.warn("cloud pull failed", e);
    setTimeout(pull, 30_000);
  }
}

async function push() {
  if (!cloudAvailable() || !pulled) return;
  const next = snapshot();
  try {
    for (const [k, v] of Object.entries(next)) {
      if (lastPushed[k] !== v) await cloud.set(k, v);
    }
    const stale = Object.keys(lastPushed).filter((k) => !(k in next));
    if (stale.length) await cloud.remove(stale);
    lastPushed = next;
  } catch (e) {
    console.warn("cloud push failed", e);
  }
}

function pushSoon() {
  clearTimeout(pushTimer);
  pushTimer = setTimeout(push, 3000);
}

export function initSync() {
  pull();
  document.addEventListener("visibilitychange", () => {
    if (document.visibilityState === "hidden") {
      try { localStorage.setItem(LS_KEY, JSON.stringify(user)); } catch { /* ignore */ }
      push();
    }
  });
}
