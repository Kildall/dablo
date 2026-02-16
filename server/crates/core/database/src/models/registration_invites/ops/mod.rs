use revolt_result::Result;

use crate::RegistrationInvite;

#[cfg(feature = "mongodb")]
mod mongodb;
mod reference;

#[async_trait]
pub trait AbstractRegistrationInvites: Sync + Send {
    /// Insert registration invite into database.
    async fn insert_registration_invite(&self, invite: &RegistrationInvite) -> Result<()>;

    /// Fetch a registration invite by its code.
    async fn fetch_registration_invite(&self, code: &str) -> Result<RegistrationInvite>;

    /// Fetch all registration invites.
    async fn fetch_all_registration_invites(&self) -> Result<Vec<RegistrationInvite>>;

    /// Delete a registration invite.
    async fn delete_registration_invite(&self, code: &str) -> Result<()>;

    /// Revoke a registration invite by setting revoked = true.
    async fn revoke_registration_invite(&self, code: &str) -> Result<()>;

    /// Atomically claim a registration invite by incrementing times_used and pushing to claims.
    ///
    /// Note: This method does NOT validate business rules (expiry, revoked status, max_uses).
    /// The caller MUST perform these validations before calling this method.
    async fn claim_registration_invite(&self, code: &str, user_id: &str) -> Result<()>;
}
