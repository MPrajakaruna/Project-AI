import bcrypt from "bcryptjs";
import type { UserOrganization } from "@/types";
import { isSupabaseConfigured, supabase } from "@/lib/supabase";

const STORAGE_BUCKET = "projectai";
const PROFILE_PREFIX = "profile";

function extFromMime(file: File): string {
  const t = file.type.toLowerCase();
  if (t === "image/png") return "png";
  if (t === "image/webp") return "webp";
  if (t === "image/jpeg" || t === "image/jpg") return "jpg";
  const n = file.name.split(".").pop()?.toLowerCase();
  if (n === "png" || n === "jpg" || n === "jpeg" || n === "webp") return n === "jpeg" ? "jpg" : n;
  return "jpg";
}

export function normalizeEmail(email: string): string {
  return email.trim().toLowerCase();
}

function hashPassword(plain: string): Promise<string> {
  return bcrypt.hash(plain, 10);
}

function verifyPassword(plain: string, hash: string): Promise<boolean> {
  return bcrypt.compare(plain, hash);
}

export type AuthSuccess = {
  userId: string;
  name: string;
  email: string;
  organization: UserOrganization;
};

export type AuthFailure = {
  ok: false;
  code: "missing_env" | "duplicate_email" | "invalid_credentials" | "unknown";
  message: string;
};

export async function signUpProfile(args: {
  fullName: string;
  email: string;
  password: string;
  organisationName: string;
  yearEstablished: number;
  contactNumber: string;
  whatsappNumber: string;
  address: string;
  logoFile?: File | null;
}): Promise<{ ok: true } & AuthSuccess | AuthFailure> {
  if (!isSupabaseConfigured) {
    return { ok: false, code: "missing_env", message: "Supabase URL or anon key is missing. Check your .env file." };
  }

  const email = normalizeEmail(args.email);
  const password_hash = await hashPassword(args.password);

  const { data, error } = await supabase
    .from("profiles")
    .insert({
      full_name: args.fullName.trim(),
      email,
      password_hash,
      organisation_name: args.organisationName.trim(),
      year_established: args.yearEstablished,
      contact_number: args.contactNumber.trim(),
      whatsapp_number: args.whatsappNumber.trim(),
      address: args.address.trim(),
      logo_url: null,
    })
    .select(
      "id, full_name, email, organisation_name, year_established, contact_number, whatsapp_number, address, logo_url",
    )
    .single();

  if (error) {
    if (error.code === "23505") {
      return { ok: false, code: "duplicate_email", message: "An account with this email already exists." };
    }
    return { ok: false, code: "unknown", message: error.message };
  }

  let row = data;

  if (args.logoFile && args.logoFile.size > 0) {
    const ext = extFromMime(args.logoFile);
    const path = `${PROFILE_PREFIX}/${data.id}/logo.${ext}`;
    const { error: uploadError } = await supabase.storage.from(STORAGE_BUCKET).upload(path, args.logoFile, {
      upsert: true,
      contentType: args.logoFile.type || `image/${ext === "jpg" ? "jpeg" : ext}`,
      cacheControl: "3600",
    });

    if (uploadError) {
      await supabase.from("profiles").delete().eq("id", data.id);
      return {
        ok: false,
        code: "unknown",
        message: `Logo upload failed: ${uploadError.message}. Check Storage policies for bucket "${STORAGE_BUCKET}".`,
      };
    }

    const {
      data: { publicUrl },
    } = supabase.storage.from(STORAGE_BUCKET).getPublicUrl(path);

    const { data: updated, error: updateError } = await supabase
      .from("profiles")
      .update({ logo_url: publicUrl })
      .eq("id", data.id)
      .select(
        "id, full_name, email, organisation_name, year_established, contact_number, whatsapp_number, address, logo_url",
      )
      .single();

    if (updateError) {
      await supabase.from("profiles").delete().eq("id", data.id);
      await supabase.storage.from(STORAGE_BUCKET).remove([path]);
      return { ok: false, code: "unknown", message: updateError.message };
    }

    row = updated;
  }

  return {
    ok: true,
    userId: row.id,
    name: row.full_name,
    email: row.email,
    organization: rowToOrganization(row),
  };
}

export async function signInWithProfile(
  emailInput: string,
  password: string,
): Promise<{ ok: true } & AuthSuccess | AuthFailure> {
  if (!isSupabaseConfigured) {
    return { ok: false, code: "missing_env", message: "Supabase URL or anon key is missing. Check your .env file." };
  }

  const email = normalizeEmail(emailInput);

  const { data, error } = await supabase
    .from("profiles")
    .select(
      "id, full_name, email, password_hash, organisation_name, year_established, contact_number, whatsapp_number, address, logo_url",
    )
    .eq("email", email)
    .maybeSingle();

  if (error) {
    return { ok: false, code: "unknown", message: error.message };
  }
  if (!data) {
    return { ok: false, code: "invalid_credentials", message: "Invalid email or password." };
  }

  const valid = await verifyPassword(password, data.password_hash);
  if (!valid) {
    return { ok: false, code: "invalid_credentials", message: "Invalid email or password." };
  }

  return {
    ok: true,
    userId: data.id,
    name: data.full_name,
    email: data.email,
    organization: rowToOrganization(data),
  };
}

function rowToOrganization(row: {
  organisation_name: string;
  year_established: number;
  contact_number: string;
  whatsapp_number: string;
  address: string;
  logo_url: string | null;
}): UserOrganization {
  return {
    name: row.organisation_name,
    establishedYear: String(row.year_established),
    phone: row.contact_number,
    whatsapp: row.whatsapp_number,
    address: row.address,
    logoUrl: row.logo_url ?? undefined,
  };
}
