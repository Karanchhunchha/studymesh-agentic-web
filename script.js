// StudyMesh page logic: the notes corpus, search, quiz generation and bookmarks.
// This module is DOM-free so the same code runs in the browser (through
// site-actions.js and page.js) and in the Node test suite. script.js is the single
// source of page state: the assistant's actions and the page's own buttons call the
// same App.page methods.
import NOTES from "./data/notes.json" with { type: "json" };

/**
 * The page object for StudyMesh: notes, bookmarks and the operations on them.
 */
class StudyMeshPage {
  constructor() {
    this.notes = NOTES;
    this.bookmarks = [];
  }

  /**
   * Return the titles of every note in the corpus.
   *
   * :return: A list of note titles.
   */
  noteTitles() {
    return this.notes.map((note) => note.title);
  }

  /**
   * Search the notes corpus for a topic.
   *
   * Scores each note by keyword, title and body matches against the query terms and
   * returns the best one. This is the grounding source for every agent answer: agents
   * may only state facts that come back from here.
   *
   * :param query: The topic or keywords to search for.
   * :return: {found: true, id, title, subject, summary, keyPoints} for the best
   *   note, or {found: false, coveredTopics} when nothing matches.
   */
  searchNotes(query) {
    // Stopwords carry no topic signal; dropping them lets the coverage rule
    // below judge the query's real content terms, including when a model
    // passes a whole sentence as the query.
    const STOPWORDS = new Set([
      "explain", "from", "my", "the", "a", "an", "what", "do", "does", "is",
      "are", "about", "say", "says", "me", "on", "in", "of", "to", "and",
      "or", "how", "can", "you", "your", "please", "give", "tell", "with",
      "for", "it", "its", "this", "that", "notes", "note",
    ]);
    const terms = String(query || "")
      .toLowerCase()
      .split(/[^a-z0-9+#]+/)
      .filter((term) => term.length > 1 && !STOPWORDS.has(term));
    // Whole-word matching (with simple plural tolerance). Substring matching
    // was rejected: it made unrelated words match inside longer ones.
    const wordsOf = (text) => new Set(
      String(text).toLowerCase().split(/[^a-z0-9+#]+/).filter(Boolean),
    );
    const hits = (words, term) => words.has(term) || words.has(`${term}s`)
      || (term.endsWith("s") && words.has(term.slice(0, -1)));
    let best = null;
    let bestScore = 0;
    for (const note of this.notes) {
      const titleWords = wordsOf(note.title);
      const keywordWords = wordsOf(note.keywords.join(" "));
      const bodyWords = wordsOf(
        `${note.subject || ""} ${note.summary} ${note.keyPoints.join(" ")}`,
      );
      let score = 0;
      let matched = 0;
      for (const term of terms) {
        const inTitle = hits(titleWords, term);
        const inKeywords = hits(keywordWords, term);
        const inBody = hits(bodyWords, term);
        if (inTitle) score += 3;
        if (inKeywords) score += 2;
        if (inBody) score += 1;
        if (inTitle || inKeywords || inBody) matched += 1;
      }
      // Coverage rule: more than half of the query's content terms must hit
      // the note. One shared word is not evidence — "quantum" appears in the
      // scheduling note ("time quantum") but "quantum chromodynamics" is not
      // about scheduling, and the found=false honesty path depends on this.
      if (score > bestScore && matched * 2 > terms.length) {
        best = note;
        bestScore = score;
      }
    }
    // A lone weak hit is not evidence either: require a real score.
    if (!best || bestScore < 2) {
      return { found: false, coveredTopics: this.noteTitles() };
    }
    return {
      found: true,
      id: best.id,
      title: best.title,
      subject: best.subject || "",
      summary: best.summary,
      keyPoints: [...best.keyPoints],
    };
  }

  /**
   * Generate a deterministic multiple-choice quiz from one note.
   *
   * Each question asks which statement about the note's topic is true; the correct
   * option is one of the note's key points and the distractors are key points taken
   * from the other notes, rotated deterministically so the same note always yields
   * the same quiz.
   *
   * :param noteId: The id of the note, as returned by searchNotes.
   * :param count: How many questions, 1 to 4.
   * :return: {ok: true, noteTitle, questions: [{question, options, answerIndex}]} or
   *   {ok: false, reason} for an unknown note id.
   */
  makeQuiz(noteId, count = 3) {
    const note = this.notes.find((candidate) => candidate.id === noteId);
    if (!note) {
      return { ok: false, reason: `No note with id "${noteId}" exists in the corpus.` };
    }
    const wanted = Math.max(1, Math.min(4, Math.trunc(count) || 3));
    const others = this.notes.filter((candidate) => candidate.id !== noteId);
    const questions = [];
    for (let i = 0; i < Math.min(wanted, note.keyPoints.length); i += 1) {
      const correct = note.keyPoints[i];
      const distractors = [];
      for (let j = 0; j < 2 && others.length > 0; j += 1) {
        const source = others[(i + j) % others.length];
        distractors.push(source.keyPoints[(i + j) % source.keyPoints.length]);
      }
      const answerIndex = i % (distractors.length + 1);
      const options = [...distractors];
      options.splice(answerIndex, 0, correct);
      questions.push({
        question: `Which of the following is true about ${note.title}?`,
        options,
        answerIndex,
      });
    }
    return { ok: true, noteTitle: note.title, questions };
  }

  /**
   * Save a topic to the visitor's bookmark list.
   *
   * :param topic: The topic text to bookmark.
   * :return: {ok: true, bookmarks} with the full list, or {ok: false, reason} when
   *   the topic is empty.
   */
  saveBookmark(topic) {
    const clean = String(topic || "").trim();
    if (!clean) {
      return { ok: false, reason: "A topic is needed to save a bookmark." };
    }
    if (!this.bookmarks.some((saved) => saved.toLowerCase() === clean.toLowerCase())) {
      this.bookmarks.push(clean);
    }
    return { ok: true, bookmarks: [...this.bookmarks] };
  }

  /**
   * Remove a topic from the visitor's bookmark list (the page's own remove
   * button calls this; it is deliberately not an agent action).
   *
   * :param topic: The bookmark text to remove, matched case-insensitively.
   * :return: {ok: true, bookmarks} with the remaining list.
   */
  removeBookmark(topic) {
    const clean = String(topic || "").trim().toLowerCase();
    this.bookmarks = this.bookmarks.filter((saved) => saved.toLowerCase() !== clean);
    return { ok: true, bookmarks: [...this.bookmarks] };
  }
}

/**
 * The one page object the whole site shares.
 */
export const App = {
  page: new StudyMeshPage(),
};
