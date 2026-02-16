use bson::{doc, to_bson, Document};
use iso8601_timestamp::Timestamp;
use revolt_result::Result;

use crate::{MongoDb, RegistrationInvite};

use super::AbstractRegistrationInvites;

static COL: &str = "registration_invites";

#[async_trait]
impl AbstractRegistrationInvites for MongoDb {
    /// Insert registration invite into database.
    async fn insert_registration_invite(&self, invite: &RegistrationInvite) -> Result<()> {
        query!(self, insert_one, COL, &invite).map(|_| ())
    }

    /// Fetch a registration invite by its code.
    async fn fetch_registration_invite(&self, code: &str) -> Result<RegistrationInvite> {
        query!(self, find_one_by_id, COL, code)?.ok_or_else(|| create_error!(NotFound))
    }

    /// Fetch all registration invites.
    async fn fetch_all_registration_invites(&self) -> Result<Vec<RegistrationInvite>> {
        query!(self, find, COL, doc! {})
    }

    /// Delete a registration invite.
    async fn delete_registration_invite(&self, code: &str) -> Result<()> {
        query!(self, delete_one_by_id, COL, code).map(|_| ())
    }

    /// Revoke a registration invite by setting revoked = true.
    async fn revoke_registration_invite(&self, code: &str) -> Result<()> {
        let result = self
            .col::<Document>(COL)
            .update_one(
                doc! {
                    "_id": code
                },
                doc! {
                    "$set": {
                        "revoked": true
                    }
                },
            )
            .await
            .map_err(|_| create_database_error!("update_one", COL))?;

        if result.matched_count == 0 {
            Err(create_error!(NotFound))
        } else {
            Ok(())
        }
    }

    /// Atomically claim a registration invite by incrementing times_used and pushing to claims.
    async fn claim_registration_invite(&self, code: &str, user_id: &str) -> Result<()> {
        let result = self
            .col::<Document>(COL)
            .update_one(
                doc! {
                    "_id": code,
                    "revoked": false,
                    "$or": [
                        { "max_uses": null },
                        { "$expr": { "$lt": ["$times_used", "$max_uses"] } }
                    ]
                },
                doc! {
                    "$inc": {
                        "times_used": 1
                    },
                    "$push": {
                        "claims": {
                            "user_id": user_id,
                            "claimed_at": to_bson(&Timestamp::now_utc())
                                .map_err(|_| create_database_error!("to_bson", "timestamp"))?
                        }
                    }
                },
            )
            .await
            .map_err(|_| create_database_error!("update_one", COL))?;

        if result.matched_count == 0 {
            Err(create_error!(NotFound))
        } else {
            Ok(())
        }
    }
}
