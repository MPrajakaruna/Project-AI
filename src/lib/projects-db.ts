import type { Project, ProjectAttachment } from "@/types";
import { isSupabaseConfigured, supabase } from "@/lib/supabase";

function isUuid(value: string): boolean {
  return /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(value.trim());
}

function memberIdsForDb(project: Project, ownerUuid: string): string[] {
  const fromProject = project.memberIds.filter(isUuid);
  const set = new Set(fromProject);
  set.add(ownerUuid);
  return Array.from(set);
}

/** Postgres / PostgREST often rejects multi‑MB jsonb rows; keep uploads small enough to persist. */
const MAX_ATTACHMENT_DATA_URL_CHARS = 400_000;

function shrinkAttachmentForDb(a: ProjectAttachment | null | undefined): ProjectAttachment | null {
  if (!a) return null;
  const url = a.dataUrl ?? "";
  if (url.length <= MAX_ATTACHMENT_DATA_URL_CHARS) return a;
  return {
    ...a,
    dataUrl:
      "data:text/plain;charset=utf-8," +
      encodeURIComponent(
        `[Attachment omitted — file was too large for the database row (${Math.round(url.length / 1024)} KB). Keep a copy locally or re-upload from the project page.]`,
      ),
  };
}

function projectRow(project: Project, ownerUuid: string) {
  return {
    id: project.id,
    name: project.name,
    description: project.description ?? "",
    status: project.status,
    progress: project.progress,
    start_date: project.startDate,
    end_date: project.endDate,
    customer_name: project.customerName ?? null,
    customer_mobile: project.customerMobile ?? null,
    delivery_date: project.deliveryDate?.trim() ? project.deliveryDate : null,
    project_price: project.projectPrice ?? null,
    advance_payment_amount: project.advancePaymentAmount ?? null,
    advance_payment_evidence: shrinkAttachmentForDb(project.advancePaymentEvidence ?? null),
    proposal_document: shrinkAttachmentForDb(project.proposalDocument ?? null),
    digital_receipt: project.digitalReceipt ?? null,
    hold_reason: project.holdReason ?? null,
    hold_at: project.holdAt ?? null,
    owner_id: ownerUuid,
    profile_id: ownerUuid,
    member_ids: memberIdsForDb(project, ownerUuid),
    created_at: project.createdAt,
    updated_at: project.updatedAt,
  };
}

/** Insert a project row into Supabase (`public.projects`). Skips when env missing or owner is not a profile UUID. */
export async function insertProjectRecord(project: Project): Promise<
  { ok: true } | { ok: false; skipped: true } | { ok: false; message: string }
> {
  if (!isSupabaseConfigured) {
    return { ok: false, skipped: true };
  }

  if (!isUuid(project.ownerId)) {
    return {
      ok: false,
      message:
        "Your session is not linked to a database profile (invalid user id). Sign out and sign in with your registered email so projects can sync.",
    };
  }

  const ownerUuid = project.ownerId.trim();

  const row = projectRow(project, ownerUuid);

  const { error } = await supabase.from("projects").upsert(row, { onConflict: "id" });

  if (error) {
    const hint =
      /profile_id|column/.test(error.message)
        ? " Run sql/fix-projects-create-alignment.sql in the Supabase SQL editor so public.projects has profile_id populated."
        : "";
    return { ok: false, message: `${error.message}${hint}` };
  }

  return { ok: true };
}
