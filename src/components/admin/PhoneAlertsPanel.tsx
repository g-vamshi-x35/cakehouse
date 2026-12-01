"use client";

import { useActionState, useState, useTransition } from "react";
import toast from "react-hot-toast";
import { FiBell, FiCopy, FiRefreshCw } from "react-icons/fi";
import {
  regenerateAlertTopicAction,
  sendTestAlertAction,
  updateAlertSettingsAction,
  type ActionState,
} from "@/lib/actions/admin";

export default function PhoneAlertsPanel({
  topic,
  enabled,
  siteUrl,
}: {
  topic: string;
  enabled: boolean;
  siteUrl: string;
}) {
  const [state, saveAction, saving] = useActionState<ActionState, FormData>(updateAlertSettingsAction, null);
  const [pending, startTransition] = useTransition();
  const [showTopic, setShowTopic] = useState(false);

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(topic);
      toast.success("Topic copied");
    } catch {
      setShowTopic(true);
    }
  };

  return (
    <div className="space-y-6">
      <div className="bg-cream rounded-2xl p-6 space-y-4">
        <h2 className="font-heading text-xl text-brown">1. Your secret alert topic</h2>
        <p className="text-sm text-ink/70">
          Every phone or tablet that subscribes to this topic in the free <strong>ntfy</strong> app rings for new orders.
          Keep it private, like a password.
        </p>
        <div className="flex flex-wrap items-center gap-3">
          <code className="rounded-xl bg-cream-light px-4 py-3 text-sm font-mono text-ink break-all">
            {showTopic ? topic : `${topic.slice(0, 14)}••••••••••••••••`}
          </code>
          <button type="button" onClick={() => setShowTopic((v) => !v)} className="text-sm font-semibold text-rose hover:text-brown">
            {showTopic ? "Hide" : "Show"}
          </button>
          <button type="button" onClick={copy} className="inline-flex items-center gap-1.5 text-sm font-semibold text-rose hover:text-brown">
            <FiCopy /> Copy
          </button>
        </div>
      </div>

      <div className="bg-cream rounded-2xl p-6 space-y-3">
        <h2 className="font-heading text-xl text-brown">2. Set up the owner phone (8087481245), staff phone (7750018408) and the shop tablet</h2>
        <ol className="list-decimal pl-5 space-y-2 text-sm text-ink/80">
          <li>
            Install <strong>ntfy</strong> from the Play Store (Android) or App Store (iPhone/iPad). It&apos;s free, no account needed.
          </li>
          <li>
            Open ntfy, tap <strong>+</strong>, paste the topic above (tap <em>Copy</em> first), and tap <strong>Subscribe</strong>.
          </li>
          <li>
            Android: open the subscription → <strong>⋮ → Settings</strong>, turn on <strong>Instant delivery</strong>, and set
            notification priority sound to a loud ringtone. Also allow ntfy to ignore battery optimisation when asked.
          </li>
          <li>Repeat on every phone or tablet that should ring.</li>
          <li>Press <strong>Send test alert</strong> below — the phone should ring within a few seconds.</li>
        </ol>
        <button
          type="button"
          disabled={pending}
          onClick={() =>
            startTransition(async () => {
              const res = await sendTestAlertAction();
              if (res?.error) toast.error(res.error);
              else toast.success("Test alert sent — check your phone");
            })
          }
          className="inline-flex items-center gap-2 rounded-full bg-rose text-white text-sm font-semibold px-6 py-3 hover:bg-brown transition-colors disabled:opacity-50"
        >
          <FiBell /> {pending ? "Sending…" : "Send test alert"}
        </button>
      </div>

      <form action={saveAction} className="bg-cream rounded-2xl p-6 space-y-4">
        <h2 className="font-heading text-xl text-brown">3. Options</h2>
        <label className="flex items-center gap-3 text-sm text-ink/80">
          <input type="checkbox" name="enabled" defaultChecked={enabled} className="w-5 h-5 accent-rose" />
          Ring phones for new orders and custom cake requests
        </label>
        <label className="block text-sm text-ink/70">
          Website address (tapping an alert opens the order here)
          <input
            name="siteUrl"
            defaultValue={siteUrl}
            className="mt-1 w-full max-w-md rounded-xl border border-brown/20 bg-cream-light px-4 py-2.5 text-sm text-ink focus:outline-none focus:ring-2 focus:ring-rose/60"
          />
        </label>
        <div className="flex items-center gap-3">
          <button
            type="submit"
            disabled={saving}
            className="rounded-full bg-brown text-cream-light text-sm font-semibold px-6 py-2.5 hover:bg-rose transition-colors disabled:opacity-50"
          >
            {saving ? "Saving…" : "Save"}
          </button>
          {state?.success && !saving && <span className="text-sm font-semibold text-green-700">Saved</span>}
          {state?.error && <span className="text-sm font-semibold text-red-600">{state.error}</span>}
        </div>
      </form>

      <div className="bg-cream rounded-2xl p-6 space-y-3">
        <h2 className="font-heading text-lg text-brown">If the topic leaks</h2>
        <p className="text-sm text-ink/70">
          Make a new secret topic. Phones on the old topic stop ringing, so subscribe them to the new one.
        </p>
        <button
          type="button"
          disabled={pending}
          onClick={() =>
            confirm("Create a new topic? All phones must subscribe again.") &&
            startTransition(async () => {
              const res = await regenerateAlertTopicAction();
              if (res?.error) toast.error(res.error);
              else toast.success("New topic created — subscribe your phones to it");
            })
          }
          className="inline-flex items-center gap-2 rounded-full border-2 border-brown text-brown text-sm font-semibold px-5 py-2 hover:bg-brown hover:text-cream-light transition-colors disabled:opacity-50"
        >
          <FiRefreshCw /> New topic
        </button>
      </div>
    </div>
  );
}
