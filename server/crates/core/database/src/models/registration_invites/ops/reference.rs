use revolt_result::Result;

use crate::{InviteClaim, RegistrationInvite, ReferenceDb};
use iso8601_timestamp::Timestamp;

use super::AbstractRegistrationInvites;

#[async_trait]
impl AbstractRegistrationInvites for ReferenceDb {
    /// Insert registration invite into database.
    async fn insert_registration_invite(&self, invite: &RegistrationInvite) -> Result<()> {
        let mut registration_invites = self.registration_invites.lock().await;
        if registration_invites.contains_key(&invite.code) {
            Err(create_database_error!("insert", "registration_invite"))
        } else {
            registration_invites.insert(invite.code.to_string(), invite.clone());
            Ok(())
        }
    }

    /// Fetch a registration invite by its code.
    async fn fetch_registration_invite(&self, code: &str) -> Result<RegistrationInvite> {
        let registration_invites = self.registration_invites.lock().await;
        if let Some(invite) = registration_invites.get(code) {
            Ok(invite.clone())
        } else {
            Err(create_error!(NotFound))
        }
    }

    /// Fetch all registration invites.
    async fn fetch_all_registration_invites(&self) -> Result<Vec<RegistrationInvite>> {
        let registration_invites = self.registration_invites.lock().await;
        Ok(registration_invites.values().cloned().collect())
    }

    /// Delete a registration invite.
    async fn delete_registration_invite(&self, code: &str) -> Result<()> {
        let mut registration_invites = self.registration_invites.lock().await;
        if registration_invites.remove(code).is_some() {
            Ok(())
        } else {
            Err(create_error!(NotFound))
        }
    }

    /// Revoke a registration invite by setting revoked = true.
    async fn revoke_registration_invite(&self, code: &str) -> Result<()> {
        let mut registration_invites = self.registration_invites.lock().await;
        if let Some(invite) = registration_invites.get_mut(code) {
            invite.revoked = true;
            Ok(())
        } else {
            Err(create_error!(NotFound))
        }
    }

    /// Atomically claim a registration invite by incrementing times_used and pushing to claims.
    async fn claim_registration_invite(&self, code: &str, user_id: &str) -> Result<()> {
        let mut registration_invites = self.registration_invites.lock().await;
        if let Some(invite) = registration_invites.get_mut(code) {
            invite.times_used += 1;
            invite.claims.push(InviteClaim {
                user_id: user_id.to_string(),
                claimed_at: Timestamp::now_utc(),
            });
            Ok(())
        } else {
            Err(create_error!(NotFound))
        }
    }
}
