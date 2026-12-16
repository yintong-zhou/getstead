// Binary v1: authenticated magic/version, 16-byte salt, 12-byte IV, ciphertext and 16-byte tag.
// The envelope version fixes the KDF parameters independently of the inner JSON schema.
const magic = new TextEncoder().encode("GETSTEAD1");
const headerSize = magic.length + 16 + 12;
export const MAX_BACKUP_BYTES = 4_000_000;
export const MAX_ENCRYPTED_BYTES = MAX_BACKUP_BYTES + headerSize + 16;

async function deriveKey(passphrase: string, header: Uint8Array<ArrayBuffer>) {
  const material = await crypto.subtle.importKey("raw", new TextEncoder().encode(passphrase), "PBKDF2", false, ["deriveKey"]);
  return crypto.subtle.deriveKey({
    name: "PBKDF2", hash: "SHA-256", iterations: 600_000,
    salt: header.subarray(magic.length, magic.length + 16),
  }, material, { name: "AES-GCM", length: 256 }, false, ["encrypt", "decrypt"]);
}

function parameters(header: Uint8Array<ArrayBuffer>) {
  return { name: "AES-GCM", iv: header.subarray(-12), additionalData: header };
}

export async function encryptBackup(data: Uint8Array<ArrayBuffer>, passphrase: string) {
  const header = crypto.getRandomValues(new Uint8Array(headerSize));
  header.set(magic);
  const encrypted = await crypto.subtle.encrypt(parameters(header), await deriveKey(passphrase, header), data);
  const file = new Uint8Array(headerSize + encrypted.byteLength);
  file.set(header);
  file.set(new Uint8Array(encrypted), headerSize);
  return file;
}

export async function decryptBackup(file: ArrayBuffer, passphrase: string) {
  const header = new Uint8Array(file, 0, headerSize);
  if (file.byteLength > MAX_ENCRYPTED_BYTES || file.byteLength < headerSize + 16 ||
      !magic.every((byte, i) => byte === header[i])) throw new Error("Invalid backup");
  return crypto.subtle.decrypt(parameters(header), await deriveKey(passphrase, header), new Uint8Array(file, headerSize));
}
