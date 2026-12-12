import type { Metadata } from "next";
import GoHome from "./GoHome";
import { createClient } from "@/lib/supabase/server";
import { isSupabaseConfigured } from "@/lib/supabase/config";

export const metadata: Metadata = { title: "Welcome | Cake House", robots: { index: false } };

export default async function SignupThanksPage() {
  let firstName = "";
  if (isSupabaseConfigured()) {
    const supabase = await createClient();
    const { data: auth } = await supabase.auth.getUser();
    if (auth.user) {
      const { data: profile } = await supabase.from("profiles").select("full_name").eq("id", auth.user.id).maybeSingle();
      firstName = (profile?.full_name ?? "").trim().split(" ")[0];
    }
  }
  return (
    <section className="bg-cream-light min-h-[70vh] flex items-center justify-center px-4 py-16">
      <div className="bg-cream rounded-3xl p-8 max-w-md w-full text-center space-y-4">
        <div className="text-6xl" aria-hidden>🎉</div>
        <h1 className="font-heading text-3xl text-brown">Thank you{firstName ? `, ${firstName}` : ""}!</h1>
        <p className="text-ink/70">
          Your Cake House account is ready. Next time, log in with just your mobile number and date of birth.
        </p>
        <p className="text-sm text-ink/50">Opening the home page…</p>
        <GoHome />
      </div>
    </section>
  );
}
