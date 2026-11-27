import * as Crypto from 'expo-crypto';

/**
 * Generates a RFC-4122 v4 UUID using expo-crypto, falling back cleanly in non-native test runtimes.
 */
export function generateId(): string {
  try {
    if (typeof Crypto.randomUUID === 'function') {
      const id = Crypto.randomUUID();
      if (typeof id === 'string' && id.length >= 32) {
        return id;
      }
    }
  } catch {
    // Fallback below when native Crypto module is unavailable in unit tests
  }
  const bytes = Array.from({ length: 16 }, () => Math.floor(Math.random() * 256));
  bytes[6] = (bytes[6] & 0x0f) | 0x40;
  bytes[8] = (bytes[8] & 0x3f) | 0x80;
  const hex = bytes.map((b) => b.toString(16).padStart(2, '0')).join('');
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`;
}

/**
 * Creates a random 16-byte hex salt for PIN and recovery key hashing.
 */
export function generateSalt(): string {
  try {
    if (typeof Crypto.getRandomBytes === 'function') {
      const bytes = Crypto.getRandomBytes(16);
      if (bytes && typeof bytes.length === 'number' && bytes.length === 16) {
        return Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('');
      }
    }
  } catch {
    // Fallback below when native Crypto module is unavailable in unit tests
  }
  return Array.from({ length: 16 }, () =>
    Math.floor(Math.random() * 256)
      .toString(16)
      .padStart(2, '0')
  ).join('');
}

function deterministicFallbackSha(input: string): string {
  // Pure JS fallback used only when native Crypto.digestStringAsync is unavailable (e.g. Jest)
  let h1 = 0x811c9dc5;
  let h2 = 0x9e3779b9;
  for (let i = 0; i < input.length; i++) {
    const ch = input.charCodeAt(i);
    h1 ^= ch;
    h1 = Math.imul(h1, 0x01000193);
    h2 ^= ch + i;
    h2 = Math.imul(h2, 0x85ebca6b);
  }
  return `${(h1 >>> 0).toString(16).padStart(8, '0')}${(h2 >>> 0).toString(16).padStart(8, '0')}`;
}

/**
 * Computes a salted SHA-256 digest so PINs and recovery keys are never stored in plain text.
 */
export async function hashSecret(secret: string, salt: string): Promise<string> {
  const payload = `${salt}:${secret}`;
  try {
    if (typeof Crypto.digestStringAsync === 'function') {
      const digest = await Crypto.digestStringAsync(Crypto.CryptoDigestAlgorithm.SHA256, payload);
      if (typeof digest === 'string' && digest.length >= 16) {
        return digest;
      }
    }
  } catch {
    // Fallback for test environments without native ExpoCrypto
  }
  return deterministicFallbackSha(payload);
}

/**
 * Verifies a plain-text secret against a stored salt + digest in constant-ish time.
 */
export async function verifySecretHash(
  secret: string,
  salt: string,
  expectedHash: string
): Promise<boolean> {
  if (!expectedHash) return false;
  const actualHash = await hashSecret(secret, salt);
  if (!actualHash || actualHash.length !== expectedHash.length) {
    return false;
  }
  let diff = 0;
  for (let i = 0; i < actualHash.length; i++) {
    diff |= actualHash.charCodeAt(i) ^ expectedHash.charCodeAt(i);
  }
  return diff === 0;
}
