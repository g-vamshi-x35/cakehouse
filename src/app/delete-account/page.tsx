import type { Metadata } from "next";
import Link from "next/link";
import { FiCheck, FiArchive, FiClock, FiSmartphone } from "react-icons/fi";
import { FaWhatsapp } from "react-icons/fa";
import PageHero from "@/components/ui/PageHero";
import DeleteAccountForm from "@/components/account-deletion/DeleteAccountForm";
import { emailVerificationAvailable } from "@/lib/actions/accountDeletion";
import { createClient } from "@/lib/supabase/server";
import { isSupabaseConfigured } from "@/lib/supabase/config";
import { buildWhatsAppLink } from "@/lib/whatsapp";
import { business } from "@/data/business";

export const metadata: Metadata = {
  title: "Delete Your Account | Cake House",
  description:
    "Request deletion of your Cake House account and personal data, and see what is deleted and what we must keep by law.",
};

const DELETED = [
  "Your login (email or mobile number and password)",
  "Your profile: name, mobile number, date of birth",
  "Saved delivery addresses and wishlist",
  "Notifications and messages sent to you in the app or website",
  "Product reviews you wrote",
  "Custom cake requests, including the reference photos you uploaded",
  "Messages you sent through our contact form",
];

const KEPT = [
  {
    title: "Order and payment records",
    text: "Order number, items, amounts, dates and payment status are kept for tax and accounting, as Indian law requires (generally up to 8 years). Your name, phone number and address are removed from them, and they are no longer linked to you.",
  },
  {
    title: "A record of this request",
    text: "The email address, dates and outcome of your deletion request, so we can show we handled it.",
  },
  {
    title: "Backups",
    text: "Deleted data can stay in our secure backups for up to 30 days before it is overwritten.",
  },
  {
    title: "Your bank / UPI app",
    text: "Payments you made through PhonePe, Google Pay or another UPI app are recorded by those services under their own policies.",
  },
];

// Shows whether the visitor is logged in, so it must not be cached.
export const dynamic = "force-dynamic";

export default async function DeleteAccountPage() {
  let signedInAs: string | null = null;
  if (isSupabaseConfigured()) {
    const supabase = await createClient();
    const {
      data: { user },
    } = await supabase.auth.getUser();
    if (user) {
      const { data: profile } = await supabase.from("profiles").select("full_name, phone, role").eq("id", user.id).maybeSingle();
      if (profile?.role === "customer") {
        const label = user.email?.endsWith("@app.cakehousekmp.in") ? profile.phone : user.email;
        signedInAs = [profile.full_name, label].filter(Boolean).join(" · ") || "your account";
      }
    }
  }
  const viaEmail = await emailVerificationAvailable();

  return (
    <>
      <PageHero
        eyebrow="Your Privacy"
        title="Delete Your Account"
        subtitle="You can ask us to delete your Cake House account and personal data at any time. Here's exactly what happens."
      />

      <section className="bg-cream-light py-14 md:py-20">
        <div className="container-px grid grid-cols-1 lg:grid-cols-[1fr_0.9fr] gap-8 lg:gap-12 items-start">
          <div className="space-y-8 order-2 lg:order-1">
            <div className="bg-cream rounded-3xl p-6 md:p-8">
              <h2 className="font-heading text-2xl text-brown mb-4">How it works</h2>
              <ol className="space-y-4">
                {[
                  { icon: FiCheck, text: "Enter the email address you registered with and send the request." },
                  {
                    icon: FiCheck,
                    text: viaEmail
                      ? "Open the confirmation link we email you (valid for 24 hours). This proves the request really came from you."
                      : "Our team confirms it's really you, using the details on your account, before anything is deleted.",
                  },
                  { icon: FiClock, text: "We delete your account and personal data within 7 days of confirmation." },
                ].map((s, i) => (
                  <li key={i} className="flex gap-3">
                    <span className="w-7 h-7 shrink-0 rounded-full bg-rose text-white text-sm font-bold flex items-center justify-center">
                      {i + 1}
                    </span>
                    <p className="text-sm text-ink/75 leading-relaxed pt-0.5">{s.text}</p>
                  </li>
                ))}
              </ol>
            </div>

            <div className="bg-cream rounded-3xl p-6 md:p-8">
              <h2 className="font-heading text-2xl text-brown mb-4">What we delete</h2>
              <ul className="space-y-2.5">
                {DELETED.map((d) => (
                  <li key={d} className="flex gap-3 text-sm text-ink/75">
                    <FiCheck className="text-green-700 shrink-0 mt-0.5" /> {d}
                  </li>
                ))}
              </ul>
            </div>

            <div className="bg-cream rounded-3xl p-6 md:p-8">
              <h2 className="font-heading text-2xl text-brown mb-1">What we may keep</h2>
              <p className="text-sm text-ink/60 mb-4">Only what the law requires or what is held by others:</p>
              <ul className="space-y-4">
                {KEPT.map((k) => (
                  <li key={k.title} className="flex gap-3">
                    <FiArchive className="text-brown/60 shrink-0 mt-1" />
                    <div>
                      <p className="text-sm font-semibold text-ink">{k.title}</p>
                      <p className="text-sm text-ink/65 leading-relaxed">{k.text}</p>
                    </div>
                  </li>
                ))}
              </ul>
              <p className="text-xs text-ink/50 mt-5">
                If you have an order that isn&apos;t delivered yet, we delete your account after it is delivered or cancelled. See
                our{" "}
                <Link href="/privacy-policy" className="text-rose font-semibold">
                  Privacy Policy
                </Link>{" "}
                for details.
              </p>
            </div>
          </div>

          <div className="order-1 lg:order-2 lg:sticky lg:top-28 space-y-5">
            <div className="bg-white rounded-3xl p-6 md:p-8 shadow-[0_10px_40px_-18px_rgba(31,20,17,0.35)] ring-1 ring-brown/10">
              <h2 className="font-heading text-2xl text-brown mb-1">Request deletion</h2>
              <p className="text-sm text-ink/60 mb-5">No login needed.</p>
              <DeleteAccountForm signedInAs={signedInAs} viaEmail={viaEmail} />
            </div>

            <div className="bg-cream rounded-3xl p-5 space-y-3">
              <p className="flex items-center gap-2 font-semibold text-brown text-sm">
                <FiSmartphone /> Signed up in the app with your mobile number?
              </p>
              <p className="text-sm text-ink/70">
                Open the Cake House app → <b>Account</b> → <b>Delete my account</b>. Or message us on WhatsApp from your
                registered number.
              </p>
              <a
                href={buildWhatsAppLink(`Hi ${business.name}! I'd like to delete my account. My registered mobile number is: `)}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-2 rounded-full bg-[#25D366] text-white text-sm font-semibold px-5 py-2.5 hover:opacity-90"
              >
                <FaWhatsapp /> WhatsApp us
              </a>
            </div>
          </div>
        </div>
      </section>
    </>
  );
}
