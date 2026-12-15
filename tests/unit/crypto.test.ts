import { describe, expect, it } from 'vitest';
import { deriveKey, newSalt, encrypt, decrypt } from '../../apps/desktop/electron/crypto';
describe('AES-GCM envelopes', () => {
  it('authenticates ciphertext and context', () => {
    const key = deriveKey('a strong password', newSalt()),
      value = encrypt('private', key);
    expect(decrypt(value, key).toString()).toBe('private');
    expect(() => decrypt(value, key, 'attachment-file')).toThrow();
    const parsed = JSON.parse(value);
    parsed.tag = Buffer.alloc(16).toString('base64');
    expect(() => decrypt(JSON.stringify(parsed), key)).toThrow();
  });
  it('uses a fresh random nonce for each message', () => {
    const key = deriveKey('a strong password', newSalt());
    expect(encrypt('same', key)).not.toBe(encrypt('same', key));
  });
});
