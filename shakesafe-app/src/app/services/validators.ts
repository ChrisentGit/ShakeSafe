/*
 * Class topic: SECURITY (input validation).
 *
 * Every piece of text the user types is validated BEFORE it is stored or put
 * into a URL. Validation is the first line of defence against injection; the
 * second is that Angular interpolation ({{ }}) escapes HTML when displaying.
 */
import { AbstractControl, ValidationErrors, ValidatorFn } from '@angular/forms';

/** Letters (any language, so "Peña" works), spaces, dot, apostrophe, hyphen. */
export const NAME_PATTERN = /^[\p{L} .'-]+$/u;
export const NAME_MAX = 40;

/** Philippine mobile: 09XXXXXXXXX or +639XXXXXXXXX (after removing spaces/dashes). */
export const PH_MOBILE_PATTERN = /^(09\d{9}|\+639\d{9})$/;

export const SOS_MESSAGE_MAX = 160;

/** Remove spaces, dashes, dots and brackets people type in phone numbers. */
export function cleanPhone(raw: string): string {
  return raw.replace(/[\s\-().]/g, '');
}

export function isValidPhMobile(raw: string): boolean {
  return PH_MOBILE_PATTERN.test(cleanPhone(raw));
}

/** Always store numbers in one format: +639XXXXXXXXX. */
export function normalizePhMobile(raw: string): string {
  const n = cleanPhone(raw);
  if (!PH_MOBILE_PATTERN.test(n)) {
    throw new Error('Invalid PH mobile number');
  }
  return n.startsWith('09') ? '+63' + n.slice(1) : n;
}

/** Collapse inner whitespace and trim. */
export function cleanName(raw: string): string {
  return raw.replace(/\s+/g, ' ').trim();
}

export function isValidName(raw: string): boolean {
  const n = cleanName(raw);
  return n.length >= 1 && n.length <= NAME_MAX && NAME_PATTERN.test(n);
}

/**
 * Custom SOS message: strip control characters (they could break the SMS/URL
 * or hide text), collapse whitespace, cap at 160 chars (one SMS segment).
 */
export function sanitizeSosMessage(raw: string): string {
  const noControl = raw.replace(/[\u0000-\u001F\u007F-\u009F]/g, ' ');
  return noControl.replace(/\s+/g, ' ').trim().slice(0, SOS_MESSAGE_MAX);
}

/* ---------- Angular Reactive Forms validators ---------- */

export const nameValidator: ValidatorFn = (control: AbstractControl): ValidationErrors | null => {
  const value = String(control.value ?? '');
  const n = cleanName(value);
  if (n.length === 0) return null; // "required" handles empty
  if (n.length > NAME_MAX) return { nameTooLong: true };
  // "<script>alert(1)</script>" fails here because < > ( ) / are not allowed.
  return NAME_PATTERN.test(n) ? null : { nameChars: true };
};

export const phMobileValidator: ValidatorFn = (control: AbstractControl): ValidationErrors | null => {
  const value = String(control.value ?? '');
  if (value.trim().length === 0) return null;
  return isValidPhMobile(value) ? null : { phMobile: true };
};
