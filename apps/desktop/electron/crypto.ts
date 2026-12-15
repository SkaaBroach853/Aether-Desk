import { createCipheriv, createDecipheriv, randomBytes, scryptSync } from 'node:crypto';
export function newSalt() {
  return randomBytes(16).toString('base64');
}
function decode(value: unknown, size?: number) {
  if (typeof value !== 'string' || value.length > 100_000_000)
    throw Error('Invalid encrypted data');
  const b = Buffer.from(value, 'base64');
  if (b.toString('base64') !== value || (size !== undefined && b.length !== size))
    throw Error('Invalid encrypted data');
  return b;
}
export function validateSalt(salt: string) {
  decode(salt, 16);
}
export function deriveKey(password: string, salt: string) {
  if (typeof password !== 'string' || password.length < 8 || password.length > 1024)
    throw Error('Use a password between 8 and 1024 characters');
  validateSalt(salt);
  return scryptSync(password, decode(salt, 16), 32, {
    N: 32768,
    r: 8,
    p: 1,
    maxmem: 128 * 1024 * 1024,
  });
}
export function validateEnvelope(serialized: string) {
  if (typeof serialized !== 'string' || serialized.length > 100_000_000)
    throw Error('Invalid encrypted data');
  const e = JSON.parse(serialized);
  if (e.v !== 1) throw Error('Unsupported encrypted format');
  decode(e.iv, 12);
  decode(e.tag, 16);
  decode(e.data);
  return e;
}
export function encrypt(value: Buffer | string, key: Buffer, context = 'note') {
  const iv = randomBytes(12),
    c = createCipheriv('aes-256-gcm', key, iv);
  c.setAAD(Buffer.from('aetherdesk:v1:' + context));
  const data = Buffer.concat([c.update(value), c.final()]);
  return JSON.stringify({
    v: 1,
    iv: iv.toString('base64'),
    tag: c.getAuthTag().toString('base64'),
    data: data.toString('base64'),
  });
}
export function decrypt(value: string, key: Buffer, context = 'note'): Buffer {
  const e = validateEnvelope(value);
  try {
    const d = createDecipheriv('aes-256-gcm', key, decode(e.iv, 12));
    d.setAAD(Buffer.from('aetherdesk:v1:' + context));
    d.setAuthTag(decode(e.tag, 16));
    return Buffer.concat([d.update(decode(e.data)), d.final()]);
  } catch {
    throw Error('Incorrect password or damaged encrypted data');
  }
}
export const encryptJson = (value: unknown, key: Buffer, context = 'note') =>
  encrypt(JSON.stringify(value), key, context);
export const decryptJson = <T = any>(value: string, key: Buffer, context = 'note'): T =>
  JSON.parse(decrypt(value, key, context).toString('utf8'));
