use std::{
    fs,
    path::Path,
    time::{SystemTime, UNIX_EPOCH},
};

use rusqlite::Connection;

use super::{
    StoredHiddenItem, file_ops, files, prepare_hidden_item, reencrypt_table, vault_crypto,
};

#[test]
fn migration_reencrypts_existing_items_under_the_new_data_key() {
    let mut connection = Connection::open_in_memory().unwrap();
    connection
        .execute_batch(
            "CREATE TABLE vault_credentials(id TEXT PRIMARY KEY, encrypted_data TEXT NOT NULL);",
        )
        .unwrap();
    let old_key = [11u8; 32];
    let dek = [22u8; 32];
    let original_ciphertext = vault_crypto::encrypt(&old_key, r#"{"password":"secret"}"#).unwrap();
    connection
        .execute(
            "INSERT INTO vault_credentials(id,encrypted_data) VALUES('credential-id',?1)",
            [&original_ciphertext],
        )
        .unwrap();

    let transaction = connection.transaction().unwrap();
    reencrypt_table(&transaction, "vault_credentials", &old_key, &dek).unwrap();
    transaction.commit().unwrap();

    let migrated_ciphertext: String = connection
        .query_row(
            "SELECT encrypted_data FROM vault_credentials WHERE id='credential-id'",
            [],
            |row| row.get(0),
        )
        .unwrap();
    assert_ne!(migrated_ciphertext, original_ciphertext);
    assert_eq!(
        vault_crypto::decrypt(&dek, &migrated_ciphertext)
            .unwrap()
            .as_str(),
        r#"{"password":"secret"}"#
    );
}

#[test]
fn failed_migration_leaves_prior_table_ciphertext_unchanged() {
    let mut connection = Connection::open_in_memory().unwrap();
    connection
        .execute_batch(
            "CREATE TABLE vault_credentials(id TEXT PRIMARY KEY, encrypted_data TEXT NOT NULL);
             CREATE TABLE vault_hidden_items(id TEXT PRIMARY KEY, encrypted_data TEXT NOT NULL);",
        )
        .unwrap();
    let old_key = [11u8; 32];
    let dek = [22u8; 32];
    let original_ciphertext = vault_crypto::encrypt(&old_key, "credential").unwrap();
    connection
        .execute(
            "INSERT INTO vault_credentials(id,encrypted_data) VALUES('credential-id',?1)",
            [&original_ciphertext],
        )
        .unwrap();
    connection
        .execute(
            "INSERT INTO vault_hidden_items(id,encrypted_data) VALUES('broken-item','invalid')",
            [],
        )
        .unwrap();

    let transaction = connection.transaction().unwrap();
    let result = reencrypt_table(&transaction, "vault_credentials", &old_key, &dek)
        .and_then(|()| reencrypt_table(&transaction, "vault_hidden_items", &old_key, &dek));
    assert!(result.is_err());
    drop(transaction);

    let stored_ciphertext: String = connection
        .query_row(
            "SELECT encrypted_data FROM vault_credentials WHERE id='credential-id'",
            [],
            |row| row.get(0),
        )
        .unwrap();
    assert_eq!(stored_ciphertext, original_ciphertext);
}

#[test]
fn legacy_hidden_item_migration_encrypts_file_contents_before_rewrapping_metadata() {
    let timestamp = SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .unwrap()
        .as_nanos();
    let root = std::env::temp_dir().join(format!(
        "timeless-vault-legacy-file-{}-{timestamp}",
        std::process::id()
    ));
    fs::create_dir_all(&root).unwrap();
    let path = root.join(".legacy-secret");
    fs::write(&path, "legacy file contents").unwrap();
    let id = "0123456789abcdef0123456789abcdef";
    let old_key = [11u8; 32];
    let dek = [22u8; 32];
    let legacy_json = serde_json::json!({
        "id": id,
        "name": ".legacy-secret",
        "kind": "file",
        "original_path": path.to_string_lossy(),
        "stored_path": path.to_string_lossy(),
        "was_hidden": true,
        "updated_at": 1,
    })
    .to_string();
    let legacy_ciphertext = vault_crypto::encrypt(&old_key, &legacy_json).unwrap();
    let mut migration = prepare_hidden_item(id, &legacy_ciphertext, &old_key, &dek).unwrap();
    assert_eq!(fs::read_to_string(&path).unwrap(), "legacy file contents");

    let new_ciphertext = migration.encrypted_data.clone();
    let replacement = migration.prepared.take().unwrap();
    let installed = file_ops::install_prepared(replacement).unwrap();
    file_ops::discard_committed_backup(installed).unwrap();
    let new_plaintext = vault_crypto::decrypt(&dek, &new_ciphertext).unwrap();
    let migrated: StoredHiddenItem = serde_json::from_str(&new_plaintext).unwrap();
    assert!(migrated.content_encrypted);
    assert_ne!(fs::read(&path).unwrap(), b"legacy file contents");

    let restored = files::restore_path(
        path.to_str().unwrap(),
        path.to_str().unwrap(),
        true,
        &migrated.encrypted_files,
        true,
        &dek,
    )
    .unwrap()
    .unwrap();
    file_ops::discard_committed_backup(restored).unwrap();
    assert_eq!(fs::read_to_string(&path).unwrap(), "legacy file contents");
    assert!(Path::new(&path).exists());
    fs::remove_dir_all(root).unwrap();
}
