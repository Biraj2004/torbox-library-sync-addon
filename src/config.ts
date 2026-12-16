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
}

// Fallback key only used when operator has not set ENCRYPTION_KEY in process.env.
// Never exposed to client HTML/JS.
const DEFAULT_FALLBACK_KEY = "torbox-library-sync-addon-v2-master-secret-salt-2026";
const CONFIG_SECRET = process.env.ENCRYPTION_KEY?.trim() || DEFAULT_FALLBACK_KEY;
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
 * Encrypts user credentials server-side into an HKDF + AES-256-GCM sealed `enc2_` token.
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
  const cipher = crypto.createCipheriv("aes-256-gcm", HKDF_KEY_V2, iv);
  const encrypted = Buffer.concat([cipher.update(text, "utf8"), cipher.final()]);
  const tag = cipher.getAuthTag();
  // Format: [1 byte version=2][12 bytes IV][16 bytes auth tag][ciphertext]
  const packed = Buffer.concat([Buffer.from([2]), iv, tag, encrypted]);
  return "enc2_" + packed.toString("base64url");
}

/**
 * Decrypts a sealed `enc2_` (HKDF v2) or legacy `enc_` AES-256-GCM token.
 */
export function decryptConfig(token: string): AddonConfig | null {
  const isV2 = token.startsWith("enc2_");
  const isLegacyV1 = token.startsWith("enc_");
  if (!isV2 && !isLegacyV1) return null;

  try {
    const raw = Buffer.from(token.slice(isV2 ? 5 : 4), "base64url");
    if (raw.length < 1 + 12 + 16 + 1) return null;
    const version = raw[0];
    if ((isV2 && version !== 2) || (isLegacyV1 && version !== 1)) return null;

    const iv = raw.subarray(1, 13);
    const tag = raw.subarray(13, 29);
    const ciphertext = raw.subarray(29);
    const key = isV2 ? HKDF_KEY_V2 : LEGACY_CIPHER_KEY;

    const decipher = crypto.createDecipheriv("aes-256-gcm", key, iv);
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
 * Universal decoder supporting sealed `enc2_` / `enc_` tokens cleanly.
 */
export function decodeConfig(encoded: string): AddonConfig | null {
  if (!encoded || encoded.length > 4096) return null;
  if (encoded.startsWith("enc2_") || encoded.startsWith("enc_")) {
    return decryptConfig(encoded);
  }
  // Never accept raw base64 plaintext keys once an operator configures ENCRYPTION_KEY.
  if (process.env.ENCRYPTION_KEY?.trim()) {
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
  if (!config) {
    return {
      hasEnvOrToken: false,
      hasTorbox: false,
      hasMdblist: false,
      hasTvdb: false,
      initialEncryptedToken: "",
    };
  }
  return {
    hasEnvOrToken: true,
    hasTorbox: Boolean(config.torboxApiKey),
    hasMdblist: Boolean(config.mdblistApiKey),
    hasTvdb: Boolean(config.tvdbApiKey),
    initialEncryptedToken: encryptConfig(config),
  };
}
