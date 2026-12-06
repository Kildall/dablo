use std::fmt;
use std::sync::LazyLock;

use iso8601_timestamp::Timestamp;
use nanoid::nanoid;
use regex::Regex;
use revolt_result::Result;

use crate::Database;

/// Characters used for generated invite codes (no look-alikes such as 0/O, 1/l/I)
pub const INVITE_CODE_ALPHABET: [char; 55] = [
    '2', '3', '4', '5', '6', '7', '8', '9', 'A', 'B', 'C', 'D', 'E', 'F', 'G', 'H', 'J', 'K', 'L',
    'M', 'N', 'P', 'Q', 'R', 'S', 'T', 'U', 'V', 'W', 'X', 'Y', 'Z', 'a', 'b', 'c', 'd', 'e', 'f',
    'g', 'h', 'j', 'k', 'm', 'n', 'p', 'q', 'r', 's', 't', 'u', 'v', 'w', 'x', 'y', 'z',
];

/// Allowed format for custom invite codes
static RE_INVITE_CODE: LazyLock<Regex> =
    LazyLock::new(|| Regex::new(r"^[a-zA-Z0-9_-]{3,64}$").unwrap());

auto_derived!(
    /// Registration invite code
    pub struct RegistrationInvite {
        /// Unique invite code (used as _id in MongoDB)
        #[serde(rename = "_id")]
        pub code: String,
        /// ID of the admin user who created this invite
        pub created_by: String,
        /// When the invite was created
        pub created_at: Timestamp,
        /// Optional expiration time
        #[serde(skip_serializing_if = "Option::is_none")]
        pub expires_at: Option<Timestamp>,
        /// Optional maximum number of uses
        #[serde(skip_serializing_if = "Option::is_none")]
        pub max_uses: Option<u32>,
        /// Number of times this invite has been used
        #[serde(default)]
        pub times_used: u32,
        /// List of users who have claimed this invite
        #[serde(default)]
        pub claims: Vec<InviteClaim>,
        /// Whether this invite has been revoked
        #[serde(default)]
        pub revoked: bool,
    }

    /// Record of a user claiming an invite
    pub struct InviteClaim {
        /// ID of the user who claimed the invite
        pub user_id: String,
        /// When the invite was claimed
        pub claimed_at: Timestamp,
    }
);

/// Current state of a registration invite
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum InviteStatus {
    Active,
    Expired,
    Exhausted,
    Revoked,
}

impl fmt::Display for InviteStatus {
    fn fmt(&self, f: &mut fmt::Formatter<'_>) -> fmt::Result {
        f.write_str(match self {
            InviteStatus::Active => "Active",
            InviteStatus::Expired => "Expired",
            InviteStatus::Exhausted => "Fully Used",
            InviteStatus::Revoked => "Revoked",
        })
    }
}

/// One reserved use of a registration invite.
///
/// Either `claim` it once the account exists, or `release` it if sign-up fails.
#[must_use]
#[derive(Debug)]
pub struct InviteReservation {
    pub code: String,
}

impl RegistrationInvite {
    /// Create and store a new registration invite
    pub async fn create(
        db: &Database,
        created_by: &str,
        code: Option<String>,
        max_uses: Option<u32>,
        expires_at: Option<Timestamp>,
    ) -> Result<RegistrationInvite> {
        if max_uses == Some(0) {
            return Err(create_error!(InvalidProperty));
        }

        let code = if let Some(code) = code {
            if !RE_INVITE_CODE.is_match(&code) {
                return Err(create_error!(InvalidProperty));
            }

            if db.fetch_registration_invite(&code).await.is_ok() {
                return Err(create_error!(DuplicateNonce));
            }

            code
        } else {
            nanoid!(8, &INVITE_CODE_ALPHABET)
        };

        let invite = RegistrationInvite {
            code,
            created_by: created_by.to_string(),
            created_at: Timestamp::now_utc(),
            expires_at,
            max_uses,
            times_used: 0,
            claims: vec![],
            revoked: false,
        };

        db.insert_registration_invite(&invite).await?;
        Ok(invite)
    }

    /// Atomically reserve one use of the invite with the given code
    pub async fn reserve(db: &Database, code: &str) -> Result<InviteReservation> {
        db.reserve_registration_invite_use(code, Timestamp::now_utc())
            .await?;

        Ok(InviteReservation {
            code: code.to_string(),
        })
    }

    /// Work out the status of this invite at the given time
    pub fn status(&self, now: Timestamp) -> InviteStatus {
        if self.revoked {
            InviteStatus::Revoked
        } else if self.expires_at.is_some_and(|expires_at| expires_at <= now) {
            InviteStatus::Expired
        } else if self
            .max_uses
            .is_some_and(|max_uses| self.times_used >= max_uses)
        {
            InviteStatus::Exhausted
        } else {
            InviteStatus::Active
        }
    }
}

impl InviteReservation {
    /// Record that the given user claimed this reserved use
    pub async fn claim(self, db: &Database, user_id: &str) -> Result<()> {
        db.push_registration_invite_claim(
            &self.code,
            &InviteClaim {
                user_id: user_id.to_string(),
                claimed_at: Timestamp::now_utc(),
            },
        )
        .await
    }

    /// Give the reserved use back
    pub async fn release(self, db: &Database) -> Result<()> {
        db.release_registration_invite_use(&self.code).await
    }
}

#[cfg(test)]
mod tests {
    use iso8601_timestamp::{Duration, Timestamp};
    use lapin::{ExchangeKind, options::ExchangeDeclareOptions, types::FieldTable};
    use revolt_result::ErrorType;

    use crate::{Database, INVITE_CODE_ALPHABET, InviteStatus, RegistrationInvite};

    async fn invite(
        db: &Database,
        code: &str,
        max: Option<u32>,
        exp: Option<Timestamp>,
    ) -> RegistrationInvite {
        RegistrationInvite::create(db, "test", Some(code.into()), max, exp)
            .await
            .unwrap()
    }

    #[tokio::test]
    async fn reserve_is_atomic_under_concurrency() {
        database_test!(|db| async move {
            invite(&db, "race", Some(2), None).await;

            let results = futures::future::join_all(
                (0..10).map(|_| RegistrationInvite::reserve(&db, "race")),
            )
            .await;

            let oks = results.iter().filter(|r| r.is_ok()).count();
            let errs: Vec<_> = results.into_iter().filter_map(|r| r.err()).collect();

            assert_eq!(oks, 2);
            assert_eq!(errs.len(), 8);
            assert!(
                errs.iter()
                    .all(|e| matches!(e.error_type, ErrorType::InvalidInvite))
            );
            assert_eq!(
                db.fetch_registration_invite("race").await.unwrap().times_used,
                2
            );
        });
    }

    #[tokio::test]
    async fn reserve_rejects_expired() {
        database_test!(|db| async move {
            invite(
                &db,
                "old",
                None,
                Some(Timestamp::now_utc() - Duration::hours(1)),
            )
            .await;

            let err = RegistrationInvite::reserve(&db, "old").await.unwrap_err();
            assert!(matches!(err.error_type, ErrorType::InvalidInvite));
            assert_eq!(
                db.fetch_registration_invite("old").await.unwrap().times_used,
                0
            );
        });
    }

    #[tokio::test]
    async fn reserve_accepts_future_expiry_and_unlimited() {
        database_test!(|db| async move {
            invite(
                &db,
                "fresh",
                None,
                Some(Timestamp::now_utc() + Duration::hours(1)),
            )
            .await;

            for _ in 0..3 {
                let _ = RegistrationInvite::reserve(&db, "fresh").await.unwrap();
            }

            assert_eq!(
                db.fetch_registration_invite("fresh").await.unwrap().times_used,
                3
            );
        });
    }

    #[tokio::test]
    async fn reserve_rejects_revoked_exhausted_unknown() {
        database_test!(|db| async move {
            invite(&db, "rev", None, None).await;
            db.revoke_registration_invite("rev").await.unwrap();
            db.revoke_registration_invite("rev").await.unwrap();
            let err = RegistrationInvite::reserve(&db, "rev").await.unwrap_err();
            assert!(matches!(err.error_type, ErrorType::InvalidInvite));

            invite(&db, "one", Some(1), None).await;
            let _ = RegistrationInvite::reserve(&db, "one").await.unwrap();
            let err = RegistrationInvite::reserve(&db, "one").await.unwrap_err();
            assert!(matches!(err.error_type, ErrorType::InvalidInvite));

            let err = RegistrationInvite::reserve(&db, "nope").await.unwrap_err();
            assert!(matches!(err.error_type, ErrorType::InvalidInvite));

            let err = db.revoke_registration_invite("nope").await.unwrap_err();
            assert!(matches!(err.error_type, ErrorType::NotFound));
        });
    }

    #[tokio::test]
    async fn release_and_claim() {
        database_test!(|db| async move {
            invite(&db, "rel", None, None).await;

            let reservation = RegistrationInvite::reserve(&db, "rel").await.unwrap();
            reservation.release(&db).await.unwrap();
            assert_eq!(
                db.fetch_registration_invite("rel").await.unwrap().times_used,
                0
            );

            db.release_registration_invite_use("rel").await.unwrap();
            assert_eq!(
                db.fetch_registration_invite("rel").await.unwrap().times_used,
                0
            );

            let reservation = RegistrationInvite::reserve(&db, "rel").await.unwrap();
            reservation.claim(&db, "U1").await.unwrap();

            let fetched = db.fetch_registration_invite("rel").await.unwrap();
            assert_eq!(fetched.times_used, 1);
            assert_eq!(fetched.claims.len(), 1);
            assert_eq!(fetched.claims[0].user_id, "U1");
        });
    }

    #[tokio::test]
    async fn create_validates() {
        database_test!(|db| async move {
            let err = RegistrationInvite::create(&db, "test", Some("a b".into()), None, None)
                .await
                .unwrap_err();
            assert!(matches!(err.error_type, ErrorType::InvalidProperty));

            invite(&db, "dup", None, None).await;
            let err = RegistrationInvite::create(&db, "test", Some("dup".into()), None, None)
                .await
                .unwrap_err();
            assert!(matches!(err.error_type, ErrorType::DuplicateNonce));

            let err = RegistrationInvite::create(&db, "test", Some("zero".into()), Some(0), None)
                .await
                .unwrap_err();
            assert!(matches!(err.error_type, ErrorType::InvalidProperty));

            let generated = RegistrationInvite::create(&db, "test", None, None, None)
                .await
                .unwrap();
            assert_eq!(generated.code.len(), 8);
            assert!(
                generated
                    .code
                    .chars()
                    .all(|c| INVITE_CODE_ALPHABET.contains(&c))
            );
            assert_eq!(generated.created_by, "test");
            assert!(!generated.revoked);

            let fetched = db.fetch_registration_invite(&generated.code).await.unwrap();
            assert_eq!(fetched.code, generated.code);
            assert_eq!(db.fetch_all_registration_invites().await.unwrap().len(), 2);
        });
    }

    #[test]
    fn status_precedence() {
        let now = Timestamp::now_utc();
        let base = RegistrationInvite {
            code: "status".to_string(),
            created_by: "test".to_string(),
            created_at: now,
            expires_at: None,
            max_uses: None,
            times_used: 0,
            claims: vec![],
            revoked: false,
        };

        let revoked_and_expired = RegistrationInvite {
            revoked: true,
            expires_at: Some(now - Duration::hours(1)),
            ..base.clone()
        };
        assert_eq!(revoked_and_expired.status(now), InviteStatus::Revoked);

        let expired_and_exhausted = RegistrationInvite {
            expires_at: Some(now),
            max_uses: Some(1),
            times_used: 1,
            ..base.clone()
        };
        assert_eq!(expired_and_exhausted.status(now), InviteStatus::Expired);

        let exhausted = RegistrationInvite {
            expires_at: Some(now + Duration::hours(1)),
            max_uses: Some(2),
            times_used: 2,
            ..base.clone()
        };
        assert_eq!(exhausted.status(now), InviteStatus::Exhausted);

        let active = RegistrationInvite {
            expires_at: Some(now + Duration::hours(1)),
            max_uses: Some(2),
            times_used: 1,
            ..base.clone()
        };
        assert_eq!(active.status(now), InviteStatus::Active);
        assert_eq!(base.status(now), InviteStatus::Active);

        assert_eq!(InviteStatus::Active.to_string(), "Active");
        assert_eq!(InviteStatus::Expired.to_string(), "Expired");
        assert_eq!(InviteStatus::Exhausted.to_string(), "Fully Used");
        assert_eq!(InviteStatus::Revoked.to_string(), "Revoked");
    }

    #[cfg(feature = "mongodb")]
    #[tokio::test]
    async fn live_shape_documents_still_work() {
        use bson::{Bson, Document};

        database_test!(|db| async move {
            let Database::MongoDb(mongo) = &db else {
                return;
            };

            mongo
                .col::<Document>("registration_invites")
                .insert_one(doc! {
                    "_id": "live",
                    "created_by": "CLI",
                    "created_at": Bson::Int64(1771369378210),
                    "max_uses": Bson::Int64(1),
                    "times_used": Bson::Int64(1),
                    "claims": [
                        {
                            "user_id": "01JMB2Z5V3K8Q4W7X9Y0N1P2R3",
                            "claimed_at": "2026-02-17T23:10:00.000Z"
                        }
                    ],
                    "revoked": false
                })
                .await
                .unwrap();

            let inv = db.fetch_registration_invite("live").await.unwrap();
            assert_eq!((inv.times_used, inv.max_uses, inv.claims.len()), (1, Some(1), 1));
            assert_eq!(inv.expires_at, None);
            assert_eq!(inv.status(Timestamp::now_utc()), InviteStatus::Exhausted);

            let err = RegistrationInvite::reserve(&db, "live").await.unwrap_err();
            assert!(matches!(err.error_type, ErrorType::InvalidInvite));
        });
    }

    #[cfg(feature = "mongodb")]
    #[tokio::test]
    async fn stored_shape_matches_live() {
        use bson::{Document, spec::ElementType};

        database_test!(|db| async move {
            let Database::MongoDb(mongo) = &db else {
                return;
            };

            invite(
                &db,
                "shape",
                Some(3),
                Some(Timestamp::now_utc() + Duration::hours(1)),
            )
            .await;
            let reservation = RegistrationInvite::reserve(&db, "shape").await.unwrap();
            reservation.claim(&db, "U1").await.unwrap();

            let raw = mongo
                .col::<Document>("registration_invites")
                .find_one(doc! { "_id": "shape" })
                .await
                .unwrap()
                .unwrap();

            for key in ["created_at", "expires_at", "max_uses", "times_used"] {
                assert_eq!(
                    raw.get(key).unwrap().element_type(),
                    ElementType::Int64,
                    "{key}"
                );
            }
            assert_eq!(
                raw.get("revoked").unwrap().element_type(),
                ElementType::Boolean
            );

            let claims = raw.get_array("claims").unwrap();
            assert_eq!(claims.len(), 1);
            let claim = claims[0].as_document().unwrap();
            assert_eq!(
                claim.get("claimed_at").unwrap().element_type(),
                ElementType::String
            );
            assert_eq!(claim.get_str("user_id").unwrap(), "U1");
        });
    }
}
