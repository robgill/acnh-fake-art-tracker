"use strict";

const STORAGE_KEY = "redd-art-donated";
const PHOTO_KEY = "redd-art-photos";

function artworkMatches(art, query) {
  const fold = (value) =>
    String(value || "")
      .normalize("NFD")
      .replace(/[\u0300-\u036f]/g, "")
      .toLowerCase();
  const norm = (value) => fold(value).replace(/[-'’]/g, " ").replace(/\s+/g, " ").trim();
  const artistName = String(art.artist || "").split(",")[0];
  const hay = norm([art.name, art.basedOn, artistName, art.type, art.tell].filter(Boolean).join(" "));
  const q = norm(query);
  if (!q) return true;
  if (hay.includes(q)) return true;
  return q.split(" ").filter(Boolean).every((token) => hay.includes(token));
}

let art = [];
let byId = new Map();
let donated = loadDonated();
let ready = false;
let lastFocus = null;

const searchForm = document.querySelector(".search");
const searchInput = document.getElementById("q");
const clearBtn = document.getElementById("clear");
const showDonated = document.getElementById("show-donated");
const progress = document.getElementById("progress");
const empty = document.getElementById("empty");
const list = document.getElementById("list");
const backupBox = document.getElementById("backup-text");
const backupStatus = document.getElementById("backup-status");
const lightbox = document.getElementById("lightbox");
const lightboxImg = document.getElementById("lightbox-img");
const lightboxCaption = document.getElementById("lightbox-caption");
const lightboxClose = document.getElementById("lightbox-close");

function loadDonated() {
  try {
    const parsed = JSON.parse(localStorage.getItem(STORAGE_KEY) || "[]");
    const ids = Array.isArray(parsed) ? parsed : parsed && parsed.donated;
    if (!Array.isArray(ids)) return new Set();
    return new Set(ids.filter((id) => typeof id === "string"));
  } catch (err) {
    return new Set();
  }
}

function saveDonated() {
  const ids = [...donated].filter((id) => byId.has(id)).sort();
  donated = new Set(ids);
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(ids));
  } catch (err) {
    // Private mode can refuse storage. The list still updates for this visit.
  }
}

function esc(value) {
  return String(value == null ? "" : value)
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

function shortArtist(artist) {
  const text = String(artist || "");
  const comma = text.indexOf(",");
  return comma === -1 ? text : text.slice(0, comma);
}

function photoSource() {
  const picked = document.querySelector('input[name="photos"]:checked');
  return picked && picked.value === "ign" ? "ign" : "nookipedia";
}

function imageChoice(item, kind) {
  const local = kind === "fake" ? item.fakeImage : item.realImage;
  const remote = kind === "fake" ? item.ignFake : item.ignReal;
  if (photoSource() === "ign" && remote) return { src: remote, fallback: local || "" };
  return { src: local, fallback: "" };
}

function figureHtml(src, fallback, label, name, eager) {
  const alt = label + " " + name;
  const cap = label === "Fake" ? "cap cap-fake" : "cap cap-real";
  const remote = /^https?:/i.test(src);
  return (
    "<figure><button type=\"button\" class=\"zoom\" data-zoom=\"" +
    esc(src) +
    "\" data-alt=\"" +
    esc(alt) +
    "\" data-fallback=\"" +
    esc(fallback) +
    "\" aria-label=\"" +
    esc("Enlarge " + alt) +
    "\"><img src=\"" +
    esc(src) +
    "\" alt=\"\" decoding=\"async\" loading=\"" +
    (eager ? "eager" : "lazy") +
    "\"" +
    (fallback ? " data-fallback=\"" + esc(fallback) + "\"" : "") +
    (remote ? " referrerpolicy=\"no-referrer\"" : "") +
    "></button><figcaption class=\"" +
    cap +
    "\">" +
    esc(label) +
    "</figcaption></figure>"
  );
}

function cardHtml(item, index) {
  const on = donated.has(item.id);
  const real = imageChoice(item, "real");
  const figures = [figureHtml(real.src, real.fallback, "Real", item.name, index < 2)];
  if (item.hasForgery && (item.fakeImage || item.ignFake)) {
    const fake = imageChoice(item, "fake");
    if (fake.src) figures.push(figureHtml(fake.src, fake.fallback, "Fake", item.name, index < 2));
  }
  const note = item.hasForgery
    ? "<p class=\"tell\">" + esc(item.tell) + "</p>"
    : "<p class=\"safe\">Safe \u2013 always genuine</p>";
  const kind = item.type === "statue" ? "Statue" : "Painting";
  const based = [kind, item.basedOn, shortArtist(item.artist)].filter(Boolean).join(" · ");
  return (
    "<article class=\"card" +
    (on ? " is-donated" : "") +
    "\" data-id=\"" +
    esc(item.id) +
    "\"><h2>" +
    esc(item.name) +
    "</h2><p class=\"based\">" +
    esc(based) +
    "</p><div class=\"compare" +
    (item.hasForgery ? "" : " single") +
    "\">" +
    figures.join("") +
    "</div>" +
    note +
    "<label class=\"donate\"><input type=\"checkbox\" data-donate=\"" +
    esc(item.id) +
    "\"" +
    (on ? " checked" : "") +
    "><span class=\"switch\" aria-hidden=\"true\"></span><span>Donated</span></label></article>"
  );
}

function updateProgress() {
  let count = 0;
  for (const item of art) {
    if (donated.has(item.id)) count += 1;
  }
  progress.textContent = count + " / " + art.length + " donated";
}

function emptyMessage(query, matched) {
  if (matched > 0) {
    return query
      ? "Those matches are marked donated. Turn on Show donated to see them."
      : "Every piece is marked donated. Turn on Show donated to see them.";
  }
  return "No artworks match that name.";
}

function syncClear() {
  clearBtn.hidden = searchInput.value.length === 0;
}

function applyFilters() {
  if (!ready) return;
  const query = searchInput.value;
  const show = showDonated.checked;
  let matched = 0;
  let shown = 0;
  for (const card of list.querySelectorAll(".card")) {
    const item = byId.get(card.getAttribute("data-id"));
    const match = artworkMatches(item, query);
    if (match) matched += 1;
    const visible = match && (show || !donated.has(item.id));
    card.hidden = !visible;
    if (visible) shown += 1;
  }
  empty.textContent = shown > 0 ? "" : emptyMessage(query.trim(), matched);
  updateProgress();
  syncClear();
}

function buildList() {
  list.innerHTML = art.map((item, index) => cardHtml(item, index)).join("");
  applyFilters();
}

function syncDonateControls() {
  for (const input of list.querySelectorAll("[data-donate]")) {
    const on = donated.has(input.getAttribute("data-donate"));
    input.checked = on;
    input.closest(".card").classList.toggle("is-donated", on);
  }
  applyFilters();
}

function currentBackup() {
  return JSON.stringify(
    {
      app: "redds-fake-art-tracker",
      version: 1,
      donated: [...donated].sort(),
    },
    null,
    2
  );
}

function setBackupStatus(message) {
  backupStatus.textContent = message;
}

function restoreFromText(text) {
  let parsed;
  try {
    parsed = JSON.parse(String(text).replace(/^\uFEFF/, "").trim());
  } catch (err) {
    throw new Error("That backup is not valid JSON.");
  }
  const ids = Array.isArray(parsed) ? parsed : parsed && parsed.donated;
  if (!Array.isArray(ids) || ids.some((id) => typeof id !== "string")) {
    throw new Error("That backup is not a list of donated artworks.");
  }
  const kept = [];
  let dropped = 0;
  for (const id of ids) {
    if (byId.has(id)) kept.push(id);
    else dropped += 1;
  }
  donated = new Set(kept);
  saveDonated();
  syncDonateControls();
  const extra = dropped ? " " + dropped + " unknown id" + (dropped === 1 ? "" : "s") + " ignored." : "";
  return "Restored " + kept.length + " donated." + extra;
}

function openLightbox(src, alt, fallback) {
  lastFocus = document.activeElement;
  lightboxImg.onerror = function () {
    if (fallback && lightboxImg.getAttribute("src") !== fallback) lightboxImg.src = fallback;
  };
  lightboxImg.referrerPolicy = /^https?:/i.test(src) ? "no-referrer" : "strict-origin-when-cross-origin";
  lightboxImg.src = src;
  lightboxImg.alt = alt;
  lightboxCaption.textContent = alt;
  lightbox.hidden = false;
  document.body.classList.add("no-scroll");
  lightboxClose.focus();
}

function updatePhotoCredit() {
  const credit = document.getElementById("ign-credit");
  if (credit) credit.hidden = photoSource() !== "ign";
}

function initPhotoSource() {
  let saved = "nookipedia";
  try {
    if (localStorage.getItem(PHOTO_KEY) === "ign") saved = "ign";
  } catch (err) {
    saved = "nookipedia";
  }
  const input = document.querySelector('input[name="photos"][value="' + saved + '"]');
  if (input) input.checked = true;
  updatePhotoCredit();
}

function closeLightbox() {
  if (lightbox.hidden) return;
  lightbox.hidden = true;
  lightboxImg.removeAttribute("src");
  lightboxImg.alt = "";
  document.body.classList.remove("no-scroll");
  if (lastFocus && typeof lastFocus.focus === "function") lastFocus.focus();
}

searchForm.addEventListener("submit", (event) => {
  event.preventDefault();
  searchInput.blur();
});

searchInput.addEventListener("input", () => {
  syncClear();
  applyFilters();
});

clearBtn.addEventListener("click", () => {
  searchInput.value = "";
  syncClear();
  applyFilters();
  searchInput.focus();
});

showDonated.addEventListener("change", applyFilters);

list.addEventListener("change", (event) => {
  const input = event.target.closest("[data-donate]");
  if (!input) return;
  const id = input.getAttribute("data-donate");
  if (input.checked) donated.add(id);
  else donated.delete(id);
  input.closest(".card").classList.toggle("is-donated", input.checked);
  saveDonated();
  applyFilters();
});

list.addEventListener("click", (event) => {
  const button = event.target.closest("[data-zoom]");
  if (!button) return;
  openLightbox(
    button.getAttribute("data-zoom"),
    button.getAttribute("data-alt"),
    button.getAttribute("data-fallback")
  );
});

list.addEventListener(
  "error",
  (event) => {
    const img = event.target;
    if (!img || img.tagName !== "IMG") return;
    const fallback = img.getAttribute("data-fallback");
    if (!fallback || img.dataset.fellback === "1") return;
    img.dataset.fellback = "1";
    img.removeAttribute("referrerpolicy");
    img.src = fallback;
    const button = img.closest("[data-zoom]");
    if (button) button.setAttribute("data-zoom", fallback);
  },
  true
);

for (const input of document.querySelectorAll('input[name="photos"]')) {
  input.addEventListener("change", () => {
    if (!input.checked) return;
    try {
      localStorage.setItem(PHOTO_KEY, input.value);
    } catch (err) {
      // Keep the choice for this visit even if storage is blocked.
    }
    updatePhotoCredit();
    if (ready) buildList();
  });
}

initPhotoSource();

document.getElementById("backup-download").addEventListener("click", () => {
  const text = currentBackup();
  backupBox.value = text;
  const url = URL.createObjectURL(new Blob([text], { type: "application/json" }));
  const link = document.createElement("a");
  link.href = url;
  link.download = "redd-art-backup.json";
  document.body.appendChild(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1500);
  setBackupStatus("Downloaded redd-art-backup.json. The same text is in the box if you need to copy it.");
});

document.getElementById("backup-copy").addEventListener("click", async () => {
  const text = currentBackup();
  backupBox.value = text;
  try {
    await navigator.clipboard.writeText(text);
    setBackupStatus("Copied the backup.");
  } catch (err) {
    backupBox.focus();
    backupBox.select();
    setBackupStatus("Clipboard was blocked. Select the text below and copy it.");
  }
});

document.getElementById("backup-import").addEventListener("click", () => {
  const text = backupBox.value.trim();
  if (!text) {
    setBackupStatus("Paste a backup into the box first.");
    return;
  }
  try {
    setBackupStatus(restoreFromText(text));
  } catch (err) {
    setBackupStatus(err.message || "Could not restore that backup.");
  }
});

document.getElementById("import-file").addEventListener("change", (event) => {
  const file = event.target.files && event.target.files[0];
  event.target.value = "";
  if (!file) return;
  const reader = new FileReader();
  reader.onload = () => {
    const text = String(reader.result || "");
    backupBox.value = text;
    try {
      setBackupStatus(restoreFromText(text));
    } catch (err) {
      setBackupStatus(err.message || "Could not restore that backup.");
    }
  };
  reader.onerror = () => setBackupStatus("Could not read that file.");
  reader.readAsText(file);
});

lightboxClose.addEventListener("click", closeLightbox);
lightbox.addEventListener("click", (event) => {
  if (event.target === lightbox) closeLightbox();
});
document.addEventListener("keydown", (event) => {
  if (event.key === "Escape") closeLightbox();
});

fetch("data/art.json")
  .then((res) => {
    if (!res.ok) throw new Error("status");
    return res.json();
  })
  .then((data) => {
    if (!Array.isArray(data) || data.length === 0) throw new Error("empty");
    art = data;
    byId = new Map(data.map((item) => [item.id, item]));
    ready = true;
    buildList();
  })
  .catch(() => {
    list.innerHTML =
      "<p class=\"error\">Could not load the art list. Open this page once while online, then it works offline.</p>";
  });

if ("serviceWorker" in navigator) {
  navigator.serviceWorker.register("sw.js").catch(() => {});
}
