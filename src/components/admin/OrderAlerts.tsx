"use client";

import Link from "next/link";
import { useCallback, useEffect, useRef, useState, useSyncExternalStore } from "react";
import { FiBell, FiBellOff } from "react-icons/fi";
import { createClient } from "@/lib/supabase/client";

const POLL_MS = 15_000;
const RING_EVERY_MS = 6_000;
const STORAGE_KEY = "cakehouse-order-alerts";
// Only alerts from the last 12 hours ring; older unseen ones stay on the Notifications page.
const LOOKBACK_MS = 12 * 60 * 60 * 1000;

type Alert = { id: string; kind: "order" | "custom"; title: string; detail: string; href: string; at: string };

// ---- "alerts on" flag in localStorage, read without a hydration mismatch ----
function subscribe(cb: () => void) {
  window.addEventListener("storage", cb);
  window.addEventListener("cakehouse-alerts", cb);
  return () => {
    window.removeEventListener("storage", cb);
    window.removeEventListener("cakehouse-alerts", cb);
  };
}
function readEnabled() {
  try {
    return localStorage.getItem(STORAGE_KEY) === "on";
  } catch {
    return false;
  }
}
function writeEnabled(on: boolean) {
  try {
    localStorage.setItem(STORAGE_KEY, on ? "on" : "off");
  } catch {}
  window.dispatchEvent(new Event("cakehouse-alerts"));
}

// ---- A shop-bell "ding-dong" made with the Web Audio API (no sound file) ----
function ringBell(ctx: AudioContext) {
  const now = ctx.currentTime;
  const strike = (freq: number, start: number) => {
    for (const [mult, vol] of [
      [1, 0.5],
      [2.76, 0.12],
      [5.4, 0.05],
    ] as const) {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = "sine";
      osc.frequency.value = freq * mult;
      gain.gain.setValueAtTime(0.0001, now + start);
      gain.gain.exponentialRampToValueAtTime(vol, now + start + 0.01);
      gain.gain.exponentialRampToValueAtTime(0.0001, now + start + 1.6);
      osc.connect(gain).connect(ctx.destination);
      osc.start(now + start);
      osc.stop(now + start + 1.7);
    }
  };
  strike(1318.5, 0); // E6
  strike(1046.5, 0.45); // C6
  strike(1318.5, 1.4);
  strike(1046.5, 1.85);
}

export default function OrderAlerts({ role }: { role: "owner" | "employee" }) {
  const enabled = useSyncExternalStore(subscribe, readEnabled, () => false);
  const [alerts, setAlerts] = useState<Alert[]>([]);
  const [soundBlocked, setSoundBlocked] = useState(false);
  const audioRef = useRef<AudioContext | null>(null);
  const wakeRef = useRef<{ release: () => Promise<void> } | null>(null);
  const base = `/dashboard/${role}`;

  const getAudio = useCallback(() => {
    if (!audioRef.current) {
      const Ctx = window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
      if (!Ctx) return null;
      audioRef.current = new Ctx();
    }
    return audioRef.current;
  }, []);

  const ring = useCallback(() => {
    const ctx = getAudio();
    if (!ctx) return;
    // resume() resolves straight away when sound is already allowed; while the
    // browser still blocks sound (no tap yet) the context stays suspended.
    ctx.resume().then(
      () => {
        if (ctx.state === "running") {
          setSoundBlocked(false);
          ringBell(ctx);
        } else setSoundBlocked(true);
      },
      () => setSoundBlocked(true)
    );
    navigator.vibrate?.([400, 200, 400]);
  }, [getAudio]);

  // Register the tiny service worker used for system notifications.
  useEffect(() => {
    if ("serviceWorker" in navigator) navigator.serviceWorker.register("/sw.js").catch(() => {});
  }, []);

  // Browsers only allow sound after a tap: any tap on the page unlocks it.
  useEffect(() => {
    const unlock = () => {
      const ctx = audioRef.current;
      if (ctx && ctx.state === "suspended") ctx.resume().then(() => setSoundBlocked(false));
    };
    window.addEventListener("pointerdown", unlock);
    return () => window.removeEventListener("pointerdown", unlock);
  }, []);

  // Keep the tablet/phone screen awake while alerts are on.
  useEffect(() => {
    if (!enabled || !("wakeLock" in navigator)) return;
    const nav = navigator as unknown as { wakeLock: { request: (t: "screen") => Promise<{ release: () => Promise<void> }> } };
    const acquire = () => {
      if (document.visibilityState === "visible")
        nav.wakeLock.request("screen").then((l) => (wakeRef.current = l), () => {});
    };
    acquire();
    document.addEventListener("visibilitychange", acquire);
    return () => {
      document.removeEventListener("visibilitychange", acquire);
      wakeRef.current?.release().catch(() => {});
      wakeRef.current = null;
    };
  }, [enabled]);

  // Unseen order / custom-cake alerts for THIS staff member come from their
  // notifications in the database (created by the order triggers). "Seen" is
  // saved there too, so an alert never rings twice and stops on every device.
  const notifiedRef = useRef<Set<string>>(new Set());
  const check = useCallback(async () => {
    const supabase = createClient();
    const since = new Date(Date.now() - LOOKBACK_MS).toISOString();
    const { data } = await supabase
      .from("notifications")
      .select("id, title, body, type, entity_id, created_at")
      .eq("is_read", false)
      .in("type", ["order", "custom_cake"])
      .gt("created_at", since)
      .order("created_at", { ascending: false })
      .limit(20);
    if (!data) return;

    const next: Alert[] = data.map((n) => ({
      id: n.id,
      kind: n.type === "order" ? ("order" as const) : ("custom" as const),
      title: n.title,
      detail: n.body ?? "",
      href: n.type === "order" && n.entity_id ? `${base}/orders/${n.entity_id}` : n.type === "order" ? `${base}/orders` : `${base}/custom-cakes`,
      at: n.created_at,
    }));
    setAlerts(next);

    const fresh = next.filter((a) => !notifiedRef.current.has(a.id));
    fresh.forEach((a) => notifiedRef.current.add(a.id));
    if (fresh.length && readEnabled() && "Notification" in window && Notification.permission === "granted") {
      const first = fresh[0];
      const body = fresh.length > 1 ? `${first.detail} (+${fresh.length - 1} more)` : first.detail;
      const opts = { body, tag: `cakehouse-${first.id}`, data: { url: first.href }, requireInteraction: true } as NotificationOptions;
      navigator.serviceWorker?.ready
        .then((reg) => reg.showNotification(first.title, opts))
        .catch(() => {
          try {
            new Notification(first.title, opts);
          } catch {}
        });
    }
  }, [base]);

  const markSeen = useCallback(async (ids: string[]) => {
    if (!ids.length) return;
    setAlerts((prev) => prev.filter((a) => !ids.includes(a.id)));
    await createClient().from("notifications").update({ is_read: true }).in("id", ids);
  }, []);

  useEffect(() => {
    const first = setTimeout(check, 0);
    const timer = setInterval(check, POLL_MS);
    const onVisible = () => document.visibilityState === "visible" && check();
    document.addEventListener("visibilitychange", onVisible);
    return () => {
      clearTimeout(first);
      clearInterval(timer);
      document.removeEventListener("visibilitychange", onVisible);
    };
  }, [check]);

  // Keep ringing (and flag the browser tab) until someone taps "Seen".
  useEffect(() => {
    if (alerts.length === 0) return;
    const original = document.title.replace(/^🔔 \(\d+\) /, "");
    document.title = `🔔 (${alerts.length}) ${original}`;
    if (!enabled) return () => void (document.title = original);
    ring();
    const timer = setInterval(ring, RING_EVERY_MS);
    return () => {
      clearInterval(timer);
      document.title = original;
    };
  }, [alerts.length, enabled, ring]);

  async function turnOn() {
    writeEnabled(true);
    const ctx = getAudio();
    await ctx?.resume().catch(() => {});
    if (ctx) ringBell(ctx); // short test ring so staff know the sound works
    setSoundBlocked(false);
    if ("Notification" in window && Notification.permission === "default") {
      await Notification.requestPermission().catch(() => {});
    }
  }

  return (
    <div className="fixed bottom-4 right-4 left-4 sm:left-auto z-[150] flex flex-col items-stretch sm:items-end gap-3 pointer-events-none">
      {alerts.length > 0 && (
        <div
          role="alert"
          className="pointer-events-auto w-full sm:w-96 rounded-2xl bg-brown-dark text-cream-light shadow-2xl ring-4 ring-rose/60 p-4 animate-[popIn_0.3s_ease-out]"
        >
          <div className="flex items-center justify-between mb-3">
            <p className="flex items-center gap-2 font-heading text-lg">
              <FiBell className="animate-bounce text-rose" /> {alerts.length} new {alerts.length === 1 ? "alert" : "alerts"}
            </p>
            <button
              type="button"
              onClick={() => markSeen(alerts.map((a) => a.id))}
              className="rounded-full bg-rose text-white text-sm font-bold px-4 py-1.5 hover:bg-cream hover:text-brown transition-colors"
            >
              Seen
            </button>
          </div>
          <ul className="space-y-2 max-h-64 overflow-y-auto">
            {alerts.map((a) => (
              <li key={a.id} className="flex items-center justify-between gap-3 rounded-xl bg-white/10 px-3 py-2">
                <div className="min-w-0">
                  <p className="font-semibold text-sm truncate">{a.title}</p>
                  <p className="text-xs text-cream-light/70 truncate">{a.detail}</p>
                </div>
                <Link
                  href={a.href}
                  onClick={() => markSeen([a.id])}
                  className="shrink-0 text-xs font-bold text-rose hover:text-cream"
                >
                  View →
                </Link>
              </li>
            ))}
          </ul>
          {soundBlocked && enabled && <p className="text-xs text-amber-300 mt-2">Tap anywhere on the screen to allow the bell sound.</p>}
        </div>
      )}

      <div className="pointer-events-auto self-end">
        {enabled ? (
          <button
            type="button"
            onClick={() => writeEnabled(false)}
            className="flex items-center gap-2 rounded-full bg-green-600 text-white text-xs font-bold px-4 py-2 shadow-lg hover:bg-green-700"
            title="Order alerts are on: the bell rings for new orders. Tap to turn off."
          >
            <FiBell /> Order alerts on
            {alerts.length > 0 && (
              <span className="ml-1 min-w-5 h-5 px-1.5 rounded-full bg-rose text-white text-[11px] leading-5 text-center">
                {alerts.length}
              </span>
            )}
          </button>
        ) : (
          <button
            type="button"
            onClick={turnOn}
            className="flex items-center gap-2 rounded-full bg-rose text-white text-sm font-bold px-5 py-2.5 shadow-lg hover:bg-brown animate-pulse"
          >
            <FiBellOff /> Turn on order alerts
          </button>
        )}
      </div>
      {enabled && alerts.length === 0 && (
        <span className="sr-only" aria-live="polite">
          Order alerts are on
        </span>
      )}
    </div>
  );
}
