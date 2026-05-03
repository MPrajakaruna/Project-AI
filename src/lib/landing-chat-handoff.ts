/**
 * Persists the marketing hero "preview" chat so after sign-in / register
 * the same message + AI reply replay can open in /app/chat (Home).
 */
const STORAGE_KEY = "projectai:landing-chat-pending";

export type LandingChatReplayResponse = {
  content: string;
  tasks: { title: string; priority: "low" | "medium" | "high" | "urgent"; due: string }[];
};

export type LandingChatReplayPayload = {
  initialMessage: string;
  response: LandingChatReplayResponse;
};

export function setPendingLandingChat(payload: LandingChatReplayPayload): void {
  try {
    sessionStorage.setItem(STORAGE_KEY, JSON.stringify(payload));
  } catch {
    // ignore quota / private mode
  }
}

export function hasPendingLandingChat(): boolean {
  try {
    return !!sessionStorage.getItem(STORAGE_KEY);
  } catch {
    return false;
  }
}

/** Clears queued preview data (e.g. refresh auth page, direct visit, or abandoned handoff). */
export function clearPendingLandingChat(): void {
  try {
    sessionStorage.removeItem(STORAGE_KEY);
  } catch {
    // ignore
  }
}

export function consumePendingLandingChat(): LandingChatReplayPayload | null {
  try {
    const raw = sessionStorage.getItem(STORAGE_KEY);
    if (!raw) return null;
    sessionStorage.removeItem(STORAGE_KEY);
    const parsed = JSON.parse(raw) as LandingChatReplayPayload;
    if (
      typeof parsed?.initialMessage !== "string" ||
      !parsed.response ||
      typeof parsed.response.content !== "string" ||
      !Array.isArray(parsed.response.tasks)
    ) {
      return null;
    }
    return parsed;
  } catch {
    return null;
  }
}
