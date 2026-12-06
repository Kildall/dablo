use iso8601_timestamp::Timestamp;
use revolt_result::Result;

use crate::{InviteClaim, RegistrationInvite};

#[cfg(feature = "mongodb")]
mod mongodb;
mod reference;

#[async_trait]
pub trait AbstractRegistrationInvites: Sync + Send {
    /// Insert registration invite into database.
    async fn insert_registration_invite(&self, invite: &RegistrationInvite) -> Result<()>;

    /// Fetch a registration invite by its code (`NotFound` if unknown).
    async fn fetch_registration_invite(&self, code: &str) -> Result<RegistrationInvite>;

    /// Fetch all registration invites.
    async fn fetch_all_registration_invites(&self) -> Result<Vec<RegistrationInvite>>;

    /// Revoke a registration invite (`NotFound` if unknown, revoking twice is fine).
    async fn revoke_registration_invite(&self, code: &str) -> Result<()>;

    /// Atomically reserve one use of an invite.
    ///
    /// This is the only gate: it fails with `InvalidInvite` when the invite is
    /// unknown, revoked, expired (at `now`) or has no uses left.
    async fn reserve_registration_invite_use(&self, code: &str, now: Timestamp) -> Result<()>;

    /// Give back one previously reserved use (never goes below zero).
    async fn release_registration_invite_use(&self, code: &str) -> Result<()>;

    /// Record a claim on an invite (`NotFound` if unknown).
    async fn push_registration_invite_claim(&self, code: &str, claim: &InviteClaim) -> Result<()>;
}
