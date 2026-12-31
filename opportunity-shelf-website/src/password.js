// Says exactly what is wrong with a new password (and with the rest of the sign-up form).
// The rules match the Clerk dashboard (User & authentication > Password): change both together.
export const PASSWORD_MIN = 8;
export const PASSWORD_MAX = 64;
const SPECIAL = /[!"#$%&'()*+,\-./:;<=>?@[\]^_`{|}~]/; // the characters Clerk counts as special

// id, what the checklist shows, and the test. Letters and numbers are A-Z, a-z and 0-9 only, as in Clerk.
export const PASSWORD_RULES = [
  { id: 'length', label: `${PASSWORD_MIN} to ${PASSWORD_MAX} characters`, ok: (p) => p.length >= PASSWORD_MIN && p.length <= PASSWORD_MAX },
  { id: 'upper', label: 'A capital letter (A-Z)', ok: (p) => /[A-Z]/.test(p) },
  { id: 'lower', label: 'A lowercase letter (a-z)', ok: (p) => /[a-z]/.test(p) },
  { id: 'number', label: 'A number (0-9)', ok: (p) => /[0-9]/.test(p) },
  { id: 'special', label: 'A symbol, like ! ? @ # or $', ok: (p) => SPECIAL.test(p) },
];

const NEEDS = { upper: 'a capital letter', lower: 'a lowercase letter', number: 'a number', special: 'a symbol like ! ? @ # or $' };
const joinAnd = (items) => (items.length < 2 ? items.join('') : `${items.slice(0, -1).join(', ')} and ${items.at(-1)}`);
const plural = (n) => `${n} ${n === 1 ? 'character' : 'characters'}`;

// Everything wrong with the password in one message, or '' when it's fine.
export function passwordProblem(password, { email = '', username = '' } = {}) {
  if (!password) return 'Enter a password.';
  const missing = PASSWORD_RULES.filter((r) => r.id !== 'length' && !r.ok(password)).map((r) => NEEDS[r.id]);
  const tooLong = password.length - PASSWORD_MAX;
  const short = PASSWORD_MIN - password.length;
  if (short > 0) missing.unshift(`at least ${short} more ${short === 1 ? 'character' : 'characters'}`);
  const parts = [];
  if (missing.length) parts.push(`Your password needs ${joinAnd(missing)}.`);
  if (tooLong > 0) parts.push(`Your password is ${plural(tooLong)} too long (${PASSWORD_MAX} is the most).`);
  if (!SPECIAL.test(password) && /[^A-Za-z0-9]/.test(password)) parts.push('Spaces, emoji and accented letters don’t count as symbols.');
  const same = password.toLowerCase();
  if (!parts.length && [email, username].some((v) => v && v.trim().toLowerCase() === same)) parts.push('Your password can’t be the same as your email or username.');
  return parts.join(' ');
}

// What to say under the password box. The checklist beside it covers the plain rules, so this is only the rest.
export function passwordNote(password, problem) {
  if (!password || PASSWORD_RULES.every((r) => r.ok(password))) return password ? problem : '';
  return problem.match(/Spaces, emoji.*?symbols\./)?.[0] ?? '';
}

export function usernameProblem(value) {
  const name = value.trim();
  if (!name) return 'Pick a username.';
  if (/[^A-Za-z0-9_-]/.test(name)) return 'Your username can only use letters, numbers, - and _ (no spaces).';
  if (name.length < 4) return 'Your username is too short. Use at least 4 characters.';
  if (name.length > 24) return 'Your username is too long. Use 24 characters or fewer.';
  if (/^[0-9]+$/.test(name)) return 'Your username needs at least one letter.';
  return '';
}

// What Clerk's error codes mean, in our words. Anything not listed keeps Clerk's own message.
const CODES = {
  form_password_pwned: 'That password was found in a data leak, so it isn’t safe. Pick a different one.',
  form_password_compromised: 'That password may have been leaked. Pick a different one.',
  form_password_not_strong_enough: 'That password is too easy to guess. Make it longer or less common.',
  form_password_matches_identifier: 'Your password can’t be the same as your email or username.',
  form_password_size_in_bytes_exceeded: 'Your password is too long. Try a shorter one, or fewer emoji.',
  form_password_length_too_short: `Your password is too short. Use at least ${PASSWORD_MIN} characters.`,
  form_password_length_too_long: `Your password is too long. Use ${PASSWORD_MAX} characters or fewer.`,
  form_password_no_uppercase: `Your password needs ${NEEDS.upper}.`,
  form_password_no_lowercase: `Your password needs ${NEEDS.lower}.`,
  form_password_no_number: `Your password needs ${NEEDS.number}.`,
  form_password_no_special_char: `Your password needs ${NEEDS.special}.`,
  form_username_needs_non_number_char: 'Your username needs at least one letter.',
  form_email_address_blocked: 'That email service isn’t allowed. Use a regular email address.',
  form_code_incorrect: 'That code isn’t right. Check the newest email from us and try again.',
  too_many_requests: 'Too many tries in a row. Wait a minute, then try again.',
};
const TAKEN = {
  username: 'That username is taken. Try another one.',
  email_address: 'An account already uses that email. Log in instead.',
};

// Which box Clerk's first complaint is about: 'email', 'username', 'password' or '' when it's none of them.
export function errorField(err) {
  const e = err?.errors?.[0];
  const about = `${e?.code ?? ''} ${e?.meta?.paramName ?? e?.meta?.param_name ?? ''}`;
  return about.match(/password|username|email/)?.[0] ?? '';
}

// Every reason Clerk gave, not just the first.
export function explainErrors(err, fallback) {
  const all = (err?.errors ?? []).map((e) => (e.code === 'form_identifier_exists' && TAKEN[e.meta?.paramName ?? e.meta?.param_name])
    || CODES[e.code] || e.longMessage || e.long_message || e.message).filter(Boolean);
  return [...new Set(all)].join('\n') || fallback;
}
