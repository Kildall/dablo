// Runtime environment variables injected by docker
declare global {
  interface Window {
    __ENV__?: Record<string, string>;
  }
}
const runtimeEnv =
  typeof window !== "undefined" && window.__ENV__ ? window.__ENV__ : {};

/**
 * Safely retrieves an environment variable, handling both build-time (import.meta.env)
 * and runtime (window.__ENV__) environments with proper fallbacks.
 */
function getEnvVar(key: string, fallback?: string): string {
  // In development, check import.meta.env first
  if (import.meta.env.DEV) {
    const value = import.meta.env[key];
    if (value && typeof value === "string" && value.trim()) {
      return value.trim();
    }
  }

  // Check runtime environment
  const runtimeValue = runtimeEnv[key];
  if (runtimeValue && typeof runtimeValue === "string" && runtimeValue.trim()) {
    return runtimeValue.trim();
  }

  // Return fallback or empty string
  return fallback || "";
}

/**
 * Safely retrieves an environment variable with dev-specific override support.
 * Checks VITE_DEV_{KEY} first in dev mode, then falls back to VITE_{KEY}.
 */
function getEnvVarWithDevOverride(key: string, fallback: string): string {
  if (import.meta.env.DEV) {
    // Try dev-specific override first
    const devValue = getEnvVar(`VITE_DEV_${key}`);
    if (devValue) return devValue;

    // Fall back to regular key
    const regularValue = getEnvVar(`VITE_${key}`);
    if (regularValue) return regularValue;
  }

  // In production, use runtime env
  return getEnvVar(`VITE_${key}`, fallback);
}

/**
 * Safely retrieves an optional environment variable that may not exist.
 */
function getOptionalEnvVar(key: string): string | undefined {
  const value = getEnvVar(key);
  return value || undefined;
}

const DEFAULT_API_URL = getEnvVarWithDevOverride(
  "API_URL",
  "https://stoat.chat/api",
);

export default {
  /**
   * Whether to emit additional debug information
   */
  DEBUG: import.meta.env.DEV || true,
  /**
   * What API server to connect to by default.
   */
  DEFAULT_API_URL,
  /**
   * Whether this is Stoat
   */
  IS_STOAT: [
    // historically...
    "https://api.revolt.chat",
    "https://beta.revolt.chat/api",
    "https://revolt.chat/api",
    // ... and now:
    "https://stoat.chat/api",
  ].includes(DEFAULT_API_URL),
  /**
   * What WS server to connect to by default.
   */
  DEFAULT_WS_URL: getEnvVarWithDevOverride("WS_URL", "wss://stoat.chat/events"),
  /**
   * What media server to connect to by default.
   */
  DEFAULT_MEDIA_URL: getEnvVarWithDevOverride(
    "MEDIA_URL",
    "https://cdn.stoatusercontent.com",
  ),
  /**
   * What proxy server to connect to by default.
   */
  DEFAULT_PROXY_URL: getEnvVarWithDevOverride(
    "PROXY_URL",
    "https://proxy.stoatusercontent.com",
  ),
  /**
   * hCaptcha site key to use if enabled
   */
  HCAPTCHA_SITEKEY: getOptionalEnvVar("VITE_HCAPTCHA_SITEKEY"),
  /**
   * Maximum number of replies a message can have
   */
  MAX_REPLIES: (import.meta.env.VITE_CFG_MAX_REPLIES as number) ?? 5,
  /**
   * Maximum number of attachments a message can have
   */
  MAX_ATTACHMENTS: (import.meta.env.VITE_CFG_MAX_ATTACHMENTS as number) ?? 5,
  /**
   * Maximum number of emoji a server can have
   */
  MAX_EMOJI: (import.meta.env.VITE_CFG_MAX_EMOJI as number) ?? 100,
  /**
   * Max file size allowed for uploads (in bytes)
   * 20 MB = 20 * 1024 * 1024 = 20,971,520 bytes
   * I kinda wonder if this should be a setting, or something fetched from the backend dynamically.
   */
  MAX_FILE_SIZE:
    (import.meta.env.VITE_CFG_MAX_FILE_SIZE as number) ?? 20_000_000,
  /**
   * Session ID to set during development.
   */
  DEVELOPMENT_SESSION_ID: import.meta.env.DEV
    ? getOptionalEnvVar("VITE_SESSION_ID")
    : undefined,
  /**
   * Token to set during development.
   */
  DEVELOPMENT_TOKEN: import.meta.env.DEV
    ? getOptionalEnvVar("VITE_TOKEN")
    : undefined,
  /**
   * User ID to set during development.
   */
  DEVELOPMENT_USER_ID: import.meta.env.DEV
    ? getOptionalEnvVar("VITE_USER_ID")
    : undefined,
};
