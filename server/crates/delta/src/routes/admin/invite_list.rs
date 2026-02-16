use revolt_database::Database;
use revolt_result::{create_error, Result};
use rocket::serde::json::Json;
use rocket::State;

use super::invite_create::RegistrationInviteResponse;

/// # List Registration Invites
///
/// Retrieve all registration invite codes. Privileged users only.
#[openapi(tag = "Admin")]
#[get("/invites")]
pub async fn list_registration_invites(
    db: &State<Database>,
    user: revolt_database::User,
) -> Result<Json<Vec<RegistrationInviteResponse>>> {
    // Only privileged users can list invites
    if !user.privileged {
        return Err(create_error!(NotPrivileged));
    }

    // Fetch all invites from database
    let invites = db.fetch_all_registration_invites().await?;

    // Convert to response format
    let response: Vec<RegistrationInviteResponse> =
        invites.into_iter().map(Into::into).collect();

    Ok(Json(response))
}
