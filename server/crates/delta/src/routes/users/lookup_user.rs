use revolt_database::{util::permissions::DatabasePermissionQuery, Database, User};
use revolt_models::v0;
use revolt_permissions::{calculate_user_permissions, UserPermission};
use revolt_result::Result;
use rocket::serde::json::Json;
use rocket::State;

/// # Lookup User
///
/// Retrieve public user information by username and discriminator.
#[openapi(tag = "User Information")]
#[get("/lookup?<username>&<discriminator>")]
pub async fn lookup_user(
    db: &State<Database>,
    user: User,
    username: &str,
    discriminator: &str,
) -> Result<Json<v0::User>> {
    let target = db.fetch_user_by_username(username, discriminator).await?;

    let mut query = DatabasePermissionQuery::new(db, &user).user(&target);
    calculate_user_permissions(&mut query)
        .await
        .throw_if_lacking_user_permission(UserPermission::Access)?;

    Ok(Json(target.into(db, &user).await))
}
