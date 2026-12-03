// The call: creates the conversation, shows the persona, runs its tool calls, and
// keeps the controls in step. Supporting pieces live beside this file:
// fetch-token.ts (session tokens), note.ts (the show_note card), credits.ts (the meter),
// errors.ts (readable errors) and log.ts (the event log).

import { ApiError, createNuanceConversation } from "@nuancelabs/js-sdk";
import { refreshCredits } from "./credits.ts";
import { describeError } from "./errors.ts";
import { log } from "./log.ts";
import { hideNote, showNote } from "./note.ts";
import { fetchToken } from "./fetch-token.ts";

const video = document.querySelector<HTMLVideoElement>("#avatar-video")!;
const selfVideo = document.querySelector<HTMLVideoElement>("#self-video")!;
const audio = document.querySelector<HTMLAudioElement>("#avatar-audio")!;
const status = document.querySelector<HTMLSpanElement>("#status")!;
const personaSelect = document.querySelector<HTMLSelectElement>("#persona")!;
const instructionsInput = document.querySelector<HTMLTextAreaElement>("#instructions")!;
const toolsToggle = document.querySelector<HTMLInputElement>("#tools")!;
const callBtn = document.querySelector<HTMLButtonElement>("#call")!;
const micBtn = document.querySelector<HTMLButtonElement>("#mic")!;
const cameraBtn = document.querySelector<HTMLButtonElement>("#camera")!;
const errorEl = document.querySelector<HTMLParagraphElement>("#error")!;

const OPENING_INSTRUCTIONS = "Greet the user and ask how you can help.";
// A running call spends credits, so the meter refreshes this often during one.
const CREDITS_REFRESH_MS = 30_000;

const conversation = createNuanceConversation({
  // Called on each connect(), so the page's settings apply to the next call.
  token: () =>
    fetchToken({
      persona_id: personaSelect.value,
      system_prompt: instructionsInput.value,
      tools: toolsToggle.checked,
    }),
});

let inCall = false;
// Mic and camera controls appear once each device has actually started,
// so they never flash "Unmute" / "Turn on" while the call is still joining.
let micReady = false;
let cameraReady = false;
// Start is disabled while the credits meter says nothing is left.
let outOfCredits = false;
// When the call's clock runs out, from the SDK's time-remaining event.
let callEndsAt: number | null = null;

function showError(message: string) {
  errorEl.textContent = message;
}

async function updateCredits() {
  const out = await refreshCredits();
  if (out === null) return;
  outOfCredits = out;
  renderState();
}

function renderStatus() {
  const state = conversation.state;
  let text: string = state;
  if (state === "connected" && callEndsAt !== null) {
    const secs = Math.max(0, Math.round((callEndsAt - Date.now()) / 1000));
    text += ` · ${Math.floor(secs / 60)}:${String(secs % 60).padStart(2, "0")} left`;
  }
  status.textContent = text;
  status.dataset.state = state;
}

function renderState() {
  const state = conversation.state;
  inCall = state === "queued" || state === "connecting" || state === "connected";
  if (!inCall) callEndsAt = null;
  renderStatus();
  callBtn.textContent = inCall ? "Hang up" : "Start";
  callBtn.classList.toggle("hang-up", inCall);
  callBtn.disabled = !inCall && outOfCredits;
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

  if (event.type === "state-changed") {
    renderState();
    // A call that ends has spent its credits; show the new total.
    if (!inCall) void updateCredits();
  }

  // Steps rather than ticks, so the countdown below counts from the latest.
  if (event.type === "time-remaining") {
    callEndsAt = Date.now() + event.secondsRemaining * 1000;
    renderStatus();
  }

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

void updateCredits();
setInterval(() => {
  if (inCall && callEndsAt !== null) renderStatus();
}, 1000);
setInterval(() => {
  if (inCall) void updateCredits();
}, CREDITS_REFRESH_MS);
