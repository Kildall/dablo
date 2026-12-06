import type { RegistrationInvite } from "@stoat/lib/dablo/types";

export type InviteStatus = "revoked" | "expired" | "used_up" | "active";

/**
 * Compute the display status of a registration invite.
 * Precedence: revoked > expired > used up > active.
 */
export function inviteStatus(
  invite: RegistrationInvite,
  now: Date,
): InviteStatus {
  if (invite.revoked) return "revoked";

  if (
    invite.expires_at !== undefined &&
    new Date(invite.expires_at).getTime() <= now.getTime()
  ) {
    return "expired";
  }

  if (invite.max_uses !== undefined && invite.times_used >= invite.max_uses) {
    return "used_up";
  }

  return "active";
}

/**
 * Whether revoking still changes anything: only an active invite can be used,
 * so a revoked, expired or used-up one offers no Revoke.
 */
export function canRevokeInvite(status: InviteStatus): boolean {
  return status === "active";
}
