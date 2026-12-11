import type { FormEvent, InputHTMLAttributes } from "react";

/** Keep only digits, at most 10 (an Indian mobile number). A pasted +91 / 0 prefix is dropped. */
export const onlyPhoneDigits = (v: string) => {
  let d = v.replace(/\D/g, "");
  if (d.length === 12 && d.startsWith("91")) d = d.slice(2);
  else if (d.length === 11 && d.startsWith("0")) d = d.slice(1);
  return d.slice(0, 10);
};

/** Keep only letters (any language), spaces and dots — no numbers or symbols. */
export const onlyNameChars = (v: string) =>
  v.replace(/[^\p{L}\p{M} .]/gu, "").replace(/\s{2,}/g, " ").replace(/^[\s.]+/, "").slice(0, 60);

type Rules = Pick<
  InputHTMLAttributes<HTMLInputElement>,
  "type" | "inputMode" | "maxLength" | "pattern" | "title" | "autoComplete" | "onInput"
>;

/**
 * Props for a phone box: the keyboard shows numbers, letters and symbols are
 * removed as they're typed, and the form won't submit unless it's exactly a
 * 10-digit mobile number starting 6–9. The server checks the same rule.
 */
export const phoneFieldRules: Rules = {
  type: "tel",
  inputMode: "numeric",
  pattern: "[6-9][0-9]{9}",
  title: "Enter a valid 10-digit mobile number",
  autoComplete: "tel-national",
  onInput: (e: FormEvent<HTMLInputElement>) => {
    const el = e.currentTarget;
    const clean = onlyPhoneDigits(el.value);
    if (clean !== el.value) el.value = clean;
  },
};

/** Props for a name box: letters, spaces and dots only (numbers/symbols removed as typed). */
export const nameFieldRules: Rules = {
  type: "text",
  maxLength: 60,
  pattern: "[\\p{L}\\p{M} .]{2,60}",
  title: "Please use letters only",
  autoComplete: "name",
  onInput: (e: FormEvent<HTMLInputElement>) => {
    const el = e.currentTarget;
    const clean = onlyNameChars(el.value);
    if (clean !== el.value) el.value = clean;
  },
};
