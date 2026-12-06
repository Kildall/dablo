use revolt_database::{Database, User};
use revolt_result::{create_error, Result};
use rocket::State;
use rocket_empty::EmptyResponse;

/// # Revoke Registration Invite
///
/// Revoke a registration invite code. The invite is kept (with its claims)
/// but can no longer be used. Privileged users only.
#[openapi(tag = "Admin")]
#[delete("/invites/<code>")]
pub async fn revoke_registration_invite(
    db: &State<Database>,
    user: User,
    code: &str,
) -> Result<EmptyResponse> {
    if !user.privileged {
        return Err(create_error!(NotPrivileged));
    }

    db.revoke_registration_invite(code).await?;

    Ok(EmptyResponse)
}
