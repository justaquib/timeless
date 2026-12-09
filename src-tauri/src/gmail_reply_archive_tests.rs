use rusqlite::Connection;

use super::{ARCHIVE_LIMIT_BYTES, cache_expired, fits_archive_limit, initialize, normalize_ids};

#[test]
fn initializes_archive_tables_with_attachment_cascade() {
    let connection = Connection::open_in_memory().unwrap();
    connection.execute_batch("PRAGMA foreign_keys=ON;").unwrap();
    initialize(&connection).unwrap();
    connection
        .execute(
            "INSERT INTO gmail_reply_status VALUES ('a@example.com','t1','pending')",
            [],
        )
        .unwrap();
    assert!(
        connection
            .execute(
                "INSERT INTO gmail_reply_status VALUES ('a@example.com','t2','completed')",
                [],
            )
            .is_err()
    );
    connection
        .execute(
            "INSERT INTO gmail_reply_threads VALUES ('a@example.com','t1',1,x'01',1)",
            [],
        )
        .unwrap();
    connection
        .execute(
            "INSERT INTO gmail_reply_attachments VALUES ('a@example.com','t1','m1','a1',x'01',1)",
            [],
        )
        .unwrap();

    connection
        .execute(
            "DELETE FROM gmail_reply_threads WHERE account_email='a@example.com'",
            [],
        )
        .unwrap();
    let remaining: usize = connection
        .query_row("SELECT COUNT(*) FROM gmail_reply_attachments", [], |row| {
            row.get(0)
        })
        .unwrap();
    assert_eq!(remaining, 0);
}

#[test]
fn archive_limit_accounts_for_replaced_thread_data() {
    assert!(fits_archive_limit(ARCHIVE_LIMIT_BYTES, 100, 100));
    assert!(!fits_archive_limit(ARCHIVE_LIMIT_BYTES, 0, 1));
}

#[test]
fn sent_message_ids_are_sorted_and_deduplicated_for_cache_keys() {
    assert_eq!(
        normalize_ids(&["B".into(), "a".into(), "B".into()]),
        vec!["a", "b"]
    );
}

#[test]
fn cache_expires_at_five_minutes_without_expiring_on_clock_rollback() {
    assert!(!cache_expired(1_000, 300_999));
    assert!(cache_expired(1_000, 301_000));
    assert!(!cache_expired(301_000, 1_000));
}
