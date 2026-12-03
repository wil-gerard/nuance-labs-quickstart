// The event log beside the video: one row per event, newest first.
// Click a row to see its full payload.

const logEl = document.querySelector<HTMLDivElement>("#log")!;

const MAX_LOG_ROWS = 300;

export type LogTag = "lifecycle" | "nuance_live" | "tool" | "error";

export function log(tag: LogTag, event: Record<string, unknown>) {
  const { type = "event", ...rest } = event;
  const hasData = Object.keys(rest).length > 0;

  const row = document.createElement("details");
  const summary = document.createElement("summary");
  const time = document.createElement("span");
  time.className = "time";
  time.textContent = `${new Date().toLocaleTimeString()} `;
  const tagEl = document.createElement("span");
  tagEl.className = `tag tag-${tag}`;
  tagEl.textContent = tag;
  summary.append(time, tagEl, ` ${type}${hasData ? "  " + JSON.stringify(rest) : ""}`);
  row.append(summary);

  if (hasData) {
    row.dataset.hasData = "";
    const pre = document.createElement("pre");
    pre.textContent = JSON.stringify(rest, null, 2);
    row.append(pre);
  } else {
    summary.addEventListener("click", (e) => e.preventDefault());
  }

  logEl.prepend(row);
  if (logEl.children.length > MAX_LOG_ROWS) logEl.lastElementChild?.remove();
}
