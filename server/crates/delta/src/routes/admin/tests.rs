//! Privileged `/admin/invites` routes for dablo's registration invites
use crate::{rocket, util::test::TestHarness};
use iso8601_timestamp::{Duration, Timestamp};
use revolt_database::{PartialUser, RegistrationInvite, Session, User};
use revolt_result::{Error, ErrorType};
use rocket::http::{ContentType, Header, Status};
use rocket::local::asynchronous::LocalResponse;

use super::types::RegistrationInviteResponse;

/// Create a user and make it privileged
async fn admin(harness: &TestHarness) -> (Session, User) {
    let (_, session, user) = harness.new_user().await;
    harness
        .db
        .update_user(
            &user.id,
            &PartialUser {
                privileged: Some(true),
                ..Default::default()
            },
            vec![],
        )
        .await
        .expect("privileged `User`");

    (session, user)
}

fn auth(session: &Session) -> Header<'static> {
    Header::new("x-session-token", session.token.to_string())
}

async fn create<'a>(
    harness: &'a TestHarness,
    session: &Session,
    body: serde_json::Value,
) -> LocalResponse<'a> {
    harness
        .client
        .post("/admin/invites")
        .header(ContentType::JSON)
        .header(auth(session))
        .body(body.to_string())
        .dispatch()
        .await
}

async fn list<'a>(harness: &'a TestHarness, session: &Session) -> LocalResponse<'a> {
    harness
        .client
        .get("/admin/invites")
        .header(auth(session))
        .dispatch()
        .await
}

async fn revoke<'a>(harness: &'a TestHarness, session: &Session, code: &str) -> LocalResponse<'a> {
    harness
        .client
        .delete(format!("/admin/invites/{code}"))
        .header(auth(session))
        .dispatch()
        .await
}

async fn assert_error(res: LocalResponse<'_>, status: Status, expected: ErrorType) {
    assert_eq!(res.status(), status);
    let error_type = res.into_json::<Error>().await.unwrap().error_type;
    assert_eq!(
        std::mem::discriminant(&error_type),
        std::mem::discriminant(&expected),
        "expected {expected:?}, got {error_type:?}"
    );
}

#[rocket::async_test]
async fn non_privileged_user_is_forbidden() {
    let harness = TestHarness::new().await;
    let (_, session, _) = harness.new_user().await;

    let res = create(&harness, &session, json!({})).await;
    assert_error(res, Status::Forbidden, ErrorType::NotPrivileged).await;

    let res = list(&harness, &session).await;
    assert_error(res, Status::Forbidden, ErrorType::NotPrivileged).await;

    let res = revoke(&harness, &session, "x").await;
    assert_error(res, Status::Forbidden, ErrorType::NotPrivileged).await;

    assert!(harness
        .db
        .fetch_all_registration_invites()
        .await
        .unwrap()
        .is_empty());
}

#[rocket::async_test]
async fn unauthenticated_is_rejected() {
    let harness = TestHarness::new().await;

    let res = harness.client.get("/admin/invites").dispatch().await;
    assert_eq!(res.status(), Status::Unauthorized);
}

#[rocket::async_test]
async fn create_list_revoke() {
    let harness = TestHarness::new().await;
    let (session, user) = admin(&harness).await;

    // An older invite, to check that the list is newest first
    harness
        .db
        .insert_registration_invite(&RegistrationInvite {
            code: "older".to_string(),
            created_by: "test".to_string(),
            created_at: Timestamp::now_utc() - Duration::hours(1),
            expires_at: None,
            max_uses: None,
            times_used: 0,
            claims: vec![],
            revoked: false,
        })
        .await
        .unwrap();

    let res = create(&harness, &session, json!({ "max_uses": 2 })).await;
    assert_eq!(res.status(), Status::Ok);
    let created: RegistrationInviteResponse = res.into_json().await.expect("invite");
    assert_eq!(created.code.len(), 8);
    assert_eq!(created.times_used, 0);
    assert_eq!(created.max_uses, Some(2));
    assert!(!created.revoked);
    assert!(created.claims.is_empty());
    assert_eq!(created.created_by, user.id);

    let res = list(&harness, &session).await;
    assert_eq!(res.status(), Status::Ok);
    let listed: Vec<RegistrationInviteResponse> = res.into_json().await.expect("invites");
    let codes: Vec<&str> = listed.iter().map(|i| i.code.as_str()).collect();
    assert_eq!(codes, vec![created.code.as_str(), "older"]);

    let res = revoke(&harness, &session, &created.code).await;
    assert_eq!(res.status(), Status::NoContent);
    drop(res);

    let res = list(&harness, &session).await;
    assert_eq!(res.status(), Status::Ok);
    let listed: Vec<RegistrationInviteResponse> = res.into_json().await.expect("invites");
    let revoked = listed
        .iter()
        .find(|i| i.code == created.code)
        .expect("revoked invite is still listed");
    assert!(revoked.revoked);
    assert_eq!(listed.len(), 2);

    let err = RegistrationInvite::reserve(&harness.db, &created.code)
        .await
        .unwrap_err();
    assert!(matches!(err.error_type, ErrorType::InvalidInvite));
}

#[rocket::async_test]
async fn create_custom_code_rules() {
    let harness = TestHarness::new().await;
    let (session, _) = admin(&harness).await;

    let res = create(&harness, &session, json!({ "code": "team-2027" })).await;
    assert_eq!(res.status(), Status::Ok);
    let created: RegistrationInviteResponse = res.into_json().await.expect("invite");
    assert_eq!(created.code, "team-2027");

    let res = create(&harness, &session, json!({ "code": "team-2027" })).await;
    assert_error(res, Status::Conflict, ErrorType::DuplicateNonce).await;

    let res = create(&harness, &session, json!({ "code": "no spaces" })).await;
    assert_error(res, Status::BadRequest, ErrorType::InvalidProperty).await;

    let res = create(&harness, &session, json!({ "max_uses": 0 })).await;
    assert_error(res, Status::BadRequest, ErrorType::InvalidProperty).await;
}

#[rocket::async_test]
async fn revoke_unknown_code_is_404() {
    let harness = TestHarness::new().await;
    let (session, _) = admin(&harness).await;

    let res = revoke(&harness, &session, "missing").await;
    assert_error(res, Status::NotFound, ErrorType::NotFound).await;
}
