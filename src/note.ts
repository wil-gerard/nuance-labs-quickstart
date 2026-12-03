// The show_note tool's card on the video. The tool itself is defined in server/token.ts.

import type { ToolCall } from "@nuancelabs/js-sdk";

const noteEl = document.querySelector<HTMLElement>("#note")!;
const noteTitle = document.querySelector<HTMLHeadingElement>("#note-title")!;
const noteText = document.querySelector<HTMLParagraphElement>("#note-text")!;
const noteClose = document.querySelector<HTMLButtonElement>("#note-close")!;

const MAX_NOTE_CHARS = 280;

export function hideNote() {
  noteEl.hidden = true;
}

// Runs one show_note call and returns its result for sendToolResult.
export function showNote(call: ToolCall): Record<string, unknown> {
  const title = call.arguments?.title;
  const text = call.arguments?.text;
  // The persona fills in the arguments, so check them before use.
  if (typeof text !== "string" || !text.trim()) {
    return { error: { message: "text is required" } };
  }
  noteTitle.textContent = typeof title === "string" ? title : "";
  noteText.textContent = text.slice(0, MAX_NOTE_CHARS);
  noteEl.hidden = false;
  return { shown: true };
}

noteClose.addEventListener("click", hideNote);
