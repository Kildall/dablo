//! Sign-up rules for dablo's registration invites
use crate::{rocket, util::test::TestHarness};
use iso8601_timestamp::{Duration, Timestamp};
use revolt_config::overwrite_config;
use revolt_database::{util::email::normalise_email, AccountInvite, RegistrationInvite};
use revolt_result::{Error, ErrorType};
use rocket::http::{ContentType, Status};
use rocket::local::asynchronous::LocalResponse;

async fn signup_with_password<'a>(
    harness: &'a TestHarness,
    email: &str,
    password: &str,
    invite: Option<&str>,
) -> LocalResponse<'a> {
    harness
        .client
        .post("/auth/account/create")
        .header(ContentType::JSON)
        .body(
            json!({
                "email": email,
                "password": password,
                "invite": invite
            })
            .to_string(),
        )
        .dispatch()
        .await
}

async fn signup<'a>(
    harness: &'a TestHarness,
    email: &str,
    invite: Option<&str>,
) -> LocalResponse<'a> {
    signup_with_password(harness, email, "valid password", invite).await
}

async fn invite(
    harness: &TestHarness,
    code: &str,
    max_uses: Option<u32>,
    expires_at: Option<Timestamp>,
) -> RegistrationInvite {
    RegistrationInvite::create(&harness.db, "test", Some(code.to_string()), max_uses, expires_at)
        .await
        .expect("`RegistrationInvite`")
}

async fn fetch_invite(harness: &TestHarness, code: &str) -> RegistrationInvite {
    harness
        .db
        .fetch_registration_invite(code)
        .await
        .expect("`RegistrationInvite`")
}

async fn assert_error(res: LocalResponse<'_>, expected: ErrorType) {
    assert_eq!(res.status(), Status::BadRequest);
    let error_type = res.into_json::<Error>().await.unwrap().error_type;
    assert_eq!(
        std::mem::discriminant(&error_type),
        std::mem::discriminant(&expected),
        "expected {expected:?}, got {error_type:?}"
    );
}

#[rocket::async_test]
async fn success_registration_invite_claimed() {
    overwrite_config(|config| config.api.registration.invite_only = true).await;
    let harness = TestHarness::new().await;
    invite(&harness, "good", None, None).await;

    let email = "success_registration_invite_claimed@validemail.com";
    let res = signup(&harness, email, Some("good")).await;
    assert_eq!(res.status(), Status::NoContent);
    drop(res);

    let account = harness
        .db
        .fetch_account_by_normalised_email(&normalise_email(email.to_string()))
        .await
        .unwrap()
        .expect("`Account`");

    let inv = fetch_invite(&harness, "good").await;
    assert_eq!(inv.times_used, 1);
    assert_eq!(inv.claims.len(), 1);
    assert_eq!(inv.claims[0].user_id, account.id);
}

#[rocket::async_test]
async fn fail_missing_invite() {
    overwrite_config(|config| config.api.registration.invite_only = true).await;
    let harness = TestHarness::new().await;

    let res = signup(&harness, "fail_missing_invite@validemail.com", None).await;
    assert_error(res, ErrorType::MissingInvite).await;
}

#[rocket::async_test]
async fn fail_empty_invite_is_missing() {
    overwrite_config(|config| config.api.registration.invite_only = true).await;
    let harness = TestHarness::new().await;

    let res = signup(&harness, "fail_empty_invite_is_missing@validemail.com", Some("  ")).await;
    assert_error(res, ErrorType::MissingInvite).await;
}

#[rocket::async_test]
async fn invite_code_is_trimmed() {
    overwrite_config(|config| config.api.registration.invite_only = true).await;
    let harness = TestHarness::new().await;
    invite(&harness, "good", None, None).await;

    let res = signup(&harness, "invite_code_is_trimmed@validemail.com", Some(" good\n")).await;
    assert_eq!(res.status(), Status::NoContent);
    drop(res);

    assert_eq!(fetch_invite(&harness, "good").await.times_used, 1);
}

#[rocket::async_test]
async fn fail_expired_invite() {
    overwrite_config(|config| config.api.registration.invite_only = true).await;
    let harness = TestHarness::new().await;
    invite(
        &harness,
        "old",
        None,
        Some(Timestamp::now_utc() - Duration::hours(1)),
    )
    .await;

    let res = signup(&harness, "fail_expired_invite@validemail.com", Some("old")).await;
    assert_error(res, ErrorType::InvalidInvite).await;

    assert_eq!(fetch_invite(&harness, "old").await.times_used, 0);
}

#[rocket::async_test]
async fn fail_revoked_invite() {
    overwrite_config(|config| config.api.registration.invite_only = true).await;
    let harness = TestHarness::new().await;
    invite(&harness, "rev", None, None).await;
    harness.db.revoke_registration_invite("rev").await.unwrap();

    let res = signup(&harness, "fail_revoked_invite@validemail.com", Some("rev")).await;
    assert_error(res, ErrorType::InvalidInvite).await;
}

#[rocket::async_test]
async fn fail_exhausted_invite() {
    overwrite_config(|config| config.api.registration.invite_only = true).await;
    let harness = TestHarness::new().await;
    invite(&harness, "one", Some(1), None).await;

    // Use up the only use directly, so this test checks the handler alone
    RegistrationInvite::reserve(&harness.db, "one")
        .await
        .unwrap()
        .claim(&harness.db, "U1")
        .await
        .unwrap();

    let res = signup(&harness, "fail_exhausted_invite@validemail.com", Some("one")).await;
    assert_error(res, ErrorType::InvalidInvite).await;

    let inv = fetch_invite(&harness, "one").await;
    assert_eq!(inv.times_used, 1);
    assert_eq!(inv.claims.len(), 1);
}

#[rocket::async_test]
async fn concurrent_signups_one_use_invite() {
    overwrite_config(|config| config.api.registration.invite_only = true).await;
    let harness = TestHarness::new().await;
    invite(&harness, "one", Some(1), None).await;

    let (a, b) = futures::join!(
        signup(&harness, "concurrent_a@validemail.com", Some("one")),
        signup(&harness, "concurrent_b@validemail.com", Some("one"))
    );

    let mut statuses = vec![a.status().code, b.status().code];
    statuses.sort();
    assert_eq!(
        statuses,
        vec![Status::NoContent.code, Status::BadRequest.code]
    );

    let rejected = if a.status() == Status::BadRequest { a } else { b };
    assert_error(rejected, ErrorType::InvalidInvite).await;

    let inv = fetch_invite(&harness, "one").await;
    assert_eq!(inv.times_used, 1);
    assert_eq!(inv.claims.len(), 1);
}

#[rocket::async_test]
async fn existing_email_does_not_consume_invite() {
    overwrite_config(|config| config.api.registration.invite_only = true).await;
    let harness = TestHarness::new().await;
    invite(&harness, "good", None, None).await;
    let (account, _, _) = harness.new_user().await;

    let res = signup(&harness, &account.email, Some("good")).await;
    assert_eq!(res.status(), Status::NoContent);
    drop(res);

    let inv = fetch_invite(&harness, "good").await;
    assert_eq!(inv.times_used, 0);
    assert!(inv.claims.is_empty());
}

#[rocket::async_test]
async fn failed_account_creation_releases_invite() {
    // Point SMTP at a closed port so sending the verification email, and so
    // `Account::new`, fails after the invite was reserved.
    overwrite_config(|config| {
        config.api.registration.invite_only = true;
        config.api.smtp.port = Some(1);
    })
    .await;
    let harness = TestHarness::new().await;
    invite(&harness, "good", Some(1), None).await;

    let email = "failed_account_creation_releases_invite@validemail.com";
    let res = signup(&harness, email, Some("good")).await;
    assert_eq!(res.status(), Status::InternalServerError);
    assert!(matches!(
        res.into_json::<Error>().await.unwrap().error_type,
        ErrorType::EmailFailed,
    ));

    assert!(harness
        .db
        .fetch_account_by_normalised_email(&normalise_email(email.to_string()))
        .await
        .unwrap()
        .is_none());

    let inv = fetch_invite(&harness, "good").await;
    assert_eq!(inv.times_used, 0);
    assert!(inv.claims.is_empty());
}

#[rocket::async_test]
async fn invalid_password_does_not_consume_invite() {
    overwrite_config(|config| config.api.registration.invite_only = true).await;
    let harness = TestHarness::new().await;
    invite(&harness, "good", None, None).await;

    let res = signup_with_password(
        &harness,
        "invalid_password_does_not_consume_invite@validemail.com",
        "password",
        Some("good"),
    )
    .await;
    assert_error(res, ErrorType::CompromisedPassword).await;

    assert_eq!(fetch_invite(&harness, "good").await.times_used, 0);
}

#[rocket::async_test]
async fn account_invites_are_not_consulted() {
    overwrite_config(|config| config.api.registration.invite_only = true).await;
    let harness = TestHarness::new().await;

    AccountInvite {
        id: "legacy".to_string(),
        used: false,
        claimed_by: None,
    }
    .save(&harness.db)
    .await
    .unwrap();

    let res = signup(&harness, "account_invites_are_not_consulted@validemail.com", Some("legacy")).await;
    assert_error(res, ErrorType::InvalidInvite).await;
}

#[rocket::async_test]
async fn invite_ignored_when_not_invite_only() {
    let harness = TestHarness::new().await;
    invite(&harness, "rev", None, None).await;
    harness.db.revoke_registration_invite("rev").await.unwrap();

    let res = signup(&harness, "invite_ignored_when_not_invite_only@validemail.com", Some("rev")).await;
    assert_eq!(res.status(), Status::NoContent);
    drop(res);

    assert_eq!(fetch_invite(&harness, "rev").await.times_used, 0);
}
