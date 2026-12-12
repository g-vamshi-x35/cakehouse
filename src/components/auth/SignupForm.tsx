"use client";

import { useActionState, useState } from "react";
import Link from "next/link";
import { nameFieldRules, onlyNameChars, onlyPhoneDigits, phoneFieldRules } from "@/lib/forms/fieldRules";
import { signUpAction, type AuthActionState } from "@/lib/auth/actions";

const inputClasses =
  "w-full rounded-xl border border-brown/20 bg-cream-light px-4 py-3 text-sm text-ink placeholder:text-ink/40 focus:outline-none focus:ring-2 focus:ring-rose/60 transition-shadow";

/** Customer sign-up: name, mobile number and date of birth — no password. */
export default function SignupForm({ next }: { next?: string }) {
  const [state, formAction, pending] = useActionState<AuthActionState, FormData>(signUpAction, null);
  // Controlled, so an error doesn't wipe what the customer typed.
  const [name, setName] = useState("");
  const [phone, setPhone] = useState("");
  const [dob, setDob] = useState("");
  const today = new Date();
  const maxDob = `${today.getFullYear() - 3}-12-31`;

  return (
    <form action={formAction} className="bg-cream rounded-3xl p-8 space-y-4 max-w-md w-full">
      <input type="hidden" name="next" value={next ?? "/account"} />
      <h1 className="font-heading text-3xl text-brown mb-1">Join Cake House</h1>
      <p className="text-ink/60 text-sm mb-4">
        Just your name, mobile number and birthday — no password to remember.
      </p>

      <div>
        <label htmlFor="su-name" className="text-xs text-ink/60 mb-1 block px-1 font-semibold">Your name</label>
        <input id="su-name" name="fullName" {...nameFieldRules} value={name} onChange={(e) => setName(onlyNameChars(e.target.value))} required placeholder="Full Name" className={inputClasses} />
      </div>
      <div>
        <label htmlFor="su-phone" className="text-xs text-ink/60 mb-1 block px-1 font-semibold">Mobile number</label>
        <input id="su-phone" name="phone" {...phoneFieldRules} value={phone} onChange={(e) => setPhone(onlyPhoneDigits(e.target.value))} required placeholder="10-digit mobile number" className={inputClasses} />
      </div>
      <div>
        <label htmlFor="su-dob" className="text-xs text-ink/60 mb-1 block px-1 font-semibold">
          Date of birth <span className="font-normal">(you use it to log in — and we send you a birthday treat 🎂)</span>
        </label>
        <input id="su-dob" name="birthday" type="date" value={dob} onChange={(e) => setDob(e.target.value)} required min="1910-01-01" max={maxDob} className={inputClasses} />
      </div>

      {state?.error && <p className="text-sm text-red-600 bg-red-50 rounded-lg px-4 py-2">{state.error}</p>}

      <button
        type="submit"
        disabled={pending}
        className="w-full rounded-full bg-rose text-white font-semibold py-3.5 hover:bg-brown transition-colors disabled:opacity-60"
      >
        {pending ? "Creating account..." : "Create Account"}
      </button>

      <p className="text-center text-sm text-ink/60">
        Already have an account?{" "}
        <Link href="/login" className="text-rose font-semibold hover:text-brown">
          Log in
        </Link>
      </p>
    </form>
  );
}
