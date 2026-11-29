import http from 'node:http';
import https from 'node:https';
import net from 'node:net';
import dns from 'node:dns/promises';
import { NandiDiagnosticError } from '../errors/diagnostic.js';

export interface DnsResolverFn {
  (hostname: string): Promise<Array<{ address: string; family: number }>>;
}

export interface ValidateWebhookOptions {
  allowLocalhost?: boolean;
  dnsResolver?: DnsResolverFn;
}

export interface SsrfValidationResult {
  valid: boolean;
  resolvedIp?: string;
  family?: number;
  error?: string;
  internalDetail?: string;
}

/**
 * Parses numeric IPv4 formats:
 * - Dword integer: 2130706433
 * - Hex notation: 0x7f000001 or 0x7f.1
 * - Octal notation: 017700000001
 * - Dotted-quad: 127.0.0.1
 */
export function parseNumericIPv4(input: string): string | null {
  const trimmed = input.trim();

  // Pure 32-bit integer or hex
  if (/^(?:0x[0-9a-fA-F]+|\d+)$/.test(trimmed)) {
    const num = Number(trimmed);
    if (!isNaN(num) && num >= 0 && num <= 0xffffffff) {
      const b0 = (num >>> 24) & 0xff;
      const b1 = (num >>> 16) & 0xff;
      const b2 = (num >>> 8) & 0xff;
      const b3 = num & 0xff;
      return `${b0}.${b1}.${b2}.${b3}`;
    }
  }

  // Dotted components where parts can be decimal, octal (0...), or hex (0x...)
  const parts = trimmed.split('.');
  if (parts.length >= 1 && parts.length <= 4) {
    const nums: number[] = [];
    for (const p of parts) {
      let n: number;
      if (p.startsWith('0x') || p.startsWith('0X')) {
        n = parseInt(p, 16);
      } else if (p.length > 1 && p.startsWith('0')) {
        n = parseInt(p, 8);
      } else if (/^\d+$/.test(p)) {
        n = parseInt(p, 10);
      } else {
        return null;
      }
      if (isNaN(n) || n < 0) return null;
      nums.push(n);
    }

    if (nums.length === 1) {
      const val = nums[0];
      return `${(val >>> 24) & 0xff}.${(val >>> 16) & 0xff}.${(val >>> 8) & 0xff}.${val & 0xff}`;
    } else if (nums.length === 2) {
      const b0 = nums[0];
      const rest = nums[1];
      return `${b0}.${(rest >>> 16) & 0xff}.${(rest >>> 8) & 0xff}.${rest & 0xff}`;
    } else if (nums.length === 3) {
      const b0 = nums[0];
      const b1 = nums[1];
      const rest = nums[2];
      return `${b0}.${b1}.${(rest >>> 8) & 0xff}.${rest & 0xff}`;
    } else if (nums.length === 4) {
      if (nums.some(n => n > 255)) return null;
      return `${nums[0]}.${nums[1]}.${nums[2]}.${nums[3]}`;
    }
  }

  return null;
}

/**
 * Checks if an IPv4 address string falls within private, reserved, or internal ranges.
 */
export function isPrivateIPv4(ip: string): boolean {
  // If formatted in numeric or octal/hex form, normalize first
  const normalized = parseNumericIPv4(ip) || ip;
  const parts = normalized.split('.').map(Number);
  if (parts.length !== 4 || parts.some(p => isNaN(p) || p < 0 || p > 255)) {
    return false; // Not an IPv4 address
  }

  const [b0, b1] = parts;

  // 0.0.0.0/8 - Current network
  if (b0 === 0) return true;

  // 10.0.0.0/8 - Private
  if (b0 === 10) return true;

  // 100.64.0.0/10 - Shared Address Space (Carrier-grade NAT)
  if (b0 === 100 && b1 >= 64 && b1 <= 127) return true;

  // 127.0.0.0/8 - Loopback
  if (b0 === 127) return true;

  // 169.254.0.0/16 - Link-local / Cloud metadata (AWS, GCP, Azure 169.254.169.254)
  if (b0 === 169 && b1 === 254) return true;

  // 172.16.0.0/12 - Private
  if (b0 === 172 && b1 >= 16 && b1 <= 31) return true;

  // 192.0.0.0/24 - IETF Protocol Assignments
  if (b0 === 192 && b1 === 0 && parts[2] === 0) return true;

  // 192.0.2.0/24 - Documentation (TEST-NET-1)
  if (b0 === 192 && b1 === 0 && parts[2] === 2) return true;

  // 192.168.0.0/16 - Private
  if (b0 === 192 && b1 === 168) return true;

  // 198.18.0.0/15 - Benchmarking
  if (b0 === 198 && (b1 === 18 || b1 === 19)) return true;

  // 198.51.100.0/24 - Documentation (TEST-NET-2)
  if (b0 === 198 && b1 === 51 && parts[2] === 100) return true;

  // 203.0.113.0/24 - Documentation (TEST-NET-3)
  if (b0 === 203 && b1 === 0 && parts[2] === 113) return true;

  // 224.0.0.0/4 - Multicast
  if (b0 >= 224 && b0 <= 239) return true;

  // 240.0.0.0/4 - Reserved for Future Use
  if (b0 >= 240) return true;

  return false;
}

/**
 * Checks if an IPv6 address string falls within private, reserved, loopback, or internal ranges.
 */
export function isPrivateIPv6(ip: string): boolean {
  const normalized = ip.toLowerCase().trim().replace(/^\[|\]$/g, '');

  // Loopback ::1
  if (normalized === '::1' || normalized === '0:0:0:0:0:0:0:1') return true;

  // Unspecified :: or empty or 0:0:0:0:0:0:0:0
  if (normalized === '::' || normalized === '' || normalized === '0:0:0:0:0:0:0:0') return true;

  // Unique Local Address fc00::/7 (fc... or fd...)
  if (normalized.startsWith('fc') || normalized.startsWith('fd')) return true;

  // Link-Local Unicast fe80::/10 (fe8, fe9, fea, feb)
  if (/^fe[89ab]/i.test(normalized)) {
    return true;
  }

  // IPv4-mapped IPv6 ::ffff:127.0.0.1 or ::ffff:7f00:1 / ::ffff:a00:1 / ::ffff:c0a8:1
  if (normalized.startsWith('::ffff:') || normalized.startsWith('0:0:0:0:0:ffff:')) {
    const v4Part = normalized.replace(/^.*:ffff:/, '');
    if (v4Part.includes('.')) {
      return isPrivateIPv4(v4Part);
    }
    const hexParts = v4Part.split(':');
    if (hexParts.length === 2) {
      const high = parseInt(hexParts[0], 16);
      const low = parseInt(hexParts[1], 16);
      if (!isNaN(high) && !isNaN(low)) {
        const b0 = (high >> 8) & 0xff;
        const b1 = high & 0xff;
        const b2 = (low >> 8) & 0xff;
        const b3 = low & 0xff;
        return isPrivateIPv4(`${b0}.${b1}.${b2}.${b3}`);
      }
    }
    return true; // Any unrecognized mapped format is treated as unsafe
  }

  // 6to4 relay: 2002::/16 (Format: 2002:WWXX:YYZZ:...)
  if (normalized.startsWith('2002:')) {
    const parts = normalized.split(':');
    if (parts.length >= 3) {
      const high = parseInt(parts[1], 16);
      const low = parseInt(parts[2], 16);
      if (!isNaN(high) && !isNaN(low)) {
        const b0 = (high >> 8) & 0xff;
        const b1 = high & 0xff;
        const b2 = (low >> 8) & 0xff;
        const b3 = low & 0xff;
        return isPrivateIPv4(`${b0}.${b1}.${b2}.${b3}`);
      }
    }
    return true;
  }

  // NAT64 Well-Known Prefix: 64:ff9b::/96
  if (normalized.startsWith('64:ff9b::')) {
    const suffix = normalized.slice(9);
    if (suffix.includes('.')) {
      return isPrivateIPv4(suffix);
    }
    const hexParts = suffix.split(':');
    if (hexParts.length === 2) {
      const high = parseInt(hexParts[0], 16);
      const low = parseInt(hexParts[1], 16);
      if (!isNaN(high) && !isNaN(low)) {
        const b0 = (high >> 8) & 0xff;
        const b1 = high & 0xff;
        const b2 = (low >> 8) & 0xff;
        const b3 = low & 0xff;
        return isPrivateIPv4(`${b0}.${b1}.${b2}.${b3}`);
      }
    }
    return true;
  }

  return false;
}

/**
 * Checks whether a literal hostname represents a private or loopback target.
 */
export function isPrivateHost(hostname: string): boolean {
  const clean = hostname.replace(/^\[|\]$/g, '').toLowerCase().trim();
  if (
    clean === 'localhost' ||
    clean.endsWith('.localhost') ||
    clean === '127.0.0.1' ||
    clean === '0.0.0.0' ||
    clean === '::1' ||
    clean === '::'
  ) {
    return true;
  }
  const numericV4 = parseNumericIPv4(clean);
  if (numericV4) {
    return isPrivateIPv4(numericV4);
  }
  const ipFamily = net.isIP(clean);
  if (ipFamily === 4) {
    return isPrivateIPv4(clean);
  }
  if (ipFamily === 6) {
    return isPrivateIPv6(clean);
  }
  return false;
}

export const isPrivateOrReservedIP = isPrivateHost;

/**
 * Validates a target webhook URL against SSRF vulnerabilities.
 * Resolves DNS to ensure host does not point to internal infrastructure or cloud metadata.
 * Note: Never includes internal IP addresses in the returned user-facing error message.
 */
export async function validateWebhookUrl(
  urlStr: string,
  options: boolean | ValidateWebhookOptions = false
): Promise<SsrfValidationResult> {
  const opts: ValidateWebhookOptions =
    typeof options === 'boolean' ? { allowLocalhost: options } : options;
  const allowLocalhost = opts.allowLocalhost ?? false;

  let parsed: URL;
  try {
    parsed = new URL(urlStr);
  } catch (err: any) {
    return { valid: false, error: 'Invalid URL format' };
  }

  // 1. Restrict scheme
  if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
    return { valid: false, error: `Forbidden protocol "${parsed.protocol}". Only "http:" and "https:" are allowed.` };
  }

  const rawHostname = parsed.hostname.replace(/^\[|\]$/g, '').toLowerCase();

  // 2. Immediate check for literal localhost, loopback, 0.0.0.0, or private IP
  if (!allowLocalhost) {
    if (isPrivateHost(rawHostname)) {
      return {
        valid: false,
        error: 'Access to the specified network address is prohibited by security policy',
        internalDetail: `Hostname "${rawHostname}" is a private/loopback address.`
      };
    }
  }

  // 3. DNS resolution & IP validation
  try {
    const resolver = opts.dnsResolver || (async (h: string) => {
      const addrs = await dns.lookup(h, { all: true });
      return addrs.map(a => ({ address: a.address, family: a.family }));
    });

    const addresses = await resolver(rawHostname);
    if (!addresses || addresses.length === 0) {
      return { valid: false, error: `Could not resolve hostname "${rawHostname}"` };
    }

    for (const addr of addresses) {
      if (allowLocalhost && (addr.address === '127.0.0.1' || addr.address === '::1')) {
        continue;
      }

      if (addr.family === 4 && isPrivateIPv4(addr.address)) {
        return {
          valid: false,
          resolvedIp: addr.address,
          family: 4,
          error: 'Access to the specified network address is prohibited by security policy',
          internalDetail: `Resolved IPv4 address is in a private/restricted range.`
        };
      }

      if (addr.family === 6 && isPrivateIPv6(addr.address)) {
        return {
          valid: false,
          resolvedIp: addr.address,
          family: 6,
          error: 'Access to the specified network address is prohibited by security policy',
          internalDetail: `Resolved IPv6 address is in a private/restricted range.`
        };
      }
    }

    const first = addresses[0];
    return { valid: true, resolvedIp: first.address, family: first.family };
  } catch (err: any) {
    return { valid: false, error: `DNS resolution failed: ${err.message}` };
  }
}

export interface SafeHttpRequestOptions {
  method?: string;
  headers?: Record<string, string>;
  body?: string;
  timeoutMs?: number;
  maxRedirects?: number;
  dnsResolver?: DnsResolverFn;
  allowLocalhost?: boolean;
  requestTransport?: (options: any, callback: (res: any) => void) => any;
}

export interface SafeHttpResponse {
  status: number;
  headers: Record<string, string | string[] | undefined>;
  body: string;
  ok: boolean;
}

/**
 * Executes an HTTP/HTTPS request with connection-time IP pinning and SSRF redirect protection.
 * Pins the socket connection directly to the pre-validated IP to eliminate TOCTOU DNS rebinding,
 * while preserving Host header and TLS SNI for the original domain name.
 */
export async function safeHttpRequest(
  targetUrlStr: string,
  options: SafeHttpRequestOptions = {}
): Promise<SafeHttpResponse> {
  const maxRedirects = options.maxRedirects ?? 3;
  if (maxRedirects < 0) {
    throw new NandiDiagnosticError({
      code: 'E_SSRF_PROHIBITED',
      category: 'PERMISSION',
      message: 'Webhook dispatch rejected: Maximum redirect hops exceeded.',
      why: 'Too many consecutive redirects were encountered during dispatch.',
      suggestion: 'Verify the webhook target does not enter an infinite redirect loop.'
    });
  }

  const validation = await validateWebhookUrl(targetUrlStr, {
    allowLocalhost: options.allowLocalhost,
    dnsResolver: options.dnsResolver
  });

  if (!validation.valid || !validation.resolvedIp) {
    throw new NandiDiagnosticError({
      code: 'E_SSRF_PROHIBITED',
      category: 'PERMISSION',
      message: 'Webhook dispatch rejected by SSRF security policy: destination address is not allowed.',
      why: validation.error || 'Destination IP belongs to a private, loopback, or metadata network.',
      suggestion: 'Ensure the webhook URL points to a public, internet-routable domain or IP.'
    });
  }

  const pinnedIp = validation.resolvedIp;
  const pinnedFamily = validation.family || (pinnedIp.includes(':') ? 6 : 4);
  const parsed = new URL(targetUrlStr);

  return new Promise<SafeHttpResponse>((resolve, reject) => {
    const isHttps = parsed.protocol === 'https:';
    const defaultTransport = isHttps ? https : http;
    const requestFn = options.requestTransport || defaultTransport.request.bind(defaultTransport);
    const port = parsed.port ? Number(parsed.port) : (isHttps ? 443 : 80);

    let clientReq: any;
    try {
      clientReq = requestFn(
        {
          protocol: parsed.protocol,
          hostname: parsed.hostname,
          port,
          path: parsed.pathname + parsed.search,
          method: options.method || 'POST',
          headers: {
            ...options.headers,
            Host: parsed.host
          },
          lookup: (_hostname: string, _opts: any, callback: any) => {
            // Socket-level pinning: Always connect directly to the validated IP.
            // Never re-resolve DNS during connect, eliminating TOCTOU rebinding!
            callback(null, pinnedIp, pinnedFamily);
          },
          timeout: options.timeoutMs || 5000
        },
        async (res: any) => {
          // Intercept redirects and enforce strict SSRF validation on the target location
          if (
            res.statusCode &&
            res.statusCode >= 300 &&
            res.statusCode < 400 &&
            res.headers &&
            res.headers.location
          ) {
              try {
                const redirectUrl = new URL(res.headers.location, parsed);
                const redirectTarget = redirectUrl.toString();
                // Strip sensitive headers on cross-origin redirects
                const sanitizedHeaders = { ...(options.headers || {}) };
                if (redirectUrl.origin !== parsed.origin) {
                  delete (sanitizedHeaders as any)['Authorization'];
                  delete (sanitizedHeaders as any)['authorization'];
                  delete (sanitizedHeaders as any)['Cookie'];
                  delete (sanitizedHeaders as any)['cookie'];
                  delete (sanitizedHeaders as any)['X-Nandi-Webhook-Signature'];
                  delete (sanitizedHeaders as any)['x-nandi-webhook-signature'];
                }
                const redirectedRes = await safeHttpRequest(redirectTarget, {
                  ...options,
                  headers: sanitizedHeaders,
                  maxRedirects: maxRedirects - 1
                });
                resolve(redirectedRes);
              } catch (redirectErr) {
                reject(redirectErr);
              }
              return;
            }

            let bytesReceived = 0;
            const MAX_RESPONSE_BYTES = 2 * 1024 * 1024; // 2MB ceiling prevents memory bomb DoS
            const chunks: Buffer[] = [];
            res.on('data', (c: any) => {
              const buf = Buffer.from(c);
              bytesReceived += buf.length;
              if (bytesReceived > MAX_RESPONSE_BYTES) {
                res.destroy?.();
                clientReq.destroy?.();
                reject(new NandiDiagnosticError({
                  code: 'E_SSRF_RESPONSE_TOO_LARGE',
                  category: 'SECURITY',
                  message: 'HTTP response exceeded maximum safe limit of 2MB',
                  why: 'Target server attempted to return a payload exceeding the safe buffer ceiling.',
                  suggestion: 'Ensure the target endpoint returns concise JSON payloads.'
                }));
                return;
              }
              chunks.push(buf);
            });
            res.on('end', () => {
              const body = Buffer.concat(chunks).toString('utf-8');
              resolve({
                status: res.statusCode || 200,
                headers: res.headers || {},
                body,
                ok: (res.statusCode || 200) >= 200 && (res.statusCode || 200) < 300
              });
            });
        }
      );
    } catch (reqErr) {
      reject(reqErr);
      return;
    }

    if (clientReq && typeof clientReq.on === 'function') {
      clientReq.on('timeout', () => {
        clientReq.destroy?.();
        reject(new Error('Connection timed out'));
      });

      clientReq.on('error', (err: any) => {
        reject(err);
      });
    }

    if (options.body && clientReq && typeof clientReq.write === 'function') {
      clientReq.write(options.body);
    }
    if (clientReq && typeof clientReq.end === 'function') {
      clientReq.end();
    }
  });
}
