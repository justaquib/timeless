use base64::{Engine as _, engine::general_purpose::STANDARD as BASE64};
use rand::{RngCore, rngs::OsRng};
use rusqlite::{Transaction, params};
use tauri::AppHandle;
use zeroize::Zeroizing;

use super::{
    MAX_PASSWORD_BYTES, StoredHiddenItem, VERIFIER, database, file_ops, files, load_vault_config,
    recovery::RecoveryAnswers, recovery::normalize_recovery_answers, vault_crypto,
};
#[path = "migration_support.rs"]
mod support;
use support::{HiddenItemMigration, cleanup_hidden_items, rollback_installed};

pub(super) fn migrate_legacy_vault(
    app: &AppHandle,
    password: &str,
    answers: &mut RecoveryAnswers,
) -> Result<Zeroizing<[u8; 32]>, String> {
    if password.len() > MAX_PASSWORD_BYTES {
        return Err("The master password is too long.".into());
    }
    let config = load_vault_config(app)?.ok_or("Set up the Vault before unlocking it.")?;
    if config.key_version != 0 {
        return Err("The Vault encryption format changed; try unlocking again.".into());
    }
    let normalized_answers = normalize_recovery_answers(answers)?;
    let legacy_salt = BASE64
        .decode(config.legacy_salt)
        .map_err(|_| "Vault configuration is invalid.".to_string())?;
    let mut legacy_password = Zeroizing::new(password.to_string());
    let legacy_key = vault_crypto::derive_legacy_key(&mut legacy_password, &legacy_salt)?;
    let verifier = vault_crypto::decrypt(&legacy_key, &config.legacy_check_value)?;
    if verifier.as_str() != VERIFIER {
        return Err("The master password is incorrect.".into());
    }

    let mut dek = Zeroizing::new([0u8; 32]);
    OsRng.fill_bytes(&mut dek[..]);
    let mut master_salt = [0u8; 16];
    let mut recovery_salt = [0u8; 16];
    OsRng.fill_bytes(&mut master_salt);
    OsRng.fill_bytes(&mut recovery_salt);

    let mut master_password = Zeroizing::new(password.to_string());
    let master_kek = vault_crypto::derive_key(&mut master_password, &master_salt)?;
    let mut recovery_password = normalized_answers.to_string();
    let recovery_kek = vault_crypto::derive_key(&mut recovery_password, &recovery_salt)?;
    let wrapped_by_password = vault_crypto::encrypt_bytes(&master_kek, &dek[..])?;
    let wrapped_by_recovery = vault_crypto::encrypt_bytes(&recovery_kek, &dek[..])?;

    let mut hidden_items = prepare_hidden_item_migration(app, &legacy_key, &dek, false)?;
    let migration = migrate_rows_and_config(
        app,
        &mut hidden_items,
        &legacy_key,
        &dek,
        &master_salt,
        &wrapped_by_password,
        &recovery_salt,
        &wrapped_by_recovery,
    );
    if let Err(error) = migration {
        return Err(cleanup_hidden_items(&mut hidden_items, error));
    }
    Ok(dek)
}

pub(super) fn migrate_unencrypted_hidden_items(
    app: &AppHandle,
    dek: &[u8; 32],
) -> Result<(), String> {
    let mut items = prepare_hidden_item_migration(app, dek, dek, true)?;
    items.retain(|item| item.prepared.is_some());
    if items.is_empty() {
        return Ok(());
    }

    let migration = migrate_hidden_rows(app, &mut items);
    if let Err(error) = migration {
        return Err(cleanup_hidden_items(&mut items, error));
    }
    Ok(())
}

fn migrate_hidden_rows(
    app: &AppHandle,
    hidden_items: &mut [HiddenItemMigration],
) -> Result<(), String> {
    let mut connection = database::open(app)?;
    let transaction = connection
        .transaction()
        .map_err(|error| format!("Could not begin hidden-file migration: {error}"))?;
    for item in hidden_items.iter() {
        let changed = transaction
            .execute(
                "UPDATE vault_hidden_items SET encrypted_data=?1 WHERE id=?2",
                params![item.encrypted_data, item.id],
            )
            .map_err(|error| format!("Could not update hidden-file metadata: {error}"))?;
        if changed != 1 {
            return Err("A hidden item changed during migration. Try again.".into());
        }
    }

    let mut installed = Vec::new();
    for item in hidden_items.iter_mut() {
        let prepared = item
            .prepared
            .take()
            .ok_or("Prepared hidden-file data is unavailable.")?;
        match file_ops::install_prepared(prepared) {
            Ok(replacement) => {
                installed.push(replacement);
                if let Err(error) =
                    files::ensure_path_hidden(std::path::Path::new(&item.stored_path))
                {
                    drop(transaction);
                    return Err(rollback_installed(installed, error));
                }
            }
            Err(error) => {
                drop(transaction);
                return Err(rollback_installed(installed, error));
            }
        }
    }
    if let Err(error) = transaction.commit() {
        return Err(rollback_installed(
            installed,
            format!("Could not finish hidden-file migration: {error}"),
        ));
    }

    let mut cleanup_errors = Vec::new();
    for replacement in installed {
        if let Err(error) = file_ops::discard_committed_backup(replacement) {
            cleanup_errors.push(error);
        }
    }
    if !cleanup_errors.is_empty() {
        return Err(format!(
            "Hidden-file migration completed, but temporary plaintext backups need attention: {}",
            cleanup_errors.join("; ")
        ));
    }
    Ok(())
}

fn prepare_hidden_item_migration(
    app: &AppHandle,
    old_key: &[u8; 32],
    dek: &[u8; 32],
    only_unencrypted: bool,
) -> Result<Vec<HiddenItemMigration>, String> {
    let connection = database::open(app)?;
    let mut statement = connection
        .prepare("SELECT id,encrypted_data FROM vault_hidden_items")
        .map_err(|error| format!("Could not read hidden Vault items: {error}"))?;
    let rows = statement
        .query_map([], |row| {
            Ok((row.get::<_, String>(0)?, row.get::<_, String>(1)?))
        })
        .map_err(|error| format!("Could not read hidden Vault items: {error}"))?
        .collect::<Result<Vec<_>, _>>()
        .map_err(|error| format!("Could not read hidden Vault items: {error}"))?;
    drop(statement);
    drop(connection);

    let mut prepared_items = Vec::new();
    for (id, encrypted) in rows {
        if only_unencrypted {
            let should_skip =
                match vault_crypto::decrypt(old_key, &encrypted).and_then(|plaintext| {
                    serde_json::from_str::<StoredHiddenItem>(&plaintext)
                        .map_err(|error| format!("A hidden Vault item is invalid: {error}"))
                }) {
                    Ok(record) => record.content_encrypted,
                    Err(error) => return Err(cleanup_hidden_items(&mut prepared_items, error)),
                };
            if should_skip {
                continue;
            }
        }
        let result = prepare_hidden_item(&id, &encrypted, old_key, dek);
        match result {
            Ok(item) => prepared_items.push(item),
            Err(error) => return Err(cleanup_hidden_items(&mut prepared_items, error)),
        }
    }
    Ok(prepared_items)
}

fn prepare_hidden_item(
    id: &str,
    encrypted: &str,
    old_key: &[u8; 32],
    dek: &[u8; 32],
) -> Result<HiddenItemMigration, String> {
    let plaintext = vault_crypto::decrypt(old_key, encrypted)?;
    let mut record: StoredHiddenItem = serde_json::from_str(&plaintext)
        .map_err(|error| format!("A hidden Vault item is invalid: {error}"))?;
    if record.item.id != id {
        return Err("A hidden Vault item identifier does not match its encrypted data.".into());
    }
    let path = std::path::Path::new(&record.item.stored_path);
    let prepared = match std::fs::symlink_metadata(path) {
        Ok(_) if !record.content_encrypted => {
            let prepared = file_ops::prepare_encrypted_path(path, path, dek)?;
            record.encrypted_files = prepared.encrypted_files.clone();
            record.content_encrypted = true;
            Some(prepared)
        }
        Ok(_) => None,
        Err(error) if error.kind() == std::io::ErrorKind::NotFound => {
            record.encrypted_files.clear();
            record.content_encrypted = false;
            None
        }
        Err(error) => {
            return Err(format!(
                "Could not inspect a hidden item during migration: {error}"
            ));
        }
    };
    let encrypted_data = match (|| {
        let serialized = Zeroizing::new(
            serde_json::to_string(&record)
                .map_err(|error| format!("Could not encode a hidden item: {error}"))?,
        );
        vault_crypto::encrypt(dek, &serialized)
    })() {
        Ok(encrypted_data) => encrypted_data,
        Err(error) => {
            return Err(match prepared {
                Some(prepared) => match file_ops::cleanup_prepared(prepared) {
                    Ok(()) => error,
                    Err(cleanup_error) => format!("{error} {cleanup_error}"),
                },
                None => error,
            });
        }
    };
    Ok(HiddenItemMigration {
        id: id.to_string(),
        stored_path: record.item.stored_path.clone(),
        encrypted_data,
        prepared,
    })
}

fn migrate_rows_and_config(
    app: &AppHandle,
    hidden_items: &mut [HiddenItemMigration],
    old_key: &[u8; 32],
    dek: &[u8; 32],
    master_salt: &[u8; 16],
    wrapped_by_password: &str,
    recovery_salt: &[u8; 16],
    wrapped_by_recovery: &str,
) -> Result<(), String> {
    let mut connection = database::open(app)?;
    let transaction = connection
        .transaction()
        .map_err(|error| format!("Could not begin Vault migration: {error}"))?;
    reencrypt_table(&transaction, "vault_credentials", old_key, dek)?;
    for item in hidden_items.iter() {
        let changed = transaction
            .execute(
                "UPDATE vault_hidden_items SET encrypted_data=?1 WHERE id=?2",
                params![item.encrypted_data, item.id],
            )
            .map_err(|error| format!("Could not migrate a hidden Vault item: {error}"))?;
        if changed != 1 {
            return Err("A hidden Vault item changed during migration. Try again.".into());
        }
    }
    let changed = transaction
        .execute(
            "UPDATE vault_config
             SET key_version=1,salt='',check_value='',master_salt=?1,
                 wrapped_dek_by_password=?2,recovery_salt=?3,wrapped_dek_by_recovery=?4,
                 recovery_failures=0,recovery_locked_until=0
             WHERE id=1 AND key_version=0",
            params![
                BASE64.encode(master_salt),
                wrapped_by_password,
                BASE64.encode(recovery_salt),
                wrapped_by_recovery
            ],
        )
        .map_err(|error| format!("Could not save migrated Vault keys: {error}"))?;
    if changed != 1 {
        return Err("The Vault changed during migration. Try again.".into());
    }

    let mut installed = Vec::new();
    for item in hidden_items.iter_mut() {
        let Some(prepared) = item.prepared.take() else {
            continue;
        };
        match file_ops::install_prepared(prepared) {
            Ok(replacement) => {
                installed.push(replacement);
                if let Err(error) =
                    files::ensure_path_hidden(std::path::Path::new(&item.stored_path))
                {
                    drop(transaction);
                    return Err(rollback_installed(installed, error));
                }
            }
            Err(error) => {
                drop(transaction);
                return Err(rollback_installed(installed, error));
            }
        }
    }

    if let Err(error) = transaction.commit() {
        return Err(rollback_installed(
            installed,
            format!("Could not finish Vault migration: {error}"),
        ));
    }
    let mut cleanup_errors = Vec::new();
    for replacement in installed {
        if let Err(error) = file_ops::discard_committed_backup(replacement) {
            cleanup_errors.push(error);
        }
    }
    if !cleanup_errors.is_empty() {
        return Err(format!(
            "Vault migration completed, but temporary plaintext backups need attention: {}",
            cleanup_errors.join("; ")
        ));
    }
    Ok(())
}

fn reencrypt_table(
    transaction: &Transaction<'_>,
    table: &str,
    old_key: &[u8; 32],
    dek: &[u8; 32],
) -> Result<(), String> {
    let query = format!("SELECT id,encrypted_data FROM {table}");
    let mut statement = transaction
        .prepare(&query)
        .map_err(|error| format!("Could not read Vault data for migration: {error}"))?;
    let rows = statement
        .query_map([], |row| {
            Ok((row.get::<_, String>(0)?, row.get::<_, String>(1)?))
        })
        .map_err(|error| format!("Could not read Vault data for migration: {error}"))?;
    let mut encrypted_rows = Vec::new();
    for row in rows {
        let (id, encrypted) =
            row.map_err(|error| format!("Could not read a Vault item for migration: {error}"))?;
        let plaintext = vault_crypto::decrypt(old_key, &encrypted)?;
        encrypted_rows.push((id, vault_crypto::encrypt(dek, &plaintext)?));
    }
    drop(statement);

    let update = format!("UPDATE {table} SET encrypted_data=?1 WHERE id=?2");
    for (id, encrypted) in encrypted_rows {
        transaction
            .execute(&update, params![encrypted, id])
            .map_err(|error| format!("Could not migrate a Vault item: {error}"))?;
    }
    Ok(())
}

#[cfg(test)]
#[path = "migration_tests.rs"]
mod tests;
