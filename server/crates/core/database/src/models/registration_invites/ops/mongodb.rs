use bson::{to_bson, Bson, Document};
use iso8601_timestamp::Timestamp;
use revolt_result::Result;

use crate::{AbstractRegistrationInvites, InviteClaim, MongoDb, RegistrationInvite};

static COL: &str = "registration_invites";

#[async_trait]
impl AbstractRegistrationInvites for MongoDb {
    /// Insert registration invite into database.
    ///
    /// Goes through the driver's raw serialiser, so `Timestamp` and `u32`
    /// fields are stored as Int64 (epoch milliseconds for timestamps).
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

    /// Revoke a registration invite.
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

    /// Atomically reserve one use of an invite.
    async fn reserve_registration_invite_use(&self, code: &str, now: Timestamp) -> Result<()> {
        let now_epoch_millis = now
            .duration_since(Timestamp::UNIX_EPOCH)
            .whole_milliseconds() as i64;

        let result = self
            .col::<Document>(COL)
            .update_one(
                doc! {
                    "_id": code,
                    "revoked": { "$ne": true },
                    "$and": [
                        {
                            "$or": [
                                { "max_uses": null },
                                { "$expr": { "$lt": ["$times_used", "$max_uses"] } }
                            ]
                        },
                        {
                            "$or": [
                                { "expires_at": null },
                                { "expires_at": { "$gt": Bson::Int64(now_epoch_millis) } }
                            ]
                        }
                    ]
                },
                doc! {
                    "$inc": {
                        "times_used": 1_i64
                    }
                },
            )
            .await
            .map_err(|_| create_database_error!("update_one", COL))?;

        if result.matched_count == 0 {
            Err(create_error!(InvalidInvite))
        } else {
            Ok(())
        }
    }

    /// Give back one previously reserved use.
    async fn release_registration_invite_use(&self, code: &str) -> Result<()> {
        self.col::<Document>(COL)
            .update_one(
                doc! {
                    "_id": code,
                    "times_used": { "$gt": 0 }
                },
                doc! {
                    "$inc": {
                        "times_used": -1_i64
                    }
                },
            )
            .await
            .map_err(|_| create_database_error!("update_one", COL))
            .map(|_| ())
    }

    /// Record a claim on an invite.
    async fn push_registration_invite_claim(&self, code: &str, claim: &InviteClaim) -> Result<()> {
        // `to_bson` is human-readable, so `claimed_at` is stored as an ISO 8601
        // string, matching the claims already in the live collection.
        let claim = to_bson(claim).map_err(|_| create_database_error!("to_bson", COL))?;

        let result = self
            .col::<Document>(COL)
            .update_one(
                doc! {
                    "_id": code
                },
                doc! {
                    "$push": {
                        "claims": claim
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
