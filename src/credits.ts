// The "Credits today" meter, fed by /api/nuance-usage (server/usage.ts).
// Credits don't stop a running call: one that runs past zero still finishes and is
// charged, so this meter is the warning to watch.

import { formatUtc } from "./errors.ts";

const creditsEl = document.querySelector<HTMLDivElement>("#credits")!;
const creditsBar = document.querySelector<HTMLDivElement>("#credits-bar")!;
const creditsText = document.querySelector<HTMLParagraphElement>("#credits-text")!;

interface Usage {
  limits: { daily_credits: number };
  credits: { used: number; renews_at: string };
  credit_balance: number;
  available_credits: number;
}

// Updates the meter. Resolves to whether nothing is left, or null when usage
// couldn't load: the meter is informational, so callers shouldn't block on it.
export async function refreshCredits(): Promise<boolean | null> {
  let usage: Usage;
  try {
    const res = await fetch("/api/nuance-usage");
    if (!res.ok) throw new Error(`${res.status} ${await res.text()}`);
    usage = (await res.json()) as Usage;
  } catch (err) {
    creditsText.textContent = "Couldn't load credits.";
    creditsText.title = String(err);
    return null;
  }

  const { limits, credits, credit_balance, available_credits } = usage;
  const daily = limits.daily_credits;
  const left = Math.max(0, available_credits);
  const out = left === 0;
  const low = !out && left <= Math.max(1, Math.ceil(daily * 0.2));
  const renews = formatUtc(credits.renews_at);
  const extra = credit_balance > 0 ? ` (incl. ${credit_balance} extra)` : "";

  creditsEl.dataset.level = out ? "out" : low ? "low" : "ok";
  creditsBar.style.width = `${daily > 0 ? Math.min(100, (credits.used / daily) * 100) : 100}%`;
  creditsText.textContent = out
    ? `None left: ${credits.used} of ${daily} used. Renews ${renews}.`
    : `${left} left${extra} · ${credits.used} of ${daily} used · renews ${renews}`;
  creditsText.title = "";
  return out;
}
