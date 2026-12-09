use base64::{Engine as _, engine::general_purpose::STANDARD as BASE64};
use rand::{RngCore, rngs::OsRng};
use rusqlite::{Connection, TransactionBehavior, params};
use serde::Deserialize;
use tauri::{AppHandle, State};
use zeroize::{Zeroize, Zeroizing};

use super::{VaultKey, VaultStatus, database, load_vault_config, validate_password, vault_crypto};
#[path = "recovery_lockout.rs"]
mod lockout;

const MAX_RECOVERY_ANSWER_BYTES: usize = 512;

#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
pub(crate) struct RecoveryAnswers {
    pub(crate) birth_place: String,
    pub(crate) favorite_song: String,
    pub(crate) met_spouse_where: String,
}

impl Drop for RecoveryAnswers {
    fn drop(&mut self) {
        self.birth_place.zeroize();
        self.favorite_song.zeroize();
        self.met_spouse_where.zeroize();
    }
}

pub(crate) fn normalize_recovery_answers(
    answers: &mut RecoveryAnswers,
) -> Result<Zeroizing<String>, String> {
    let values = [
        &mut answers.birth_place,
        &mut answers.favorite_song,
        &mut answers.met_spouse_where,
    ];
    let mut normalized = Vec::with_capacity(values.len());
    for value in values {
        if value.len() > MAX_RECOVERY_ANSWER_BYTES {
            return Err("A recovery answer is too long.".into());
        }
        let collapsed = {
            let spaced = Zeroizing::new(value.split_whitespace().collect::<Vec<_>>().join(" "));
            Zeroizing::new(spaced.to_lowercase())
        };
        if collapsed.is_empty() {
            return Err("Enter all three recovery answers.".into());
        }
        if collapsed.len() > MAX_RECOVERY_ANSWER_BYTES {
            return Err("A recovery answer is too long.".into());
        }
        let escaped = collapsed.replace('\\', "\\\\").replace('|', "\\|");
        normalized.push(Zeroizing::new(escaped));
    }

    Ok(Zeroizing::new(format!(
        "{}|{}|{}",
        normalized[0].as_str(),
        normalized[1].as_str(),
        normalized[2].as_str()
    )))
}

#[tauri::command]
pub(crate) fn recover_vault(
    app: AppHandle,
    state: State<'_, VaultKey>,
    mut answers: RecoveryAnswers,
) -> Result<(), String> {
    let normalized_answers = normalize_recovery_answers(&mut answers)?;
    let mut session = state
        .0
        .lock()
        .map_err(|_| "Vault state is unavailable.".to_string())?;
    if session.dek.is_some() || session.pending_recovery_dek.is_some() {
        return Err("Lock the Vault before starting recovery.".into());
    }
    let config = load_vault_config(&app)?.ok_or("Set up the Vault before recovery.")?;
    if config.key_version != 1 {
        return Err("This Vault must be opened with its existing master password before recovery can be configured.".into());
    }
    let encoded_salt = config
        .recovery_salt
        .ok_or("Recovery answers have not been set up for this Vault.")?;
    let wrapped_dek = config
        .wrapped_dek_by_recovery
        .ok_or("Recovery answers have not been set up for this Vault.")?;
    let now = unix_time_milliseconds()?;
    if config.recovery_locked_until > now {
        return Err(format!(
            "Recovery is temporarily locked. Try again in {}.",
            lockout::format_lockout_remaining(config.recovery_locked_until - now)
        ));
    }

    let salt = BASE64
        .decode(encoded_salt)
        .map_err(|_| "Vault recovery configuration is invalid.".to_string())?;
    let mut answer_key_input = normalized_answers.to_string();
    let recovery_kek = vault_crypto::derive_key(&mut answer_key_input, &salt)?;
    let dek = match vault_crypto::unwrap_dek(&recovery_kek, &wrapped_dek) {
        Ok(dek) => dek,
        _ => {
            lockout::record_failed_attempt(&app, now)?;
            return Err("The recovery answers are incorrect.".into());
        }
    };
    lockout::clear_failed_attempts(&app)?;
    super::migration::migrate_unencrypted_hidden_items(&app, &dek)?;
    session.pending_recovery_dek = Some(dek);
    Ok(())
}

#[tauri::command]
pub(crate) fn complete_vault_recovery(
    app: AppHandle,
    state: State<'_, VaultKey>,
    new_password: String,
) -> Result<VaultStatus, String> {
    let mut new_password = Zeroizing::new(new_password);
    validate_password(&mut new_password, true)?;
    let mut session = state
        .0
        .lock()
        .map_err(|_| "Vault state is unavailable.".to_string())?;
    let dek = session
        .pending_recovery_dek
        .as_ref()
        .ok_or("Verify your recovery answers before changing the master password.")?;
    let mut master_salt = [0u8; 16];
    OsRng.fill_bytes(&mut master_salt);
    let kek = vault_crypto::derive_key(&mut new_password, &master_salt)?;
    let wrapped_dek = vault_crypto::encrypt_bytes(&kek, &dek[..])?;
    let connection = database::open(&app)?;
    let changed = connection
        .execute(
            "UPDATE vault_config
             SET master_salt=?1,wrapped_dek_by_password=?2
             WHERE id=1 AND key_version=1",
            params![BASE64.encode(master_salt), wrapped_dek],
        )
        .map_err(|error| format!("Could not update the master password: {error}"))?;
    if changed != 1 {
        return Err("Vault key metadata is unavailable.".into());
    }
    session.dek = session.pending_recovery_dek.take();
    Ok(VaultStatus {
        configured: true,
        unlocked: true,
        recovery_configured: true,
        migration_required: false,
        failed_attempts: 0,
        recovery_locked_until: 0,
    })
}

#[tauri::command]
pub(crate) fn update_vault_recovery(
    app: AppHandle,
    state: State<'_, VaultKey>,
    password: String,
    mut answers: RecoveryAnswers,
) -> Result<(), String> {
    let mut password = Zeroizing::new(password);
    validate_password(&mut password, false)?;
    let normalized_answers = normalize_recovery_answers(&mut answers)?;
    let session = state
        .0
        .lock()
        .map_err(|_| "Vault state is unavailable.".to_string())?;
    let active_dek = session.dek.as_ref().ok_or("Vault is locked.")?;
    let config = load_vault_config(&app)?.ok_or("Vault configuration is unavailable.")?;
    if config.key_version != 1 {
        return Err("Open the Vault with your master password before updating recovery.".into());
    }
    let master_salt = BASE64
        .decode(
            config
                .master_salt
                .ok_or("Vault master key metadata is unavailable.")?,
        )
        .map_err(|_| "Vault master key metadata is invalid.".to_string())?;
    let wrapped_by_password = config
        .wrapped_dek_by_password
        .ok_or("Vault master key metadata is unavailable.")?;
    let master_kek = vault_crypto::derive_key(&mut password, &master_salt)?;
    let unwrapped = vault_crypto::unwrap_dek(&master_kek, &wrapped_by_password)?;
    if !keys_match(active_dek, &unwrapped) {
        return Err("The master password is incorrect.".into());
    }

    let mut recovery_salt = [0u8; 16];
    OsRng.fill_bytes(&mut recovery_salt);
    let mut answer_key_input = normalized_answers.to_string();
    let recovery_kek = vault_crypto::derive_key(&mut answer_key_input, &recovery_salt)?;
    let wrapped_by_recovery = vault_crypto::encrypt_bytes(&recovery_kek, &active_dek[..])?;
    let changed = database::open(&app)?
        .execute(
            "UPDATE vault_config
             SET recovery_salt=?1,wrapped_dek_by_recovery=?2,
                 recovery_failures=0,recovery_locked_until=0
             WHERE id=1 AND key_version=1",
            params![BASE64.encode(recovery_salt), wrapped_by_recovery],
        )
        .map_err(|error| format!("Could not update Vault recovery answers: {error}"))?;
    if changed != 1 {
        return Err("Vault recovery metadata is unavailable.".into());
    }
    Ok(())
}

#[tauri::command]
pub(crate) fn recover_with_fresh_vault(
    app: AppHandle,
    state: State<'_, VaultKey>,
) -> Result<(), String> {
    let mut session = state
        .0
        .lock()
        .map_err(|_| "Vault state is unavailable.".to_string())?;
    if session.dek.is_some() || session.pending_recovery_dek.is_some() {
        return Err("Lock the Vault before recovering with a fresh Vault.".into());
    }
    let mut connection = database::open(&app)?;
    wipe_vault_in_database(&mut connection)?;
    *session = super::VaultSession::default();
    Ok(())
}

fn wipe_vault_in_database(connection: &mut Connection) -> Result<(), String> {
    connection
        .execute_batch("PRAGMA secure_delete=ON;")
        .map_err(|error| format!("Could not enable secure Vault record deletion: {error}"))?;
    let transaction = connection
        .transaction_with_behavior(TransactionBehavior::Immediate)
        .map_err(|error| format!("Could not begin fresh Vault recovery: {error}"))?;
    transaction
        .execute("DELETE FROM vault_credentials", [])
        .map_err(|error| format!("Could not erase Vault credentials: {error}"))?;
    transaction
        .execute("DELETE FROM vault_hidden_items", [])
        .map_err(|error| format!("Could not erase hidden Vault records: {error}"))?;
    transaction
        .execute("DELETE FROM vault_config", [])
        .map_err(|error| format!("Could not erase Vault keys and settings: {error}"))?;
    transaction
        .commit()
        .map_err(|error| format!("Could not finish fresh Vault recovery: {error}"))?;
    let (busy, _, _): (i64, i64, i64) = connection
        .query_row("PRAGMA wal_checkpoint(TRUNCATE)", [], |row| {
            Ok((row.get(0)?, row.get(1)?, row.get(2)?))
        })
        .map_err(|error| format!("Could not finish clearing old Vault database data: {error}"))?;
    if busy != 0 {
        return Err("The Vault was reset, but old database pages could not be fully cleared because the database is busy.".into());
    }
    Ok(())
}

fn keys_match(left: &[u8; 32], right: &[u8; 32]) -> bool {
    left.iter()
        .zip(right)
        .fold(0u8, |difference, (left, right)| {
            difference | (*left ^ *right)
        })
        == 0
}

fn unix_time_milliseconds() -> Result<i64, String> {
    let milliseconds = std::time::SystemTime::now()
        .duration_since(std::time::UNIX_EPOCH)
        .map_err(|error| format!("Could not read the system clock: {error}"))?
        .as_millis();
    i64::try_from(milliseconds).map_err(|_| "System time is out of range.".into())
}

#[cfg(test)]
mod tests {
    use super::*;

    fn answers(birth_place: &str, favorite_song: &str, met_spouse_where: &str) -> RecoveryAnswers {
        RecoveryAnswers {
            birth_place: birth_place.into(),
            favorite_song: favorite_song.into(),
            met_spouse_where: met_spouse_where.into(),
        }
    }

    #[test]
    fn normalization_trims_collapses_lowercases_and_escapes_delimiters() {
        let mut answers = answers("  New   YORK ", "Song | Title", "  at  Home  ");
        let normalized = normalize_recovery_answers(&mut answers).unwrap();
        assert_eq!(normalized.as_str(), "new york|song \\| title|at home");
    }

    #[test]
    fn normalization_rejects_an_empty_answer() {
        let mut answers = answers("birthplace", " ", "meeting place");
        assert!(normalize_recovery_answers(&mut answers).is_err());
    }

    #[test]
    fn fresh_vault_wipe_removes_records_keys_and_attempt_history() {
        let mut connection = Connection::open_in_memory().unwrap();
        connection
            .execute_batch(
                "CREATE TABLE vault_config(
                     id INTEGER PRIMARY KEY,
                     recovery_failures INTEGER NOT NULL DEFAULT 0,
                     recovery_locked_until INTEGER NOT NULL DEFAULT 0
                 );
                 CREATE TABLE vault_credentials(id TEXT PRIMARY KEY, encrypted_data TEXT NOT NULL);
                 CREATE TABLE vault_hidden_items(id TEXT PRIMARY KEY, encrypted_data TEXT NOT NULL);
                 INSERT INTO vault_config VALUES(1,19,999999);
                 INSERT INTO vault_credentials VALUES('credential','ciphertext');
                 INSERT INTO vault_hidden_items VALUES('hidden','ciphertext');",
            )
            .unwrap();
        wipe_vault_in_database(&mut connection).unwrap();
        let remaining: i64 = connection
            .query_row(
                "SELECT (SELECT COUNT(*) FROM vault_config)
                      +(SELECT COUNT(*) FROM vault_credentials)
                      +(SELECT COUNT(*) FROM vault_hidden_items)",
                [],
                |row| row.get(0),
            )
            .unwrap();
        assert_eq!(remaining, 0);
    }
}
