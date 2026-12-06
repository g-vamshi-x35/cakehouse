import type { Metadata } from "next";
import Link from "next/link";
import PageHero from "@/components/ui/PageHero";
import { business } from "@/data/business";

export const metadata: Metadata = {
  title: "Privacy Policy | Cake House",
  description:
    "How Cake House (Sri Marlapolama Bakery) collects, uses, shares and protects your information on our website and Android app.",
};

const UPDATED = "6 December 2026";

function Section({ id, title, children }: { id: string; title: string; children: React.ReactNode }) {
  return (
    <section id={id} className="scroll-mt-28 space-y-3">
      <h2 className="font-heading text-2xl text-brown">{title}</h2>
      <div className="space-y-3 text-[15px] leading-relaxed text-ink/80">{children}</div>
    </section>
  );
}

const li = "pl-1";

export default function PrivacyPolicyPage() {
  return (
    <>
      <PageHero
        eyebrow="Your Privacy"
        title="Privacy Policy"
        subtitle={`How ${business.name} looks after your information on our website and app.`}
      />

      <section className="bg-cream-light py-14 md:py-20">
        <div className="container-px max-w-3xl mx-auto">
          <article className="bg-white rounded-3xl p-6 md:p-10 shadow-[0_10px_40px_-18px_rgba(31,20,17,0.25)] ring-1 ring-brown/10 space-y-10">
            <p className="text-sm text-ink/55">Last updated: {UPDATED}</p>

            <Section id="who" title="1. Who we are">
              <p>
                {business.name} ({business.subBrand}) is a bakery at {business.address}. This policy covers our website{" "}
                <span className="font-semibold">cakehousekmp.in</span> and our Android app <span className="font-semibold">Cake House KMP</span>{" "}
                (package <span className="font-mono text-sm">in.cakehousekmp.app</span>). In this policy, &ldquo;we&rdquo; and &ldquo;us&rdquo;
                mean {business.name}.
              </p>
              <p>
                Questions about your data: email{" "}
                <a href={`mailto:${business.email}`} className="text-rose font-semibold">
                  {business.email}
                </a>{" "}
                or call/WhatsApp +91 {business.phones[0]}.
              </p>
            </Section>

            <Section id="collect" title="2. Information we collect">
              <p>We only collect what we need to take, make and deliver your order.</p>
              <ul className="list-disc pl-6 space-y-2">
                <li className={li}>
                  <b>Account details:</b> your name, mobile number, email address (website accounts), date of birth and a password.
                  Passwords are stored only in encrypted (hashed) form — we can never see them.
                </li>
                <li className={li}>
                  <b>Order details:</b> the items you order, cake message, delivery address, delivery date and time, special
                  instructions, coupon used, amounts, and whether you chose to pay a ₹100 advance or pay later.
                </li>
                <li className={li}>
                  <b>Location (only if you tap &ldquo;Use My Current Location&rdquo;):</b> your device&apos;s location, used once to fill in
                  your delivery address and work out the delivery charge. We don&apos;t track your location in the background.
                </li>
                <li className={li}>
                  <b>Photos you choose to share:</b> reference pictures for a custom cake request, from your gallery or camera.
                </li>
                <li className={li}>
                  <b>Reviews and messages:</b> product reviews you write and messages you send through our contact form.
                </li>
                <li className={li}>
                  <b>Technical information:</b> your IP address is used briefly to stop spam and abuse (rate limiting), and our hosting
                  and database providers keep standard security logs.
                </li>
              </ul>
              <p>
                <b>We do not collect</b> your UPI PIN, bank or card details. When you pay by UPI (PhonePe, Google Pay or another UPI
                app), the payment happens inside that app; we only see that a payment was received so we can confirm your order.
              </p>
              <p>
                <b>No ads and no tracking:</b> we don&apos;t show ads, don&apos;t use the advertising ID, and don&apos;t use analytics or tracking
                tools.
              </p>
            </Section>

            <Section id="use" title="3. How we use your information">
              <ul className="list-disc pl-6 space-y-2">
                <li className={li}>To take, prepare and deliver your orders and custom cake requests, and to calculate delivery charges.</li>
                <li className={li}>To contact you about your order by phone, WhatsApp, email or in-app notification.</li>
                <li className={li}>To check and confirm advance payments.</li>
                <li className={li}>To manage your account, saved addresses and order history.</li>
                <li className={li}>To send you a birthday wish or offer, if you gave us your date of birth.</li>
                <li className={li}>To keep our website and app secure and prevent fraud and spam.</li>
                <li className={li}>To keep records we must keep by law (for example, for tax and accounting).</li>
              </ul>
              <p>We never sell your personal information or share it for advertising.</p>
            </Section>

            <Section id="share" title="4. Who we share it with">
              <p>Only with the people and services needed to run the bakery:</p>
              <ul className="list-disc pl-6 space-y-2">
                <li className={li}>
                  <b>Our staff and delivery team</b> — to make and deliver your order (they see your name, phone, address and order).
                </li>
                <li className={li}>
                  <b>Supabase</b> — our secure database, login and file storage provider, where your account, orders and photos are
                  stored.
                </li>
                <li className={li}>
                  <b>Our website hosting provider</b> — which runs the website.
                </li>
                <li className={li}>
                  <b>OpenStreetMap (Nominatim)</b> — only when you use &ldquo;Use My Current Location&rdquo;, to turn map coordinates into
                  an address.
                </li>
                <li className={li}>
                  <b>Email and notification services</b> — to send you order and account emails, and to alert our staff about new
                  orders (staff alerts contain only the order number, amount and delivery date — not your phone or address).
                </li>
                <li className={li}>
                  <b>WhatsApp</b> — only when you choose to message us there.
                </li>
                <li className={li}>
                  <b>Authorities</b> — if the law requires us to.
                </li>
              </ul>
            </Section>

            <Section id="device" title="5. Information stored on your device">
              <p>
                The website and app store a login token on your device so you stay signed in. The website may also remember your
                name, phone and address in your browser to fill in your next order faster. You can clear these by logging out or
                clearing your browser or app data.
              </p>
            </Section>

            <Section id="keep" title="6. How long we keep it">
              <ul className="list-disc pl-6 space-y-2">
                <li className={li}>Your account and saved details: until you delete your account.</li>
                <li className={li}>
                  Order and payment records: for as long as Indian tax and accounting laws require (generally up to 8 years). If you
                  delete your account, we remove your name, phone number and address from these records.
                </li>
                <li className={li}>Custom cake photos: until the request is finished or you delete your account.</li>
                <li className={li}>Backups: deleted data can remain in secure backups for up to 30 days.</li>
              </ul>
            </Section>

            <Section id="rights" title="7. Your choices and rights">
              <p>
                You can see and update your details in your account, and ask us for a copy of your data or to correct it. You can
                delete your account at any time:
              </p>
              <ul className="list-disc pl-6 space-y-2">
                <li className={li}>
                  In the app: <b>Account → Delete my account</b>.
                </li>
                <li className={li}>
                  On the website:{" "}
                  <Link href="/delete-account" className="text-rose font-semibold">
                    cakehousekmp.in/delete-account
                  </Link>
                  .
                </li>
              </ul>
              <p>
                We delete your account and personal data within 7 days of confirming your request. These rights include those
                under India&apos;s Digital Personal Data Protection Act, 2023. To raise a concern, contact us using the details in
                section 1.
              </p>
            </Section>

            <Section id="security" title="8. How we protect it">
              <p>
                Information is sent over encrypted connections (HTTPS). Access to customer data is limited to our team and protected
                by database security rules; custom cake photos are stored privately and can only be opened by our staff. No system
                is 100% secure, but we work to keep your information safe.
              </p>
            </Section>

            <Section id="children" title="9. Children">
              <p>
                Our website and app are meant for adults (18+) placing orders. We don&apos;t knowingly collect information from children.
                If you believe a child has given us information, contact us and we&apos;ll delete it.
              </p>
            </Section>

            <Section id="changes" title="10. Changes to this policy">
              <p>
                We may update this policy when our services change. The date at the top shows the latest version. Important changes
                will be shown on the website or in the app.
              </p>
            </Section>
          </article>
        </div>
      </section>
    </>
  );
}
