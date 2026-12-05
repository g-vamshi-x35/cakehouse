import type { Metadata } from "next";
import Link from "next/link";
import PageHero from "@/components/ui/PageHero";
import ConfirmDeletionForm from "@/components/account-deletion/ConfirmDeletionForm";

export const metadata: Metadata = {
  title: "Confirm Account Deletion | Cake House",
  robots: { index: false, follow: false },
};

type Props = { searchParams: Promise<{ token?: string }> };

export default async function ConfirmDeletionPage({ searchParams }: Props) {
  const { token } = await searchParams;
  const valid = typeof token === "string" && /^[A-Za-z0-9_-]{20,100}$/.test(token);

  return (
    <>
      <PageHero eyebrow="Your Privacy" title="Confirm Account Deletion" />
      <section className="bg-cream-light py-14 md:py-20">
        <div className="container-px max-w-lg mx-auto">
          <div className="bg-white rounded-3xl p-6 md:p-8 shadow-[0_10px_40px_-18px_rgba(31,20,17,0.35)] ring-1 ring-brown/10">
            {valid ? (
              <ConfirmDeletionForm token={token} />
            ) : (
              <div className="text-center space-y-4">
                <p className="text-ink/70">This confirmation link isn&apos;t valid.</p>
                <Link href="/delete-account" className="inline-block rounded-full bg-brown text-cream-light font-semibold px-6 py-3">
                  Send a new request
                </Link>
              </div>
            )}
          </div>
        </div>
      </section>
    </>
  );
}
