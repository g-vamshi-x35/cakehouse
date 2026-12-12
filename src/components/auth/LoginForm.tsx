"use client";

import { useActionState, useState } from "react";
import Link from "next/link";
import { onlyPhoneDigits, phoneFieldRules } from "@/lib/forms/fieldRules";
import { phoneSignInAction, signInAction, type AuthActionState } from "@/lib/auth/actions";

const inputClasses =
  "w-full rounded-xl border border-brown/20 bg-cream-light px-4 py-3 text-sm text-ink placeholder:text-ink/40 focus:outline-none focus:ring-2 focus:ring-rose/60 transition-shadow";

/** Customers log in with mobile number + date of birth; older email accounts can still use a password. */
export default function LoginForm({ next }: { next?: string }) {
  const [emailMode, setEmailMode] = useState(false);
  // Controlled, so a wrong try doesn't wipe what the customer typed.
  const [phone, setPhone] = useState("");
  const [dob, setDob] = useState("");
  const [email, setEmail] = useState("");
  const [phoneState, phoneAction, phonePending] = useActionState<AuthActionState, FormData>(phoneSignInAction, null);
  const [emailState, emailAction, emailPending] = useActionState<AuthActionState, FormData>(signInAction, null);
  const state = emailMode ? emailState : phoneState;
  const pending = emailMode ? emailPending : phonePending;

  return (
    <form action={emailMode ? emailAction : phoneAction} className="bg-cream rounded-3xl p-8 space-y-4 max-w-md w-full">
      <input type="hidden" name="next" value={next ?? "/account"} />
      <h1 className="font-heading text-3xl text-brown mb-1">Welcome Back</h1>
      <p className="text-ink/60 text-sm mb-4">Log in to track orders, save addresses and more.</p>

      {emailMode ? (
        <>
          <input name="email" type="email" value={email} onChange={(e) => setEmail(e.target.value)} required placeholder="Email Address" className={inputClasses} />
          <input name="password" type="password" required placeholder="Password" className={inputClasses} />
          <p className="text-right -mt-2">
            <Link href="/forgot-password" className="text-xs text-ink/50 hover:text-rose">
              Forgot password?
            </Link>
          </p>
        </>
      ) : (
        <>
          <div>
            <label htmlFor="li-phone" className="text-xs text-ink/60 mb-1 block px-1 font-semibold">Mobile number</label>
            <input id="li-phone" name="phone" {...phoneFieldRules} value={phone} onChange={(e) => setPhone(onlyPhoneDigits(e.target.value))} required placeholder="10-digit mobile number" className={inputClasses} />
          </div>
          <div>
            <label htmlFor="li-dob" className="text-xs text-ink/60 mb-1 block px-1 font-semibold">Date of birth</label>
            <input id="li-dob" name="birthday" type="date" value={dob} onChange={(e) => setDob(e.target.value)} required min="1910-01-01" className={inputClasses} />
          </div>
        </>
      )}

      {state?.error && <p className="text-sm text-red-600 bg-red-50 rounded-lg px-4 py-2">{state.error}</p>}

      <button
        type="submit"
        disabled={pending}
        className="w-full rounded-full bg-rose text-white font-semibold py-3.5 hover:bg-brown transition-colors disabled:opacity-60"
      >
        {pending ? "Logging in..." : "Log In"}
      </button>

      <p className="text-center text-sm text-ink/60">
        New here?{" "}
        <Link href="/signup" className="text-rose font-semibold hover:text-brown">
          Create an account
        </Link>
      </p>
      <p className="text-center text-xs text-ink/50">
        <button type="button" onClick={() => setEmailMode((v) => !v)} className="font-semibold text-brown hover:text-rose underline">
          {emailMode ? "Log in with mobile number instead" : "Have an older email account? Log in with password"}
        </button>
      </p>
      <p className="text-center text-xs text-ink/40">
        Bakery owner or employee?{" "}
        <Link href="/staff/login" prefetch={false} className="font-semibold text-brown hover:text-rose">
          Staff login here
        </Link>
      </p>
    </form>
  );
}
