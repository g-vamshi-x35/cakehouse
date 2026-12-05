"use client";

import { useActionState } from "react";
import Link from "next/link";
import { FiCheckCircle } from "react-icons/fi";
import { confirmDeletionAction, type DeletionRequestState } from "@/lib/actions/accountDeletion";

// A button press (not just opening the link) confirms, so email security
// scanners that open links automatically can't confirm a deletion by accident.
export default function ConfirmDeletionForm({ token }: { token: string }) {
  const [state, action, pending] = useActionState<DeletionRequestState, FormData>(confirmDeletionAction, null);

  if (state?.success) {
    return (
      <div role="status" className="text-center space-y-3">
        <FiCheckCircle className="mx-auto text-green-600" size={44} />
        <h2 className="font-heading text-2xl text-brown">Deletion confirmed</h2>
        <p className="text-sm text-ink/70">{state.message}</p>
      </div>
    );
  }

  return (
    <form action={action} className="space-y-4 text-center">
      <input type="hidden" name="token" value={token} />
      <p className="text-ink/75">
        Press the button to confirm that you want your Cake House account and personal data deleted. This can&apos;t be undone.
      </p>
      {state?.error && (
        <div role="alert" className="text-sm text-red-600 bg-red-50 rounded-lg px-4 py-3 space-y-2">
          <p>{state.error}</p>
          <Link href="/delete-account" className="font-semibold underline">
            Delete Account page
          </Link>
        </div>
      )}
      <button
        type="submit"
        disabled={pending}
        className="w-full rounded-full bg-red-600 text-white font-semibold py-3.5 hover:bg-red-700 transition-colors disabled:opacity-50"
      >
        {pending ? "Confirming…" : "Yes, delete my account"}
      </button>
      <Link href="/" className="block text-sm text-brown/60 hover:text-rose">
        Cancel — keep my account
      </Link>
    </form>
  );
}
