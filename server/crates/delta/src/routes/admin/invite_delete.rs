use revolt_database::Database;
use revolt_result::{create_error, Result};
use rocket::State;
use rocket_empty::EmptyResponse;

/// # Delete Registration Invite
///
/// Delete a registration invite code. Privileged users only.
#[openapi(tag = "Admin")]
#[delete("/invites/<code>")]
pub async fn delete_registration_invite(
    db: &State<Database>,
    user: revolt_database::User,
    code: &str,
) -> Result<EmptyResponse> {
    // Only privileged users can delete invites
    if !user.privileged {
        return Err(create_error!(NotPrivileged));
    }

    // Delete the invite
    db.delete_registration_invite(code).await?;

    Ok(EmptyResponse)
}
