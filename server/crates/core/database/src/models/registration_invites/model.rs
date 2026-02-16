use iso8601_timestamp::Timestamp;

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
