import { ApiError, createNuanceConversation, type ToolCall } from "@nuancelabs/js-sdk";

const video = document.querySelector<HTMLVideoElement>("#avatar-video")!;
const selfVideo = document.querySelector<HTMLVideoElement>("#self-video")!;
const audio = document.querySelector<HTMLAudioElement>("#avatar-audio")!;
const status = document.querySelector<HTMLSpanElement>("#status")!;
const logEl = document.querySelector<HTMLDivElement>("#log")!;
const personaSelect = document.querySelector<HTMLSelectElement>("#persona")!;
const instructionsInput = document.querySelector<HTMLTextAreaElement>("#instructions")!;
const toolsToggle = document.querySelector<HTMLInputElement>("#tools")!;
const callBtn = document.querySelector<HTMLButtonElement>("#call")!;
const micBtn = document.querySelector<HTMLButtonElement>("#mic")!;
const cameraBtn = document.querySelector<HTMLButtonElement>("#camera")!;
const errorEl = document.querySelector<HTMLParagraphElement>("#error")!;
const noteEl = document.querySelector<HTMLElement>("#note")!;
const noteTitle = document.querySelector<HTMLHeadingElement>("#note-title")!;
const noteText = document.querySelector<HTMLParagraphElement>("#note-text")!;
const noteClose = document.querySelector<HTMLButtonElement>("#note-close")!;

// The persona, system prompt and tools setting go to server/token.ts, which bakes them into the token.
const OPENING_INSTRUCTIONS = "Greet the user and ask how you can help.";

const MAX_LOG_ROWS = 300;
const MAX_NOTE_CHARS = 280;

// One row per event, newest first. Click a row to see its full payload.
function log(tag: "lifecycle" | "nuance_live" | "tool" | "error", event: Record<string, unknown>) {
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

const conversation = createNuanceConversation({
  // Called on each connect(), so the page's settings apply to the next call.
  token: async () => {
    const res = await fetch("/api/nuance-token", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        persona_id: personaSelect.value,
        system_prompt: instructionsInput.value,
        tools: toolsToggle.checked,
      }),
    });
    const text = await res.text();
    let body: unknown = null;
    try {
      body = JSON.parse(text);
    } catch {
      // Not JSON, such as the dev route's own plain-text errors.
    }
    if (!res.ok) {
      // Same error type the SDK throws, so one handler covers both.
      const detail = (body as { detail?: unknown } | null)?.detail;
      throw new ApiError(res.status, typeof detail === "string" ? detail : text, body);
    }
    const { token, warnings } = body as { token: string; warnings?: string[] };
    // Nuance lists anything to change in how you mint tokens, such as a dropped tool.
    if (warnings?.length) log("error", { type: "token.warnings", warnings });
    return token;
  },
});

let inCall = false;
// Mic and camera controls appear once each device has actually started,
// so they never flash "Unmute" / "Turn on" while the call is still joining.
let micReady = false;
let cameraReady = false;

function showError(message: string) {
  errorEl.textContent = message;
}

// A plain sentence for the errors a first run is likely to hit; the raw error is in the log.
function describeError(err: unknown): string {
  if (!(err instanceof ApiError)) return err instanceof Error ? err.message : String(err);
  if (err.code === "credits_spent") {
    const renews = err.renewsAt
      ? ` They renew ${new Date(err.renewsAt).toLocaleString([], { weekday: "short", hour: "numeric", minute: "2-digit" })}.`
      : "";
    return `Out of credits for today.${renews}`;
  }
  if (err.code === "concurrency_limit") {
    return "Another call is still running on this API key. End it, or wait a minute for it to close, then try again.";
  }
  if (err.retryAfterSeconds !== null) {
    return `${err.message} Try again in ${err.retryAfterSeconds} seconds.`;
  }
  return err.message;
}

function hideNote() {
  noteEl.hidden = true;
}

// Runs the show_note tool defined in server/token.ts.
function showNote(call: ToolCall): Record<string, unknown> {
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

function renderState() {
  const state = conversation.state;
  inCall = state === "queued" || state === "connecting" || state === "connected";
  status.textContent = state;
  status.dataset.state = state;
  callBtn.textContent = inCall ? "Hang up" : "Start";
  callBtn.classList.toggle("hang-up", inCall);
  callBtn.disabled = false;
  personaSelect.disabled = inCall;
  instructionsInput.disabled = inCall;
  toolsToggle.disabled = inCall;
  if (!inCall) {
    micReady = cameraReady = false;
    selfVideo.hidden = true;
    hideNote();
  }
  micBtn.hidden = !(state === "connected" && micReady);
  cameraBtn.hidden = !(state === "connected" && cameraReady);
}

function renderMedia() {
  const { isMuted, isVideoEnabled, audioTrack, videoTrack } = conversation.user;
  if (audioTrack && !isMuted) micReady = true;
  if (videoTrack && isVideoEnabled) cameraReady = true;
  const connected = conversation.state === "connected";
  micBtn.hidden = !(connected && micReady);
  cameraBtn.hidden = !(connected && cameraReady);
  micBtn.textContent = isMuted ? "Unmute mic" : "Mute mic";
  micBtn.setAttribute("aria-pressed", String(isMuted));
  cameraBtn.textContent = isVideoEnabled ? "Turn off camera" : "Turn on camera";
  cameraBtn.setAttribute("aria-pressed", String(!isVideoEnabled));
  videoTrack?.attach(selfVideo);
  selfVideo.hidden = !videoTrack || !isVideoEnabled;
}

conversation.onChange((event) => {
  log("lifecycle", event);

  if (event.type === "state-changed") renderState();

  // user and avatar throw once the conversation has ended.
  const ended = conversation.state === "disconnected" || conversation.state === "failed";
  if (event.type === "tracks-changed" && !ended) {
    conversation.avatar.videoTrack?.attach(video);
    conversation.avatar.audioTrack?.attach(audio);
    renderMedia();
  }

  // The persona doesn't speak first, so prompt it to open.
  if (event.type === "avatar-presented") {
    void conversation.sendInterfaceEvent({
      type: "response.create",
      response: { instructions: OPENING_INSTRUCTIONS },
    });
  }

  if (event.type === "session-ended" && (event.message || event.error)) {
    showError(event.message ?? event.error?.message ?? "");
  }
});

conversation.onInterfaceEvent((event) => log("nuance_live", event));

// Every call needs a result, even for a tool the page doesn't know.
conversation.onToolCall((call) => {
  log("tool", { type: call.name, callId: call.callId, arguments: call.arguments });
  const output =
    call.name === "show_note" ? showNote(call) : { error: { message: `Unknown tool ${call.name}` } };
  conversation.sendToolResult(call.callId, output).catch((err: unknown) => {
    log("error", { type: "tool.result", callId: call.callId, error: String(err) });
  });
});

noteClose.addEventListener("click", hideNote);

callBtn.addEventListener("click", () => {
  if (inCall) {
    void conversation.disconnect();
    return;
  }
  showError("");
  callBtn.disabled = true;
  personaSelect.disabled = true;
  instructionsInput.disabled = true;
  toolsToggle.disabled = true;
  // connect() must run from a user gesture so the browser allows audio.
  conversation.connect().catch((err: unknown) => {
    log("error", {
      type: String(err),
      ...(err instanceof ApiError && { status: err.status, code: err.code, body: err.body }),
    });
    showError(describeError(err));
    renderState();
  });
});

micBtn.addEventListener("click", async () => {
  const user = conversation.user;
  await (user.isMuted ? user.unmuteAudio() : user.muteAudio());
  renderMedia();
});

cameraBtn.addEventListener("click", async () => {
  const user = conversation.user;
  await (user.isVideoEnabled ? user.disableVideo() : user.enableVideo());
  renderMedia();
});
