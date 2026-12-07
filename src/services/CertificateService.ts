import * as forge from 'node-forge';
import * as SecureStore from 'expo-secure-store';

export interface ClientIdentity {
  /** PEM chứng chỉ client (tự ký) */
  cert: string;
  /** PEM khoá riêng RSA */
  key: string;
}

const CERT_KEY = 'etoe.client.cert';
const PRIV_KEY = 'etoe.client.key';

let cached: ClientIdentity | null = null;
let inflight: Promise<ClientIdentity> | null = null;

/**
 * Lấy (hoặc sinh lần đầu) chứng chỉ TLS client. Máy chiếu ghi nhớ chứng chỉ này
 * sau khi ghép nối, nên lần mở app sau chỉ cần kết nối lại — không cần nhập PIN.
 */
export function getClientIdentity(
  onGenerating?: () => void
): Promise<ClientIdentity> {
  if (cached) return Promise.resolve(cached);
  if (inflight) return inflight;

  inflight = (async () => {
    const [cert, key] = await Promise.all([
      SecureStore.getItemAsync(CERT_KEY),
      SecureStore.getItemAsync(PRIV_KEY),
    ]);
    if (cert && key) {
      cached = { cert, key };
      return cached;
    }
    onGenerating?.();
    const created = await generateIdentity();
    await SecureStore.setItemAsync(CERT_KEY, created.cert);
    await SecureStore.setItemAsync(PRIV_KEY, created.key);
    cached = created;
    return created;
  })().finally(() => {
    inflight = null;
  });

  return inflight;
}

function generateIdentity(): Promise<ClientIdentity> {
  return new Promise((resolve, reject) => {
    // Sinh RSA 2048 bằng JS, chia nhỏ theo setImmediate nên không đóng băng UI.
    forge.pki.rsa.generateKeyPair({ bits: 2048, e: 0x10001 }, (err, keys) => {
      if (err || !keys) return reject(err ?? new Error('Không sinh được khoá RSA'));
      try {
        const cert = forge.pki.createCertificate();
        cert.publicKey = keys.publicKey;
        cert.serialNumber = '01' + forge.util.bytesToHex(forge.random.getBytesSync(8));
        const now = new Date();
        cert.validity.notBefore = new Date(now.getTime() - 24 * 3600 * 1000);
        cert.validity.notAfter = new Date(now.getTime());
        cert.validity.notAfter.setFullYear(now.getFullYear() + 20);
        const attrs = [
          { name: 'commonName', value: 'atvremote' },
          { name: 'organizationName', value: 'ETOE Remote' },
        ];
        cert.setSubject(attrs);
        cert.setIssuer(attrs);
        cert.sign(keys.privateKey, forge.md.sha256.create());
        resolve({
          cert: forge.pki.certificateToPem(cert),
          key: forge.pki.privateKeyToPem(keys.privateKey),
        });
      } catch (e) {
        reject(e);
      }
    });
  });
}

/** Modulus & exponent (hex, độ dài chẵn) của chứng chỉ client — dùng tính mã ghép nối. */
export function clientPublicNumbers(identity: ClientIdentity): {
  modulusHex: string;
  exponentHex: string;
} {
  const cert = forge.pki.certificateFromPem(identity.cert);
  const pub = cert.publicKey as forge.pki.rsa.PublicKey;
  return {
    modulusHex: evenHex(pub.n.toString(16)),
    exponentHex: evenHex(pub.e.toString(16)),
  };
}

export function evenHex(hex: string): string {
  let h = hex.replace(/^0x/i, '').replace(/\s|:/g, '');
  h = h.replace(/^0+(?=.)/, '');
  return h.length % 2 === 0 ? h : '0' + h;
}

export function sha256(parts: Uint8Array[]): Uint8Array {
  const md = forge.md.sha256.create();
  for (const p of parts) {
    md.update(forge.util.binary.raw.encode(p));
  }
  return forge.util.binary.raw.decode(md.digest().getBytes());
}

export function hexToBytes(hex: string): Uint8Array {
  return forge.util.binary.hex.decode(hex);
}

/** Xoá chứng chỉ client — mọi máy chiếu sẽ phải ghép nối lại bằng mã PIN. */
export async function resetClientIdentity(): Promise<void> {
  cached = null;
  await SecureStore.deleteItemAsync(CERT_KEY);
  await SecureStore.deleteItemAsync(PRIV_KEY);
}
