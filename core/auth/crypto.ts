import crypto from 'node:crypto';

/**
 * Enterprise Password Hashing and Constant-Time Verification
 * Built using native node:crypto scrypt with random salt.
 * Zero external dependencies, resistant to GPU/ASIC rainbow table attacks.
 */

const KEY_LENGTH = 64;
const SALT_LENGTH = 16;
const SCRYPT_OPTIONS = {
  N: 16384, // CPU/memory cost
  r: 8,     // block size
  p: 1      // parallelization
};

export function hashPassword(password: string): string {
  const salt = crypto.randomBytes(SALT_LENGTH).toString('hex');
  const derivedKey = crypto.scryptSync(password, salt, KEY_LENGTH, SCRYPT_OPTIONS);
  return `${salt}:${derivedKey.toString('hex')}`;
}

export function verifyPassword(password: string, combinedHash: string): boolean {
  if (!combinedHash || !combinedHash.includes(':')) {
    return false;
  }
  const [salt, keyHex] = combinedHash.split(':');
  if (!salt || !keyHex) {
    return false;
  }

  const keyBuffer = Buffer.from(keyHex, 'hex');
  const derivedKey = crypto.scryptSync(password, salt, KEY_LENGTH, SCRYPT_OPTIONS);

  // Constant-time comparison to prevent timing side-channel attacks
  if (keyBuffer.length !== derivedKey.length) {
    return false;
  }
  return crypto.timingSafeEqual(keyBuffer, derivedKey);
}

/**
 * Generate cryptographically secure random API keys and session tokens
 */
export function generateSecureKey(prefix: string = 'nandi', length: number = 32): string {
  const bytes = crypto.randomBytes(length).toString('hex');
  return `${prefix}_${bytes}`;
}
