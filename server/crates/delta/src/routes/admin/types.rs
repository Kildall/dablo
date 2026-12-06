use iso8601_timestamp::Timestamp;
use revolt_database::{InviteClaim, RegistrationInvite};
use schemars::JsonSchema;
use serde::{Deserialize, Serialize};

/// # Data for creating a registration invite
#[derive(Serialize, Deserialize, JsonSchema, Debug, Clone)]
pub struct DataCreateRegistrationInvite {
    /// Optional custom invite code (3-64 chars, alphanumeric, underscore, hyphen)
    #[serde(skip_serializing_if = "Option::is_none")]
    pub code: Option<String>,
    /// Optional maximum number of uses
    #[serde(skip_serializing_if = "Option::is_none")]
    pub max_uses: Option<u32>,
    /// Optional expiration timestamp
    #[serde(skip_serializing_if = "Option::is_none")]
    pub expires_at: Option<Timestamp>,
}

/// # Record of a user claiming an invite
#[derive(Serialize, Deserialize, JsonSchema, Debug, Clone)]
pub struct InviteClaimResponse {
    /// ID of the user who claimed the invite
    pub user_id: String,
    /// When the invite was claimed
    pub claimed_at: Timestamp,
}

impl From<InviteClaim> for InviteClaimResponse {
    fn from(claim: InviteClaim) -> Self {
        Self {
            user_id: claim.user_id,
            claimed_at: claim.claimed_at,
        }
    }
}

/// # Registration invite response
#[derive(Serialize, Deserialize, JsonSchema, Debug, Clone)]
pub struct RegistrationInviteResponse {
    /// Unique invite code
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
    pub times_used: u32,
    /// List of users who have claimed this invite
    pub claims: Vec<InviteClaimResponse>,
    /// Whether this invite has been revoked
    pub revoked: bool,
}

impl From<RegistrationInvite> for RegistrationInviteResponse {
    fn from(invite: RegistrationInvite) -> Self {
        Self {
            code: invite.code,
            created_by: invite.created_by,
            created_at: invite.created_at,
            expires_at: invite.expires_at,
            max_uses: invite.max_uses,
            times_used: invite.times_used,
            claims: invite.claims.into_iter().map(Into::into).collect(),
            revoked: invite.revoked,
        }
    }
}
