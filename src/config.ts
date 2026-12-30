import crypto from "crypto";

export const ADDON_NAME = "Torbox Library Sync";

export interface AddonConfig {
  torboxApiKey: string;
  mdblistApiKey?: string;
  tvdbApiKey?: string;
}

export interface ConfigureViewStatus {
  hasEnvOrToken: boolean;
  hasTorbox: boolean;
  hasMdblist: boolean;
  hasTvdb: boolean;
  initialEncryptedToken: string;
  hasServerEncryptionKey: boolean;
}

// Fallback key only used when operator has not set ENCRYPTION_KEY in process.env.
// Never exposed to client HTML/JS.
const DEFAULT_FALLBACK_KEY = "torbox-library-sync-addon-v2-master-secret-salt-2026";
const ENV_ENCRYPTION_KEY = process.env.ENCRYPTION_KEY?.trim() || "";
const CONFIG_SECRET = ENV_ENCRYPTION_KEY || DEFAULT_FALLBACK_KEY;

const LEGACY_CIPHER_KEY = crypto.createHash("sha256").update(CONFIG_SECRET).digest();
const HKDF_KEY_V2 = Buffer.from(
  crypto.hkdfSync(
    "sha256",
    Buffer.from(CONFIG_SECRET, "utf8"),
    Buffer.from("torbox-library-sync-hkdf-salt-v2", "utf8"),
    Buffer.from("torbox-library-sync-config-seal-v2", "utf8"),
    32,
  ),
);
const HKDF_KEY_V3 = Buffer.from(
  crypto.hkdfSync(
    "sha256",
    Buffer.from(CONFIG_SECRET, "utf8"),
    Buffer.from("torbox-library-sync-hkdf-salt-v3", "utf8"),
    Buffer.from("torbox-library-sync:config:aes-gcm:v3", "utf8"),
    32,
  ),
);
const AAD_V3 = Buffer.from("torbox-library-sync:config:v3", "utf8");
const B64URL_ALPHA = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_";

function isCanonicalBase64Url(value: string): boolean {
  const mod = value.length % 4;
  if (!/^[A-Za-z0-9_-]+$/.test(value) || mod === 1) return false;
  const last = B64URL_ALPHA.indexOf(value.charAt(value.length - 1));
  if ((mod === 2 && (last & 0x0f) !== 0) || (mod === 3 && (last & 0x03) !== 0)) {
    return false;
  }
  return true;
}

export function isServerEncryptionKeyConfigured(): boolean {
  return ENV_ENCRYPTION_KEY.length > 0;
}

export function getDefaultConfig(): AddonConfig | null {
  const torbox = process.env.TORBOX_API_KEY?.trim();
  if (!torbox) return null;
  return {
    torboxApiKey: torbox,
    mdblistApiKey: process.env.MDBLIST_API_KEY?.trim() || undefined,
    tvdbApiKey: process.env.TVDB_API_KEY?.trim() || undefined,
  };
}

/**
 * Encrypts user credentials server-side into an HKDF-SHA256 + AES-256-GCM AAD-bound `enc3_` token.
 * Raw API keys never appear in manifest URLs, stream payloads, or HTML templates.
 */
export function encryptConfig(config: AddonConfig): string {
  const cleanConfig = {
    torboxApiKey: config.torboxApiKey.trim(),
    mdblistApiKey: config.mdblistApiKey?.trim() || undefined,
    tvdbApiKey: config.tvdbApiKey?.trim() || undefined,
  };
  const text = JSON.stringify(cleanConfig);
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv("aes-256-gcm", HKDF_KEY_V3, iv);
  cipher.setAAD(AAD_V3);
  const encrypted = Buffer.concat([cipher.update(text, "utf8"), cipher.final()]);
  const tag = cipher.getAuthTag();
  // Format: [1 byte version=3][12 bytes IV][16 bytes auth tag][ciphertext]
  const packed = Buffer.concat([Buffer.from([3]), iv, tag, encrypted]);
  return "enc3_" + packed.toString("base64url");
}

/**
 * Decrypts a sealed `enc3_` (HKDF v3 + AAD), `enc2_` (HKDF v2), or legacy `enc_` AES-256-GCM token.
 */
export function decryptConfig(token: string): AddonConfig | null {
  const isV3 = token.startsWith("enc3_");
  const isV2 = token.startsWith("enc2_");
  const isLegacyV1 = token.startsWith("enc_");
  if (!isV3 && !isV2 && !isLegacyV1) return null;

  const payloadStr = token.slice(isV3 || isV2 ? 5 : 4);
  if (!isCanonicalBase64Url(payloadStr)) return null;

  try {
    const raw = Buffer.from(payloadStr, "base64url");
    if (raw.length < 1 + 12 + 16 + 1) return null;
    const version = raw[0];
    if (
      (isV3 && version !== 3) ||
      (isV2 && version !== 2) ||
      (isLegacyV1 && version !== 1)
    ) {
      return null;
    }

    const iv = raw.subarray(1, 13);
    const tag = raw.subarray(13, 29);
    const ciphertext = raw.subarray(29);
    const key = isV3 ? HKDF_KEY_V3 : isV2 ? HKDF_KEY_V2 : LEGACY_CIPHER_KEY;

    const decipher = crypto.createDecipheriv("aes-256-gcm", key, iv);
    if (isV3) {
      decipher.setAAD(AAD_V3);
    }
    decipher.setAuthTag(tag);
    const decrypted = Buffer.concat([decipher.update(ciphertext), decipher.final()]);
    const parsed = JSON.parse(decrypted.toString("utf8")) as Partial<AddonConfig>;

    if (!parsed || typeof parsed.torboxApiKey !== "string" || !parsed.torboxApiKey.trim()) {
      return null;
    }

    return {
      torboxApiKey: parsed.torboxApiKey.trim(),
      mdblistApiKey:
        parsed.mdblistApiKey?.trim() || process.env.MDBLIST_API_KEY?.trim() || undefined,
      tvdbApiKey:
        parsed.tvdbApiKey?.trim() || process.env.TVDB_API_KEY?.trim() || undefined,
    };
  } catch {
    return null;
  }
}

/**
 * Universal decoder supporting sealed `enc3_` / `enc2_` / `enc_` tokens cleanly
 * while preserving backward compatibility for legacy installs.
 */
export function decodeConfig(encoded: string): AddonConfig | null {
  if (!encoded || encoded.length > 4096) return null;
  if (encoded.startsWith("enc3_") || encoded.startsWith("enc2_") || encoded.startsWith("enc_")) {
    return decryptConfig(encoded);
  }
  // Never accept raw base64 plaintext keys once an operator configures ENCRYPTION_KEY.
  if (ENV_ENCRYPTION_KEY) {
    return null;
  }
  try {
    const json = Buffer.from(encoded, "base64url").toString("utf8");
    const parsed = JSON.parse(json) as Partial<AddonConfig>;
    if (!parsed || typeof parsed.torboxApiKey !== "string" || !parsed.torboxApiKey.trim()) {
      return null;
    }
    return {
      torboxApiKey: parsed.torboxApiKey.trim(),
      mdblistApiKey:
        parsed.mdblistApiKey?.trim() || process.env.MDBLIST_API_KEY?.trim() || undefined,
      tvdbApiKey:
        parsed.tvdbApiKey?.trim() || process.env.TVDB_API_KEY?.trim() || undefined,
    };
  } catch {
    return null;
  }
}

export function buildConfigureViewStatus(config: AddonConfig | null): ConfigureViewStatus {
  const hasServerKey = isServerEncryptionKeyConfigured();
  if (!config) {
    return {
      hasEnvOrToken: false,
      hasTorbox: false,
      hasMdblist: false,
      hasTvdb: false,
      initialEncryptedToken: "",
      hasServerEncryptionKey: hasServerKey,
    };
  }
  return {
    hasEnvOrToken: true,
    hasTorbox: Boolean(config.torboxApiKey),
    hasMdblist: Boolean(config.mdblistApiKey),
    hasTvdb: Boolean(config.tvdbApiKey),
    initialEncryptedToken: encryptConfig(config),
    hasServerEncryptionKey: hasServerKey,
  };
}
