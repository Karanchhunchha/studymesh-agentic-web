// Renders the page's own content (notes and bookmarks) from the same App.page
// object the assistant's actions use, so the page and the agents never disagree.
// Also wires the page's own controls: the notes filter, and per-note quick
// actions that ask the assistant (or bookmark directly) without typing.
import { App } from "./script.js";

const notesList = document.getElementById("notes-list");
const notesEmpty = document.getElementById("notes-empty");
const notesCount = document.getElementById("notes-count");
const filterInput = document.getElementById("notes-filter");
let filterText = "";

/**
 * Send a request to the assistant exactly as if the visitor typed it: fill
 * the chat input and press Send. If the assistant did not load, do nothing —
 * the page's own buttons (bookmark) still work without it.
 *
 * :param text: The request text to send.
 */
function askAssistant(text) {
  const input = document.querySelector("#ns-input");
  const send = document.querySelector("#ns-send");
  if (!input || !send) {
    return;
  }
  document.querySelector("#assistant")?.scrollIntoView({ behavior: "smooth", block: "start" });
  input.value = text;
  input.dispatchEvent(new Event("input", { bubbles: true }));
  send.click();
}

function noteMatches(note) {
  if (!filterText) {
    return true;
  }
  const haystack = `${note.title} ${note.subject || ""} ${note.keywords.join(" ")} ${note.summary}`.toLowerCase();
  return filterText.toLowerCase().split(/\s+/).every((term) => haystack.includes(term));
}

function renderNotes() {
  notesList.textContent = "";
  const visible = App.page.notes.filter(noteMatches);
  const subjects = new Set(App.page.notes.map((note) => note.subject).filter(Boolean));
  notesCount.textContent = filterText
    ? `${visible.length} of ${App.page.notes.length} notes shown`
    : `${App.page.notes.length} notes across ${subjects.size} subjects — the assistant may only answer from these.`;
  notesEmpty.hidden = visible.length > 0;
  for (const note of visible) {
    const card = document.createElement("article");
    card.className = "note-card";
    const title = document.createElement("h3");
    title.textContent = note.title;
    if (note.subject) {
      const chip = document.createElement("span");
      chip.className = "subject-chip";
      chip.textContent = note.subject;
      title.append(chip);
    }
    const summary = document.createElement("p");
    summary.textContent = note.summary;
    const points = document.createElement("ul");
    for (const point of note.keyPoints) {
      const item = document.createElement("li");
      item.textContent = point;
      points.append(item);
    }
    const actions = document.createElement("div");
    actions.className = "card-actions";
    const ask = document.createElement("button");
    ask.type = "button";
    ask.textContent = "Explain this";
    ask.addEventListener("click", () => askAssistant(`Explain ${note.title} from my notes.`));
    const quiz = document.createElement("button");
    quiz.type = "button";
    quiz.textContent = "Quiz me";
    quiz.addEventListener("click", () => askAssistant(`Quiz me on ${note.title}.`));
    const save = document.createElement("button");
    save.type = "button";
    save.textContent = App.page.bookmarks.includes(note.title) ? "Bookmarked ✓" : "Bookmark";
    if (App.page.bookmarks.includes(note.title)) {
      save.classList.add("saved");
    }
    save.addEventListener("click", () => {
      // The visitor's own click is the confirmation; no dialog needed here.
      App.page.saveBookmark(note.title);
      renderBookmarks();
      renderNotes();
    });
    actions.append(ask, quiz, save);
    card.append(title, summary, points, actions);
    notesList.append(card);
  }
}

function renderBookmarks() {
  const list = document.getElementById("bookmarks-list");
  list.textContent = "";
  if (App.page.bookmarks.length === 0) {
    const item = document.createElement("li");
    item.className = "empty";
    item.textContent = "No bookmarks yet. Ask the assistant to save one.";
    list.append(item);
    return;
  }
  for (const topic of App.page.bookmarks) {
    const item = document.createElement("li");
    item.className = "bookmark-chip";
    const label = document.createElement("span");
    label.textContent = topic;
    const remove = document.createElement("button");
    remove.type = "button";
    remove.textContent = "×";
    remove.title = `Remove bookmark “${topic}”`;
    remove.setAttribute("aria-label", `Remove bookmark ${topic}`);
    remove.addEventListener("click", () => {
      App.page.removeBookmark(topic);
      renderBookmarks();
      renderNotes();
    });
    item.append(label, remove);
    list.append(item);
  }
}

filterInput?.addEventListener("input", () => {
  filterText = filterInput.value.trim();
  renderNotes();
});

renderNotes();
renderBookmarks();
// The assistant can change bookmarks at any time; when it does, refresh the
// bookmark list and the cards' Bookmarked state — but only on a real change,
// so the periodic check never rebuilds the page under the visitor.
let lastBookmarksJson = JSON.stringify(App.page.bookmarks);
setInterval(() => {
  const now = JSON.stringify(App.page.bookmarks);
  if (now !== lastBookmarksJson) {
    lastBookmarksJson = now;
    renderBookmarks();
    renderNotes();
  }
}, 1000);
