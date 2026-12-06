use revolt_database::{Database, RegistrationInvite, User};
use revolt_result::{create_error, Result};
use rocket::serde::json::Json;
use rocket::State;

use super::types::{DataCreateRegistrationInvite, RegistrationInviteResponse};

/// # Create Registration Invite
///
/// Create a new registration invite code. Privileged users only.
#[openapi(tag = "Admin")]
#[post("/invites", data = "<data>")]
pub async fn create_registration_invite(
    db: &State<Database>,
    user: User,
    data: Json<DataCreateRegistrationInvite>,
) -> Result<Json<RegistrationInviteResponse>> {
    if !user.privileged {
        return Err(create_error!(NotPrivileged));
    }

    let data = data.into_inner();
    let invite =
        RegistrationInvite::create(db, &user.id, data.code, data.max_uses, data.expires_at)
            .await?;

    Ok(Json(invite.into()))
}
