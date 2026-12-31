import test from 'node:test';
import assert from 'node:assert/strict';
import { passwordProblem, usernameProblem, explainErrors, PASSWORD_RULES } from '../../src/password.js';

// Clerk's own check, copied from @clerk/clerk-js, with this site's settings.
const clerkAccepts = (p) => p.length >= 8 && p.length <= 64 && /\d/.test(p) && /[a-z]/.test(p) && /[A-Z]/.test(p)
  && /[!"#$%&'()*+,-./:;<=>?@[\]^_`{|}~]/.test(p);

test('agrees with Clerk on every kind of password', () => {
  const bits = ['a', 'Z', '7', '!', '-', '\\', ' ', 'é', '😀', 'abcdefgh', 'x'.repeat(57)];
  let n = 0;
  for (let i = 0; i < bits.length ** 4; i++) {
    let p = '';
    for (let k = 0, v = i; k < 4; k++, v = Math.floor(v / bits.length)) p += bits[v % bits.length];
    assert.equal(passwordProblem(p) === '', clerkAccepts(p), JSON.stringify(p));
    n++;
  }
  assert.ok(n > 10000);
  for (let c = 32; c < 127; c++) { const p = `Abcdefg1${String.fromCharCode(c)}`; assert.equal(passwordProblem(p) === '', clerkAccepts(p), p); }
});

test('names everything that is missing at once', () => {
  assert.equal(passwordProblem('soccer'), 'Your password needs at least 2 more characters, a capital letter, a number and a symbol like ! ? @ # or $.');
  assert.equal(passwordProblem('Soccer2027'), 'Your password needs a symbol like ! ? @ # or $.');
  assert.match(passwordProblem('Soccer 2027'), /Spaces, emoji and accented letters don’t count/);
  assert.match(passwordProblem(`Aa1!${'x'.repeat(63)}`), /3 characters too long/);
  assert.match(passwordProblem('Kid!2027', { username: 'kid!2027' }), /same as your email or username/);
  assert.equal(passwordProblem('Soccer2027!'), '');
  assert.equal(PASSWORD_RULES.length, 5);
});

test('usernames and Clerk errors get exact reasons', () => {
  for (const [v, re] of [['', /Pick/], ['abc', /too short/], ['a b cd', /no spaces/], ['12345', /one letter/], ['x'.repeat(25), /too long/]]) assert.match(usernameProblem(v), re);
  assert.equal(usernameProblem('sky_kid7'), '');
  const err = { errors: [{ code: 'form_identifier_exists', meta: { paramName: 'username' } }, { code: 'form_password_pwned' }, { code: 'new_code', longMessage: 'Something else.' }] };
  assert.equal(explainErrors(err, 'x'), 'That username is taken. Try another one.\nThat password was found in a data leak, so it isn’t safe. Pick a different one.\nSomething else.');
  assert.equal(explainErrors(new Error('offline'), 'Try again.'), 'Try again.');
});
