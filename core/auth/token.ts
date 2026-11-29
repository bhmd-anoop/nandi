import crypto from 'node:crypto';
import { NandiDiagnosticError } from '../errors/diagnostic.js';

export interface TokenPayload {
  sub: string;       // User ID
  role: string;      // User Role (e.g. 'admin', 'staff', 'sales_user')
  email?: string;
  roles?: string[];  // Multi-role support
  [key: string]: any;
}

export interface DecodedToken extends TokenPayload {
  iat: number;
  exp: number;
}

function base64UrlEncode(str: string | Buffer): string {
  const buf = Buffer.isBuffer(str) ? str : Buffer.from(str, 'utf-8');
  return buf
    .toString('base64')
    .replace(/=/g, '')
    .replace(/\+/g, '-')
    .replace(/\//g, '_');
}

function base64UrlDecode(str: string): string {
  let base64 = str.replace(/-/g, '+').replace(/_/g, '/');
  while (base64.length % 4) {
    base64 += '=';
  }
  return Buffer.from(base64, 'base64').toString('utf-8');
}

/**
 * Signs a payload with HMAC-SHA256 (HS256) into a standardized JWT.
 * Zero external npm dependencies.
 */
export function signJwt(
  payload: TokenPayload,
  secret: string,
  expiresInSeconds: number = 900 // Default 15 minutes
): string {
  if (!secret) {
    throw new Error('JWT secret must be specified');
  }

  const header = {
    alg: 'HS256',
    typ: 'JWT'
  };

  const now = Math.floor(Date.now() / 1000);
  const fullPayload: DecodedToken = {
    ...payload,
    iat: now,
    exp: now + expiresInSeconds
  };

  const encodedHeader = base64UrlEncode(JSON.stringify(header));
  const encodedPayload = base64UrlEncode(JSON.stringify(fullPayload));
  const dataToSign = `${encodedHeader}.${encodedPayload}`;

  const signature = crypto
    .createHmac('sha256', secret)
    .update(dataToSign)
    .digest();

  const encodedSignature = base64UrlEncode(signature);
  return `${dataToSign}.${encodedSignature}`;
}

/**
 * Verifies a JWT's signature and expiration in constant time.
 */
export function verifyJwt(token: string, secret: string): DecodedToken {
  if (!token || typeof token !== 'string') {
    throw new NandiDiagnosticError({
      category: 'PERMISSION',
      code: 'E_AUTH_TOKEN_MISSING',
      message: 'Authentication token is missing',
      why: 'No bearer token or API key was provided with the request.',
      suggestion: 'Pass a valid Bearer token in the "Authorization: Bearer <token>" header.'
    });
  }

  const parts = token.trim().replace(/^Bearer\s+/i, '').split('.');
  if (parts.length !== 3) {
    throw new NandiDiagnosticError({
      category: 'PERMISSION',
      code: 'E_AUTH_TOKEN_MALFORMED',
      message: 'Authentication token format is invalid',
      why: 'The token does not adhere to standard JWT formatting (header.payload.signature).',
      suggestion: 'Re-authenticate to acquire a newly minted access token.'
    });
  }

  const [encodedHeader, encodedPayload, encodedSignature] = parts;

  let header: { alg?: string; typ?: string };
  try {
    header = JSON.parse(base64UrlDecode(encodedHeader));
  } catch {
    throw new NandiDiagnosticError({
      category: 'PERMISSION',
      code: 'E_AUTH_TOKEN_MALFORMED',
      message: 'Token header could not be decoded',
      why: 'The JWT header is not valid base64url JSON.',
      suggestion: 'Obtain a fresh token via /api/v1/auth/login.'
    });
  }

  if (header.alg !== 'HS256') {
    throw new NandiDiagnosticError({
      category: 'PERMISSION',
      code: 'E_AUTH_TOKEN_INVALID_ALGORITHM',
      message: `Unsupported JWT algorithm "${header.alg || 'none'}"`,
      why: 'Only HS256-signed tokens are accepted; alg=none and asymmetric/unrecognized algorithms are rejected.',
      suggestion: 'Authenticate using a valid HS256 token.'
    });
  }

  const dataToSign = `${encodedHeader}.${encodedPayload}`;

  const expectedSignature = crypto
    .createHmac('sha256', secret)
    .update(dataToSign)
    .digest();

  const actualSignatureBuf = Buffer.from(encodedSignature, 'base64url');

  if (
    actualSignatureBuf.length !== expectedSignature.length ||
    !crypto.timingSafeEqual(actualSignatureBuf, expectedSignature)
  ) {
    throw new NandiDiagnosticError({
      category: 'PERMISSION',
      code: 'E_AUTH_TOKEN_INVALID_SIGNATURE',
      message: 'Authentication token signature verification failed',
      why: 'The cryptographic signature does not match the secret key. The token may have been tampered with.',
      suggestion: 'Ensure the client is using the active application secret.'
    });
  }

  let decoded: DecodedToken;
  try {
    decoded = JSON.parse(base64UrlDecode(encodedPayload));
  } catch {
    throw new NandiDiagnosticError({
      category: 'PERMISSION',
      code: 'E_AUTH_TOKEN_MALFORMED',
      message: 'Token payload could not be decoded',
      why: 'The JSON payload inside the JWT is corrupted.',
      suggestion: 'Obtain a fresh token via /api/v1/auth/login.'
    });
  }

  const now = Math.floor(Date.now() / 1000);
  if (decoded.exp && decoded.exp < now) {
    throw new NandiDiagnosticError({
      category: 'PERMISSION',
      code: 'E_AUTH_TOKEN_EXPIRED',
      message: 'Authentication token has expired',
      why: `The token expired at ${new Date(decoded.exp * 1000).toISOString()}. Current time is ${new Date().toISOString()}.`,
      suggestion: 'Use your refresh token at /api/v1/auth/refresh to obtain a new access token.'
    });
  }

  return decoded;
}
