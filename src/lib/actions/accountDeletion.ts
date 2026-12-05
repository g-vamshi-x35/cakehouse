"use server";

import { createHash, randomBytes } from "node:crypto";
import { headers } from "next/headers";
import { revalidatePath } from "next/cache";
import { createClient } from "@/lib/supabase/server";
import { createAdminClient, isAdminClientConfigured } from "@/lib/supabase/admin";
import { isSupabaseConfigured } from "@/lib/supabase/config";
import { isEmailConfigured, sendEmail } from "@/lib/email";
import { allow, RATE_LIMIT_MESSAGE } from "@/lib/security/rateLimit";
import { cleanText, isValidEmail } from "@/lib/security/validate";
import { business } from "@/data/business";

export type DeletionRequestState = { error?: string; success?: boolean; message?: string } | null;

const SITE = "https://cakehousekmp.in";

/** Links in emails always point at our own site, never at an Origin header someone made up. */
async function siteOrigin(): Promise<string> {
  const origin = (await headers()).get("origin") ?? "";
  return /^https?:\/\/((www\.)?cakehousekmp\.in|localhost(:\d+)?|127\.0\.0\.1(:\d+)?)$/.test(origin) ? origin : SITE;
}

const hashToken = (token: string) => createHash("sha256").update(token).digest("hex");

const GENERIC_SUCCESS =
  "Thank you. If this email belongs to a Cake House account, we've sent a confirmation link to it. Open the link within 24 hours to confirm. Once confirmed, your account and personal data are deleted within 7 days.";
const MANUAL_SUCCESS =
  "Thank you — your request is saved. To protect your account, our team will contact you on the details registered with the account to confirm it's really you before anything is deleted. Once confirmed, your account and personal data are deleted within 7 days.";

/** Whether this server can email confirmation links (otherwise the owner confirms identity by phone). */
export async function emailVerificationAvailable(): Promise<boolean> {
  return isAdminClientConfigured() && isEmailConfigured();
}

/**
 * Public request (no login). The response is the same whether or not the
 * email has an account, so this form can't be used to find out who is a customer.
 */
export async function submitDeletionRequestAction(
  _prev: DeletionRequestState,
  formData: FormData
): Promise<DeletionRequestState> {
  if (!isSupabaseConfigured()) return { error: "This form isn't available right now. Please WhatsApp us." };

  // Bots fill every field; people never see this one.
  const viaEmail = await emailVerificationAvailable();
  const successMessage = viaEmail ? GENERIC_SUCCESS : MANUAL_SUCCESS;
  if (cleanText(formData.get("website"), 200)) return { success: true, message: successMessage };

  const email = cleanText(formData.get("email"), 254).toLowerCase();
  if (!email) return { error: "Please enter the email address you registered with." };
  if (!isValidEmail(email)) return { error: "Please enter a valid email address." };
  if (formData.get("confirm") !== "on") {
    return { error: "Please tick the box to confirm you understand your account will be permanently deleted." };
  }
  if (!(await allow("accountDeletion", email))) return { error: RATE_LIMIT_MESSAGE };

  const supabase = await createClient();
  const { data: requestId, error } = await supabase.rpc("submit_account_deletion_request", { p_email: email });
  if (error || !requestId) {
    console.error("account deletion request failed:", error?.message);
    return {
      error: /^(Too many|Please)/.test(error?.message ?? "")
        ? error!.message
        : "Couldn't send your request right now. Please try again in a few minutes, or WhatsApp us.",
    };
  }

  // Email a one-time confirmation link. Needs the server-only service-role key
  // (to store the token hash) and email sending. Without them, the owner
  // confirms the person's identity by phone/WhatsApp before deleting.
  if (viaEmail) {
    try {
      const admin = createAdminClient();
      const { data: exists } = await admin.rpc("customer_account_exists", { p_email: email });
      if (exists) {
        const token = randomBytes(32).toString("base64url");
        const { data: stored } = await admin.rpc("set_account_deletion_token", {
          p_request_id: requestId as string,
          p_token_hash: hashToken(token),
        });
        if (stored) {
          const link = `${await siteOrigin()}/delete-account/confirm?token=${encodeURIComponent(token)}`;
          await sendEmail({
            to: email,
            subject: `Confirm deleting your ${business.name} account`,
            text:
              `Hi,\n\nWe received a request to delete the ${business.name} account for ${email}.\n\n` +
              `To confirm, open this link within 24 hours:\n${link}\n\n` +
              `If you didn't ask for this, ignore this email — nothing will be deleted.\n\n— ${business.name}`,
          });
        }
      }
    } catch (err) {
      console.error("account deletion verification email failed:", err);
    }
  }

  return { success: true, message: successMessage };
}

/** Signed-in customer deletes their own account: logging in already proves who they are. */
export async function requestMyAccountDeletionAction(): Promise<DeletionRequestState> {
  if (!isSupabaseConfigured()) return { error: "This isn't available right now. Please WhatsApp us." };
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return { error: "Please log in first." };
  if (!(await allow("accountDeletion", user.id))) return { error: RATE_LIMIT_MESSAGE };

  const { error } = await supabase.rpc("request_my_account_deletion", { p_source: "signed_in" });
  if (error) {
    return { error: /^(Staff|Please)/.test(error.message) ? error.message : "Couldn't send your request. Please try again." };
  }
  return {
    success: true,
    message:
      "Your request is confirmed. We will delete your account and personal data within 7 days, and you will be logged out when it's done.",
  };
}

/** Called from the emailed link's page after the person presses "Confirm". */
export async function confirmDeletionAction(_prev: DeletionRequestState, formData: FormData): Promise<DeletionRequestState> {
  const token = cleanText(formData.get("token"), 200);
  if (!/^[A-Za-z0-9_-]{20,100}$/.test(token)) return { error: "This confirmation link isn't valid." };
  // Per link: random 256-bit tokens can't be guessed, and many customers can share one mobile IP.
  if (!(await allow("accountDeletion", `confirm:${hashToken(token).slice(0, 16)}`))) return { error: RATE_LIMIT_MESSAGE };
  if (!isAdminClientConfigured()) return { error: "Confirmation isn't available right now. Please WhatsApp us." };

  const { data, error } = await createAdminClient().rpc("verify_account_deletion_token", { p_token_hash: hashToken(token) });
  if (error) return { error: "Couldn't confirm right now. Please try again." };
  if (data !== "verified") {
    return { error: "This link has expired or was already used. Please send a new request from the Delete Account page." };
  }
  return {
    success: true,
    message: "Confirmed. Your account and personal data will be deleted within 7 days. You'll be logged out when it's done.",
  };
}

// ---------- Owner ----------

async function requireOwner() {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) throw new Error("Not authenticated");
  const { data: profile } = await supabase.from("profiles").select("role").eq("id", user.id).single();
  if (profile?.role !== "owner") throw new Error("Not authorized");
  return supabase;
}

export type ProcessResult = { error?: string; success?: boolean; summary?: Record<string, unknown> };

export async function processDeletionAction(requestId: string, identityConfirmed: boolean): Promise<ProcessResult> {
  const supabase = await requireOwner();
  if (!/^[0-9a-f-]{36}$/i.test(requestId)) return { error: "Invalid request." };

  // Remove the customer's private custom-cake photos first (files can't be
  // deleted from inside the database).
  const { data: paths } = await supabase.rpc("owner_account_deletion_photo_paths", { p_request_id: requestId });
  if (Array.isArray(paths) && paths.length) {
    const { error: storageError } = await supabase.storage.from("cake-photos").remove(paths as string[]);
    if (storageError) console.error("Couldn't remove cake photos:", storageError.message);
  }

  const { data, error } = await supabase.rpc("owner_process_account_deletion", {
    p_request_id: requestId,
    p_identity_confirmed: identityConfirmed,
  });
  if (error) return { error: error.message };
  revalidatePath("/dashboard/owner/account-deletions");
  return { success: true, summary: (data ?? {}) as Record<string, unknown> };
}

export async function rejectDeletionAction(requestId: string, note: string): Promise<ProcessResult> {
  const supabase = await requireOwner();
  if (!/^[0-9a-f-]{36}$/i.test(requestId)) return { error: "Invalid request." };
  const { error } = await supabase.rpc("owner_reject_account_deletion", {
    p_request_id: requestId,
    p_note: cleanText(note, 500),
  });
  if (error) return { error: error.message };
  revalidatePath("/dashboard/owner/account-deletions");
  return { success: true };
}
