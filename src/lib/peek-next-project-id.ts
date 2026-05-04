import type { Project } from "@/types";

/** Union local + remote project rows so the next PJ#### does not collide with Supabase. */
export function mergeProjectPoolsForNextRef(local: Project[], remote?: Project[] | null): Project[] {
  const map = new Map<string, Project>();
  for (const p of local) map.set(p.id, p);
  for (const p of remote ?? []) {
    if (!map.has(p.id)) map.set(p.id, p);
  }
  return Array.from(map.values());
}

/** Next human-readable project id: PJ0001, PJ0002, … (based on existing PJ + digits ids). */
export function peekNextProjectReferenceId(projects: Project[]): string {
  let max = 0;
  let hasAny = false;
  for (const p of projects) {
    const m = /^PJ(\d+)$/i.exec(p.id.trim());
    if (m) {
      const n = parseInt(m[1], 10);
      if (!Number.isNaN(n)) {
        hasAny = true;
        max = Math.max(max, n);
      }
    }
  }
  const next = hasAny ? max + 1 : 1;
  return `PJ${String(next).padStart(4, "0")}`;
}
