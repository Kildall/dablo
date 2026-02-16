use iso8601_timestamp::Timestamp;
use once_cell::sync::Lazy;
use regex::Regex;
use revolt_database::{Database, InviteClaim, RegistrationInvite};
use revolt_result::{create_error, Result};
use rocket::serde::json::Json;
use rocket::State;
use schemars::JsonSchema;
use serde::{Deserialize, Serialize};

static RE_INVITE_CODE: Lazy<Regex> = Lazy::new(|| Regex::new(r"^[a-zA-Z0-9_-]{3,64}$").unwrap());

static SAFE_ALPHABET: [char; 55] = [
    '2', '3', '4', '5', '6', '7', '8', '9', 'A', 'B', 'C', 'D', 'E', 'F', 'G', 'H', 'J', 'K', 'L',
    'M', 'N', 'P', 'Q', 'R', 'S', 'T', 'U', 'V', 'W', 'X', 'Y', 'Z', 'a', 'b', 'c', 'd', 'e', 'f',
    'g', 'h', 'j', 'k', 'm', 'n', 'p', 'q', 'r', 's', 't', 'u', 'v', 'w', 'x', 'y', 'z',
];

/// # Data for creating a registration invite
#[derive(Serialize, Deserialize, JsonSchema)]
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

/// # Create Registration Invite
///
/// Create a new registration invite code. Privileged users only.
#[openapi(tag = "Admin")]
#[post("/invites", data = "<data>")]
pub async fn create_registration_invite(
    db: &State<Database>,
    user: revolt_database::User,
    data: Json<DataCreateRegistrationInvite>,
) -> Result<Json<RegistrationInviteResponse>> {
    // Only privileged users can create invites
    if !user.privileged {
        return Err(create_error!(NotPrivileged));
    }

    let data = data.into_inner();

    // Determine the invite code
    let code = if let Some(custom_code) = data.code {
        // Validate custom code format
        if !RE_INVITE_CODE.is_match(&custom_code) {
            return Err(create_error!(InvalidProperty));
        }

        // Check for duplicate code
        if db.fetch_registration_invite(&custom_code).await.is_ok() {
            return Err(create_error!(DuplicateNonce));
        }

        custom_code
    } else {
        // Auto-generate code
        nanoid::nanoid!(8, &SAFE_ALPHABET)
    };

    // Build the registration invite
    let invite = RegistrationInvite {
        code: code.clone(),
        created_by: user.id.clone(),
        created_at: Timestamp::now_utc(),
        expires_at: data.expires_at,
        max_uses: data.max_uses,
        times_used: 0,
        claims: vec![],
        revoked: false,
    };

    // Insert into database
    db.insert_registration_invite(&invite).await?;

    // Return the created invite
    Ok(Json(invite.into()))
}
