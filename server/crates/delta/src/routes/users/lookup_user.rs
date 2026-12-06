use revolt_database::{Database, RelationshipStatus, User};
use revolt_models::v0;
use revolt_result::{create_error, Result};
use rocket::{serde::json::Json, State};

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
    if user.bot.is_some() {
        return Err(create_error!(IsBot));
    }

    let target = db.fetch_user_by_username(username, discriminator).await?;

    // A block in either direction hides the user, as if the name were unknown.
    if matches!(
        user.relationship_with(&target.id),
        RelationshipStatus::Blocked | RelationshipStatus::BlockedOther
    ) {
        return Err(create_error!(NotFound));
    }

    let mut result = target.into(db, &user).await;
    result.online = false;
    result.status = None;

    Ok(Json(result))
}

#[cfg(test)]
mod tests {
    use crate::{rocket, util::ratelimits::DeltaRatelimits, util::test::TestHarness};
    use revolt_database::{Database, PartialUser, RelationshipStatus, Session, User, UserStatus};
    use revolt_models::v0;
    use revolt_ratelimits::ratelimiter::RatelimitResolver;
    use revolt_result::{Error, ErrorType};
    use rocket::http::{Header, Status};
    use rocket::local::asynchronous::LocalResponse;

    async fn lookup<'a>(
        harness: &'a TestHarness,
        auth: Header<'static>,
        username: &str,
        discriminator: &str,
    ) -> LocalResponse<'a> {
        harness
            .client
            .get(format!(
                "/users/lookup?username={username}&discriminator={discriminator}"
            ))
            .header(auth)
            .dispatch()
            .await
    }

    fn session_auth(session: &Session) -> Header<'static> {
        Header::new("x-session-token", session.token.to_string())
    }

    async fn assert_lookup_strips_presence(res: LocalResponse<'_>, target: &User) {
        assert_eq!(res.status(), Status::Ok);
        let u: v0::User = res.into_json().await.expect("`v0::User`");
        assert_eq!(u.id, target.id);
        assert!(!u.online);
        assert!(u.status.is_none());
    }

    #[rocket::async_test]
    async fn lookup_finds_user_and_strips_presence() {
        let harness = TestHarness::new().await;
        let (_, target_session, target) = harness.new_user().await;
        let (_, friend_session, friend) = harness.new_user().await;
        let (_, stranger_session, _) = harness.new_user().await;

        // A friend may view the target's profile (status included) without
        // a mutual-connection lookup, which the reference driver lacks.
        harness
            .db
            .set_relationship(&friend.id, &target.id, &RelationshipStatus::Friend)
            .await
            .expect("friend relationship");

        harness
            .db
            .update_user(
                &target.id,
                &PartialUser {
                    status: Some(UserStatus {
                        text: Some("hidden status".to_string()),
                        ..Default::default()
                    }),
                    ..Default::default()
                },
                vec![],
            )
            .await
            .expect("status set");

        let username = target.username.to_uppercase();

        // Callers who could otherwise see the status (a friend, the target
        // itself) get none through lookup; the username is in another case.
        for session in [&friend_session, &target_session] {
            let res = lookup(
                &harness,
                session_auth(session),
                &username,
                &target.discriminator,
            )
            .await;
            assert_lookup_strips_presence(res, &target).await;
        }

        // A stranger's view needs the mutual-connection lookup, which is
        // `todo!()` in the reference driver: assert it on MongoDB only.
        if matches!(harness.db, Database::Reference(_)) {
            return;
        }

        let res = lookup(
            &harness,
            session_auth(&stranger_session),
            &username,
            &target.discriminator,
        )
        .await;
        assert_lookup_strips_presence(res, &target).await;
    }

    #[rocket::async_test]
    async fn lookup_rejects_bots() {
        let harness = TestHarness::new().await;
        let (_, _, owner) = harness.new_user().await;
        let (_, _, target) = harness.new_user().await;
        let (bot, _) = harness.new_bot(&owner).await;

        let res = lookup(
            &harness,
            Header::new("x-bot-token", bot.token.to_string()),
            &target.username,
            &target.discriminator,
        )
        .await;

        assert_eq!(res.status(), Status::BadRequest);
        assert!(matches!(
            res.into_json::<Error>().await.unwrap().error_type,
            ErrorType::IsBot,
        ));
    }

    #[rocket::async_test]
    async fn lookup_unknown_user_is_404() {
        let harness = TestHarness::new().await;
        let (_, session, _) = harness.new_user().await;

        let res = lookup(
            &harness,
            session_auth(&session),
            &TestHarness::rand_string(),
            "0000",
        )
        .await;

        assert_eq!(res.status(), Status::NotFound);
        assert!(matches!(
            res.into_json::<Error>().await.unwrap().error_type,
            ErrorType::NotFound,
        ));
    }

    async fn assert_not_found(res: LocalResponse<'_>) {
        assert_eq!(res.status(), Status::NotFound);
        assert!(matches!(
            res.into_json::<Error>().await.unwrap().error_type,
            ErrorType::NotFound,
        ));
    }

    #[rocket::async_test]
    async fn lookup_hides_user_who_blocked_caller() {
        let harness = TestHarness::new().await;
        let (_, caller_session, caller) = harness.new_user().await;
        let (_, _, target) = harness.new_user().await;

        // The target blocks the caller: both sides of the relationship.
        harness
            .db
            .set_relationship(&target.id, &caller.id, &RelationshipStatus::Blocked)
            .await
            .expect("target blocks caller");
        harness
            .db
            .set_relationship(&caller.id, &target.id, &RelationshipStatus::BlockedOther)
            .await
            .expect("caller blocked by target");

        let res = lookup(
            &harness,
            session_auth(&caller_session),
            &target.username,
            &target.discriminator,
        )
        .await;
        assert_not_found(res).await;
    }

    #[rocket::async_test]
    async fn lookup_hides_user_caller_blocked() {
        let harness = TestHarness::new().await;
        let (_, caller_session, caller) = harness.new_user().await;
        let (_, _, target) = harness.new_user().await;

        // The caller blocks the target: both sides of the relationship.
        harness
            .db
            .set_relationship(&caller.id, &target.id, &RelationshipStatus::Blocked)
            .await
            .expect("caller blocks target");
        harness
            .db
            .set_relationship(&target.id, &caller.id, &RelationshipStatus::BlockedOther)
            .await
            .expect("target blocked by caller");

        let res = lookup(
            &harness,
            session_auth(&caller_session),
            &target.username,
            &target.discriminator,
        )
        .await;
        assert_not_found(res).await;
    }

    #[rocket::async_test]
    async fn lookup_uses_user_lookup_bucket() {
        let harness = TestHarness::new().await;
        // Look the caller itself up: a stranger's view would need the
        // mutual-connection lookup, which is `todo!()` in the reference driver.
        let (_, session, target) = harness.new_user().await;

        let lookup_res = lookup(
            &harness,
            session_auth(&session),
            &target.username,
            &target.discriminator,
        )
        .await;
        assert_eq!(lookup_res.status(), Status::Ok);
        assert_eq!(lookup_res.headers().get_one("X-RateLimit-Limit"), Some("10"));

        // GET /users/@me stays in the "users" bucket
        let fetch_self_res = harness
            .client
            .get("/users/@me")
            .header(session_auth(&session))
            .dispatch()
            .await;
        assert_eq!(fetch_self_res.status(), Status::Ok);
        assert_eq!(
            fetch_self_res.headers().get_one("X-RateLimit-Limit"),
            Some("20")
        );
    }

    #[test]
    fn user_lookup_limit_is_10() {
        assert_eq!(
            RatelimitResolver::<rocket::Request<'static>>::resolve_bucket_limit(
                &DeltaRatelimits,
                "user_lookup"
            ),
            10
        );
    }
}
