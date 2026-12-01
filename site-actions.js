// Registers StudyMesh's operations with the agent runtime.
// agent-manifest.json loads this module through "actions.module". Only the names in
// "actions.agentTools" become model tools, called website_<name>.
//
// Each action wraps a method on App.page, the page object script.js exports, so the
// assistant and the page's own buttons share one set of rules. This module imports
// script.js by the same URL index.html loads it from, so both use the same page state.
import { App } from "./script.js";

/**
 * Describes StudyMesh's operations as actions the agents can call.
 *
 * The runtime checks arguments against inputSchema before execute runs. Operations
 * refuse bad input by returning {ok: false, reason} and change nothing then.
 */
export class SiteActions {
  /**
   * Optional page-registered confirmation for write actions, per spec §3.1 ("show
   * the user destination + arguments before any write/irreversible operation").
   * The reference runtime only routes "irreversible" actions through its own
   * confirmWebsiteActions gate, so the page registers this hook for its plain
   * writes: site.js sets it to a dialog that shows the destination and arguments.
   * Null in tests and other non-interactive contexts, where writes run directly.
   *
   * Signature: async ({action, destination, arguments}) => true to allow the
   * write, false to refuse it (nothing is saved then).
   */
  static writeConfirmation = null;
  /**
   * Register every site action with the runtime.
   *
   * :param actions: The runtime registry facade with a register(definition) method.
   */
  static registerActions(actions) {
    actions.register(SiteActions.searchNotesAction());
    actions.register(SiteActions.makeQuizAction());
    actions.register(SiteActions.saveBookmarkAction());
  }

  /**
   * Describe the read action that searches the notes corpus.
   *
   * :return: The action definition.
   */
  static searchNotesAction() {
    return {
      name: "search_notes",
      description: "Search this website's study-notes corpus for a topic. Returns the best-matching note with its title, summary and key points, or found false with the list of topics the notes do cover. Call it before answering any study question: answers may only use facts from its results.",
      effect: "read",
      inputSchema: {
        type: "object",
        additionalProperties: false,
        required: ["query"],
        properties: {
          query: {
            type: "string",
            description: "The topic or keywords to search the notes for.",
          },
        },
      },
      execute: SiteActions.searchNotes,
    };
  }

  /**
   * Search the corpus through the page object.
   *
   * :param args: The validated tool arguments, with a query.
   * :return: The search result as plain JSON data.
   */
  static searchNotes(args) {
    return App.page.searchNotes(args.query);
  }

  /**
   * Describe the read action that builds a practice quiz from one note.
   *
   * :return: The action definition.
   */
  static makeQuizAction() {
    return {
      name: "make_quiz",
      description: "Generate a short multiple-choice practice quiz from one note in the corpus, using the note id from website_search_notes. Returns the questions with options and an answer index for each. Generating a quiz changes nothing on the page.",
      effect: "read",
      inputSchema: {
        type: "object",
        additionalProperties: false,
        required: ["note_id"],
        properties: {
          note_id: {
            type: "string",
            description: "The id of the note to quiz on, from website_search_notes.",
          },
          count: {
            type: "integer",
            minimum: 1,
            maximum: 4,
            description: "How many questions to generate. Defaults to 3.",
          },
        },
      },
      execute: SiteActions.makeQuiz,
    };
  }

  /**
   * Build the quiz through the page object.
   *
   * :param args: The validated tool arguments, with note_id and an optional count.
   * :return: The quiz as plain JSON data, or ok false with a reason.
   */
  static makeQuiz(args) {
    return App.page.makeQuiz(args.note_id, args.count ?? 3);
  }

  /**
   * Describe the write action that saves a topic bookmark.
   *
   * :return: The action definition.
   */
  static saveBookmarkAction() {
    return {
      name: "save_bookmark",
      description: "Save a study topic to the visitor's bookmark list on this website, shown on the page. Call it only when the visitor asks to save or bookmark a topic. Returns the full bookmark list, or ok false with a reason.",
      effect: "write",
      inputSchema: {
        type: "object",
        additionalProperties: false,
        required: ["topic"],
        properties: {
          topic: {
            type: "string",
            description: "The topic to bookmark, in the visitor's words.",
          },
        },
      },
      execute: SiteActions.saveBookmark,
    };
  }

  /**
   * Save the bookmark through the page object, after the page's write
   * confirmation when one is registered (see SiteActions.writeConfirmation).
   *
   * :param args: The validated tool arguments, with a topic.
   * :return: The bookmark result as plain JSON data, or ok false with the
   *   refusal reason when the visitor declines the confirmation.
   */
  static async saveBookmark(args) {
    if (typeof SiteActions.writeConfirmation === "function") {
      const approved = await SiteActions.writeConfirmation({
        action: "save_bookmark",
        destination: "This page's Bookmarks list",
        arguments: { topic: args.topic },
      });
      if (!approved) {
        return {
          ok: false,
          reason: "The visitor declined the confirmation, so the bookmark was not saved.",
        };
      }
    }
    return App.page.saveBookmark(args.topic);
  }
}

export function registerActions(actions) {
  SiteActions.registerActions(actions);
}
