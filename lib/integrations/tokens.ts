import {
  createCipheriv,
  createDecipheriv,
  createHash,
  createHmac,
  randomBytes,
  timingSafeEqual,
} from 'node:crypto';

export type GeneratedToken = {
  token: string;
  prefix: string;
  hash: string;
};

const PAT_PREFIX = 'tt_pat_';
const OAT_PREFIX = 'tt_oat_';
const ORT_PREFIX = 'tt_ort_';
const OAC_PREFIX = 'tt_oac_';

export function hashToken(rawToken: string): string {
  return createHash('sha256').update(rawToken, 'utf8').digest('hex');
}

export function verifyTokenHash(rawToken: string, expectedHexHash: string): boolean {
  if (!/^[a-f0-9]{64}$/i.test(expectedHexHash)) return false;
  const computed = Buffer.from(hashToken(rawToken), 'hex');
  const expected = Buffer.from(expectedHexHash, 'hex');
  if (computed.length !== expected.length) return false;
  return timingSafeEqual(computed, expected);
}

function generatePrefixedToken(marker: string): GeneratedToken {
  const prefixId = randomBytes(8).toString('hex'); // 16 hex chars
  const secret = randomBytes(32).toString('base64url'); // 256 bits entropy
  const token = `${marker}${prefixId}_${secret}`;
  return {
    token,
    prefix: `${marker}${prefixId}`,
    hash: hashToken(token),
  };
}

export function generatePersonalAccessToken(): GeneratedToken {
  return generatePrefixedToken(PAT_PREFIX);
}

export function generateOAuthToken(
  kind: 'access' | 'refresh' | 'code'
): GeneratedToken {
  if (kind === 'access') return generatePrefixedToken(OAT_PREFIX);
  if (kind === 'refresh') return generatePrefixedToken(ORT_PREFIX);
  return generatePrefixedToken(OAC_PREFIX);
}

export function generateWebhookSecret(): { secret: string; prefix: string } {
  const prefixId = randomBytes(4).toString('hex');
  const raw = randomBytes(32).toString('base64url');
  return {
    secret: `tt_whsec_${prefixId}_${raw}`,
    prefix: `tt_whsec_${prefixId}`,
  };
}

export function computePkceS256Challenge(codeVerifier: string): string {
  return createHash('sha256').update(codeVerifier, 'ascii').digest('base64url');
}

export function verifyPkceS256(
  codeVerifier: string,
  codeChallenge: string
): boolean {
  if (!codeVerifier || !codeChallenge) return false;
  if (codeVerifier.length < 43 || codeVerifier.length > 128) return false;
  if (!/^[A-Za-z0-9\-._~]+$/.test(codeVerifier)) return false;
  const computed = Buffer.from(computePkceS256Challenge(codeVerifier), 'utf8');
  const expected = Buffer.from(codeChallenge, 'utf8');
  if (computed.length !== expected.length) return false;
  return timingSafeEqual(computed, expected);
}

export function hashIpAddress(ip: string | null | undefined): string | null {
  if (!ip || ip === 'unknown') return null;
  const salt =
    process.env.INTEGRATION_IP_HASH_SALT ||
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY ||
    'tasktornado-ip-hash';
  return createHmac('sha256', salt).update(ip).digest('hex').slice(0, 32);
}

function getWebhookEncryptionKey(): Buffer {
  const primary = process.env.INTEGRATION_ENCRYPTION_KEY;
  const fallback = process.env.AI_KEY_ENCRYPTION_KEY;
  const raw = primary || fallback || '';
  if (/^[a-fA-F0-9]{64}$/.test(raw)) {
    return Buffer.from(raw, 'hex');
  }
  if (raw.length >= 32) {
    return createHash('sha256').update(raw, 'utf8').digest();
  }
  throw new Error(
    'Webhook secret encryption is not configured on this server. Set INTEGRATION_ENCRYPTION_KEY (64 hex characters).'
  );
}

export function hasWebhookEncryptionKey(): boolean {
  const raw =
    process.env.INTEGRATION_ENCRYPTION_KEY ||
    process.env.AI_KEY_ENCRYPTION_KEY ||
    '';
  return /^[a-fA-F0-9]{64}$/.test(raw) || raw.length >= 32;
}

export function encryptWebhookSecret(
  secret: string,
  aadContext: string
): string {
  const iv = randomBytes(12);
  const cipher = createCipheriv('aes-256-gcm', getWebhookEncryptionKey(), iv);
  cipher.setAAD(Buffer.from(aadContext, 'utf8'));
  const encrypted = Buffer.concat([
    cipher.update(secret, 'utf8'),
    cipher.final(),
  ]);
  return [
    'v1',
    iv.toString('base64url'),
    cipher.getAuthTag().toString('base64url'),
    encrypted.toString('base64url'),
  ].join('.');
}

export function decryptWebhookSecret(
  ciphertextPayload: string,
  aadContext: string
): string {
  const [version, iv, tag, encrypted, extra] = ciphertextPayload.split('.');
  if (version !== 'v1' || !iv || !tag || !encrypted || extra) {
    throw new Error('Invalid encrypted webhook secret payload.');
  }
  const decipher = createDecipheriv(
    'aes-256-gcm',
    getWebhookEncryptionKey(),
    Buffer.from(iv, 'base64url')
  );
  decipher.setAAD(Buffer.from(aadContext, 'utf8'));
  decipher.setAuthTag(Buffer.from(tag, 'base64url'));
  return Buffer.concat([
    decipher.update(Buffer.from(encrypted, 'base64url')),
    decipher.final(),
  ]).toString('utf8');
}
