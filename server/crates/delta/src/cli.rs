use clap::Subcommand;
use revolt_database::Database;

#[cfg(feature = "mongodb")]
use mongodb::bson::doc;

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
        /// Optional admin note for the invite
        #[arg(short, long)]
        note: Option<String>,
        /// Optional maximum uses (default: unlimited)
        #[arg(short, long)]
        max_uses: Option<i32>,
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

async fn handle_invite_command(_db: Database, command: InviteCommand) {
    match command {
        InviteCommand::Create { note, max_uses } => {
            println!(
                "Create invite (note: {:?}, max_uses: {:?}) - Not yet implemented",
                note, max_uses
            );
        }
        InviteCommand::List => {
            println!("List invites - Not yet implemented");
        }
        InviteCommand::Revoke { code } => {
            println!("Revoke invite {} - Not yet implemented", code);
        }
    }
}
