/**
 * Password hashing for the site's own users, as in core's packages/service-kit (copied). Workers have
 * no scrypt or argon2, so this is PBKDF2-HMAC-SHA-256 from WebCrypto at the Workers maximum of
 * 100 000 iterations. The stored string names its iteration count.
 */
export const ITERATIONS = 100_000;
const SCHEME = "pbkdf2-sha256";
const SALT_BYTES = 16;
const HASH_BITS = 256;

const b64 = (bytes: Uint8Array) => btoa(String.fromCharCode(...bytes));
const unb64 = (s: string) => Uint8Array.from(atob(s), (c) => c.charCodeAt(0));

async function derive(password: string, salt: Uint8Array<ArrayBuffer>, iterations: number): Promise<Uint8Array> {
  const key = await crypto.subtle.importKey("raw", new TextEncoder().encode(password.normalize("NFKC")), "PBKDF2", false, ["deriveBits"]);
  return new Uint8Array(await crypto.subtle.deriveBits({ name: "PBKDF2", hash: "SHA-256", salt, iterations }, key, HASH_BITS));
}

/** `pbkdf2-sha256$<iterations>$<salt b64>$<hash b64>` */
export async function hashPassword(password: string, iterations = ITERATIONS): Promise<string> {
  const salt = crypto.getRandomValues(new Uint8Array(SALT_BYTES));
  return `${SCHEME}$${iterations}$${b64(salt)}$${b64(await derive(password, salt, iterations))}`;
}

/** Same length and every byte looked at, so the time taken says nothing about where they differ. */
function equalBytes(a: Uint8Array, b: Uint8Array): boolean {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) diff |= a[i] ^ b[i];
  return diff === 0;
}

/**
 * `needsRehash`: the password was right but hashed with another iteration count than the target.
 * A hash that cannot verify (`!`, malformed) still spends the time of a verification, so it does
 * not answer faster than a wrong password would.
 */
export async function verifyPassword(password: string, stored: string, target = ITERATIONS): Promise<{ ok: boolean; needsRehash: boolean }> {
  const [scheme, iter, salt, hash] = stored.split("$");
  const iterations = Number(iter);
  if (scheme !== SCHEME || !Number.isInteger(iterations) || iterations < 1 || iterations > ITERATIONS || !salt || !hash) {
    await burnVerification(password, target);
    return { ok: false, needsRehash: false };
  }
  const ok = equalBytes(await derive(password, unb64(salt), iterations), unb64(hash));
  return { ok, needsRehash: ok && iterations !== target };
}

/** Spends the time of one verification without an account, so an unknown email answers as slowly as a wrong password. */
export async function burnVerification(password: string, target = ITERATIONS): Promise<void> {
  await derive(password, new Uint8Array(SALT_BYTES), target);
}

/** Rules for a new password: long enough to matter, short enough not to be a CPU sink. */
export function passwordProblem(password: unknown): string | null {
  if (typeof password !== "string") return "password must be a string";
  if (password.length < 10) return "password must be at least 10 characters";
  if (password.length > 200) return "password must be at most 200 characters";
  return null;
}
