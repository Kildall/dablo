use authifier::models::{Account, Invite};
use authifier::{config::ShieldValidationInput, Authifier};
use iso8601_timestamp::Timestamp;
use revolt_config::config;
use revolt_database::Database;
use revolt_result::{create_error, Result};
use rocket::serde::json::Json;
use rocket::State;
use rocket_empty::EmptyResponse;
use schemars::JsonSchema;
use serde::{Deserialize, Serialize};

/// # Account Data
///
/// Data required to create a new account with registration invite validation.
#[derive(Serialize, Deserialize, JsonSchema)]
pub struct DataCreateAccount {
    /// Valid email address
    pub email: String,
    /// Password
    pub password: String,
    /// Registration invite code
    pub invite: Option<String>,
    /// Captcha verification code
    pub captcha: Option<String>,
}

/// # Create Account
///
/// Create a new account. When invite-only mode is enabled, validates the
/// registration invite code before delegating to authifier for account creation.
#[openapi(tag = "Account")]
#[post("/account/create", data = "<data>")]
pub async fn create_account(
    authifier: &State<Authifier>,
    db: &State<Database>,
    data: Json<DataCreateAccount>,
    mut shield: ShieldValidationInput,
) -> Result<EmptyResponse> {
    let data = data.into_inner();

    // Check Captcha token
    authifier
        .config
        .captcha
        .check(data.captcha)
        .await
        .map_err(|_| create_error!(FailedValidation { error: "CaptchaFailed".to_string() }))?;

    // Validate the request via shield
    shield.email = Some(data.email.to_string());
    authifier
        .config
        .shield
        .validate(shield)
        .await
        .map_err(|_| create_error!(FailedValidation { error: "BlockedByShield".to_string() }))?;

    // Make sure email is valid and not blocked
    authifier
        .config
        .email_block_list
        .validate_email(&data.email)
        .map_err(|e| match e {
            authifier::Error::Blacklisted => create_error!(FailedValidation { error: "Blacklisted".to_string() }),
            _ => create_error!(FailedValidation { error: "InvalidEmail".to_string() }),
        })?;

    // Ensure password is safe to use
    authifier
        .config
        .password_scanning
        .assert_safe(&data.password)
        .await
        .map_err(|e| match e {
            authifier::Error::ShortPassword => create_error!(FailedValidation { error: "ShortPassword".to_string() }),
            authifier::Error::CompromisedPassword => create_error!(FailedValidation { error: "CompromisedPassword".to_string() }),
            _ => create_error!(FailedValidation { error: "PasswordCheckFailed".to_string() }),
        })?;

    let settings = config().await;
    let (registration_invite_code, authifier_invite) = if settings.api.registration.invite_only {
        // Require an invite code
        let invite_code = data.invite.as_deref().ok_or(create_error!(InvalidInvite))?;

        // Fetch the registration invite from our database
        let reg_invite = db
            .fetch_registration_invite(invite_code)
            .await
            .map_err(|_| create_error!(InvalidInvite))?;

        // Validate: not revoked
        if reg_invite.revoked {
            return Err(create_error!(InvalidInvite));
        }

        // Validate: not expired
        if let Some(expires_at) = reg_invite.expires_at {
            if Timestamp::now_utc() > expires_at {
                return Err(create_error!(InvalidInvite));
            }
        }

        // Validate: not fully used
        if let Some(max_uses) = reg_invite.max_uses {
            if reg_invite.times_used >= max_uses {
                return Err(create_error!(InvalidInvite));
            }
        }

        // Create a disposable one-time authifier invite
        let disposable_code = nanoid::nanoid!(32);
        let authifier_invite = Invite {
            id: disposable_code.clone(),
            used: false,
            claimed_by: None,
        };

        // Save the disposable invite to authifier's database
        authifier
            .database
            .save_invite(&authifier_invite)
            .await
            .map_err(|_| create_error!(InternalError))?;

        (Some(invite_code.to_string()), Some(authifier_invite))
    } else {
        // Dead code: authifier.config.invite_only should not be checked here
        // since we already confirmed invite_only = false in the outer check
        (None, None)
    };

    // Check if account already exists before creating
    let account_existed = authifier
        .database
        .find_account_by_normalised_email(&data.email.to_lowercase())
        .await
        .is_ok_and(|opt| opt.is_some());

    // Create account via authifier
    let account = Account::new(authifier, data.email, data.password, true)
        .await
        .map_err(|e| match e {
            authifier::Error::EmailFailed => create_error!(FailedValidation { error: "EmailFailed".to_string() }),
            authifier::Error::Blacklisted => create_error!(FailedValidation { error: "Blacklisted".to_string() }),
            _ => create_error!(FailedValidation { error: "AccountCreationFailed".to_string() }),
        })?;

    // Use up the authifier invite
    if let Some(mut invite) = authifier_invite {
        invite.claimed_by = Some(account.id.clone());
        invite.used = true;

        authifier
            .database
            .save_invite(&invite)
            .await
            .map_err(|_| create_error!(InternalError))?;
    }

    // Record the claim on our registration invite only for new accounts
    if !account_existed {
        if let Some(ref reg_code) = registration_invite_code {
            if let Err(err) = db.claim_registration_invite(reg_code, &account.id).await {
                // Log the error but don't fail the registration
                log::error!(
                    "Failed to record registration invite claim for code={}, account={}: {:?}",
                    reg_code,
                    account.id,
                    err
                );
            }
        }
    }

    Ok(EmptyResponse)
}
