"use client";

import { useState, useTransition } from "react";
import toast from "react-hot-toast";
import { processDeletionAction, rejectDeletionAction } from "@/lib/actions/accountDeletion";

export type DeletionRow = {
  id: string;
  email: string;
  source: string;
  status: "pending_verification" | "verified" | "completed" | "rejected";
  requested_at: string;
  verified_at: string | null;
  processed_at: string | null;
  owner_notes: string | null;
  summary: Record<string, unknown> | null;
  verification_sent_at: string | null;
  account_found: boolean;
  account_role: string | null;
  customer_name: string | null;
  customer_phone: string | null;
  active_orders: number;
  total_orders: number;
};

const STATUS: Record<DeletionRow["status"], { text: string; cls: string }> = {
  pending_verification: { text: "Not verified yet", cls: "bg-amber-100 text-amber-800" },
  verified: { text: "Verified — ready", cls: "bg-blue-100 text-blue-800" },
  completed: { text: "Deleted", cls: "bg-green-100 text-green-800" },
  rejected: { text: "Closed", cls: "bg-gray-100 text-gray-600" },
};

const fmt = (d: string | null) => (d ? new Date(d).toLocaleString("en-IN", { dateStyle: "medium", timeStyle: "short" }) : "—");
const displayEmail = (e: string) => (e.endsWith("@app.cakehousekmp.in") ? "App account (mobile number)" : e);

function Row({ r }: { r: DeletionRow }) {
  const [pending, start] = useTransition();
  const [confirmedId, setConfirmedId] = useState(false);
  const open = r.status === "pending_verification" || r.status === "verified";
  const isStaff = r.account_role && r.account_role !== "customer";

  function process() {
    const msg = r.account_found
      ? `Permanently delete ${r.customer_name || r.email}'s account? Orders are kept without personal details. This can't be undone.`
      : "No account uses this email. Remove any contact-form messages and order details with this email and close the request?";
    if (!confirm(msg)) return;
    start(async () => {
      const res = await processDeletionAction(r.id, r.status === "pending_verification" && confirmedId);
      if (res.error) toast.error(res.error, { duration: 7000 });
      else toast.success("Done — the account and personal data were deleted.");
    });
  }

  return (
    <div className="bg-cream rounded-2xl p-5 space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="min-w-0">
          <p className="font-semibold text-ink break-all">{displayEmail(r.email)}</p>
          <p className="text-xs text-ink/50">
            Requested {fmt(r.requested_at)} · {r.source === "web" ? "website form" : r.source === "app" ? "in the app (logged in)" : "website (logged in)"}
          </p>
        </div>
        <span className={`text-xs font-semibold px-3 py-1 rounded-full ${STATUS[r.status].cls}`}>{STATUS[r.status].text}</span>
      </div>

      <div className="text-sm text-ink/75 grid sm:grid-cols-2 gap-x-6 gap-y-1">
        <p>
          <span className="text-ink/50">Account:</span>{" "}
          {r.account_found ? `${r.customer_name || "—"}${r.customer_phone ? ` · ${r.customer_phone}` : ""}` : "No account with this email"}
        </p>
        <p>
          <span className="text-ink/50">Orders:</span> {r.total_orders} total
          {r.active_orders > 0 && <span className="text-red-600 font-semibold"> · {r.active_orders} still in progress</span>}
        </p>
        {r.verified_at && (
          <p>
            <span className="text-ink/50">Verified:</span> {fmt(r.verified_at)}
          </p>
        )}
        {r.processed_at && (
          <p>
            <span className="text-ink/50">Closed:</span> {fmt(r.processed_at)}
          </p>
        )}
      </div>

      {r.summary && (
        <p className="text-xs text-ink/60 bg-cream-light rounded-lg px-3 py-2">
          {r.summary.account_deleted ? "Account deleted" : "No account to delete"} · {String(r.summary.orders_anonymized ?? 0)} orders
          anonymized · {String(r.summary.custom_cake_requests_deleted ?? 0)} custom cake requests,{" "}
          {String(r.summary.reviews_deleted ?? 0)} reviews, {String(r.summary.contact_messages_deleted ?? 0)} messages deleted
        </p>
      )}
      {r.owner_notes && <p className="text-xs text-ink/60 whitespace-pre-line">Note: {r.owner_notes}</p>}

      {open && (
        <div className="space-y-3 pt-1">
          {isStaff && <p className="text-sm text-red-600">This is a staff account — remove it from the Employees page instead.</p>}
          {r.status === "pending_verification" && (
            <label className="flex items-start gap-2 text-sm text-amber-900 bg-amber-50 rounded-xl p-3">
              <input type="checkbox" checked={confirmedId} onChange={(e) => setConfirmedId(e.target.checked)} className="mt-0.5 w-4 h-4 accent-rose" />
              Not verified by email yet. Tick only after you have confirmed it&apos;s really this customer (for example a call
              or WhatsApp to the number on the account).
            </label>
          )}
          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              disabled={pending || Boolean(isStaff) || r.active_orders > 0 || (r.status === "pending_verification" && !confirmedId)}
              onClick={process}
              className="rounded-full bg-red-600 text-white text-sm font-semibold px-5 py-2.5 hover:bg-red-700 disabled:opacity-40"
            >
              {pending ? "Deleting…" : "Delete account & data"}
            </button>
            <button
              type="button"
              disabled={pending}
              onClick={() => {
                const note = prompt("Reason for closing without deleting (optional):", "");
                if (note === null) return;
                start(async () => {
                  const res = await rejectDeletionAction(r.id, note);
                  if (res.error) toast.error(res.error);
                  else toast.success("Request closed");
                });
              }}
              className="rounded-full border-2 border-brown/30 text-brown text-sm font-semibold px-5 py-2 hover:border-rose"
            >
              Close without deleting
            </button>
          </div>
          {r.active_orders > 0 && (
            <p className="text-xs text-ink/55">Wait until the order in progress is delivered or cancelled, then delete.</p>
          )}
        </div>
      )}
    </div>
  );
}

export default function AccountDeletionManager({ rows }: { rows: DeletionRow[] }) {
  if (rows.length === 0) {
    return <p className="text-sm text-ink/50 bg-cream rounded-2xl p-8 text-center">No account deletion requests.</p>;
  }
  return (
    <div className="space-y-4">
      {rows.map((r) => (
        <Row key={`${r.id}-${r.status}`} r={r} />
      ))}
    </div>
  );
}
