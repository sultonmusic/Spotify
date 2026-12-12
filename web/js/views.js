// Page views. Each returns a DOM node for #view.
import { CONFIG } from "./config.js";
import {
  lib, song as getSong, songsOf, artistNames, favSongs, setFavOrder, recentlyPlayed, plays, user, totalPlays, artistColor, loadLibrary, playlists, getPlaylist, playlistSongs, createPlaylist, renamePlaylist, deletePlaylist,
} from "./store.js";
import * as reco from "./reco.js";
import { player, playList, playRadio, playSong, isPlaying, setShuffle, toggle } from "./player.js";
import {
  h, icon, art, artistArt, collage, likedArt, songRow, card, section, lazyList, heartButton, go, link, toast,
  fmtTime, fmtLong, timeAgo, num, shareSong, downloadSong, songMenu, placeholder, back as goBack, verifiedBadge,
  openSheet, sheetItem, openArtistInfo, openPlayer, isCurrent,
} from "./ui.js";
import { searchSongs, searchArtists, matchCategories, norm } from "./search.js";
import { identifyNearbySong } from "./audio-search.js";
import { uploadStationMedia, getStationJob, searchStationMusic, searchMusicCatalog, requestDjTrack, requestDjQuery, getDjRequest } from "./music-api.js";
import { siteOwnerToken, createSiteOwnerConnection, waitForSiteOwnerConnection, queueRecognizedTrack } from "./site-owner-auth.js";
import * as dj from "./dj.js";
import { reelUrl, runReel, reelCard } from "./reel.js";
import { appBanner, appOffer, getApp } from "./install.js";
import { MOODS, genre, mood, lang, t, describe, LANG, LANGS_UI, setLang } from "./i18n.js";
import { canDownload, inTelegram, tg, isAdmin, haptic } from "./tg.js";
import { rgba, getLyrics } from "./nowplaying.js";
import { openAccount } from "./account.js";
import { accountName } from "./account-state.js";

// ------------------------------------------------------------------ shared bits
/** Asks the router to redraw the current page (keeps the scroll position). */
export function rerender() { window.dispatchEvent(new Event("app:rerender")); }

let mixCache = null;
export function mixes() {
  if (!mixCache || Date.now() - mixCache.at > 30 * 60_000 || mixCache.v !== lib.updatedAt) {
    mixCache = { at: Date.now(), v: lib.updatedAt, list: reco.dailyMixes(6) };
  }
  return mixCache.list;
}
export function invalidateMixes() { mixCache = null; }

const mixTitle = (m, i) => t("home.dailyMix", { n: i + 1 });
function mixSub(songs) {
  const names = [];
  for (const s of songs) for (const a of s.artists) if (!names.includes(a)) names.push(a);
  return names.slice(0, 3).join(", ") + (names.length > 3 ? ` ${t("common.and")}` : "");
}

function greeting() {
  const hr = new Date().getHours();
  if (hr >= 5 && hr < 11) return t("greet.morning");
  if (hr >= 11 && hr < 17) return t("greet.day");
  if (hr >= 17 && hr < 22) return t("greet.evening");
  return t("greet.night");
}

// ------------------------------------------------------------------ home title: greeting, then rotating lines
const ROTATE_MS = 7000;
const L3 = (uz, en, ru) => ({ uz, en, ru }[LANG] ?? en);
/** Short lines about the station shown in turn under the logo (the time-of-day greeting comes first). */
function homeLines() {
  const songs = lib.songs.filter((s) => s.src && !s.previewOnly);
  const n = songs.length;
  const songsTxt = t("common.songs", { n });
  const artists = artistNames().length;
  const hours = Math.round(songs.reduce((a, s) => a + (s.duration || 0), 0) / 3600);
  const newest = reco.newest(1)[0];
  const favs = Object.keys(user.favs || {}).length;
  const played = totalPlays();
  const today = songs.filter((s) => (s.addedAt || "").slice(0, 10) === new Date().toISOString().slice(0, 10)).length;
  const counts = new Map();
  for (const s of songs) for (const a of s.artists || [s.artist]) counts.set(a, (counts.get(a) || 0) + 1);
  const topArtist = [...counts].sort((a, b) => b[1] - a[1])[0]?.[0];
  const name = (accountName() || "").split(" ")[0];
  const second = L3(`Stansiyada ${songsTxt}`, `${songsTxt} on the station`, `На станции ${songsTxt}`);
  const rest = [
    artists > 1 && L3(`${num(artists)} ta ijrochi 🎤`, `${num(artists)} artists 🎤`, `Исполнителей: ${num(artists)} 🎤`),
    hours > 1 && L3(`${hours} soatlik musiqa ⏱`, `${hours} hours of music ⏱`, `Музыки на ${hours} ч ⏱`),
    L3("Bugun nima tinglaymiz? 🎧", "What's playing today? 🎧", "Что слушаем сегодня? 🎧"),
    newest && L3(`Yangi: ${newest.title}`, `New: ${newest.title}`, `Новинка: ${newest.title}`),
    L3("Kayfiyatga mos musiqa ✨", "Music for your mood ✨", "Музыка под настроение ✨"),
    L3("DJ sizga tanlab beradi 🎛", "Let the DJ pick 🎛", "Пусть выберет DJ 🎛"),
    L3("Qo'shiqni ovozidan toping 🎙", "Find a song by ear 🎙", "Найдите песню по звуку 🎙"),
    favs > 0 && L3(`Sevimlilar: ${num(favs)} ta ❤️`, `${num(favs)} liked songs ❤️`, `Любимых: ${num(favs)} ❤️`),
    played > 0 && L3(`Siz ${num(played)} marta tingladingiz`, `You've played ${num(played)} times`, `Вы слушали ${num(played)} раз`),
    topArtist && L3(`Eng ko'p: ${topArtist}`, `Most songs: ${topArtist}`, `Больше всех: ${topArtist}`),
    today > 0 && L3(`Bugun +${today} ta yangi qo'shiq`, `+${today} new songs today`, `Сегодня +${today} новых песен`),
    L3("Ovozni balandroq qiling 🔊", "Turn it up 🔊", "Сделайте погромче 🔊"),
    L3("Musiqa — qalb ozig'i 🎶", "Music feeds the soul 🎶", "Музыка — пища для души 🎶"),
    name && L3(`Salom, ${name} 👋`, `Hi, ${name} 👋`, `Привет, ${name} 👋`),
    L3("Yaxshi kayfiyat tilaymiz 😊", "Have a great day 😊", "Хорошего настроения 😊"),
  ].filter(Boolean);
  for (let i = rest.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [rest[i], rest[j]] = [rest[j], rest[i]]; }
  return [greeting(), ...(n ? [second] : []), ...rest];
}

let homeLine = { list: null, i: 0 };
/** The home page title: the greeting first, then a new line every few seconds (in random order). */
function rotatingTitle() {
  if (!homeLine.list || homeLine.lang !== LANG) homeLine = { list: homeLines(), i: 0, lang: LANG };
  const el = h("h1", { class: "rot-title" }, homeLine.list[homeLine.i]);
  const fit = () => el.classList.toggle("long", el.textContent.length > 20);
  fit();
  const timer = setInterval(() => {
    if (!el.isConnected) { clearInterval(timer); return; }
    if (document.hidden) return;
    homeLine.i += 1;
    if (homeLine.i >= homeLine.list.length) homeLine = { list: homeLines(), i: 0, lang: LANG };
    el.classList.add("out");
    setTimeout(() => { el.textContent = homeLine.list[homeLine.i]; fit(); el.classList.remove("out"); }, 300);
  }, ROTATE_MS);
  return el;
}

/** Settings: site language (Russian / English / Uzbek). */
export function openSettings() {
  openSheet((sheet, dismiss) => {
    sheet.append(h("div", { class: "sheet-head" }, h("div", null, h("b", null, t("settings.title")), h("span", null, t("settings.language")))));
    for (const [code, label] of Object.entries(LANGS_UI)) {
      sheet.append(sheetItem(code === LANG ? "check" : "globe", label, () => { dismiss(); if (code !== LANG) setTimeout(() => setLang(code), 250); },
        code === LANG ? "accent" : ""));
    }
    sheet.append(sheetItem("user", accountName() || accountText(), () => { dismiss(); setTimeout(openAccount, 250); }, accountName() ? "accent" : ""));
    const app = appOffer();
    if (app) sheet.append(sheetItem("download", t(app === "apk" ? "settings.getApp" : "settings.installApp"), () => { dismiss(); getApp(); }));
    sheet.append(h("p", { class: "muted", style: { padding: "8px 20px 4px", fontSize: "12px", margin: 0 } }, `🔒 ${t("settings.about")}`));
    const built = CONFIG.build && !CONFIG.build.startsWith("__");
    sheet.append(h("p", { class: "muted", style: { padding: "0 20px 8px", fontSize: "12px", margin: 0 } },
      `ℹ️ ${t("settings.version")}: ${built ? `${CONFIG.build} · ${new Date(CONFIG.builtAt).toLocaleString([], {
        year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit" })}` : "dev"}`));
  });
}

const accountText = () => ({ ru: "Войти / Регистрация", en: "Sign in / Register", uz: "Kirish / Ro'yxatdan o'tish" }[LANG] || "Sign in");

function avatar() {
  // The platform's logo, not the visitor's own name or photo.
  return h("button", { class: "avatar logo", "aria-label": t("settings.title"), onclick: openSettings },
    h("img", { src: "icons/icon-192.png", alt: CONFIG.appName || "", draggable: "false" }));
}

function langButton() {
  return h("button", { class: "lang-btn", "aria-label": t("settings.language"), onclick: openSettings }, `🌐 ${LANG.toUpperCase()}`);
}

// ------------------------------------------------------------------ owner tools
/** Resolves true for the station owner using Telegram identity or a securely paired browser session. */
export function ownerMode() {
  if (inTelegram) return isAdmin(lib.site?.admins || []);
  return Promise.resolve(!!siteOwnerToken());
}

function addButton() {
  const b = h("button", { class: "icon-btn add-btn", hidden: true, "aria-label": t("add.title"), html: icon("plus", 22), onclick: () => { haptic("light"); go("add"); } });
  ownerMode().then((ok) => { b.hidden = !ok; });
  return b;
}

function topbar(title, { back = false } = {}) {
  return h("div", { class: "topbar" },
    back ? h("button", { class: "back-btn", "aria-label": t("common.back"), html: icon("back", 20), onclick: goBack }) : avatar(),
    back ? h("div", { class: "ttl" }, title) : title instanceof Node ? title : h("h1", null, title),
    back ? null : addButton(),
    back ? null : langButton());
}

function songCard(s, list, context) {
  return card({
    artEl: art(s), title: s.title, sub: s.artist, playing: player.current?.id === s.id,
    onClick: () => (isCurrent(s) ? openPlayer() : go(`song/${s.id}`)),
    onPlay: () => playSong(s, list, context),
  });
}

function artistCard(a, sub) {
  return card({
    artEl: artistArt(a), title: h("span", null, a, verifiedBadge(a, 14)), sub: sub ?? t("common.artist"), round: true,
    onClick: () => go(`artist/${encodeURIComponent(a)}`),
  });
}

const shelf = (items) => h("div", { class: "shelf" }, items);

function emptyLibrary() {
  return h("div", { class: "empty" },
    h("div", { class: "big-ico", html: icon("note", 64) }),
    h("h3", null, t("empty.lib.title")),
    h("p", null, t("empty.lib.desc")));
}

function collectionHero({ kicker, title, artEl, desc, meta, color = "#535353", round = false }) {
  return h("div", { class: `hero${round ? " round" : ""}` },
    h("div", { class: "hero-bg", style: { background: `linear-gradient(${rgba(color, 0.85)}, ${rgba(color, 0.25)} 70%, transparent)` } }),
    h("div", { class: "art" }, artEl),
    h("div", null,
      kicker ? h("div", { class: "kicker" }, kicker) : null,
      h("h1", null, title),
      desc ? h("div", { class: "desc" }, desc) : null,
      meta ? h("div", { class: "meta" }, meta) : null));
}

function collectionActions(songs, context, extra = []) {
  const playingThis = () => player.context.type === context.type && player.context.id === context.id;
  const fab = h("button", { class: "play-fab lg", "aria-label": t("common.play"), html: icon(playingThis() && isPlaying() ? "pause" : "play", 26) });
  fab.addEventListener("click", () => (playingThis() ? toggle() : playList(songs, 0, context)));
  fab.dataset.ctx = `${context.type}:${context.id}`;
  const shuffleBtn = h("button", { class: "icon-btn", "aria-label": t("common.shuffle"), html: icon("shuffle", 26),
    onclick: () => { setShuffle(true); playList(songs, Math.floor(Math.random() * songs.length), context); toast(t("toast.shuffle")); } });
  return h("div", { class: "actions" }, fab, shuffleBtn, ...extra, h("div", { class: "grow" }));
}

function trackList(songs, context, { numbered = false, playlistId = null } = {}) {
  const box = h("div", { class: "tracks" });
  lazyList(box, songs, (s, i) => songRow(s, { list: songs, context, index: numbered ? i : null, playlistId }));
  return box;
}

const durationOf = (songs) => songs.reduce((a, s) => a + (s.duration || 0), 0);
const metaLine = (songs, extra) => [extra, t("common.songs", { n: songs.length }), fmtLong(durationOf(songs))].filter(Boolean).join(" • ");

// ------------------------------------------------------------------ HOME
export function viewHome() {
  const v = h("div", { class: "view" });
  if (!lib.songs.length) {
    v.append(topbar(greeting()), emptyLibrary());
    return v;
  }
  const color = player.current?.color || reco.newest(1)[0]?.color || "#404040";
  v.append(h("div", { class: "home-bg", style: { background: `linear-gradient(${rgba(color, 0.6)}, transparent)` } }));
  v.append(topbar(rotatingTitle()), appBanner());

  const moodCounts = new Map();
  for (const s of lib.songs) for (const m of s.moods || []) moodCounts.set(m, (moodCounts.get(m) || 0) + 1);
  const moodsPresent = [...moodCounts.entries()].filter(([, n]) => n >= 2).sort((a, b) => b[1] - a[1]).map(([m]) => m);
  if (moodsPresent.length) {
    v.append(h("div", { class: "chips", style: { marginBottom: "16px", position: "relative" } },
      moodsPresent.map((m) => link(`mood/${m}`, { class: "chip" }, `${mood(m).emoji} ${mood(m).label}`))));
  }

  const quick = h("div", { class: "quick", style: { position: "relative" } });
  if (favSongs().length) quick.append(link("liked", { class: "quick-item" }, likedArt(), h("span", null, t("home.liked"))));
  const mx = mixes();
  if (mx[0] && lib.songs.length >= 8) quick.append(link(`mix/${mx[0].id}`, { class: "quick-item" }, collage(mx[0].songs), h("span", null, mixTitle(mx[0], 0))));
  for (const s of reco.quickPicks(7 - quick.childElementCount)) {
    const item = h("div", { class: `quick-item${player.current?.id === s.id ? " playing" : ""}`, role: "button", dataset: { qid: s.id } }, art(s), h("span", null, s.title));
    item.addEventListener("click", () => (isCurrent(s) ? openPlayer() : playSong(s, null, { type: "radio", id: s.id, title: t("ctx.radioOf", { t: s.title }) })));
    quick.append(item);
  }
  quick.append(djTile()); // the 8th tile
  v.append(quick);

  const forYou = reco.forYou(20);
  v.append(section(t("home.forYou"), shelf(forYou.map((s) => songCard(s, forYou, { type: "mix", id: "foryou", title: t("home.forYou") }))),
    { sub: t("home.forYouSub"), more: "#/mix/foryou" }));

  if (mx.length) {
    v.append(section(t("home.dailyMixes"), shelf(mx.map((m, i) => card({
      artEl: h("div", { style: { position: "relative", width: "100%", height: "100%" } }, collage(m.songs),
        h("div", { class: "mix-band", style: { background: m.genre ? genre(m.genre).color : "#22c55e" } }),
        h("div", { class: "mix-label" }, mixTitle(m, i))),
      title: m.genre ? genre(m.genre).label : t("home.mixed"), sub: mixSub(m.songs),
      onClick: () => go(`mix/${m.id}`), onPlay: () => playList(m.songs, 0, { type: "mix", id: m.id, title: mixTitle(m, i) }),
    })))));
  }

  const fresh = reco.newest(20);
  v.append(section(t("home.new"), shelf(fresh.map((s) => songCard(s, fresh, { type: "mix", id: "new", title: t("home.new") }))), { more: "#/mix/new" }));

  const recent = recentlyPlayed(20);
  if (recent.length) v.append(section(t("home.recent"), shelf(recent.map((s) => songCard(s, recent, { type: "mix", id: "recent", title: t("home.recent") }))), { more: "#/mix/recent" }));

  const rep = reco.onRepeat(20);
  if (rep.length >= 3) v.append(section(t("home.repeat"), shelf(rep.map((s) => songCard(s, rep, { type: "mix", id: "repeat", title: t("home.repeat") }))), { sub: t("home.repeatSub"), more: "#/mix/repeat" }));

  const artists = reco.artistsRanked(16);
  if (artists.length) v.append(section(t("home.artists"), shelf(artists.map((a) => artistCard(a, t("common.songs", { n: songsOf(a).length }))))));

  const disc = reco.discover(20);
  if (disc.length && user.history.length) v.append(section(t("home.discover"), shelf(disc.map((s) => songCard(s, disc, { type: "mix", id: "discover", title: t("home.discover") }))), { sub: t("home.discoverSub"), more: "#/mix/discover" }));

  const forgot = reco.forgotten(20);
  if (forgot.length >= 3) v.append(section(t("home.forgotten"), shelf(forgot.map((s) => songCard(s, forgot, { type: "mix", id: "forgotten", title: t("home.forgotten") }))), { more: "#/mix/forgotten" }));

  const top = reco.topSongs(20);
  if (top.length >= 3) v.append(section(t("home.top"), shelf(top.map((s) => songCard(s, top, { type: "mix", id: "top", title: t("home.top") }))), { more: "#/mix/top" }));

  v.append(section(t("home.genres"), genreTiles()));
  v.append(h("div", { class: "foot" }, t("footer", { n: t("common.songs", { n: lib.songs.length }) })));
  return v;
}

function genreTiles() {
  const counts = new Map();
  for (const s of lib.songs) counts.set(s.genre, (counts.get(s.genre) || 0) + 1);
  const list = [...counts.entries()].sort((a, b) => b[1] - a[1]);
  return h("div", { class: "tiles" }, list.map(([g]) => tile(genre(g), `genre/${encodeURIComponent(g)}`, lib.songs.find((s) => s.genre === g && s.cover))));
}

function tile(info, path, coverSong) {
  return link(path, { class: "tile", style: { background: info.color } },
    info.label,
    coverSong ? h("div", { class: "tile-art" }, art(coverSong)) : h("div", { class: "emoji" }, info.emoji));
}

// ------------------------------------------------------------------ SEARCH
let lastQuery = "";
export function viewSearch(param) {
  const v = h("div", { class: "view" });
  const input = h("input", { type: "search", placeholder: t("search.placeholder"), value: param ?? lastQuery, enterkeyhint: "search", autocomplete: "off", "aria-label": t("search.title") });
  const clear = h("button", { class: "icon-btn", style: { width: "28px", height: "28px", color: "#121212" }, html: icon("close", 20), "aria-label": t("search.clear") });
  const mic = h("button", { type: "button", class: "search-mic", html: icon("mic", 20), "aria-label": t("search.voice") });
  const voiceStatus = h("div", { class: "search-voice-status", role: "status", "aria-live": "polite" });
  const results = h("div");
  v.append(h("div", { class: "search-box" }, h("h1", null, t("search.title")),
    h("div", { class: "search-input" }, h("span", { html: icon("search", 22) }), input, clear, mic), voiceStatus), results);

  let voiceMatch = null;
  let voiceController = null;
  let connectionController = null;
  const stopIfLeaving = () => {
    if (!v.isConnected) {
      voiceController?.abort();
      connectionController?.abort();
      window.removeEventListener("hashchange", stopIfLeaving);
      window.removeEventListener("app:rerender", stopIfLeaving);
    }
  };
  window.addEventListener("hashchange", stopIfLeaving);
  window.addEventListener("app:rerender", stopIfLeaving);

  const connectOwnerAndQueue = async (track, button) => {
    if (connectionController) return;
    button.disabled = true;
    voiceStatus.textContent = t("search.voiceConnectStarting");
    const controller = new AbortController();
    connectionController = controller;
    let connectLink = null;
    try {
      const { code } = await createSiteOwnerConnection(controller.signal);
      if (!v.isConnected) return;
      connectLink = h("a", { class: "search-recognition-connect", href:
        `https://t.me/${CONFIG.botUsername}?start=connect_${code}`, target: "_blank", rel: "noopener" }, t("search.voiceConnectOpen"));
      button.replaceWith(connectLink);
      voiceStatus.textContent = t("search.voiceConnectWaiting");
      await waitForSiteOwnerConnection(code, controller.signal);
      if (!v.isConnected) return;
      voiceStatus.textContent = t("search.voiceAdding");
      const queued = await queueRecognizedTrack(track);
      if (queued.existingId) {
        await loadLibrary().catch(() => {});
        const song = lib.songs.find((item) => item.id === queued.existingId);
        voiceMatch = { ...track, title: song?.title || track.title, subtitle: song?.artist || track.subtitle,
          existingId: queued.existingId };
        render();
        voiceStatus.textContent = t("search.voiceAlready");
      } else if (queued.jobId) {
        voiceMatch = { ...track, autoAddJobId: queued.jobId };
        render();
        void monitorRecognition(queued.jobId);
      } else {
        throw new Error(t("search.voiceAddFailed"));
      }
    } catch (error) {
      if (error.name !== "AbortError") {
        voiceStatus.textContent = error.message || t("search.voiceConnectFailed");
        if (connectLink?.isConnected) connectLink.replaceWith(h("button", { class: "search-recognition-connect",
          onclick: (event) => connectOwnerAndQueue(track, event.currentTarget) }, t("search.voiceConnectButton")));
      }
      if (button.isConnected) button.disabled = false;
    } finally {
      if (connectionController === controller) connectionController = null;
    }
  };

  const identifiedCard = (track) => {
    const title = track.title || "";
    const artist = track.subtitle || "";
    const image = track.images?.coverarthq || track.images?.coverart;
    const artistNorm = norm(artist);
    const local = lib.songs.find((song) => norm(song.title) === norm(title) &&
      (song.artists || [song.artist]).some((name) => norm(name) === artistNorm));
    const artEl = image ? h("img", { class: "search-recognition-art", src: image, alt: "" })
      : h("div", { class: "search-recognition-art fallback", html: icon("disc", 26) });
    const info = h("div", { class: "search-recognition-info" }, h("b", null, title), h("span", null, artist));
    const cardEl = h("div", { class: "search-recognition" }, artEl, info);
    if (local) cardEl.append(h("button", { class: "search-recognition-play", "aria-label": t("common.play"),
      html: icon("play", 18), onclick: () => playSong(local, [local], { type: "search", id: title, title }) }));
    else if (track.autoAddJobId || track.botAdding) cardEl.append(h("span", { class: "search-recognition-missing" }, t("search.voiceAdding")));
    else if (track.queueError) cardEl.append(h("span", { class: "search-recognition-missing" }, track.queueError));
    else cardEl.append(h("div", { class: "search-add-ask" }, h("span", null, t("search.addAsk")),
      h("button", { class: "search-recognition-connect", onclick: (event) => addFromShazam(track, event.currentTarget) },
        t("search.addYes"))));
    return cardEl;
  };

  /** Shazam found a song the station doesn't have: the bot adds its original (full song), then it plays. */
  const addFromShazam = async (track, button) => {
    button.disabled = true;
    voiceStatus.textContent = t("search.voiceAdding");
    const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
    try {
      const queued = await requestDjQuery(`${track.subtitle || ""} ${track.title || ""}`.trim());
      voiceMatch = { ...track, botAdding: true };
      render();
      for (let attempt = 0; attempt < 150 && v.isConnected; attempt++) {
        await wait(4000);
        let job;
        try { job = await getDjRequest(queued.jobId); } catch { continue; }
        if (job.status === "COMPLETED" || job.status === "DUPLICATE") {
          for (let tries = 0; tries < 30 && v.isConnected; tries++) {
            await loadLibrary().catch(() => {});
            const added = job.songId && getSong(job.songId);
            if (added) {
              voiceMatch = { ...track, title: added.title, subtitle: added.artist, botAdding: false, existingId: added.id };
              render();
              voiceStatus.textContent = t("search.voiceAdded");
              playSong(added, [added], { type: "search", id: added.id, title: added.title });
              return;
            }
            await wait(5000);
          }
          voiceStatus.textContent = t("dj.addTimeout");
          return;
        }
        if (job.status === "FAILED") throw new Error(job.message || t("search.voiceAddFailed"));
      }
    } catch (error) {
      if (!v.isConnected) return;
      voiceMatch = { ...track, botAdding: false,
        queueError: error.helperOffline ? t("addchat.offline") : t("search.voiceAddFailed") };
      voiceStatus.textContent = "";
      render();
    }
  };

  const monitorRecognition = async (jobId) => {
    voiceStatus.textContent = t("search.voiceAdding");
    for (let attempt = 0; attempt < 100 && v.isConnected; attempt++) {
      try {
        const job = await getStationJob(jobId);
        if (job.status === "COMPLETED" || job.status === "DUPLICATE") {
          await loadLibrary().catch(() => {});
          const song = job.result && lib.songs.find((item) => item.id === job.result.id);
          if (song && voiceMatch) voiceMatch = { ...voiceMatch, title: song.title, subtitle: song.artist,
            autoAddJobId: null, existingId: song.id };
          if (v.isConnected) {
            render();
            voiceStatus.textContent = t(job.status === "DUPLICATE" ? "search.voiceAlready" : "search.voiceAdded");
          }
          return;
        }
        if (job.status === "FAILED") {
          voiceStatus.textContent = job.message || t("search.voiceAddFailed");
          return;
        }
      } catch { /* the next poll can recover from a brief network issue */ }
      await new Promise((resolve) => setTimeout(resolve, 3_000));
    }
  };

  const render = () => {
    const q = input.value.trim();
    lastQuery = q;
    clear.style.visibility = q ? "visible" : "hidden";
    results.innerHTML = "";
    if (voiceMatch) results.append(section(t("search.voiceMatch"), identifiedCard(voiceMatch)));
    if (!q) { results.append(browse()); return; }
    const albums = searchAlbums(q);
    let songs = searchSongs(lib.songs, q);
    if (albums.length) {
      const inAlbum = new Set(albums[0].songs);
      songs = [...albums[0].songs, ...songs.filter((s) => !inAlbum.has(s))];
    }
    const artists = searchArtists(artistNames(), q);
    const cats = matchCategories(q);
    if (!songs.length && !artists.length && !cats.length) {
      results.append(h("div", { class: "empty" }, h("h3", null,
        voiceMatch ? t("search.voiceNotInLibrary") : t("search.none", { q })), h("p", null, t("search.noneHint"))));
      return;
    }
    const ctx = { type: "search", id: q, title: t("search.ctx", { q }) };
    const topArtist = artists[0] && (songs.length === 0 || songs[0].artists.includes(artists[0]) || artists[0].toLowerCase().startsWith(q.toLowerCase()));
    if (albums.length) {
      const al = albums[0];
      const el = h("div", { class: "top-result", role: "button", onclick: () => go(`album/${encodeURIComponent(al.name)}`) },
        h("div", { class: "art" }, art(al.songs.find((s) => s.cover) || al.songs[0])),
        h("div", null, h("h3", null, al.name), h("div", { class: "muted" },
          `${t("common.album")} • ${albumArtist(al.songs)} • ${t("common.songs", { n: al.songs.length })}`)),
        h("button", { class: "play-fab", "aria-label": t("common.play"), html: icon("play", 22),
          onclick: (e) => { e.stopPropagation(); playList(al.songs, 0, albumContext(al.name)); } }));
      results.append(section(t("search.top"), el));
      if (albums.length > 1) results.append(section(t("common.album"), shelf(albums.slice(1).map((x) => card({
        artEl: art(x.songs[0]), title: x.name, sub: albumArtist(x.songs), onClick: () => go(`album/${encodeURIComponent(x.name)}`),
        onPlay: () => playList(x.songs, 0, albumContext(x.name)) })))));
    } else if (topArtist) {
      const a = artists[0];
      const el = h("div", { class: "top-result round", role: "button", onclick: () => go(`artist/${encodeURIComponent(a)}`) },
        h("div", { class: "art" }, artistArt(a)), h("div", null, h("h3", null, a, verifiedBadge(a, 20)), h("div", { class: "muted" }, t("common.artist"))),
        h("button", { class: "play-fab", html: icon("play", 22), onclick: (e) => { e.stopPropagation(); playList(popularOf(a), 0, { type: "artist", id: a, title: a }); } }));
      results.append(section(t("search.top"), el));
    } else if (songs[0]) {
      const s = songs[0];
      const el = h("div", { class: "top-result", role: "button", onclick: () => (isCurrent(s) ? openPlayer() : go(`song/${s.id}`)) },
        h("div", { class: "art" }, art(s)), h("div", null, h("h3", null, s.title), h("div", { class: "muted" }, `${t("common.song")} • ${s.artist}`)),
        h("button", { class: "play-fab", html: icon("play", 22), onclick: (e) => { e.stopPropagation(); playSong(s, songs, ctx); } }));
      results.append(section(t("search.top"), el));
    }
    if (songs.length) {
      const box = h("div", { class: "tracks" });
      lazyList(box, songs, (s) => songRow(s, { list: songs, context: ctx }), 30);
      results.append(section(t("search.songs"), box));
    }
    if (artists.length) results.append(section(t("search.artists"), shelf(artists.slice(0, 20).map((a) => artistCard(a)))));
    if (cats.length) results.append(section(t("search.categories"), h("div", { class: "tiles" }, cats.map((c) => tile(c, `${c.type}/${encodeURIComponent(c.key)}`)))));
  };

  let timer = null;
  input.addEventListener("input", () => {
    connectionController?.abort();
    voiceMatch = null;
    voiceStatus.textContent = "";
    clearTimeout(timer);
    timer = setTimeout(() => {
      render();
      history.replaceState(history.state, "", `#/search${input.value.trim() ? "/" + encodeURIComponent(input.value.trim()) : ""}`);
    }, 120);
  });
  input.addEventListener("keydown", (e) => { if (e.key === "Enter") input.blur(); });
  clear.addEventListener("click", () => {
    voiceController?.abort();
    connectionController?.abort();
    voiceMatch = null;
    voiceStatus.textContent = "";
    input.value = ""; render(); input.focus(); history.replaceState(history.state, "", "#/search");
  });
  mic.addEventListener("click", async () => {
    if (voiceController) {
      voiceController.abort();
      voiceController = null;
      voiceStatus.textContent = "";
      mic.classList.remove("on");
      return;
    }
    const controller = new AbortController();
    voiceController = controller;
    voiceMatch = null;
    mic.classList.add("on");
    voiceStatus.textContent = "";
    try {
      const track = await identifyNearbySong((key) => { voiceStatus.textContent = t(key); }, controller.signal);
      if (!track) {
        voiceStatus.textContent = t("search.voiceNoMatch");
        return;
      }
      if (track.existingId) await loadLibrary().catch(() => {});
      voiceMatch = track;
      input.value = [track.title, track.subtitle].filter(Boolean).join(" ");
      voiceStatus.textContent = track.autoAddJobId ? t("search.voiceAdding") : (track.autoAddError || track.queueError || "");
      render();
      if (track.autoAddJobId) void monitorRecognition(track.autoAddJobId);
      history.replaceState(history.state, "", `#/search/${encodeURIComponent(input.value.trim())}`);
    } catch (error) {
      if (error.name !== "AbortError") {
        voiceStatus.textContent = error.name === "NotAllowedError" ? t("search.voiceMicDenied") : t("search.voiceError");
      }
    } finally {
      if (voiceController === controller) voiceController = null;
      mic.classList.remove("on");
    }
  });
  render();
  if (!input.value && matchMedia("(min-width: 900px)").matches) setTimeout(() => input.focus(), 50);
  return v;
}

function browse() {
  const wrap = h("div");
  if (!lib.songs.length) { wrap.append(emptyLibrary()); return wrap; }
  const recent = recentlyPlayed(6);
  if (recent.length) {
    const box = h("div", { class: "tracks" });
    recent.forEach((s) => box.append(songRow(s, { list: recent, context: { type: "mix", id: "recent", title: t("home.recent") } })));
    wrap.append(section(t("home.recent"), box));
  }
  const moodList = [...new Set(lib.songs.flatMap((s) => s.moods || []))].filter((m) => MOODS[m]);
  if (moodList.length) wrap.append(section(t("search.moods"), h("div", { class: "tiles" }, moodList.map((m) => tile(mood(m), `mood/${m}`)))));
  wrap.append(section(t("home.genres"), genreTiles()));
  const langs = new Map();
  for (const s of lib.songs) langs.set(s.language, (langs.get(s.language) || 0) + 1);
  if (langs.size > 1) {
    wrap.append(section(t("search.langs"), h("div", { class: "chips", style: { flexWrap: "wrap" } },
      [...langs.entries()].sort((a, b) => b[1] - a[1]).map(([l, n]) => link(`lang/${l}`, { class: "chip" }, `${lang(l)} · ${n}`)))));
  }
  return wrap;
}

// ------------------------------------------------------------------ LIBRARY
const SORTS = {
  added: (a, b) => Date.parse(b.addedAt || 0) - Date.parse(a.addedAt || 0),
  title: (a, b) => a.title.localeCompare(b.title, LANG),
  artist: (a, b) => a.artist.localeCompare(b.artist, LANG),
  plays: (a, b) => plays(b.id) - plays(a.id),
  recent: (a, b) => (user.last[b.id] || 0) - (user.last[a.id] || 0),
};
let sortKey = "added";

export function viewLibrary(tab = "favs") {
  const v = h("div", { class: "view" });
  v.append(topbar(t("nav.yourLibrary")));
  const tabs = [["favs", t("lib.favs")], ["playlists", t("lib.playlists")], ["songs", t("lib.songs")], ["artists", t("lib.artists")], ["stats", t("lib.stats")]];
  v.append(h("div", { class: "lib-tabs" }, h("div", { class: "chips" },
    tabs.map(([k, label]) => h("button", { class: `chip${k === tab ? " active" : ""}`, onclick: () => location.replace(`#/library/${k}`) }, label)))));
  const createPlaylistButton = h("button", { class: "btn accent", style: { margin: "12px 0 16px", width: "100%" }, onclick: () => {
    const name = prompt(t("playlist.namePrompt"));
    if (name?.trim()) { const p = createPlaylist(name); if (p) { toast(t("playlist.created")); go(`playlist/${p.id}`); } }
  } }, "+ " + t("playlist.create"));
  v.append(createPlaylistButton);

  if (tab === "favs") {
    const favs = favSongs();
    v.append(link("liked", { class: "liked-banner" }, h("div", { class: "ico", html: icon("heartFill", 28) }),
      h("div", null, h("b", null, t("home.liked")), h("span", null, t("common.songs", { n: favs.length })))));
    if (!favs.length) v.append(h("div", { class: "empty" }, h("div", { class: "big-ico", html: icon("heart", 64) }),
      h("h3", null, t("lib.noFavs")), h("p", null, t("lib.noFavsDesc"))));
    else {
      if (favs.length > 1) v.append(h("div", { class: "lib-toolbar" }, h("span", null, metaLine(favs)), reorderButton()));
      v.append(trackList(favs, { type: "liked", id: "liked", title: t("home.liked") }));
    }
  } else if (tab === "playlists") {
    const lists = playlists();
    v.append(h("div", { class: "lib-toolbar" }, h("span", null, t("playlist.count", { n: lists.length }))));
    if (!lists.length) v.append(h("div", { class: "empty" }, h("div", { class: "big-ico", html: icon("library", 64) }),
      h("h3", null, t("playlist.emptyTitle")), h("p", null, t("playlist.emptyDesc"))));
    else v.append(h("div", { class: "tracks" }, lists.map((p) => link("playlist/" + p.id, { class: "row" },
      h("div", { class: "cov-wrap" }, collage(playlistSongs(p.id).slice(0, 4))),
      h("div", { class: "meta" }, h("div", { class: "t" }, p.name), h("div", { class: "s" }, t("common.songs", { n: p.songs.length })))))));
  } else if (tab === "songs") {
    if (!lib.songs.length) { v.append(emptyLibrary()); return v; }
    const sorted = lib.songs.slice().sort(SORTS[sortKey]);
    const select = h("select", { "aria-label": t("lib.sort") }, Object.keys(SORTS).map((k) => h("option", { value: k, selected: k === sortKey }, t(`sort.${k}`))));
    select.addEventListener("change", () => { sortKey = select.value; rerender(); });
    v.append(h("div", { class: "lib-toolbar" }, h("span", null, metaLine(sorted)), h("label", { style: { display: "flex", alignItems: "center", gap: "4px" } }, h("span", { html: icon("sort", 16) }), select)));
    v.append(trackList(sorted, { type: "library", id: sortKey, title: t("lib.allSongs") }));
  } else if (tab === "artists") {
    const names = artistNames().sort((a, b) => (Number(!!lib.artists[b]?.verified) - Number(!!lib.artists[a]?.verified)) || a.localeCompare(b, LANG));
    const box = h("div", { class: "tracks" });
    lazyList(box, names, (a) => {
      const p = songsOf(a).reduce((x, s) => x + plays(s.id), 0);
      return link(`artist/${encodeURIComponent(a)}`, { class: "row round" },
        h("div", { class: "cov-wrap" }, artistArt(a, "cov")),
        h("div", { class: "meta" }, h("div", { class: "t" }, h("span", null, a), verifiedBadge(a, 15)),
          h("div", { class: "s" }, [t("common.artist"), t("common.songs", { n: songsOf(a).length }), p ? t("common.plays", { n: p }) : null].filter(Boolean).join(" • "))));
    });
    v.append(box);
  } else {
    v.append(statsView());
  }
  return v;
}

function statsView() {
  const wrap = h("div");
  const tp = totalPlays();
  wrap.append(h("div", { class: "stat-cards" },
    h("div", { class: "stat" }, h("b", null, num(tp)), h("span", null, t("stats.plays"))),
    h("div", { class: "stat" }, h("b", null, fmtLong(user.listen || 0)), h("span", null, t("stats.time"))),
    h("div", { class: "stat" }, h("b", null, num(lib.songs.length)), h("span", null, t("stats.songs"))),
    h("div", { class: "stat" }, h("b", null, num(Object.keys(user.favs).length)), h("span", null, t("stats.favs")))));
  wrap.append(h("p", { class: "pad muted", style: { fontSize: "12px", marginTop: "10px" } },
    `${t("stats.note", { n: CONFIG.playThreshold })} ${inTelegram ? t("stats.synced") : ""}`));

  const top = reco.topSongs(10);
  if (top.length) {
    const box = h("div", { class: "tracks" });
    top.forEach((s, i) => box.append(songRow(s, { list: top, index: i, context: { type: "mix", id: "top", title: t("home.top") }, sub: `${s.artist} • ${t("common.times", { n: plays(s.id) })}` })));
    wrap.append(section(t("stats.topSongs"), box, { more: "#/mix/top" }));
  }
  const ta = reco.topArtists(8);
  if (ta.length) {
    const max = ta[0][1];
    wrap.append(section(t("stats.topArtists"), h("div", { class: "bars" }, ta.map(([a, n]) => link(`artist/${encodeURIComponent(a)}`, { class: "bar-row" },
      h("span", { style: { overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" } }, a),
      h("div", { class: "track" }, h("i", { style: { width: `${(n / max) * 100}%` } })), h("span", { class: "v" }, num(n)))))));
  }
  const byGenre = new Map();
  for (const s of lib.songs) byGenre.set(s.genre, (byGenre.get(s.genre) || 0) + (plays(s.id) || (tp ? 0 : 1)));
  const gl = [...byGenre.entries()].filter(([, n]) => n > 0).sort((a, b) => b[1] - a[1]).slice(0, 8);
  if (gl.length) {
    const max = gl[0][1];
    wrap.append(section(tp ? t("stats.genresFav") : t("stats.genresLib"), h("div", { class: "bars" }, gl.map(([g, n]) => link(`genre/${encodeURIComponent(g)}`, { class: "bar-row" },
      h("span", null, `${genre(g).emoji} ${genre(g).label}`),
      h("div", { class: "track" }, h("i", { style: { width: `${(n / max) * 100}%`, background: genre(g).color } })), h("span", { class: "v" }, num(n)))))));
  }
  const hist = user.history.slice(0, 30).map((x) => ({ ...x, s: getSong(x.id) })).filter((x) => x.s);
  if (hist.length) {
    const box = h("div", { class: "tracks" });
    hist.forEach((x) => box.append(songRow(x.s, { sub: `${x.s.artist} • ${timeAgo(x.t)}`, showPlays: false })));
    wrap.append(section(t("stats.history"), box));
  }
  if (!tp) wrap.append(h("div", { class: "empty" }, h("div", { class: "big-ico", html: icon("chart", 64) }), h("h3", null, t("stats.empty")), h("p", null, t("stats.emptyDesc"))));
  return wrap;
}

// ------------------------------------------------------------------ COLLECTIONS
function collectionView({ kicker, title, songs, artEl, desc, color, context, round = false, extraMeta, extraActions = [], playlistId = null }) {
  const v = h("div", { class: "view" });
  v.append(topbar(title, { back: true }));
  const hero = collectionHero({ kicker, title, artEl, desc, color, round, meta: metaLine(songs, extraMeta) });
  hero.style.marginTop = "-58px";
  v.append(hero);
  v.append(collectionActions(songs, context, extraActions));
  if (!songs.length) {
    v.append(h("div", { class: "empty" }, h("h3", null, t("collection.empty"))));
    return v;
  }
  v.append(trackList(songs, context, { numbered: context.type !== "liked", playlistId }));
  return v;
}

export function viewPlaylist(id) {
  const p = getPlaylist(id);
  if (!p) return viewNotFound();
  const songs = playlistSongs(id);
  return collectionView({
    kicker: t("common.playlist"), title: p.name, songs, artEl: collage(songs.slice(0, 4)),
    color: songs[0]?.color || "#315b4b", context: { type: "playlist", id, title: p.name }, playlistId: id,
    extraActions: [
      h("button", { class: "icon-btn", title: t("playlist.rename"), html: icon("sort", 22), onclick: () => {
        const name = prompt(t("playlist.namePrompt"), p.name);
        if (name?.trim() && renamePlaylist(id, name)) { toast(t("playlist.renamed")); rerender(); }
      } }),
      h("button", { class: "icon-btn", title: t("playlist.delete"), html: icon("close", 22), onclick: () => {
        if (confirm(t("playlist.deleteConfirm", { name: p.name }))) { deletePlaylist(id); toast(t("playlist.deleted")); go("library/playlists"); }
      } }),
    ],
  });
}

export function viewLiked() {
  const songs = favSongs();
  return collectionView({ kicker: t("common.playlist"), title: t("home.liked"), songs, artEl: likedArt(), color: "#5038a0",
    context: { type: "liked", id: "liked", title: t("home.liked") }, extraActions: songs.length > 1 ? [reorderButton()] : [] });
}

// ------------------------------------------------------------------ Liked Songs: your own order
function reorderButton() {
  return h("button", { class: "reorder-btn", html: `${icon("sort", 18)}<span>${t("lib.reorder")}</span>`,
    onclick: (e) => editFavOrder(e.currentTarget.closest(".view").querySelector(".tracks")) });
}

/** Swaps the track list for a drag-to-reorder editor (drag rows by ≡) until Done / Cancel. */
function editFavOrder(list) {
  if (!list) return;
  haptic("light");
  const box = h("div", { class: "tracks reorder" });
  for (const s of favSongs()) {
    box.append(h("div", { class: "row", dataset: { id: s.id } },
      h("div", { class: "cov-wrap" }, art(s, "cov")),
      h("div", { class: "meta" }, h("div", { class: "t" }, h("span", null, s.title)), h("div", { class: "s" }, s.artist)),
      h("div", { class: "drag", html: icon("grip", 22) })));
  }
  const save = () => { setFavOrder([...box.children].map((r) => r.dataset.id)); haptic("success"); toast(t("toast.orderSaved")); };
  const bar = h("div", { class: "reorder-bar" },
    h("span", null, t("lib.reorderHint")),
    h("button", { class: "btn ghost", onclick: rerender }, t("common.cancel")),
    h("button", { class: "btn accent", onclick: save }, t("common.done")));
  list.closest(".view")?.querySelectorAll(".reorder-btn").forEach((b) => { b.hidden = true; });
  list.replaceWith(h("div", { class: "reorder-wrap" }, bar, box));
  dragToReorder(box);
}

function dragToReorder(box) {
  const main = document.getElementById("main");
  let d = null;
  box.addEventListener("pointerdown", (e) => {
    const handle = e.target.closest(".drag");
    if (!handle) return;
    e.preventDefault();
    handle.setPointerCapture(e.pointerId);
    const row = handle.closest(".row");
    d = { row, y: e.clientY, h: row.getBoundingClientRect().height };
    row.classList.add("dragging");
    haptic("light");
  });
  box.addEventListener("pointermove", (e) => {
    if (!d) return;
    // near the top/bottom edge the page scrolls with the finger
    const r = main.getBoundingClientRect();
    const step = e.clientY < r.top + 80 ? -14 : e.clientY > r.bottom - 160 ? 14 : 0;
    if (step) { const before = main.scrollTop; main.scrollBy(0, step); d.y -= main.scrollTop - before; }
    let off = e.clientY - d.y;
    // the dragged row trades places with a neighbour once it passes that neighbour's middle
    while (off > d.h / 2 && d.row.nextElementSibling) {
      const n = d.row.nextElementSibling;
      box.insertBefore(n, d.row);
      d.y += n.getBoundingClientRect().height;
      off = e.clientY - d.y;
      haptic("select");
    }
    while (off < -d.h / 2 && d.row.previousElementSibling) {
      const p = d.row.previousElementSibling;
      box.insertBefore(d.row, p);
      d.y -= p.getBoundingClientRect().height;
      off = e.clientY - d.y;
      haptic("select");
    }
    d.row.style.transform = `translateY(${off}px)`;
  });
  const drop = () => {
    if (!d) return;
    d.row.style.transform = "";
    d.row.classList.remove("dragging");
    d = null;
  };
  box.addEventListener("pointerup", drop);
  box.addEventListener("pointercancel", drop);
}

export function viewMix(id) {
  const special = {
    foryou: ["home.forYou", () => reco.forYou(50)],
    new: ["home.new", () => reco.newest(100)],
    recent: ["home.recent", () => recentlyPlayed(100)],
    repeat: ["home.repeat", () => reco.onRepeat(50)],
    discover: ["home.discover", () => reco.discover(50)],
    forgotten: ["home.forgotten", () => reco.forgotten(50)],
    top: ["home.top", () => reco.topSongs(100)],
  };
  if (special[id]) {
    const [key, fn] = special[id];
    const songs = fn();
    return collectionView({ kicker: t("common.mix"), title: t(key), desc: t(`mix.${id}.desc`), songs, artEl: collage(songs),
      color: songs[0]?.color, context: { type: "mix", id, title: t(key) } });
  }
  const list = mixes();
  const idx = list.findIndex((m) => m.id === id);
  if (idx < 0) return viewNotFound(t("mix.notFound"));
  const m = list[idx];
  return collectionView({
    kicker: t("common.mix"), title: mixTitle(m, idx), songs: m.songs,
    desc: `${m.genre ? genre(m.genre).label + " • " : ""}${mixSub(m.songs)}. ${t("mix.daily.desc")}`,
    artEl: collage(m.songs), color: m.genre ? genre(m.genre).color : m.songs[0]?.color,
    context: { type: "mix", id: m.id, title: mixTitle(m, idx) },
  });
}

// ------------------------------------------------------------------ ALBUMS
/** Songs of an album in track order (songs without a track number by when they were added). */
export function albumSongs(name) {
  return lib.songs.filter((s) => s.album === name && s.src)
    .sort((a, b) => (a.track || 999) - (b.track || 999) || String(a.addedAt).localeCompare(String(b.addedAt)));
}

/** Albums (2+ songs) whose name matches a search: [{name, songs}]. */
function searchAlbums(query) {
  const q = norm(query);
  if (!q) return [];
  const words = q.split(" ");
  const names = new Map();
  for (const s of lib.songs) if (s.album && s.album !== s.title && s.src) names.set(s.album, norm(s.album));
  const out = [];
  for (const [name, n] of names) {
    const hit = n === q ? 3 : n.startsWith(q) ? 2 : words.every((w) => n.split(" ").some((x) => x.startsWith(w))) ? 1 : 0;
    if (!hit) continue;
    const songs = albumSongs(name);
    if (songs.length >= 2) out.push({ name, songs, hit });
  }
  return out.sort((a, b) => b.hit - a.hit || b.songs.length - a.songs.length);
}

const albumContext = (name) => ({ type: "album", id: name, title: name });
const albumArtist = (songs) => songs[0]?.artist || "";

export function viewAlbum(name) {
  const songs = albumSongs(name);
  if (!songs.length) return viewNotFound();
  const first = songs.find((s) => s.cover) || songs[0];
  return collectionView({
    kicker: t("common.album"), title: name, songs, artEl: art(first), color: first.color,
    desc: h("span", null, link(`artist/${encodeURIComponent(albumArtist(songs))}`, null, albumArtist(songs))),
    extraMeta: songs[0].year ? String(songs[0].year) : null, context: albumContext(name),
  });
}

export function viewGenre(g) {
  const info = genre(g);
  const p = reco.profile();
  const songs = lib.songs.filter((s) => s.genre === g).map((s) => ({ s, sc: reco.score(s, p, { explore: 0.05, context: false }) }))
    .sort((a, b) => b.sc - a.sc).map((x) => x.s);
  return collectionView({ kicker: t("common.genre"), title: info.label, songs, artEl: songs.length ? collage(songs) : placeholder(g), color: info.color,
    desc: t("genre.desc"), context: { type: "genre", id: g, title: info.label } });
}

export function viewMood(m) {
  const info = mood(m);
  const songs = reco.moodMix(m, 200);
  return collectionView({ kicker: t("common.mood"), title: `${info.emoji} ${info.label}`, songs, artEl: songs.length ? collage(songs) : placeholder(m),
    color: info.color, desc: t("mood.desc", { m: info.label }), context: { type: "mood", id: m, title: info.label } });
}

export function viewLang(l) {
  const p = reco.profile();
  const songs = lib.songs.filter((s) => s.language === l).map((s) => ({ s, sc: reco.score(s, p, { context: false }) })).sort((a, b) => b.sc - a.sc).map((x) => x.s);
  return collectionView({ kicker: t("common.language"), title: lang(l), songs, artEl: songs.length ? collage(songs) : placeholder(l), color: songs[0]?.color,
    context: { type: "lang", id: l, title: lang(l) } });
}

function popularOf(name) {
  return songsOf(name).slice().sort((a, b) => (plays(b.id) - plays(a.id)) || (Date.parse(b.addedAt || 0) - Date.parse(a.addedAt || 0)));
}

export function viewArtist(name) {
  const songs = popularOf(name);
  if (!songs.length) return viewNotFound(t("artist.notFound"));
  const profile = lib.artists[name] || {};
  const totalP = songs.reduce((a, s) => a + plays(s.id), 0);
  const context = { type: "artist", id: name, title: name };
  const v = h("div", { class: "view" });
  v.append(topbar(name, { back: true }));
  const kicker = profile.verified
    ? h("button", { class: "verified-kicker", onclick: () => openArtistInfo(name) }, verifiedBadge(name, 20), t("common.verified"))
    : t("common.artist");
  const meta = [
    t("common.songs", { n: songs.length }),
    totalP ? t("common.plays", { n: totalP }) : null,
    profile.fans ? `${t("common.fans", { n: profile.fans })} ${t("artist.onDeezer")}` : null,
  ].filter(Boolean).join(" • ");
  const hero = collectionHero({ kicker, title: name, artEl: artistArt(name), round: true, color: artistColor(name), meta });
  hero.style.marginTop = "-58px";
  v.append(hero);
  v.append(collectionActions(songs, context, [
    h("button", { class: "icon-btn", "aria-label": t("artist.radio"), html: icon("radio", 24), onclick: () => playRadio(songs[0], { type: "radio", id: name, title: t("ctx.radioOf", { t: name }) }) }),
  ]));
  v.append(section(t("artist.popular"), trackList(songs.slice(0, 10), context, { numbered: true })));
  if (songs.length > 10) {
    const rest = songs.slice().sort((a, b) => (b.year || 0) - (a.year || 0));
    v.append(section(t("artist.all"), trackList(rest, context)));
  }
  const albums = new Map();
  for (const s of songs) if (s.album && s.album !== s.title) { if (!albums.has(s.album)) albums.set(s.album, []); albums.get(s.album).push(s); }
  if (albums.size) {
    v.append(section(t("artist.albums"), shelf([...albums.entries()].map(([al, list]) => card({
      artEl: art(list[0]), title: al, sub: [list[0].year, t("common.songs", { n: list.length })].filter(Boolean).join(" • "),
      onClick: () => go(`album/${encodeURIComponent(al)}`), onPlay: () => playList(albumSongs(al), 0, albumContext(al)),
    })))));
  }
  const bio = profile.bio ? profile.bio[LANG] || profile.bio.en || profile.bio.ru || Object.values(profile.bio)[0] : "";
  if (bio) {
    // Spotify-style "About" card; opens the full info sheet
    v.append(section(t("vi.about"), h("div", { class: "about-card", role: "button", onclick: () => openArtistInfo(name) },
      h("div", { class: "about-bg" }, artistArt(name)),
      h("div", { class: "about-body" },
        profile.fans ? h("b", null, `${t("common.fans", { n: profile.fans })} ${t("artist.onDeezer")}`) : null,
        h("p", null, bio)))));
  }
  const links = [["deezer", "Deezer"], ["apple", "Apple Music"]].filter(([k]) => profile[k]);
  if (links.length) {
    v.append(section(t("artist.links"), h("div", { class: "chips", style: { flexWrap: "wrap" } },
      links.map(([k, label]) => h("a", { class: "chip", href: profile[k], target: "_blank", rel: "noopener" }, `↗ ${label}`)))));
  }
  const sim = reco.similarArtists(name, 12);
  if (sim.length) v.append(section(t("artist.similar"), shelf(sim.map((a) => artistCard(a)))));
  return v;
}

// ------------------------------------------------------------------ SONG
export function viewSong(id, at = 0) {
  const s = getSong(id);
  if (!s) return viewPending(id);
  const v = h("div", { class: "view" });
  v.append(topbar(s.title, { back: true }));
  const n = plays(s.id);
  const hero = collectionHero({
    kicker: t("common.song"), title: s.title, artEl: art(s), color: s.color,
    meta: [
      ...s.artists.map((a, i) => [i ? h("span", null, ", ") : null, link(`artist/${encodeURIComponent(a)}`, null, h("b", null, a)), verifiedBadge(a, 15)]),
      s.album ? h("span", null, `• ${s.album}`) : null, s.year ? h("span", null, `• ${s.year}`) : null,
      h("span", null, `• ${fmtTime(s.duration)}`), n ? h("span", null, `• ${t("common.plays", { n })}`) : null,
    ],
  });
  hero.style.marginTop = "-58px";
  v.append(hero);

  const playing = player.current?.id === s.id;
  const fab = h("button", { class: "play-fab lg", "aria-label": t("common.play"), html: icon(playing && isPlaying() ? "pause" : "play", 26), dataset: { songfab: s.id },
    onclick: () => (player.current?.id === s.id ? toggle() : playRadio(s)) });
  // Shared "from this moment" links: #/song/<id>/<seconds>
  const fromBtn = at > 0 ? h("button", { class: "btn accent from-btn", onclick: () => playRadio(s, undefined, at) },
    h("span", { html: icon("play", 16) }), t("song.playFrom", { t: fmtTime(at) })) : null;
  v.append(h("div", { class: "actions" }, fab, fromBtn, heartButton(s, 28),
    h("button", { class: "icon-btn", "aria-label": t("common.share"), html: icon("share", 24), onclick: () => shareSong(s) }),
    canDownload() ? h("button", { class: "icon-btn", "aria-label": t("common.download"), html: icon("download", 24), onclick: () => downloadSong(s) }) : null,
    h("button", { class: "icon-btn", "aria-label": t("common.more"), html: icon("more", 24), onclick: () => songMenu(s) }),
    h("div", { class: "grow" })));

  const pills = [
    link(`genre/${encodeURIComponent(s.genre)}`, { class: "pill" }, `${genre(s.genre).emoji} ${genre(s.genre).label}`),
    s.subgenre ? h("span", { class: "pill" }, s.subgenre) : null,
    ...(s.moods || []).map((m) => link(`mood/${m}`, { class: "pill" }, `${mood(m).emoji} ${mood(m).label}`)),
    link(`lang/${s.language}`, { class: "pill" }, `🌐 ${lang(s.language)}`),
    s.bpm ? h("span", { class: "pill" }, `🥁 ${s.bpm} BPM`) : null,
    h("span", { class: "pill" }, `⚡ ${t("song.energy")} `, h("span", { class: "meter" }, h("i", { style: { width: `${Math.round((s.energy ?? 0.5) * 100)}%` } }))),
    s.explicit ? h("span", { class: "pill" }, "🔞 Explicit") : null,
  ];
  v.append(h("div", { class: "info-grid" }, pills));
  const desc = describe(s);
  if (desc) {
    const note = h("div", { class: "ai-note", html: icon("sparkles", 18) });
    note.append(h("div", null, desc));
    v.append(note);
  }
  if (s.tags?.length) v.append(h("div", { class: "chips", style: { marginTop: "12px", flexWrap: "wrap" } }, s.tags.map((tag) => link(`search/${encodeURIComponent(tag)}`, { class: "chip outline" }, `#${tag}`))));

  const names = { shazam: "Shazam", itunes: "iTunes", deezer: "Deezer", ai: "AI", youtube: "YouTube", jamendo: "Jamendo" };
  const found = (s.sources || []).map((x) => names[x]).filter(Boolean).join(" + ");
  v.append(h("p", { class: "pad muted", style: { fontSize: "12px", marginTop: "14px" } },
    [t("song.added", { when: timeAgo(Date.parse(s.addedAt || 0)) }), found ? t("song.found", { src: found }) : null,
      s.confidence != null ? t("song.confidence", { n: Math.round(s.confidence * 100) }) : null].filter(Boolean).join(" • ")));
  // Licensed full songs (bot/acquire.py): credit the source and licence, as CC BY requires.
  const origin = s.origin;
  if (origin?.attribution) {
    const safe = (u) => (typeof u === "string" && u.startsWith("https://") ? u : null);
    const credit = h("p", { class: "pad muted", style: { fontSize: "12px", marginTop: "4px" } }, `📄 ${t("song.origin")}: `);
    const src = safe(origin.url);
    credit.append(src ? h("a", { href: src, target: "_blank", rel: "noopener noreferrer" }, origin.attribution) : origin.attribution);
    if (origin.license) {
      const lic = safe(origin.licenseUrl);
      credit.append(" · ", lic ? h("a", { href: lic, target: "_blank", rel: "noopener noreferrer" }, origin.license) : origin.license);
    }
    v.append(credit);
  }

  if (s.lyrics) {
    const box = h("div", { class: "lyrics-plain", style: { fontSize: "16px" } }, "…");
    v.append(section(t("common.lyrics"), h("div", { class: "pad" }, box)));
    getLyrics(s).then((data) => {
      const text = data?.plain || (data?.synced || []).map((l) => l[1]).join("\n");
      const lines = (text || "").split("\n");
      box.textContent = text ? lines.slice(0, 12).join("\n") + (lines.length > 12 ? "\n…" : "") : t("np.noLyrics");
    });
  }
  const similar = reco.radio(s, 10);
  if (similar.length) {
    const ctx = { type: "radio", id: s.id, title: t("ctx.radioOf", { t: s.title }) };
    const box = h("div", { class: "tracks" });
    similar.forEach((x) => box.append(songRow(x, { list: [s, ...similar], context: ctx })));
    v.append(section(t("song.similar"), box));
  }
  return v;
}

function viewPending(id) {
  const v = h("div", { class: "view" });
  v.append(topbar(t("common.song"), { back: true }));
  const box = h("div", { class: "empty" }, h("div", { class: "spinner" }), h("h3", null, t("song.pending")), h("p", null, t("song.pendingDesc")));
  v.append(box);
  let tries = 0;
  const timer = setInterval(async () => {
    tries++;
    if (!v.isConnected || tries > 20) {
      clearInterval(timer);
      if (v.isConnected) box.replaceWith(h("div", { class: "empty" }, h("h3", null, t("song.notFound")), h("p", null, t("song.notFoundDesc"))));
      return;
    }
    try { await loadLibrary(); } catch { /* retry */ }
    if (getSong(id)) { clearInterval(timer); rerender(); }
  }, 15000);
  return v;
}

// ------------------------------------------------------------------ DJ
function djTile() {
  return link("dj", { class: "quick-item dj-tile", title: t("dj.banner") },
    h("div", { class: "dj-art", html: icon("sparkles", 24) }), h("span", null, "DJ"));
}

const djChat = []; // this visit's conversation (kept while moving between pages)
let djPending = null;
/** Opens the DJ and asks it (used for "Hey Google, play … on Cavi Music"). */
export function askDJ(text) {
  djPending = text;
  go("dj");
}

export function viewDJ() {
  const v = h("div", { class: "view dj-view" });
  v.append(topbar("DJ", { back: true }));
  const log = h("div", { class: "dj-log" });
  const hello = h("div", { class: "dj-hello" },
    h("div", { class: "dj-orb big", html: icon("sparkles", 40) }),
    h("h1", null, "DJ"),
    h("p", null, t("dj.hello")));
  const chips = h("div", { class: "chips dj-chips" }, (dj.SUGGESTIONS[LANG] || dj.SUGGESTIONS.en).map((x) =>
    h("button", { class: "chip", onclick: () => send(x) }, x)));
  const input = h("input", { type: "text", placeholder: t("dj.placeholder"), enterkeyhint: "send", autocomplete: "off" });
  const form = h("form", { class: "dj-input", onsubmit: (e) => { e.preventDefault(); send(input.value); } }, input);
  const fileInput = h("input", { type: "file", accept: "audio/*,video/*", hidden: true, "aria-label": t("dj.upload") });
  const uploadButton = h("button", { type: "button", class: "dj-upload", title: t("dj.upload"), "aria-label": t("dj.upload"),
    html: icon("upload", 18), onclick: () => fileInput.click() });
  uploadButton.hidden = true;
  form.append(uploadButton, fileInput);
  fileInput.addEventListener("change", () => {
    const file = fileInput.files?.[0];
    fileInput.value = "";
    if (file) processUpload(file);
  });
  ownerMode().then((ok) => { uploadButton.hidden = !inTelegram || !ok; });
  const SR = window.SpeechRecognition || window.webkitSpeechRecognition;
  if (SR) {
    const mic = h("button", { type: "button", class: "dj-mic", "aria-label": t("dj.voice"), html: icon("mic", 20) });
    mic.addEventListener("click", () => {
      const rec = new SR();
      rec.lang = { uz: "uz-UZ", ru: "ru-RU", en: "en-US" }[LANG] || "ru-RU";
      rec.interimResults = false;
      mic.classList.add("on");
      input.placeholder = t("dj.listening");
      rec.onresult = (e) => { const said = e.results[0][0].transcript; input.value = said; send(said); };
      rec.onend = () => { mic.classList.remove("on"); input.placeholder = t("dj.placeholder"); };
      try { rec.start(); } catch { mic.classList.remove("on"); }
    });
    form.append(mic);
  }
  form.append(h("button", { type: "submit", class: "dj-send", "aria-label": t("dj.send"), html: icon("send", 20) }));

  const bubble = (entry) => {
    if (entry.me) return h("div", { class: "dj-msg me" }, entry.text);
    if (entry.reel) return reelCard(entry.reel, reelActions(entry));
    const box = h("div", { class: `dj-msg${entry.pending ? " pending" : ""}` }, h("div", { class: "dj-text" }, entry.text));
    if (entry.catalogStatus) box.append(h("div", { class: "dj-text dj-catalog-status" }, entry.catalogStatus));
    if (entry.songs.length) {
      const ctx = { type: "mix", id: `dj-${entry.at}`, title: "DJ" };
      const list = h("div", { class: "tracks dj-tracks" });
      entry.songs.slice(0, 5).forEach((s) => list.append(songRow(s, { list: entry.songs, context: ctx, showPlays: false })));
      box.append(list, h("button", { class: "btn accent dj-play", onclick: () => playList(entry.songs, 0, ctx),
        html: `${icon("play", 16)}<span>${t("dj.playAll", { n: entry.songs.length })}</span>` }));
    }
    if (entry.catalogCandidates?.length) {
      const list = h("div", { class: "dj-catalog-list" });
      entry.catalogCandidates.forEach((candidate, index) => {
        const existing = lib.songs.find((song) => norm(song.title) === norm(candidate.title) &&
          norm(song.artist) === norm(candidate.artist));
        const info = h("div", { class: "dj-catalog-info" },
          h("b", null, candidate.title),
          h("span", null, `${candidate.artist} · ${fmtTime(candidate.duration)}`));
        let action;
        if (existing) {
          action = h("button", { class: "btn dj-catalog-action", onclick: () => playSong(existing, [existing],
            { type: "search", id: existing.id, title: existing.title }), html: `${icon("play", 14)}<span>${t("dj.previewAlready")}</span>` });
        } else if (entry.addingIndex === index && entry.connectUrl) {
          action = h("a", { class: "btn dj-catalog-action", href: entry.connectUrl, target: "_blank", rel: "noopener" }, t("dj.connectOpen"));
        } else if (entry.addingIndex === index) {
          action = h("button", { class: "btn dj-catalog-action", disabled: true }, t("dj.addProcessing"));
        } else if (candidate.hasPreview) {
          action = h("button", { class: "btn accent dj-catalog-action", onclick: () => addCatalogCandidate(entry, candidate, index) },
            h("span", { html: icon("plus", 14) }), h("span", null, t("dj.addPreview")));
        } else {
          action = h("div", { class: "dj-catalog-actions" },
            h("span", { class: "muted" }, t("dj.noPreview")),
            candidate.trackUrl ? h("a", { href: candidate.trackUrl, target: "_blank", rel: "noopener" },
              t("dj.catalogOfficialPage")) : null);
        }
        list.append(h("div", { class: "dj-catalog-item" }, info, action));
      });
      box.append(list);
    }
    return box;
  };
  const draw = () => {
    log.replaceChildren(...djChat.map(bubble));
    hello.hidden = djChat.length > 0;
    requestAnimationFrame(() => document.getElementById("main")?.scrollTo({ top: 1e9, behavior: "smooth" }));
  };
  // An Instagram Reel: its song is recognised (by the owner's phone + Shazam) and the listener decides to add it
  function reelActions(entry) {
    return {
      add: () => {
        const tr = entry.reel.track || {};
        entry.reel.status = "asked";
        const result = { text: t("dj.botSearching"), songs: [], at: Date.now(), pending: true };
        djChat.push(result);
        draw();
        addViaBot(result, `${tr.artist || ""} ${tr.title || ""}`.trim()).then((ok) => {
          if (ok) return;
          result.text = result.offline ? t("dj.helperOffline") : t("dj.botFailed");
          result.pending = false;
          draw();
        });
      },
      no: () => { entry.reel.status = "declined"; draw(); },
      play: (id) => { const s = getSong(id); if (s) playSong(s, [s], { type: "search", id: s.id, title: s.title }); },
      retry: () => { entry.reel = { url: entry.reel.url, status: "sending" }; draw(); runReel(entry.reel, draw); },
    };
  }
  function send(text) {
    text = String(text || "").trim();
    if (!text) return;
    input.value = "";
    haptic("light");
    const reel = reelUrl(text);
    if (reel) {
      const entry = { text: "", songs: [], at: Date.now(), reel: { url: reel, status: "sending" } };
      djChat.push({ me: true, text }, entry);
      if (djChat.length > 30) djChat.splice(0, djChat.length - 30);
      draw();
      runReel(entry.reel, draw);
      return;
    }
    const answer = dj.ask(text);
    if (dj.shouldSearchStation(text)) {
      const result = { text: t("dj.searching"), songs: [], at: Date.now(), pending: true };
      djChat.push({ me: true, text }, result);
      if (djChat.length > 30) djChat.splice(0, djChat.length - 30);
      draw();
      searchStationMusic(text).then(async (remote) => {
        try { await loadLibrary(); } catch { /* retain the current catalog */ }
        result.songs = remote.map((song) => getSong(song.id)).filter(Boolean);
        if (result.songs.length) result.text = t("dj.searchResults", { n: result.songs.length });
        else if (remote.length) result.text = t("dj.searchRefresh");
        else if (norm(text).length >= 4) {
          const lookup = dj.catalogQuery(text);
          result.text = t("dj.botSearching");
          draw();
          if (await addViaBot(result, lookup)) return;
          // only full songs go on the site: no 30-second catalog clips
          result.text = result.offline ? t("dj.helperOffline") : t("dj.botFailed");
        } else result.text = t("dj.searchNone");
        result.pending = false;
        draw();
      }).catch(() => {
        result.text = t("dj.searchError");
        result.songs = [];
        result.pending = false;
        draw();
      });
      return;
    }
    djChat.push({ me: true, text }, { text: answer.text, songs: answer.songs, at: Date.now() });
    if (djChat.length > 30) djChat.splice(0, djChat.length - 30);
    draw();
    if (answer.confident && answer.songs.length) playList(answer.songs, 0, { type: "mix", id: `dj-${Date.now()}`, title: "DJ" });
  }
  /** The bot's search: its first original result is added to the station as a full song, then played.
   *  Returns false (so the official-catalog preview is tried instead) when the bot can't do it right now. */
  async function addViaBot(entry, query) {
    let queued;
    try { queued = await requestDjQuery(query); } catch (error) { entry.offline = Boolean(error.helperOffline); return false; }
    if (!queued.jobId) return false;
    entry.pending = false;
    const playById = async (id, name) => {
      await loadLibrary().catch(() => {});
      const song = id && getSong(id);
      if (!song) return false;
      entry.songs = [song];
      entry.text = t("dj.autoReady", { name: name || `${song.artist} — ${song.title}` });
      draw();
      playSong(song, [song], { type: "search", id: song.id, title: song.title });
      return true;
    };
    let failures = 0, named = false;
    for (let attempt = 0; attempt < 150; attempt++) {
      await new Promise((resolve) => setTimeout(resolve, 4000));
      let job;
      try { job = await getDjRequest(queued.jobId); failures = 0; }
      catch { if (++failures >= 5) return false; continue; }
      if (job.name && !named) {
        named = true;
        entry.text = t("dj.botAdding", { name: job.name });
        draw();
      }
      if (["COMPLETED", "DUPLICATE"].includes(job.status)) {
        // the site redeploys a little after the job finishes; wait until the song is in the catalog
        for (let tries = 0; tries < 30; tries++) {
          if (await playById(job.songId, job.name)) return true;
          await new Promise((resolve) => setTimeout(resolve, 5000));
        }
        entry.text = t("dj.addTimeout");
        draw();
        return true;
      }
      if (job.status === "FAILED") return false;
    }
    return false;
  }
  /** The catalog result that best matches what was typed (only ones the station can add). */
  function bestCatalogMatch(text, candidates) {
    const words = norm(text).split(" ").filter((w) => w.length >= 2);
    let best = null, bestScore = 0;
    for (const candidate of candidates || []) {
      if (!candidate.hasPreview) continue;
      const hay = ` ${norm(`${candidate.artist} ${candidate.title}`)} `;
      const score = words.filter((w) => hay.includes(` ${w}`)).length / Math.max(1, words.length);
      if (score > bestScore) { best = candidate; bestScore = score; }
    }
    return bestScore >= 0.5 ? best : null;
  }
  /** Any listener: the station adds the found track by itself, then the DJ plays it. */
  async function autoAddCatalogTrack(entry, candidate) {
    const name = `${candidate.artist} — ${candidate.title}`;
    entry.text = t("dj.autoAdding", { name });
    entry.addingIndex = entry.catalogCandidates.indexOf(candidate);
    draw();
    const playById = async (id) => {
      await loadLibrary().catch(() => {});
      const song = id && getSong(id);
      if (!song) return false;
      entry.songs = [song];
      entry.catalogCandidates = [];
      entry.text = t("dj.autoReady", { name });
      draw();
      playSong(song, [song], { type: "search", id: song.id, title: song.title });
      return true;
    };
    try {
      const queued = await requestDjTrack(candidate);
      if (queued.existingId && await playById(queued.existingId)) return;
      if (!queued.jobId) throw new Error(t("dj.addFailed"));
      let failures = 0;
      for (let attempt = 0; attempt < 120; attempt++) {
        await new Promise((resolve) => setTimeout(resolve, 4000));
        let job;
        try { job = await getDjRequest(queued.jobId); failures = 0; }
        catch (error) { if (++failures >= 5) throw error; continue; }
        if (["COMPLETED", "DUPLICATE"].includes(job.status)) {
          // the site redeploys a little after the job finishes; wait until the song is in the catalog
          for (let tries = 0; tries < 30; tries++) {
            if (await playById(job.songId)) return;
            await new Promise((resolve) => setTimeout(resolve, 5000));
          }
          entry.text = t("dj.addTimeout");
          return;
        }
        if (job.status === "FAILED") throw new Error(t("dj.addFailed"));
      }
      entry.text = t("dj.addTimeout");
    } catch {
      entry.text = t("dj.catalogFound", { n: entry.catalogCandidates.length });
    } finally {
      entry.addingIndex = null;
      draw();
    }
  }
  async function addCatalogCandidate(entry, candidate, index) {
    if (entry.addingIndex != null) return;
    entry.addingIndex = index;
    entry.connectUrl = "";
    entry.catalogStatus = t("dj.addProcessing");
    draw();
    try {
      if (!siteOwnerToken()) {
        entry.catalogStatus = t("dj.connectStarting");
        draw();
        const { code } = await createSiteOwnerConnection();
        entry.connectUrl = `https://t.me/${CONFIG.botUsername}?start=connect_${code}`;
        entry.catalogStatus = t("dj.connectWaiting");
        draw();
        await waitForSiteOwnerConnection(code);
        entry.connectUrl = "";
      }
      entry.catalogStatus = t("dj.addProcessing");
      draw();
      const queued = await queueRecognizedTrack({ title: candidate.title, subtitle: candidate.artist,
        images: candidate.cover ? { coverart: candidate.cover } : {} }, "dj");
      if (queued.existingId) {
        await loadLibrary().catch(() => {});
        entry.catalogStatus = t("dj.previewAlready");
        return;
      }
      if (!queued.jobId) throw new Error(t("dj.addFailed"));
      let failures = 0;
      for (let attempt = 0; attempt < 180; attempt++) {
        await new Promise((resolve) => setTimeout(resolve, 3000));
        let job;
        try { job = await getStationJob(queued.jobId); failures = 0; }
        catch (error) {
          if (++failures >= 5) throw error;
          continue;
        }
        if (["COMPLETED", "DUPLICATE"].includes(job.status)) {
          await loadLibrary().catch(() => {});
          entry.catalogStatus = t(job.status === "DUPLICATE" ? "dj.previewAlready" : "dj.previewAdded");
          return;
        }
        if (job.status === "FAILED") throw new Error(job.message || t("dj.addFailed"));
      }
      entry.catalogStatus = t("dj.addTimeout");
    } catch (error) {
      entry.catalogStatus = error.message || t("dj.addFailed");
    } finally {
      entry.addingIndex = null;
      entry.connectUrl = "";
      draw();
    }
  }
  async function processUpload(file) {
    haptic("light");
    if (file.size > 20 * 1024 * 1024) {
      djChat.push({ me: true, text: `📎 ${file.name}` }, { text: t("dj.uploadTooLarge"), songs: [], at: Date.now() });
      if (djChat.length > 30) djChat.splice(0, djChat.length - 30);
      draw();
      return;
    }
    const progress = { text: t("dj.uploadStart"), songs: [], at: Date.now(), pending: true };
    djChat.push({ me: true, text: `📎 ${file.name}` }, progress);
    if (djChat.length > 30) djChat.splice(0, djChat.length - 30);
    draw();
    try {
      const queued = await uploadStationMedia(file, (n) => { progress.text = t("dj.uploadProgress", { n }); draw(); });
      progress.jobId = queued.id;
      progress.text = t("dj.uploadProcessing");
      draw();
      let failures = 0;
      for (let attempt = 0; attempt < 300; attempt++) {
        await new Promise((resolve) => setTimeout(resolve, 4000));
        let job;
        try { job = await getStationJob(queued.id); failures = 0; }
        catch (error) {
          if (++failures >= 5) throw error;
          continue;
        }
        progress.text = job.message || t("dj.uploadProcessing");
        if (["COMPLETED", "DUPLICATE"].includes(job.status)) {
          try { await loadLibrary(); } catch { /* status is authoritative; the library may refresh on the next visit */ }
          const song = job.result?.id ? getSong(job.result.id) : null;
          progress.songs = song ? [song] : [];
          progress.text = job.status === "DUPLICATE" ? t("dj.uploadDuplicate") : t("dj.uploadReady");
          progress.pending = false;
          draw();
          return;
        }
        if (job.status === "FAILED") {
          progress.text = t("dj.uploadError");
          progress.pending = false;
          draw();
          return;
        }
        draw();
      }
      progress.text = t("dj.uploadWait");
      progress.pending = false;
    } catch (error) {
      progress.text = error.message || t("dj.uploadError");
      progress.pending = false;
    }
    draw();
  }
  v.append(hello, log, h("div", { class: "dj-bottom" }, chips, form));
  draw();
  if (djPending) {
    const text = djPending;
    djPending = null;
    setTimeout(() => send(text), 250);
  }
  return v;
}

// ------------------------------------------------------------------ ADD (owner)
function openBot() {
  const url = `https://t.me/${CONFIG.botUsername}`;
  haptic("medium");
  if (tg) tg.openTelegramLink(url);
  else window.open(url, "_blank", "noopener");
}

export function viewAdd() {
  const v = h("div", { class: "view" });
  v.append(topbar(t("add.title"), { back: true }));
  const body = h("div", { class: "pad add-page" }, h("div", { class: "spinner" }));
  v.append(body);
  ownerMode().then((ok) => {
    if (!ok) {
      body.replaceChildren(h("div", { class: "empty" }, h("div", { class: "big-ico", html: icon("user", 56) }),
        h("h3", null, t("add.ownerOnly")), h("p", null, t("add.ownerOnlyDesc")), h("a", { class: "btn", href: "#/" }, t("common.homeBtn"))));
      return;
    }
    body.replaceChildren(
      h("h1", { class: "add-title" }, t("add.title")),
      h("p", { class: "muted add-sub" }, t("add.sub", { bot: CONFIG.botUsername })),
      h("ol", { class: "add-steps" },
        [["upload", "add.step1"], ["sparkles", "add.step2"], ["note", "add.step3"]].map(([ico, key]) =>
          h("li", null, h("span", { class: "add-ico", html: icon(ico, 20) }), h("span", null, t(key))))),
      h("button", { class: "btn accent add-open", onclick: openBot, html: `${icon("send", 18)}<span>${t("add.openBot")}</span>` }),
      h("p", { class: "muted add-tip" }, t("add.formats")));
  });
  return v;
}

export function viewNotFound(msg = t("page.notFound")) {
  const v = h("div", { class: "view" });
  v.append(topbar("", { back: true }), h("div", { class: "empty" }, h("h3", null, msg), h("a", { class: "btn", href: "#/" }, t("common.homeBtn"))));
  return v;
}
