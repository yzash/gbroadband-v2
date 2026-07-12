// Server-side runtime configuration derived from env.

export function liveKeyAvailable(): boolean {
  return Boolean(process.env.GEMINI_API_KEY && process.env.GEMINI_API_KEY.trim());
}

export function defaultDemoMode(): "live" | "canned" {
  const requested = (process.env.DEMO_MODE || "").toLowerCase();
  if (requested === "live" && liveKeyAvailable()) return "live";
  return "canned";
}

export function geminiModel(): string {
  return process.env.GEMINI_MODEL || "gemini-2.0-flash";
}

export const WINDOW_THRESHOLD_DEFAULT_HRS = 6; // §6.2 repair-window threshold
