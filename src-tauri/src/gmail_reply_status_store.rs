use std::collections::HashMap;

use rusqlite::params;
use serde::{Deserialize, Serialize};
use tauri::AppHandle;

#[derive(Clone, Copy, Deserialize, Serialize)]
#[serde(rename_all = "snake_case")]
pub(crate) enum FollowUpStatus {
    Pending,
    Ignored,
}

impl FollowUpStatus {
    fn as_database_value(self) -> &'static str {
        match self {
            Self::Pending => "pending",
            Self::Ignored => "ignored",
        }
    }
}

pub(crate) fn load_follow_up_statuses(
    app: &AppHandle,
    account_email: &str,
) -> Result<HashMap<String, FollowUpStatus>, String> {
    let connection = crate::database::open(app)?;
    let mut statement = connection
        .prepare("SELECT thread_id,status FROM gmail_reply_status WHERE account_email=?1")
        .map_err(|error| format!("Could not read Follow up statuses: {error}"))?;
    let rows = statement
        .query_map([account_email.to_lowercase()], |row| {
            Ok((row.get::<_, String>(0)?, row.get::<_, String>(1)?))
        })
        .map_err(|error| format!("Could not read Follow up statuses: {error}"))?;
    rows.map(|row| {
        let (thread_id, status) =
            row.map_err(|error| format!("Could not read Follow up statuses: {error}"))?;
        let status = match status.as_str() {
            "pending" => FollowUpStatus::Pending,
            "ignored" => FollowUpStatus::Ignored,
            _ => return Err("Saved Follow up status is invalid.".to_string()),
        };
        Ok((thread_id, status))
    })
    .collect()
}

pub(crate) fn update_follow_up_status(
    app: &AppHandle,
    account_email: &str,
    thread_id: &str,
    status: Option<FollowUpStatus>,
) -> Result<(), String> {
    let connection = crate::database::open(app)?;
    let result = match status {
        Some(status) => connection.execute(
            "INSERT INTO gmail_reply_status(account_email,thread_id,status)
             VALUES (?1,?2,?3)
             ON CONFLICT(account_email,thread_id) DO UPDATE SET status=excluded.status",
            params![
                account_email.to_lowercase(),
                thread_id,
                status.as_database_value()
            ],
        ),
        None => connection.execute(
            "DELETE FROM gmail_reply_status WHERE account_email=?1 AND thread_id=?2",
            params![account_email.to_lowercase(), thread_id],
        ),
    };
    result.map_err(|error| format!("Could not update Follow up status: {error}"))?;
    Ok(())
}

pub(crate) fn clear_pending_status_if_handled(
    app: &AppHandle,
    account_email: &str,
    thread_id: &str,
) -> Result<(), String> {
    crate::database::open(app)?
        .execute(
            "DELETE FROM gmail_reply_status
             WHERE account_email=?1 AND thread_id=?2 AND status='pending'",
            params![account_email.to_lowercase(), thread_id],
        )
        .map_err(|error| format!("Could not clear completed Follow up status: {error}"))?;
    Ok(())
}
