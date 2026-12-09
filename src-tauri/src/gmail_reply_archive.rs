use std::{
    collections::HashSet,
    time::{SystemTime, UNIX_EPOCH},
};

use rusqlite::{Connection, OptionalExtension, params};
use serde::{Deserialize, Serialize};
use serde_json::Value;
use tauri::AppHandle;

#[path = "gmail_reply_status_store.rs"]
mod status_store;
pub(crate) use status_store::{
    FollowUpStatus, clear_pending_status_if_handled, load_follow_up_statuses,
    update_follow_up_status,
};

const ARCHIVE_LIMIT_BYTES: i64 = 5 * 1024 * 1024 * 1024;
const CACHE_LIFETIME_MS: u64 = 5 * 60 * 1_000;

pub(crate) struct GmailReplyAttachmentBlob {
    pub(crate) thread_id: String,
    pub(crate) message_id: String,
    pub(crate) attachment_id: String,
    pub(crate) data: Vec<u8>,
}

#[derive(Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
struct CacheSnapshot {
    sent_message_ids: Vec<String>,
    thread_ids: Vec<String>,
}

pub(crate) fn initialize(connection: &Connection) -> Result<(), String> {
    connection.execute_batch(
        "CREATE TABLE IF NOT EXISTS gmail_reply_threads (
             account_email TEXT NOT NULL, thread_id TEXT NOT NULL, received_at INTEGER NOT NULL,
             encrypted_data BLOB NOT NULL, stored_bytes INTEGER NOT NULL,
             PRIMARY KEY(account_email, thread_id)
         );
         CREATE INDEX IF NOT EXISTS gmail_reply_threads_received
             ON gmail_reply_threads(account_email, received_at DESC);
         CREATE TABLE IF NOT EXISTS gmail_reply_attachments (
             account_email TEXT NOT NULL, thread_id TEXT NOT NULL, message_id TEXT NOT NULL,
             attachment_id TEXT NOT NULL, encrypted_data BLOB NOT NULL, stored_bytes INTEGER NOT NULL,
             PRIMARY KEY(account_email, thread_id, message_id, attachment_id),
             FOREIGN KEY(account_email, thread_id)
                 REFERENCES gmail_reply_threads(account_email, thread_id) ON DELETE CASCADE
         );
         CREATE TABLE IF NOT EXISTS gmail_reply_cache (
             account_email TEXT NOT NULL, day_start INTEGER NOT NULL, refreshed_at INTEGER NOT NULL,
             encrypted_snapshot BLOB NOT NULL, PRIMARY KEY(account_email, day_start)
         );
         CREATE TABLE IF NOT EXISTS gmail_reply_status (
             account_email TEXT NOT NULL, thread_id TEXT NOT NULL, status TEXT NOT NULL
                 CHECK(status IN ('pending', 'ignored')),
             PRIMARY KEY(account_email, thread_id)
         );",
    )
    .map_err(|error| format!("Could not initialize saved Gmail mail storage: {error}"))
}

pub(crate) fn load_cached_threads(
    app: &AppHandle,
    account_email: &str,
    day_start: u64,
    sent_message_ids: &[String],
) -> Result<Option<(Vec<Value>, bool)>, String> {
    let connection = crate::database::open(app)?;
    let cached: Option<(i64, Vec<u8>)> = connection
        .query_row(
            "SELECT refreshed_at, encrypted_snapshot FROM gmail_reply_cache
             WHERE account_email=?1 AND day_start=?2",
            params![account_email.to_lowercase(), day_start as i64],
            |row| Ok((row.get(0)?, row.get(1)?)),
        )
        .optional()
        .map_err(|error| format!("Could not read the saved Gmail mail index: {error}"))?;
    let Some((refreshed_at, encrypted_snapshot)) = cached else {
        return Ok(None);
    };
    let snapshot: CacheSnapshot =
        serde_json::from_slice(&crate::crypto::decrypt_bytes(app, &encrypted_snapshot)?)
            .map_err(|error| format!("Saved Gmail mail index is invalid: {error}"))?;
    if normalize_ids(sent_message_ids) != snapshot.sent_message_ids {
        return Ok(None);
    }

    let mut threads = Vec::with_capacity(snapshot.thread_ids.len());
    for thread_id in snapshot.thread_ids {
        let encrypted_data: Option<Vec<u8>> = connection
            .query_row(
                "SELECT encrypted_data FROM gmail_reply_threads
                 WHERE account_email=?1 AND thread_id=?2",
                params![account_email.to_lowercase(), thread_id],
                |row| row.get(0),
            )
            .optional()
            .map_err(|error| format!("Could not read a saved Gmail conversation: {error}"))?;
        let Some(encrypted_data) = encrypted_data else {
            return Ok(None);
        };
        let thread = serde_json::from_slice(&crate::crypto::decrypt_bytes(app, &encrypted_data)?)
            .map_err(|error| format!("Saved Gmail conversation is invalid: {error}"))?;
        threads.push(thread);
    }
    let needs_refresh = cache_expired(refreshed_at as u64, now_millis()?);
    Ok(Some((threads, needs_refresh)))
}

pub(crate) fn save_threads(
    app: &AppHandle,
    account_email: &str,
    day_start: u64,
    sent_message_ids: &[String],
    threads: &[Value],
    attachments: &[GmailReplyAttachmentBlob],
) -> Result<bool, String> {
    let mut connection = crate::database::open(app)?;
    let transaction = connection
        .transaction()
        .map_err(|error| format!("Could not begin Gmail mail archive update: {error}"))?;
    let account_email = account_email.to_lowercase();
    let mut used_bytes = archive_size(&transaction, &account_email)?;

    for thread in threads {
        let thread_id = thread
            .get("id")
            .and_then(Value::as_str)
            .ok_or("Gmail conversation ID is missing.")?;
        let received_at = thread
            .get("receivedAt")
            .and_then(Value::as_i64)
            .ok_or("Gmail conversation date is invalid.")?;
        let encrypted_data = crate::crypto::encrypt_bytes(
            app,
            &serde_json::to_vec(thread)
                .map_err(|error| format!("Could not serialize Gmail conversation: {error}"))?,
        )?;
        let old_thread_size = thread_data_size(&transaction, &account_email, thread_id)?;
        let thread_attachments = attachments
            .iter()
            .filter(|attachment| attachment.thread_id == thread_id)
            .collect::<Vec<_>>();
        let encrypted_attachments = thread_attachments
            .iter()
            .map(|attachment| {
                crate::crypto::encrypt_bytes(app, &attachment.data).map(|data| (attachment, data))
            })
            .collect::<Result<Vec<_>, _>>()?;
        let new_size = encrypted_data.len() as i64
            + encrypted_attachments
                .iter()
                .map(|(_, data)| data.len() as i64)
                .sum::<i64>();
        if !fits_archive_limit(used_bytes, old_thread_size, new_size) {
            return Ok(false);
        }

        transaction
            .execute(
                "INSERT INTO gmail_reply_threads
                 (account_email,thread_id,received_at,encrypted_data,stored_bytes)
                 VALUES (?1,?2,?3,?4,?5)
                 ON CONFLICT(account_email,thread_id) DO UPDATE SET
                 received_at=excluded.received_at,encrypted_data=excluded.encrypted_data,
                 stored_bytes=excluded.stored_bytes",
                params![
                    account_email,
                    thread_id,
                    received_at,
                    encrypted_data,
                    encrypted_data.len() as i64
                ],
            )
            .map_err(|error| format!("Could not save Gmail conversation: {error}"))?;
        for (attachment, encrypted_data) in encrypted_attachments {
            transaction
                .execute(
                    "INSERT OR IGNORE INTO gmail_reply_attachments
                     (account_email,thread_id,message_id,attachment_id,encrypted_data,stored_bytes)
                     VALUES (?1,?2,?3,?4,?5,?6)",
                    params![
                        account_email,
                        thread_id,
                        attachment.message_id,
                        attachment.attachment_id,
                        encrypted_data,
                        encrypted_data.len() as i64,
                    ],
                )
                .map_err(|error| format!("Could not save Gmail attachment: {error}"))?;
        }
        used_bytes = used_bytes - old_thread_size + new_size;
    }

    let snapshot = CacheSnapshot {
        sent_message_ids: normalize_ids(sent_message_ids),
        thread_ids: threads
            .iter()
            .filter_map(|thread| thread.get("id").and_then(Value::as_str).map(str::to_string))
            .collect(),
    };
    let encrypted_snapshot = crate::crypto::encrypt_bytes(
        app,
        &serde_json::to_vec(&snapshot)
            .map_err(|error| format!("Could not serialize Gmail mail index: {error}"))?,
    )?;
    transaction
        .execute(
            "INSERT INTO gmail_reply_cache(account_email,day_start,refreshed_at,encrypted_snapshot)
             VALUES (?1,?2,?3,?4)
             ON CONFLICT(account_email,day_start) DO UPDATE SET
             refreshed_at=excluded.refreshed_at,encrypted_snapshot=excluded.encrypted_snapshot",
            params![
                account_email,
                day_start as i64,
                now_millis()? as i64,
                encrypted_snapshot
            ],
        )
        .map_err(|error| format!("Could not update Gmail mail cache: {error}"))?;
    transaction
        .commit()
        .map_err(|error| format!("Could not finish saving Gmail mail: {error}"))?;
    Ok(true)
}

pub(crate) fn load_attachment(
    app: &AppHandle,
    account_email: &str,
    thread_id: &str,
    message_id: &str,
    attachment_id: &str,
) -> Result<Vec<u8>, String> {
    let encrypted_data: Vec<u8> = crate::database::open(app)?
        .query_row(
            "SELECT encrypted_data FROM gmail_reply_attachments
             WHERE account_email=?1 AND thread_id=?2 AND message_id=?3 AND attachment_id=?4",
            params![
                account_email.to_lowercase(),
                thread_id,
                message_id,
                attachment_id
            ],
            |row| row.get(0),
        )
        .optional()
        .map_err(|error| format!("Could not read saved Gmail attachment: {error}"))?
        .ok_or("Saved Gmail attachment was not found.")?;
    crate::crypto::decrypt_bytes(app, &encrypted_data)
}

pub(crate) fn saved_attachment_ids(
    app: &AppHandle,
    account_email: &str,
    thread_id: &str,
) -> Result<HashSet<(String, String)>, String> {
    let connection = crate::database::open(app)?;
    let mut statement = connection
        .prepare(
            "SELECT message_id,attachment_id FROM gmail_reply_attachments
             WHERE account_email=?1 AND thread_id=?2",
        )
        .map_err(|error| format!("Could not inspect saved Gmail attachments: {error}"))?;
    let rows = statement
        .query_map(params![account_email.to_lowercase(), thread_id], |row| {
            Ok((row.get(0)?, row.get(1)?))
        })
        .map_err(|error| format!("Could not inspect saved Gmail attachments: {error}"))?;
    rows.collect::<Result<HashSet<_>, _>>()
        .map_err(|error| format!("Could not inspect saved Gmail attachments: {error}"))
}

pub(crate) fn clear_archive(app: &AppHandle, account_email: &str) -> Result<(), String> {
    let connection = crate::database::open(app)?;
    let account_email = account_email.to_lowercase();
    connection
        .execute(
            "DELETE FROM gmail_reply_attachments WHERE account_email=?1",
            [&account_email],
        )
        .and_then(|_| {
            connection.execute(
                "DELETE FROM gmail_reply_threads WHERE account_email=?1",
                [&account_email],
            )
        })
        .and_then(|_| {
            connection.execute(
                "DELETE FROM gmail_reply_cache WHERE account_email=?1",
                [&account_email],
            )
        })
        .and_then(|_| {
            connection.execute(
                "DELETE FROM gmail_reply_status WHERE account_email=?1",
                [&account_email],
            )
        })
        .map_err(|error| format!("Could not clear saved Gmail mail: {error}"))?;
    Ok(())
}

fn archive_size(connection: &Connection, account_email: &str) -> Result<i64, String> {
    connection
        .query_row(
            "SELECT COALESCE(SUM(stored_bytes),0) FROM (
                 SELECT stored_bytes FROM gmail_reply_threads WHERE account_email=?1
                 UNION ALL
                 SELECT stored_bytes FROM gmail_reply_attachments WHERE account_email=?1
             )",
            [account_email],
            |row| row.get(0),
        )
        .map_err(|error| format!("Could not check saved Gmail mail size: {error}"))
}

fn thread_data_size(
    connection: &Connection,
    account_email: &str,
    thread_id: &str,
) -> Result<i64, String> {
    connection
        .query_row(
            "SELECT COALESCE(stored_bytes,0) FROM gmail_reply_threads
             WHERE account_email=?1 AND thread_id=?2",
            params![account_email, thread_id],
            |row| row.get(0),
        )
        .optional()
        .map(|size| size.unwrap_or_default())
        .map_err(|error| format!("Could not check saved Gmail conversation size: {error}"))
}

fn normalize_ids(message_ids: &[String]) -> Vec<String> {
    let mut ids = message_ids
        .iter()
        .map(|id| id.trim().to_ascii_lowercase())
        .collect::<Vec<_>>();
    ids.sort();
    ids.dedup();
    ids
}

fn fits_archive_limit(used_bytes: i64, replaced_bytes: i64, new_bytes: i64) -> bool {
    used_bytes
        .saturating_sub(replaced_bytes)
        .saturating_add(new_bytes)
        <= ARCHIVE_LIMIT_BYTES
}

fn cache_expired(refreshed_at: u64, now: u64) -> bool {
    now.saturating_sub(refreshed_at) >= CACHE_LIFETIME_MS
}

fn now_millis() -> Result<u64, String> {
    SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .map(|time| time.as_millis() as u64)
        .map_err(|error| format!("Could not determine Gmail cache time: {error}"))
}

#[cfg(test)]
#[path = "gmail_reply_archive_tests.rs"]
mod tests;
