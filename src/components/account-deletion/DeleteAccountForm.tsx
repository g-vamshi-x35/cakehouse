"use client";

import { useActionState, useState, useTransition } from "react";
import { FiCheckCircle, FiMail, FiTrash2 } from "react-icons/fi";
import {
  requestMyAccountDeletionAction,
  submitDeletionRequestAction,
  type DeletionRequestState,
} from "@/lib/actions/accountDeletion";

const inputClasses =
  "w-full rounded-xl border border-brown/20 bg-cream-light px-4 py-3 text-sm text-ink placeholder:text-ink/40 focus:outline-none focus:ring-2 focus:ring-rose/60 transition-shadow";

function Done({ message }: { message: string }) {
  return (
    <div role="status" className="text-center space-y-3 py-4">
      <FiCheckCircle className="mx-auto text-green-600" size={44} />
      <h2 className="font-heading text-2xl text-brown">Request received</h2>
      <p className="text-sm text-ink/70 leading-relaxed">{message}</p>
    </div>
  );
}

export default function DeleteAccountForm({ signedInAs, viaEmail }: { signedInAs: string | null; viaEmail: boolean }) {
  const [state, formAction, pending] = useActionState<DeletionRequestState, FormData>(submitDeletionRequestAction, null);
  const [mine, setMine] = useState<DeletionRequestState>(null);
  const [minePending, startMine] = useTransition();
  // Controlled, so what the person typed stays after a validation error.
  const [email, setEmail] = useState("");
  const [agreed, setAgreed] = useState(false);

  if (state?.success) return <Done message={state.message ?? ""} />;
  if (mine?.success) return <Done message={mine.message ?? ""} />;

  return (
    <div className="space-y-6">
      {signedInAs && (
        <div className="rounded-2xl border-2 border-rose/30 bg-rose/5 p-5 space-y-3">
          <p className="text-sm text-ink/80">
            You&apos;re logged in as <span className="font-semibold">{signedInAs}</span>. You can delete this account straight away —
            no email confirmation needed.
          </p>
          {mine?.error && <p className="text-sm text-red-600 bg-red-50 rounded-lg px-4 py-2">{mine.error}</p>}
          <button
            type="button"
            disabled={minePending}
            onClick={() =>
              confirm("Delete your Cake House account and personal data? This can't be undone.") &&
              startMine(async () => setMine(await requestMyAccountDeletionAction()))
            }
            className="w-full inline-flex items-center justify-center gap-2 rounded-full bg-red-600 text-white font-semibold py-3 hover:bg-red-700 transition-colors disabled:opacity-50"
          >
            <FiTrash2 /> {minePending ? "Sending…" : "Delete my account"}
          </button>
        </div>
      )}

      <form action={formAction} className="space-y-4" noValidate>
        {signedInAs && <p className="text-xs uppercase tracking-wider text-ink/40 text-center">or request by email</p>}
        <div>
          <label htmlFor="del-email" className="text-sm font-semibold text-brown mb-1.5 block">
            Registered email address
          </label>
          <div className="relative">
            <FiMail className="absolute left-4 top-1/2 -translate-y-1/2 text-brown/40" />
            <input
              id="del-email"
              name="email"
              type="email"
              inputMode="email"
              autoComplete="email"
              required
              maxLength={254}
              placeholder="you@example.com"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              className={`${inputClasses} pl-11`}
              aria-invalid={Boolean(state?.error)}
              aria-describedby={state?.error ? "del-error" : undefined}
            />
          </div>
        </div>

        {/* Hidden from people; bots that fill it are ignored. */}
        <div aria-hidden="true" className="absolute -left-[9999px] w-px h-px overflow-hidden">
          <label>
            Website
            <input name="website" type="text" tabIndex={-1} autoComplete="off" />
          </label>
        </div>

        <label className="flex items-start gap-3 text-sm text-ink/75 cursor-pointer">
          <input
            name="confirm"
            type="checkbox"
            required
            checked={agreed}
            onChange={(e) => setAgreed(e.target.checked)}
            className="mt-0.5 w-5 h-5 accent-rose shrink-0"
          />
          I understand that my account and personal data will be permanently deleted and can&apos;t be recovered.
        </label>

        {state?.error && (
          <p id="del-error" role="alert" className="text-sm text-red-600 bg-red-50 rounded-lg px-4 py-2">
            {state.error}
          </p>
        )}

        <button
          type="submit"
          disabled={pending}
          className="w-full rounded-full bg-brown text-cream-light font-semibold py-3.5 hover:bg-rose transition-colors disabled:opacity-50"
        >
          {pending ? "Sending…" : "Request account deletion"}
        </button>
        <p className="text-xs text-ink/50 text-center">
          {viaEmail
            ? "We'll email a confirmation link to this address. Nothing is deleted until it's confirmed."
            : "Our team will confirm it's really you before anything is deleted."}
        </p>
      </form>
    </div>
  );
}
