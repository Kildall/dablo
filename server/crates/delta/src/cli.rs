//! dablo: admin command line for `revolt-delta`
//!
//! `revolt-delta` with no arguments (or `serve`) launches the API as before;
//! `revolt-delta admin …` runs one admin command against the database and exits.
use std::io::Write;

use futures::TryStreamExt;
use iso8601_timestamp::Timestamp;
use revolt_database::mongodb::bson::doc;
use revolt_database::{Database, DatabaseInfo, PartialUser, RegistrationInvite, User};
use revolt_result::{create_database_error, Result};

/// Command line usage
pub const USAGE: &str = "\
Usage:
  revolt-delta [serve]
  revolt-delta admin user promote <user_id>
  revolt-delta admin user demote <user_id>
  revolt-delta admin user list-admins
  revolt-delta admin invite create [--code CODE] [--max-uses N] [--expires ISO8601]
  revolt-delta admin invite list
  revolt-delta admin invite revoke <code>";

/// Admin command given on the command line
#[derive(Debug, PartialEq)]
pub enum AdminCommand {
    PromoteUser {
        user_id: String,
    },
    DemoteUser {
        user_id: String,
    },
    ListAdmins,
    CreateInvite {
        code: Option<String>,
        max_uses: Option<u32>,
        expires_at: Option<Timestamp>,
    },
    ListInvites,
    RevokeInvite {
        code: String,
    },
}

fn usage_error(message: &str) -> String {
    format!("error: {message}\n\n{USAGE}")
}

/// Parse the arguments that follow the program name
///
/// `Ok(None)` means: launch the API server.
pub fn parse_args<I: IntoIterator<Item = String>>(
    args: I,
) -> std::result::Result<Option<AdminCommand>, String> {
    let args: Vec<String> = args.into_iter().collect();
    let args: Vec<&str> = args.iter().map(String::as_str).collect();

    let command = match args.as_slice() {
        [] | ["serve"] => return Ok(None),
        ["admin", "user", "promote", user_id] => AdminCommand::PromoteUser {
            user_id: String::from(*user_id),
        },
        ["admin", "user", "demote", user_id] => AdminCommand::DemoteUser {
            user_id: String::from(*user_id),
        },
        ["admin", "user", "list-admins"] => AdminCommand::ListAdmins,
        ["admin", "invite", "create", options @ ..] => parse_create_invite(options)?,
        ["admin", "invite", "list"] => AdminCommand::ListInvites,
        ["admin", "invite", "revoke", code] => AdminCommand::RevokeInvite {
            code: String::from(*code),
        },
        _ => return Err(usage_error("unrecognised command")),
    };

    Ok(Some(command))
}

fn next_value<'a>(
    options: &mut std::slice::Iter<'_, &'a str>,
    option: &str,
) -> std::result::Result<&'a str, String> {
    options
        .next()
        .copied()
        .ok_or_else(|| usage_error(&format!("{option} requires a value")))
}

fn parse_create_invite(options: &[&str]) -> std::result::Result<AdminCommand, String> {
    let mut code: Option<String> = None;
    let mut max_uses: Option<u32> = None;
    let mut expires_at: Option<Timestamp> = None;

    let mut options = options.iter();
    while let Some(&option) = options.next() {
        match option {
            "--code" | "-c" if code.is_none() => {
                code = Some(next_value(&mut options, option)?.to_string());
            }
            "--max-uses" | "-m" if max_uses.is_none() => {
                let value = next_value(&mut options, option)?;
                max_uses = Some(
                    value
                        .parse::<u32>()
                        .map_err(|_| usage_error(&format!("invalid {option} value: {value}")))?,
                );
            }
            "--expires" | "-e" if expires_at.is_none() => {
                let value = next_value(&mut options, option)?;
                expires_at = Some(Timestamp::parse(value).ok_or_else(|| {
                    usage_error(&format!(
                        "invalid {option} value: {value} (expected ISO 8601, e.g. 2026-12-31T23:59:59Z)"
                    ))
                })?);
            }
            _ => return Err(usage_error(&format!("unexpected argument: {option}"))),
        }
    }

    Ok(AdminCommand::CreateInvite {
        code,
        max_uses,
        expires_at,
    })
}

/// Run an admin command, returning the text to print
pub async fn run(db: &Database, command: AdminCommand) -> Result<String> {
    match command {
        AdminCommand::PromoteUser { user_id } => set_privileged(db, &user_id, true).await,
        AdminCommand::DemoteUser { user_id } => set_privileged(db, &user_id, false).await,
        AdminCommand::ListAdmins => list_admins(db).await,
        AdminCommand::CreateInvite {
            code,
            max_uses,
            expires_at,
        } => {
            let invite = RegistrationInvite::create(db, "CLI", code, max_uses, expires_at).await?;
            Ok(format!("Created invite code: {}", invite.code))
        }
        AdminCommand::ListInvites => list_invites(db).await,
        AdminCommand::RevokeInvite { code } => {
            db.revoke_registration_invite(&code).await?;
            Ok(format!("Revoked invite code: {code}"))
        }
    }
}

async fn set_privileged(db: &Database, user_id: &str, privileged: bool) -> Result<String> {
    let user = db.fetch_user(user_id).await?;

    if user.privileged == privileged {
        return Ok(if privileged {
            format!("User {user_id} is already an admin")
        } else {
            format!("User {user_id} is not an admin")
        });
    }

    db.update_user(
        user_id,
        &PartialUser {
            privileged: Some(privileged),
            ..Default::default()
        },
        vec![],
    )
    .await?;

    Ok(if privileged {
        format!("Promoted user {user_id} to admin")
    } else {
        format!("Demoted user {user_id} from admin")
    })
}

async fn list_admins(db: &Database) -> Result<String> {
    // No upstream trait method lists users by flag, so query each driver directly
    let mut admins: Vec<User> = match db {
        Database::MongoDb(mongo) => mongo
            .col::<User>("users")
            .find(doc! { "privileged": true })
            .await
            .map_err(|_| create_database_error!("find", "users"))?
            .try_collect::<Vec<User>>()
            .await
            .map_err(|_| create_database_error!("find", "users"))?,
        Database::Reference(reference) => reference
            .users
            .lock()
            .await
            .values()
            .filter(|user| user.privileged)
            .cloned()
            .collect(),
    };

    if admins.is_empty() {
        return Ok("No admin users found".to_string());
    }

    admins.sort_by(|a, b| a.id.cmp(&b.id));

    let mut lines = vec![
        format!("{:<26} {:<20} {}", "ID", "Username", "Display Name"),
        "-".repeat(70),
    ];

    for user in admins {
        lines.push(format!(
            "{:<26} {:<20} {}",
            user.id,
            user.username,
            user.display_name.unwrap_or_else(|| "-".to_string())
        ));
    }

    Ok(lines.join("\n"))
}

async fn list_invites(db: &Database) -> Result<String> {
    let mut invites = db.fetch_all_registration_invites().await?;

    if invites.is_empty() {
        return Ok("No invite codes found".to_string());
    }

    invites.sort_by(|a, b| b.created_at.cmp(&a.created_at));
    let now = Timestamp::now_utc();

    let mut lines = vec![
        format!(
            "{:<16} {:<15} {:<12} {:<15} {}",
            "Code", "Status", "Uses", "Created By", "Expires"
        ),
        "-".repeat(80),
    ];

    for invite in invites {
        // `to_string` first: width padding is ignored by these Display impls
        let status = invite.status(now).to_string();

        let uses = match invite.max_uses {
            Some(max_uses) => format!("{}/{}", invite.times_used, max_uses),
            None => format!("{}/∞", invite.times_used),
        };

        let expires = match invite.expires_at {
            Some(expires_at) => expires_at.to_string(),
            None => "Never".to_string(),
        };

        lines.push(format!(
            "{:<16} {:<15} {:<12} {:<15} {}",
            invite.code, status, uses, invite.created_by, expires
        ));
    }

    Ok(lines.join("\n"))
}

/// Run the admin command given on the command line, if any
///
/// Returns the exit code, or `None` to launch the API server.
pub async fn dispatch_from_env() -> Option<i32> {
    let command = match parse_args(std::env::args().skip(1)) {
        Ok(None) => return None,
        Ok(Some(command)) => command,
        Err(error) => {
            eprintln!("{error}");
            return Some(2);
        }
    };

    let db = match DatabaseInfo::Auto.connect().await {
        Ok(db) => db,
        Err(error) => {
            eprintln!("Error: failed to connect to the database: {error}");
            return Some(1);
        }
    };

    let code = match run(&db, command).await {
        Ok(output) => {
            println!("{output}");
            0
        }
        Err(error) => {
            eprintln!("Error: {error}");
            1
        }
    };

    let _ = std::io::stdout().flush();
    Some(code)
}

#[cfg(test)]
mod tests {
    use iso8601_timestamp::Timestamp;
    use revolt_result::ErrorType;

    use super::{parse_args, run, AdminCommand};
    use crate::{rocket, util::test::TestHarness};

    fn args(s: &str) -> Vec<String> {
        s.split_whitespace().map(String::from).collect()
    }

    #[test]
    fn parse_no_args_or_serve_launches_server() {
        assert_eq!(parse_args(args("")), Ok(None));
        assert_eq!(parse_args(args("serve")), Ok(None));
    }

    #[test]
    fn parse_all_six() {
        assert_eq!(
            parse_args(args("admin user promote U1")),
            Ok(Some(AdminCommand::PromoteUser {
                user_id: "U1".into()
            }))
        );
        assert_eq!(
            parse_args(args("admin user demote U1")),
            Ok(Some(AdminCommand::DemoteUser {
                user_id: "U1".into()
            }))
        );
        assert_eq!(
            parse_args(args("admin user list-admins")),
            Ok(Some(AdminCommand::ListAdmins))
        );
        assert_eq!(
            parse_args(args("admin invite list")),
            Ok(Some(AdminCommand::ListInvites))
        );
        assert_eq!(
            parse_args(args("admin invite revoke abc")),
            Ok(Some(AdminCommand::RevokeInvite { code: "abc".into() }))
        );
        assert_eq!(
            parse_args(args(
                "admin invite create --code abc --max-uses 3 --expires 2027-01-01T00:00:00Z"
            )),
            Ok(Some(AdminCommand::CreateInvite {
                code: Some("abc".into()),
                max_uses: Some(3),
                expires_at: Timestamp::parse("2027-01-01T00:00:00Z"),
            }))
        );
        assert!(Timestamp::parse("2027-01-01T00:00:00Z").is_some());
        assert_eq!(
            parse_args(args("admin invite create -c abc -m 3")),
            Ok(Some(AdminCommand::CreateInvite {
                code: Some("abc".into()),
                max_uses: Some(3),
                expires_at: None,
            }))
        );
        assert_eq!(
            parse_args(args("admin invite create")),
            Ok(Some(AdminCommand::CreateInvite {
                code: None,
                max_uses: None,
                expires_at: None,
            }))
        );
    }

    #[test]
    fn parse_rejects_bad_input() {
        for bad in [
            "admin",
            "admin user promote",
            "admin invite create --max-uses x",
            "admin invite create --expires tomorrow",
            "admin invite create --code",
            "admin invite nuke",
            "--help-me",
        ] {
            let error = parse_args(args(bad)).expect_err(bad);
            assert!(error.contains(super::USAGE), "{bad}");
        }
    }

    #[rocket::async_test]
    async fn promote_demote_list_admins() {
        let harness = TestHarness::new().await;
        let db = &harness.db;
        let (_, _, user) = harness.new_user().await;
        let (_, _, other) = harness.new_user().await;

        let promote = || AdminCommand::PromoteUser {
            user_id: user.id.clone(),
        };
        let demote = || AdminCommand::DemoteUser {
            user_id: user.id.clone(),
        };

        assert_eq!(
            run(db, promote()).await.unwrap(),
            format!("Promoted user {} to admin", user.id)
        );
        assert!(db.fetch_user(&user.id).await.unwrap().privileged);
        assert_eq!(
            run(db, promote()).await.unwrap(),
            format!("User {} is already an admin", user.id)
        );

        let admins = run(db, AdminCommand::ListAdmins).await.unwrap();
        assert!(admins.starts_with("ID"), "{admins}");
        assert!(admins.contains(&user.id), "{admins}");
        assert!(admins.contains(&user.username), "{admins}");
        assert!(!admins.contains(&other.id), "{admins}");

        assert_eq!(
            run(db, demote()).await.unwrap(),
            format!("Demoted user {} from admin", user.id)
        );
        assert!(!db.fetch_user(&user.id).await.unwrap().privileged);
        assert_eq!(
            run(db, demote()).await.unwrap(),
            format!("User {} is not an admin", user.id)
        );

        let admins = run(db, AdminCommand::ListAdmins).await.unwrap();
        assert!(!admins.contains(&user.id), "{admins}");
    }

    #[rocket::async_test]
    async fn invite_create_list_revoke() {
        let harness = TestHarness::new().await;
        let db = &harness.db;

        assert_eq!(
            run(db, AdminCommand::ListInvites).await.unwrap(),
            "No invite codes found"
        );

        assert_eq!(
            run(
                db,
                AdminCommand::CreateInvite {
                    code: Some("cli-1".into()),
                    max_uses: Some(1),
                    expires_at: None,
                }
            )
            .await
            .unwrap(),
            "Created invite code: cli-1"
        );
        assert_eq!(
            db.fetch_registration_invite("cli-1")
                .await
                .unwrap()
                .created_by,
            "CLI"
        );

        let generated = run(
            db,
            AdminCommand::CreateInvite {
                code: None,
                max_uses: None,
                expires_at: None,
            },
        )
        .await
        .unwrap();
        let generated = generated
            .strip_prefix("Created invite code: ")
            .expect("generated code")
            .to_string();

        let list = run(db, AdminCommand::ListInvites).await.unwrap();
        let line = list
            .lines()
            .find(|line| line.starts_with("cli-1 "))
            .expect("cli-1 listed");
        assert!(line.contains("Active"), "{line}");
        assert!(line.contains("0/1"), "{line}");
        assert!(line.contains("CLI"), "{line}");
        assert!(line.contains("Never"), "{line}");
        let line = list
            .lines()
            .find(|line| line.starts_with(&generated))
            .expect("generated code listed");
        assert!(line.contains("0/∞"), "{line}");

        assert_eq!(
            run(
                db,
                AdminCommand::RevokeInvite {
                    code: "cli-1".into()
                }
            )
            .await
            .unwrap(),
            "Revoked invite code: cli-1"
        );

        let list = run(db, AdminCommand::ListInvites).await.unwrap();
        let line = list
            .lines()
            .find(|line| line.starts_with("cli-1 "))
            .expect("cli-1 listed");
        assert!(line.contains("Revoked"), "{line}");

        let error = run(
            db,
            AdminCommand::RevokeInvite {
                code: "missing".into(),
            },
        )
        .await
        .unwrap_err();
        assert!(matches!(error.error_type, ErrorType::NotFound));
    }
}
