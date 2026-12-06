use iso8601_timestamp::Timestamp;
use revolt_result::Result;

use crate::{
    AbstractRegistrationInvites, InviteClaim, InviteStatus, ReferenceDb, RegistrationInvite,
};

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
        registration_invites
            .get(code)
            .cloned()
            .ok_or_else(|| create_error!(NotFound))
    }

    /// Fetch all registration invites.
    async fn fetch_all_registration_invites(&self) -> Result<Vec<RegistrationInvite>> {
        let registration_invites = self.registration_invites.lock().await;
        Ok(registration_invites.values().cloned().collect())
    }

    /// Revoke a registration invite.
    async fn revoke_registration_invite(&self, code: &str) -> Result<()> {
        let mut registration_invites = self.registration_invites.lock().await;
        if let Some(invite) = registration_invites.get_mut(code) {
            invite.revoked = true;
            Ok(())
        } else {
            Err(create_error!(NotFound))
        }
    }

    /// Atomically reserve one use of an invite (checked and applied under one lock).
    async fn reserve_registration_invite_use(&self, code: &str, now: Timestamp) -> Result<()> {
        let mut registration_invites = self.registration_invites.lock().await;
        match registration_invites.get_mut(code) {
            Some(invite) if invite.status(now) == InviteStatus::Active => {
                invite.times_used += 1;
                Ok(())
            }
            _ => Err(create_error!(InvalidInvite)),
        }
    }

    /// Give back one previously reserved use.
    async fn release_registration_invite_use(&self, code: &str) -> Result<()> {
        let mut registration_invites = self.registration_invites.lock().await;
        if let Some(invite) = registration_invites.get_mut(code) {
            invite.times_used = invite.times_used.saturating_sub(1);
        }

        Ok(())
    }

    /// Record a claim on an invite.
    async fn push_registration_invite_claim(&self, code: &str, claim: &InviteClaim) -> Result<()> {
        let mut registration_invites = self.registration_invites.lock().await;
        if let Some(invite) = registration_invites.get_mut(code) {
            invite.claims.push(claim.clone());
            Ok(())
        } else {
            Err(create_error!(NotFound))
        }
    }
}
