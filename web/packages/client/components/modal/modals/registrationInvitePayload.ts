import type { DataCreateRegistrationInvite } from "@stoat/lib/dablo/types";

/** Mirrors the server's `RE_INVITE_CODE` */
const INVITE_CODE = /^[a-zA-Z0-9_-]{3,64}$/;

/** `datetime-local` value: `YYYY-MM-DDTHH:mm` with optional seconds */
const DATETIME_LOCAL = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(:\d{2}(\.\d+)?)?$/;

export type InvitePayloadField = "code" | "maxUses" | "expiresAt";

export type InvitePayloadResult =
  | { ok: true; data: DataCreateRegistrationInvite }
  | { ok: false; field: InvitePayloadField };

/**
 * Validate the create-invite form and build the request body.
 * Empty fields are omitted; the first invalid field is reported.
 */
export function buildInvitePayload(
  input: { code: string; maxUses: string; expiresAt: string },
  now: Date,
): InvitePayloadResult {
  const data: DataCreateRegistrationInvite = {};

  const code = input.code.trim();
  if (code) {
    if (!INVITE_CODE.test(code)) return { ok: false, field: "code" };
    data.code = code;
  }

  const maxUses = input.maxUses.trim();
  if (maxUses) {
    if (!/^\d+$/.test(maxUses)) return { ok: false, field: "maxUses" };
    const value = Number(maxUses);
    if (!Number.isSafeInteger(value) || value < 1 || value > 0xffffffff) {
      return { ok: false, field: "maxUses" };
    }
    data.max_uses = value;
  }

  const expiresAt = input.expiresAt.trim();
  if (expiresAt) {
    // datetime-local has no zone: `new Date()` reads it as local time
    const date = DATETIME_LOCAL.test(expiresAt)
      ? new Date(expiresAt)
      : new Date(NaN);
    if (isNaN(date.getTime()) || date.getTime() <= now.getTime()) {
      return { ok: false, field: "expiresAt" };
    }
    data.expires_at = date.toISOString();
  }

  return { ok: true, data };
}
