import { ApiError } from "@nuancelabs/js-sdk";

// Nuance's times are UTC, but some come without an offset; new Date() would read those as local.
export function formatUtc(iso: string): string {
  const date = new Date(/(Z|[+-]\d\d:?\d\d)$/i.test(iso) ? iso : `${iso}Z`);
  return date.toLocaleString([], { weekday: "short", hour: "numeric", minute: "2-digit" });
}

// A plain sentence for the errors a first run is likely to hit; the raw error goes to the log.
export function describeError(err: unknown): string {
  if (!(err instanceof ApiError)) return err instanceof Error ? err.message : String(err);
  if (err.code === "credits_spent") {
    const renews = err.renewsAt ? ` They renew ${formatUtc(err.renewsAt)}.` : "";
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
