use rusqlite::{Connection, TransactionBehavior, params};
use tauri::AppHandle;

use crate::database;

const MINUTE: i64 = 60 * 1_000;

pub(super) fn record_failed_attempt(app: &AppHandle, now: i64) -> Result<(), String> {
    let mut connection = database::open(app)?;
    record_failed_attempt_in_database(&mut connection, now)
}

fn record_failed_attempt_in_database(connection: &mut Connection, now: i64) -> Result<(), String> {
    let transaction = connection
        .transaction_with_behavior(TransactionBehavior::Immediate)
        .map_err(|error| format!("Could not record recovery attempt: {error}"))?;
    let failures: u32 = transaction
        .query_row(
            "SELECT recovery_failures FROM vault_config WHERE id=1",
            [],
            |row| row.get(0),
        )
        .map_err(|error| format!("Could not read recovery attempts: {error}"))?;
    let next_failures = failures.saturating_add(1);
    if let Some(lockout_milliseconds) = lockout_duration_milliseconds(next_failures) {
        transaction
            .execute(
                "UPDATE vault_config SET recovery_failures=?1,recovery_locked_until=?2 WHERE id=1",
                params![next_failures, now.saturating_add(lockout_milliseconds)],
            )
            .map_err(|error| format!("Could not lock recovery attempts: {error}"))?;
    } else {
        transaction
            .execute(
                "UPDATE vault_config SET recovery_failures=?1 WHERE id=1",
                [next_failures],
            )
            .map_err(|error| format!("Could not record recovery attempt: {error}"))?;
    }
    transaction
        .commit()
        .map_err(|error| format!("Could not finish recording recovery attempt: {error}"))
}

fn lockout_duration_milliseconds(failed_attempts: u32) -> Option<i64> {
    match failed_attempts {
        5 => Some(30 * MINUTE),
        10 => Some(60 * MINUTE),
        13 => Some(3 * 60 * MINUTE),
        16 => Some(8 * 60 * MINUTE),
        18 => Some(24 * 60 * MINUTE),
        19.. => Some(7 * 24 * 60 * MINUTE),
        _ => None,
    }
}

pub(super) fn format_lockout_remaining(milliseconds: i64) -> String {
    let total_seconds = milliseconds.saturating_add(999) / 1_000;
    let days = total_seconds / 86_400;
    let hours = (total_seconds % 86_400) / 3_600;
    let minutes = (total_seconds % 3_600) / 60;
    let seconds = total_seconds % 60;
    if days > 0 {
        format!("{days}d {hours}h {minutes}m")
    } else if hours > 0 {
        format!("{hours}h {minutes}m")
    } else if minutes > 0 {
        format!("{minutes}m {seconds}s")
    } else {
        format!("{seconds}s")
    }
}

pub(super) fn clear_failed_attempts(app: &AppHandle) -> Result<(), String> {
    database::open(app)?
        .execute(
            "UPDATE vault_config SET recovery_failures=0,recovery_locked_until=0 WHERE id=1",
            [],
        )
        .map_err(|error| format!("Could not clear recovery attempt history: {error}"))?;
    Ok(())
}

#[cfg(test)]
mod tests {
    use rusqlite::Connection;

    use super::*;

    #[test]
    fn cumulative_attempt_thresholds_persist_the_configured_lockout() {
        let mut connection = Connection::open_in_memory().unwrap();
        connection
            .execute_batch(
                "CREATE TABLE vault_config(
                     id INTEGER PRIMARY KEY,
                     recovery_failures INTEGER NOT NULL DEFAULT 0,
                     recovery_locked_until INTEGER NOT NULL DEFAULT 0
                 );
                 INSERT INTO vault_config(id) VALUES(1);",
            )
            .unwrap();
        let thresholds = [
            (5, 30 * MINUTE),
            (10, 60 * MINUTE),
            (13, 3 * 60 * MINUTE),
            (16, 8 * 60 * MINUTE),
            (18, 24 * 60 * MINUTE),
            (19, 7 * 24 * 60 * MINUTE),
            (20, 7 * 24 * 60 * MINUTE),
        ];
        for (attempt, expected_lockout) in thresholds {
            let current: u32 = connection
                .query_row(
                    "SELECT recovery_failures FROM vault_config WHERE id=1",
                    [],
                    |row| row.get(0),
                )
                .unwrap();
            for _ in current..attempt {
                record_failed_attempt_in_database(&mut connection, 1_000).unwrap();
            }
            let (failures, locked_until): (u32, i64) = connection
                .query_row(
                    "SELECT recovery_failures,recovery_locked_until FROM vault_config WHERE id=1",
                    [],
                    |row| Ok((row.get(0)?, row.get(1)?)),
                )
                .unwrap();
            assert_eq!(failures, attempt);
            assert_eq!(locked_until, 1_000 + expected_lockout);
        }
    }
}
