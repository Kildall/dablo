use clap::Subcommand;
use revolt_database::Database;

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

async fn handle_user_command(_db: Database, command: UserCommand) {
    match command {
        UserCommand::Promote { user_id } => {
            println!("Promote user {} - Not yet implemented", user_id);
        }
        UserCommand::Demote { user_id } => {
            println!("Demote user {} - Not yet implemented", user_id);
        }
        UserCommand::ListAdmins => {
            println!("List admins - Not yet implemented");
        }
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
