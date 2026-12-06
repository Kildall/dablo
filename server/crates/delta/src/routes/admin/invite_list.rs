use revolt_database::{Database, User};
use revolt_result::{create_error, Result};
use rocket::serde::json::Json;
use rocket::State;

use super::types::RegistrationInviteResponse;

/// # List Registration Invites
///
/// Retrieve all registration invite codes, newest first. Privileged users only.
#[openapi(tag = "Admin")]
#[get("/invites")]
pub async fn list_registration_invites(
    db: &State<Database>,
    user: User,
) -> Result<Json<Vec<RegistrationInviteResponse>>> {
    if !user.privileged {
        return Err(create_error!(NotPrivileged));
    }

    let mut invites = db.fetch_all_registration_invites().await?;
    invites.sort_by(|a, b| b.created_at.cmp(&a.created_at));

    Ok(Json(invites.into_iter().map(Into::into).collect()))
}
