import { MedicalSensitiveDetails } from '../types/family';

const PBKDF2_ITERATIONS = 100_000;
const ENCRYPTED_PREFIX = 'HL-AESGCM-V1:';

function toBase64(bytes: Uint8Array): string {
  let binary = '';
  for (let i = 0; i < bytes.byteLength; i++) {
    binary += String.fromCharCode(bytes[i]);
  }
  return btoa(binary);
}

function fromBase64(b64: string): Uint8Array {
  const binary = atob(b64);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  return bytes;
}

async function deriveAesKey(passphrase: string, salt: Uint8Array): Promise<CryptoKey> {
  const enc = new TextEncoder();
  const baseKey = await globalThis.crypto.subtle.importKey(
    'raw',
    enc.encode(passphrase),
    'PBKDF2',
    false,
    ['deriveKey'],
  );
  return globalThis.crypto.subtle.deriveKey(
    {
      name: 'PBKDF2',
      salt: salt as BufferSource,
      iterations: PBKDF2_ITERATIONS,
      hash: 'SHA-256',
    },
    baseKey,
    { name: 'AES-GCM', length: 256 },
    false,
    ['encrypt', 'decrypt'],
  );
}

export async function encryptMedicalPayload(
  details: MedicalSensitiveDetails,
  passphrase: string,
): Promise<string> {
  if (!passphrase || passphrase.trim().length < 4) {
    throw new Error('Vault passphrase must be at least 4 characters.');
  }
  const salt = globalThis.crypto.getRandomValues(new Uint8Array(16));
  const iv = globalThis.crypto.getRandomValues(new Uint8Array(12));
  const key = await deriveAesKey(passphrase, salt);
  const plaintext = new TextEncoder().encode(JSON.stringify(details));
  const ciphertext = new Uint8Array(
    await globalThis.crypto.subtle.encrypt(
      { name: 'AES-GCM', iv: iv as BufferSource },
      key,
      plaintext,
    ),
  );
  return `${ENCRYPTED_PREFIX}${toBase64(salt)}:${toBase64(iv)}:${toBase64(ciphertext)}`;
}

export async function decryptMedicalPayload(
  payload: string,
  passphrase: string,
): Promise<MedicalSensitiveDetails> {
  if (!payload.startsWith(ENCRYPTED_PREFIX)) {
    const parsed = JSON.parse(payload) as Partial<MedicalSensitiveDetails>;
    return {
      notes: String(parsed.notes ?? ''),
      dosageOrLot: String(parsed.dosageOrLot ?? ''),
      findings: String(parsed.findings ?? ''),
    };
  }
  const parts = payload.slice(ENCRYPTED_PREFIX.length).split(':');
  if (parts.length !== 3) {
    throw new Error('Corrupted encrypted medical payload.');
  }
  const salt = fromBase64(parts[0]);
  const iv = fromBase64(parts[1]);
  const ciphertext = fromBase64(parts[2]);
  const key = await deriveAesKey(passphrase, salt);
  const plainBuf = await globalThis.crypto.subtle.decrypt(
    { name: 'AES-GCM', iv: iv as BufferSource },
    key,
    ciphertext as BufferSource,
  );
  const parsed = JSON.parse(new TextDecoder().decode(plainBuf)) as Partial<MedicalSensitiveDetails>;
  return {
    notes: String(parsed.notes ?? ''),
    dosageOrLot: String(parsed.dosageOrLot ?? ''),
    findings: String(parsed.findings ?? ''),
  };
}

export function isCiphertextPayload(payload: string): boolean {
  return payload.startsWith(ENCRYPTED_PREFIX);
}
