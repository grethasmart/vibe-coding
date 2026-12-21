const urlEl = document.getElementById("page-url");
const wordsEl = document.getElementById("stat-words");
const readEl = document.getElementById("stat-read");
const linksEl = document.getElementById("stat-links");
const imagesEl = document.getElementById("stat-images");
const missingAltEl = document.getElementById("stat-missing-alt");
const altCardEl = document.getElementById("alt-card");
const altHintEl = document.getElementById("alt-hint");
const refreshBtn = document.getElementById("refresh-btn");
const noteBox = document.getElementById("note-box");
const saveStatus = document.getElementById("save-status");
const clearBtn = document.getElementById("clear-btn");

let currentNoteKey = null;
let saveTimer = null;

function cleanUrl(rawUrl) {
  try {
    const u = new URL(rawUrl);
    u.hash = "";
    return u.toString();
  } catch {
    return rawUrl || "";
  }
}

function resetStats(message) {
  urlEl.textContent = message;
  wordsEl.textContent = "—";
  readEl.textContent = "—";
  linksEl.textContent = "—";
  imagesEl.textContent = "—";
  missingAltEl.textContent = "—";
  altCardEl.classList.remove("warning", "good");
  altHintEl.textContent = "Screen-reader accessibility check";
}

function loadNoteForKey(key) {
  if (!key) {
    noteBox.value = "";
    saveStatus.textContent = "";
    return;
  }
  chrome.storage.local.get([key], (result) => {
    noteBox.value = result[key] || "";
    saveStatus.textContent = noteBox.value ? "Loaded" : "";
  });
}

async function inspectActiveTab() {
  const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
  if (!tab || !tab.url || (!tab.url.startsWith("http://") && !tab.url.startsWith("https://"))) {
    currentNoteKey = null;
    resetStats("Open a regular website to inspect stats");
    loadNoteForKey(null);
    return;
  }

  const pageKey = cleanUrl(tab.url);
  currentNoteKey = `note:${pageKey}`;
  urlEl.textContent = pageKey;
  loadNoteForKey(currentNoteKey);

  try {
    const results = await chrome.scripting.executeScript({
      target: { tabId: tab.id },
      func: () => {
        const text = (document.body?.innerText || "").trim();
        const words = text ? text.split(/\s+/).length : 0;
        const readMinutes = Math.max(1, Math.ceil(words / 200));
        const links = document.querySelectorAll("a[href]").length;
        const imgs = Array.from(document.querySelectorAll("img"));
        const missingAlt = imgs.filter((img) => {
          const alt = img.getAttribute("alt");
          return alt === null || alt.trim() === "";
        }).length;

        return { words, readMinutes, links, images: imgs.length, missingAlt };
      }
    });

    const stats = results?.[0]?.result;
    if (!stats) return;

    wordsEl.textContent = stats.words.toLocaleString();
    readEl.textContent = `${stats.readMinutes} min`;
    linksEl.textContent = stats.links.toLocaleString();
    imagesEl.textContent = stats.images.toLocaleString();
    missingAltEl.textContent = stats.missingAlt.toLocaleString();

    altCardEl.classList.remove("warning", "good");
    if (stats.missingAlt > 0) {
      altCardEl.classList.add("warning");
      altHintEl.textContent = "Needs alt descriptions";
    } else if (stats.images > 0) {
      altCardEl.classList.add("good");
      altHintEl.textContent = "All images have alt text";
    } else {
      altHintEl.textContent = "No images on this page";
    }
  } catch (err) {
    resetStats("Cannot read this page");
  }
}

noteBox.addEventListener("input", () => {
  if (!currentNoteKey) return;
  saveStatus.textContent = "Saving...";
  clearTimeout(saveTimer);
  saveTimer = setTimeout(() => {
    chrome.storage.local.set({ [currentNoteKey]: noteBox.value }, () => {
      saveStatus.textContent = "Saved";
    });
  }, 250);
});

clearBtn.addEventListener("click", () => {
  if (!currentNoteKey) return;
  noteBox.value = "";
  chrome.storage.local.remove([currentNoteKey], () => {
    saveStatus.textContent = "Cleared";
  });
});

refreshBtn.addEventListener("click", inspectActiveTab);

chrome.tabs.onActivated.addListener(inspectActiveTab);
chrome.tabs.onUpdated.addListener((tabId, changeInfo) => {
  if (changeInfo.status === "complete") {
    inspectActiveTab();
  }
});

inspectActiveTab();