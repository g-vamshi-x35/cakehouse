"use client";

import { useActionState, useState, useTransition } from "react";
import toast from "react-hot-toast";
import { FiCopy, FiSend } from "react-icons/fi";
import { FaWhatsapp } from "react-icons/fa";
import { sendTestWhatsAppAction, updateWhatsAppSettingsAction, type ActionState } from "@/lib/actions/admin";
import { onlyPhoneDigits } from "@/lib/forms/fieldRules";

/** Owner settings for WhatsApp messages sent through n8n. */
export default function WhatsAppPanel({
  webhookUrl,
  secret,
  enabled,
}: {
  webhookUrl: string;
  secret: string;
  enabled: boolean;
}) {
  const [state, saveAction, saving] = useActionState<ActionState, FormData>(updateWhatsAppSettingsAction, null);
  const [testPhone, setTestPhone] = useState("");
  const [pending, start] = useTransition();
  const [showSecret, setShowSecret] = useState(false);

  return (
    <div className="bg-cream rounded-2xl p-6 space-y-4">
      <h2 className="font-heading text-xl text-brown flex items-center gap-2">
        <FaWhatsapp className="text-green-600" /> WhatsApp messages (n8n)
      </h2>
      <p className="text-sm text-ink/70">
        Sends the customer a WhatsApp when they <strong>place an order</strong>, when an order is{" "}
        <strong>cancelled</strong>, and a <strong>Happy Birthday</strong> wish at 9 AM on their birthday. Your n8n
        workflow receives each message and sends it on WhatsApp.
      </p>

      <form action={saveAction} className="space-y-3">
        <label className="block text-sm font-semibold text-ink">
          n8n webhook URL
          <input
            name="webhookUrl"
            defaultValue={webhookUrl}
            placeholder="https://your-n8n.example.com/webhook/cakehouse"
            className="mt-1 w-full rounded-xl border border-brown/20 bg-cream-light px-4 py-3 text-sm font-normal"
          />
        </label>
        <label className="flex items-center gap-2 text-sm font-semibold text-ink">
          <input type="checkbox" name="whatsappEnabled" defaultChecked={enabled} className="h-4 w-4 accent-rose" />
          Send WhatsApp messages
        </label>
        {state?.error && <p className="text-sm text-red-600">{state.error}</p>}
        {state?.success && <p className="text-sm text-green-700">Saved.</p>}
        <button
          type="submit"
          disabled={saving}
          className="rounded-full bg-rose text-white font-semibold px-6 py-2.5 text-sm hover:bg-brown disabled:opacity-60"
        >
          {saving ? "Saving…" : "Save"}
        </button>
      </form>

      <div className="space-y-1">
        <p className="text-sm font-semibold text-ink">Secret for n8n</p>
        <p className="text-xs text-ink/60">
          Every message carries this in the <code>X-Cakehouse-Secret</code> header. In n8n, check it so only your shop can
          trigger the workflow.
        </p>
        <div className="flex flex-wrap items-center gap-3">
          <code className="rounded-xl bg-cream-light px-4 py-2 text-sm font-mono break-all">
            {showSecret ? secret : `${secret.slice(0, 6)}••••••••••••`}
          </code>
          <button type="button" onClick={() => setShowSecret((v) => !v)} className="text-sm font-semibold text-rose">
            {showSecret ? "Hide" : "Show"}
          </button>
          <button
            type="button"
            onClick={async () => {
              try {
                await navigator.clipboard.writeText(secret);
                toast.success("Secret copied");
              } catch {
                setShowSecret(true);
              }
            }}
            className="inline-flex items-center gap-1 text-sm font-semibold text-rose"
          >
            <FiCopy /> Copy
          </button>
        </div>
      </div>

      <div className="flex flex-wrap items-end gap-3">
        <label className="text-sm font-semibold text-ink">
          Send a test to
          <input
            value={testPhone}
            onChange={(e) => setTestPhone(onlyPhoneDigits(e.target.value))}
            inputMode="numeric"
            placeholder="10-digit mobile number"
            className="mt-1 block rounded-xl border border-brown/20 bg-cream-light px-4 py-2.5 text-sm font-normal"
          />
        </label>
        <button
          type="button"
          disabled={pending || testPhone.length !== 10}
          onClick={() =>
            start(async () => {
              const res = await sendTestWhatsAppAction(testPhone);
              if (res?.error) toast.error(res.error);
              else toast.success("Test sent to n8n — check WhatsApp");
            })
          }
          className="inline-flex items-center gap-2 rounded-full border-2 border-brown text-brown font-semibold px-5 py-2 text-sm hover:bg-brown hover:text-cream-light disabled:opacity-50"
        >
          <FiSend /> Send test
        </button>
      </div>
    </div>
  );
}
