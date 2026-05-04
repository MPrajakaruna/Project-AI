import { supabase } from "@/lib/supabase";

/** Create this bucket in Supabase Dashboard → Storage (public read recommended for `<img src>`). */
export const EMPLOYEE_FILES_BUCKET = "employee-files";

const MAX_BYTES = 5 * 1024 * 1024;
const ALLOWED_MIME = new Set([
  "image/jpeg",
  "image/png",
  "image/webp",
  "image/jpg",
  "application/pdf",
]);

function slugBase(name: string): string {
  const base = name.replace(/\.[^/.]+$/, "");
  return base.replace(/[^a-zA-Z0-9._-]+/g, "_").slice(0, 48) || "file";
}

function extFromMime(mime: string, fileName: string): string {
  const m = (mime || "").toLowerCase();
  if (m.includes("png")) return "png";
  if (m.includes("webp")) return "webp";
  if (m.includes("jpeg") || m.includes("jpg")) return "jpg";
  if (m.includes("pdf")) return "pdf";
  const dot = fileName.lastIndexOf(".");
  if (dot >= 0) return fileName.slice(dot + 1, dot + 8).replace(/[^a-z0-9]/gi, "") || "bin";
  return "bin";
}

function dataUrlToBlob(dataUrl: string): { blob: Blob; mime: string } | null {
  const m = /^data:([^;]+);base64,(.*)$/s.exec(dataUrl);
  if (!m) return null;
  const mime = (m[1] || "application/octet-stream").split(";")[0].trim();
  try {
    const bin = atob(m[2]);
    const bytes = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
    return { blob: new Blob([bytes], { type: mime }), mime };
  } catch {
    return null;
  }
}

function validateFileMeta(name: string, mimeType: string, byteLength: number): string | null {
  if (byteLength <= 0) return "Empty file.";
  if (byteLength > MAX_BYTES) return `File too large (max ${Math.round(MAX_BYTES / (1024 * 1024))} MB).`;
  const mt = (mimeType || "").toLowerCase().split(";")[0].trim();
  if (!ALLOWED_MIME.has(mt) && !mt.startsWith("image/")) {
    return "Only JPG, PNG, WebP, or PDF files are allowed.";
  }
  if (!mt.startsWith("image/") && mt !== "application/pdf") {
    return "Only JPG, PNG, WebP, or PDF files are allowed.";
  }
  if (!name?.trim()) return "Missing file name.";
  return null;
}

export type UploadEmployeeFileResult =
  | { ok: true; publicUrl: string; path: string }
  | { ok: false; message: string };

/**
 * Upload profile image to `employee-files/avatars/{profileId}/{employeeId}/…`
 */
export async function uploadEmployeeAvatar(
  profileId: string,
  employeeId: string,
  file: File,
): Promise<UploadEmployeeFileResult> {
  if (file.size > MAX_BYTES) {
    return { ok: false, message: `Avatar too large (max ${Math.round(MAX_BYTES / (1024 * 1024))} MB).` };
  }
  const mt = (file.type || "").toLowerCase().split(";")[0].trim();
  if (!mt.startsWith("image/")) {
    return { ok: false, message: "Avatar must be an image (JPG, PNG, or WebP)." };
  }
  const ext = extFromMime(mt, file.name);
  const ts = Date.now();
  const path = `avatars/${profileId}/${employeeId}/${ts}-${slugBase(file.name)}.${ext}`;
  const { error } = await supabase.storage.from(EMPLOYEE_FILES_BUCKET).upload(path, file, {
    upsert: false,
    contentType: file.type || `image/${ext === "jpg" ? "jpeg" : ext}`,
    cacheControl: "3600",
  });
  if (error) {
    return {
      ok: false,
      message: `Avatar upload failed: ${error.message}. Create the "${EMPLOYEE_FILES_BUCKET}" bucket and storage policies (see sql/storage-employee-files.sql).`,
    };
  }
  const {
    data: { publicUrl },
  } = supabase.storage.from(EMPLOYEE_FILES_BUCKET).getPublicUrl(path);
  return { ok: true, publicUrl, path };
}

/**
 * Upload ID / license file to `employee-files/ids/{profileId}/{employeeId}/…`
 */
export async function uploadEmployeeIdAttachment(
  profileId: string,
  employeeId: string,
  file: File,
): Promise<UploadEmployeeFileResult> {
  if (file.size > MAX_BYTES) {
    return { ok: false, message: `ID file too large (max ${Math.round(MAX_BYTES / (1024 * 1024))} MB).` };
  }
  const mt = (file.type || "").toLowerCase().split(";")[0].trim();
  if (!mt.startsWith("image/") && mt !== "application/pdf") {
    return { ok: false, message: "ID copy must be an image or PDF." };
  }
  const ext = extFromMime(mt, file.name);
  const ts = Date.now();
  const path = `ids/${profileId}/${employeeId}/${ts}-${slugBase(file.name)}.${ext}`;
  const { error } = await supabase.storage.from(EMPLOYEE_FILES_BUCKET).upload(path, file, {
    upsert: false,
    contentType: file.type || (ext === "pdf" ? "application/pdf" : `image/${ext}`),
    cacheControl: "3600",
  });
  if (error) {
    return {
      ok: false,
      message: `ID upload failed: ${error.message}. Create the "${EMPLOYEE_FILES_BUCKET}" bucket and storage policies (see sql/storage-employee-files.sql).`,
    };
  }
  const {
    data: { publicUrl },
  } = supabase.storage.from(EMPLOYEE_FILES_BUCKET).getPublicUrl(path);
  return { ok: true, publicUrl, path };
}

/** Upload from chat pipeline data URL (in-memory). */
export async function uploadEmployeeAvatarFromDataUrl(
  profileId: string,
  employeeId: string,
  name: string,
  mimeType: string,
  dataUrl: string,
): Promise<UploadEmployeeFileResult> {
  const parsed = dataUrlToBlob(dataUrl);
  if (!parsed) return { ok: false, message: "Invalid image data." };
  const err = validateFileMeta(name, parsed.mime, parsed.blob.size);
  if (err) return { ok: false, message: err };
  if (!parsed.mime.startsWith("image/")) return { ok: false, message: "Avatar must be an image." };
  const ext = extFromMime(parsed.mime, name);
  const ts = Date.now();
  const path = `avatars/${profileId}/${employeeId}/${ts}-${slugBase(name)}.${ext}`;
  const { error } = await supabase.storage.from(EMPLOYEE_FILES_BUCKET).upload(path, parsed.blob, {
    upsert: false,
    contentType: parsed.mime,
    cacheControl: "3600",
  });
  if (error) {
    return {
      ok: false,
      message: `Avatar upload failed: ${error.message}. Create the "${EMPLOYEE_FILES_BUCKET}" bucket and policies (sql/storage-employee-files.sql).`,
    };
  }
  const {
    data: { publicUrl },
  } = supabase.storage.from(EMPLOYEE_FILES_BUCKET).getPublicUrl(path);
  return { ok: true, publicUrl, path };
}

export async function uploadEmployeeIdFromDataUrl(
  profileId: string,
  employeeId: string,
  name: string,
  mimeType: string,
  dataUrl: string,
): Promise<UploadEmployeeFileResult> {
  const parsed = dataUrlToBlob(dataUrl);
  if (!parsed) return { ok: false, message: "Invalid ID document data." };
  const err = validateFileMeta(name, mimeType || parsed.mime, parsed.blob.size);
  if (err) return { ok: false, message: err };
  const mt = (mimeType || parsed.mime).toLowerCase().split(";")[0].trim();
  if (!mt.startsWith("image/") && mt !== "application/pdf") {
    return { ok: false, message: "ID copy must be an image or PDF." };
  }
  const ext = extFromMime(mt, name);
  const ts = Date.now();
  const path = `ids/${profileId}/${employeeId}/${ts}-${slugBase(name)}.${ext}`;
  const { error } = await supabase.storage.from(EMPLOYEE_FILES_BUCKET).upload(path, parsed.blob, {
    upsert: false,
    contentType: mt,
    cacheControl: "3600",
  });
  if (error) {
    return {
      ok: false,
      message: `ID upload failed: ${error.message}. Create the "${EMPLOYEE_FILES_BUCKET}" bucket and policies (sql/storage-employee-files.sql).`,
    };
  }
  const {
    data: { publicUrl },
  } = supabase.storage.from(EMPLOYEE_FILES_BUCKET).getPublicUrl(path);
  return { ok: true, publicUrl, path };
}
