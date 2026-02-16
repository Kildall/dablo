use clap::Subcommand;
use iso8601_timestamp::Timestamp;
use once_cell::sync::Lazy;
use regex::Regex;
use revolt_database::{Database, RegistrationInvite};

#[cfg(feature = "mongodb")]
use mongodb::bson::doc;

static RE_INVITE_CODE: Lazy<Regex> = Lazy::new(|| Regex::new(r"^[a-zA-Z0-9_-]{3,64}$").unwrap());

static SAFE_ALPHABET: [char; 55] = [
    '2', '3', '4', '5', '6', '7', '8', '9', 'A', 'B', 'C', 'D', 'E', 'F', 'G', 'H', 'J', 'K', 'L',
    'M', 'N', 'P', 'Q', 'R', 'S', 'T', 'U', 'V', 'W', 'X', 'Y', 'Z', 'a', 'b', 'c', 'd', 'e', 'f',
    'g', 'h', 'j', 'k', 'm', 'n', 'p', 'q', 'r', 's', 't', 'u', 'v', 'w', 'x', 'y', 'z',
];

#[derive(Subcommand)]
pub enum AdminCommand {
    /// User management commands
    User {
        #[command(subcommand)]
        command: UserCommand,
    },
    /// Invite code management commands
    Invite {
        #[command(subcommand)]
        command: InviteCommand,
    },
}

#[derive(Subcommand)]
pub enum UserCommand {
    /// Promote a user to admin
    Promote {
        /// User ID to promote
        user_id: String,
    },
    /// Demote an admin to regular user
    Demote {
        /// User ID to demote
        user_id: String,
    },
    /// List all admin users
    ListAdmins,
}

#[derive(Subcommand)]
pub enum InviteCommand {
    /// Create a new invite code
    Create {
        /// Optional custom invite code (3-64 chars, alphanumeric, underscore, hyphen)
        #[arg(short, long)]
        code: Option<String>,
        /// Optional maximum uses (default: unlimited)
        #[arg(short, long)]
        max_uses: Option<u32>,
        /// Optional expiration timestamp (ISO 8601 format, e.g., "2026-12-31T23:59:59Z")
        #[arg(short, long)]
        expires: Option<String>,
    },
    /// List all invite codes
    List,
    /// Revoke an invite code
    Revoke {
        /// The invite code to revoke
        code: String,
    },
}

pub async fn handle_admin_command(db: Database, command: AdminCommand) {
    match command {
        AdminCommand::User { command } => handle_user_command(db, command).await,
        AdminCommand::Invite { command } => handle_invite_command(db, command).await,
    }
}

async fn handle_user_command(db: Database, command: UserCommand) {
    match command {
        UserCommand::Promote { user_id } => {
            match promote_user(&db, &user_id).await {
                Ok(()) => println!("Successfully promoted user {} to admin", user_id),
                Err(e) => eprintln!("Error promoting user: {}", e),
            }
        }
        UserCommand::Demote { user_id } => {
            match demote_user(&db, &user_id).await {
                Ok(()) => println!("Successfully demoted user {} from admin", user_id),
                Err(e) => eprintln!("Error demoting user: {}", e),
            }
        }
        UserCommand::ListAdmins => {
            match list_admin_users(&db).await {
                Ok(()) => {},
                Err(e) => eprintln!("Error listing admin users: {}", e),
            }
        }
    }
}

async fn promote_user(db: &Database, user_id: &str) -> revolt_result::Result<()> {
    use revolt_database::PartialUser;

    // Fetch the user to verify they exist
    let user = db.fetch_user(user_id).await?;

    if user.privileged {
        println!("User {} is already an admin", user_id);
        return Ok(());
    }

    // Update the user to set privileged = true
    db.update_user(
        user_id,
        &PartialUser {
            privileged: Some(true),
            ..Default::default()
        },
        vec![],
    )
    .await
}

async fn demote_user(db: &Database, user_id: &str) -> revolt_result::Result<()> {
    use revolt_database::PartialUser;

    // Fetch the user to verify they exist
    let user = db.fetch_user(user_id).await?;

    if !user.privileged {
        println!("User {} is not an admin", user_id);
        return Ok(());
    }

    // Update the user to set privileged = false
    db.update_user(
        user_id,
        &PartialUser {
            privileged: Some(false),
            ..Default::default()
        },
        vec![],
    )
    .await
}

async fn list_admin_users(db: &Database) -> revolt_result::Result<()> {
    #[cfg(feature = "mongodb")]
    {
        use futures::StreamExt;

        // We need to directly query MongoDB since there's no AbstractUsers method for this
        match db {
            revolt_database::Database::MongoDb(mongo) => {
                #[derive(serde::Deserialize)]
                struct AdminUser {
                    #[serde(rename = "_id")]
                    id: String,
                    username: String,
                    #[serde(default)]
                    display_name: Option<String>,
                }

                let users: Vec<AdminUser> = mongo
                    .col::<AdminUser>("users")
                    .find(doc! {
                        "privileged": true
                    })
                    .await
                    .map_err(|_| revolt_result::create_error!(DatabaseError {
                        operation: "find".to_string()
                    }))?
                    .filter_map(|result| async move { result.ok() })
                    .collect()
                    .await;

                if users.is_empty() {
                    println!("No admin users found");
                    return Ok(());
                }

                // Print header
                println!("{:<26} {:<20} {}", "ID", "Username", "Display Name");
                println!("{}", "-".repeat(70));

                // Print each admin user
                for user in users {
                    println!(
                        "{:<26} {:<20} {}",
                        user.id,
                        user.username,
                        user.display_name.unwrap_or_else(|| String::from("-"))
                    );
                }

                Ok(())
            }
            revolt_database::Database::Reference(_) => {
                // For reference DB, we'll need to manually filter
                // This is not ideal but works for testing
                Err(revolt_result::create_error!(InternalError))
            }
        }
    }

    #[cfg(not(feature = "mongodb"))]
    {
        let _ = db; // Suppress unused variable warning
        Err(revolt_result::create_error!(InternalError))
    }
}

async fn handle_invite_command(db: Database, command: InviteCommand) {
    match command {
        InviteCommand::Create { code, max_uses, expires } => {
            match create_invite(&db, code, max_uses, expires).await {
                Ok(invite_code) => {
                    println!("Successfully created invite code: {}", invite_code);
                }
                Err(e) => eprintln!("Error creating invite: {}", e),
            }
        }
        InviteCommand::List => {
            match list_invites(&db).await {
                Ok(()) => {},
                Err(e) => eprintln!("Error listing invites: {}", e),
            }
        }
        InviteCommand::Revoke { code } => {
            match revoke_invite(&db, &code).await {
                Ok(()) => println!("Successfully revoked invite code: {}", code),
                Err(e) => eprintln!("Error revoking invite: {}", e),
            }
        }
    }
}

async fn create_invite(
    db: &Database,
    code: Option<String>,
    max_uses: Option<u32>,
    expires: Option<String>,
) -> revolt_result::Result<String> {
    // Parse expiration timestamp if provided
    let expires_at = if let Some(expires_str) = expires {
        // Use serde_json to parse the ISO8601 string into a Timestamp
        let timestamp: Timestamp = serde_json::from_str(&format!("\"{}\"", expires_str))
            .map_err(|e| {
                eprintln!("Invalid timestamp format: {}. Expected ISO 8601 format (e.g., '2026-12-31T23:59:59Z')", e);
                revolt_result::create_error!(InvalidProperty)
            })?;
        Some(timestamp)
    } else {
        None
    };

    // Determine the invite code
    let invite_code = if let Some(custom_code) = code {
        // Validate custom code format
        if !RE_INVITE_CODE.is_match(&custom_code) {
            return Err(revolt_result::create_error!(InvalidProperty));
        }

        // Check for duplicate code
        if db.fetch_registration_invite(&custom_code).await.is_ok() {
            eprintln!("Error: Invite code '{}' already exists", custom_code);
            return Err(revolt_result::create_error!(DuplicateNonce));
        }

        custom_code
    } else {
        // Auto-generate code
        nanoid::nanoid!(8, &SAFE_ALPHABET)
    };

    // Build the registration invite
    let invite = RegistrationInvite {
        code: invite_code.clone(),
        created_by: "CLI".to_string(),
        created_at: Timestamp::now_utc(),
        expires_at,
        max_uses,
        times_used: 0,
        claims: vec![],
        revoked: false,
    };

    // Insert into database
    db.insert_registration_invite(&invite).await?;

    Ok(invite_code)
}

async fn list_invites(db: &Database) -> revolt_result::Result<()> {
    let invites = db.fetch_all_registration_invites().await?;

    if invites.is_empty() {
        println!("No invite codes found");
        return Ok(());
    }

    let now = Timestamp::now_utc();

    // Print header
    println!(
        "{:<16} {:<15} {:<12} {:<15} {}",
        "Code", "Status", "Uses", "Created By", "Expires"
    );
    println!("{}", "-".repeat(80));

    // Print each invite
    for invite in invites {
        // Determine status
        let status = if invite.revoked {
            "Revoked"
        } else if let Some(expires_at) = invite.expires_at {
            if expires_at < now {
                "Expired"
            } else if let Some(max_uses) = invite.max_uses {
                if invite.times_used >= max_uses {
                    "Fully Used"
                } else {
                    "Active"
                }
            } else {
                "Active"
            }
        } else if let Some(max_uses) = invite.max_uses {
            if invite.times_used >= max_uses {
                "Fully Used"
            } else {
                "Active"
            }
        } else {
            "Active"
        };

        // Format uses
        let uses = if let Some(max_uses) = invite.max_uses {
            format!("{}/{}", invite.times_used, max_uses)
        } else {
            format!("{}/∞", invite.times_used)
        };

        // Format expiration
        let expires = if let Some(expires_at) = invite.expires_at {
            expires_at.to_string()
        } else {
            "Never".to_string()
        };

        println!(
            "{:<16} {:<15} {:<12} {:<15} {}",
            invite.code, status, uses, invite.created_by, expires
        );
    }

    Ok(())
}

async fn revoke_invite(db: &Database, code: &str) -> revolt_result::Result<()> {
    db.revoke_registration_invite(code).await
}
