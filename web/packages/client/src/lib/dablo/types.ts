/**
 * Types for dablo-only server routes (registration invites).
 * Shapes mirror `server/crates/delta/src/routes/admin/types.rs`.
 */

export interface InviteClaim {
  user_id: string;
  claimed_at: string;
}

export interface RegistrationInvite {
  code: string;
  created_by: string;
  created_at: string;
  expires_at?: string;
  max_uses?: number;
  times_used: number;
  claims: InviteClaim[];
  revoked: boolean;
}

export interface DataCreateRegistrationInvite {
  code?: string;
  max_uses?: number;
  expires_at?: string;
}
