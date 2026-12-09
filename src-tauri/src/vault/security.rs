use base64::{Engine as _, engine::general_purpose::STANDARD as BASE64};
use rand::{RngCore, rngs::OsRng};
use rusqlite::params;
use tauri::{AppHandle, State};
use zeroize::Zeroizing;

use super::{
    VaultConfig, VaultKey, VaultSession, VaultStatus, database, load_vault_config,
    migration::{migrate_legacy_vault, migrate_unencrypted_hidden_items},
    recovery::RecoveryAnswers,
    recovery::normalize_recovery_answers,
    set_unlocked_dek, validate_password, vault_crypto,
};

#[tauri::command]
pub(crate) fn get_vault_status(
    app: AppHandle,
    state: State<'_, VaultKey>,
) -> Result<VaultStatus, String> {
    let config = load_vault_config(&app)?;
    let unlocked = state
        .0
        .lock()
        .map_err(|_| "Vault state is unavailable.".to_string())?
        .dek
        .is_some();
    Ok(status_from_config(config, unlocked))
}

fn status_from_config(config: Option<VaultConfig>, unlocked: bool) -> VaultStatus {
    let configured = config.is_some();
    let migration_required = config
        .as_ref()
        .is_some_and(|config| config.key_version == 0);
    let recovery_configured = config.as_ref().is_some_and(|config| {
        config.key_version == 1
            && config.recovery_salt.is_some()
            && config.wrapped_dek_by_recovery.is_some()
    });
    let failed_attempts = config
        .as_ref()
        .map_or(0, |config| config.recovery_failed_attempts);
    let recovery_locked_until = config
        .as_ref()
        .map_or(0, |config| config.recovery_locked_until);
    VaultStatus {
        configured,
        unlocked,
        recovery_configured,
        migration_required,
        failed_attempts,
        recovery_locked_until,
    }
}

#[tauri::command]
pub(crate) fn create_vault(
    app: AppHandle,
    state: State<'_, VaultKey>,
    password: String,
    mut recovery_answers: RecoveryAnswers,
) -> Result<(), String> {
    let mut password = Zeroizing::new(password);
    validate_password(&mut password, true)?;
    if load_vault_config(&app)?.is_some() {
        return Err("The Vault is already set up.".into());
    }
    let normalized_answers = normalize_recovery_answers(&mut recovery_answers)?;
    let mut master_salt = [0u8; 16];
    let mut recovery_salt = [0u8; 16];
    let mut dek = Zeroizing::new([0u8; 32]);
    OsRng.fill_bytes(&mut master_salt);
    OsRng.fill_bytes(&mut recovery_salt);
    OsRng.fill_bytes(&mut dek[..]);

    let master_kek = vault_crypto::derive_key(&mut password, &master_salt)?;
    let mut recovery_key_input = normalized_answers.to_string();
    let recovery_kek = vault_crypto::derive_key(&mut recovery_key_input, &recovery_salt)?;
    let wrapped_by_password = vault_crypto::encrypt_bytes(&master_kek, &dek[..])?;
    let wrapped_by_recovery = vault_crypto::encrypt_bytes(&recovery_kek, &dek[..])?;
    let connection = database::open(&app)?;
    connection
        .execute(
            "INSERT INTO vault_config(
                 id,salt,check_value,key_version,master_salt,wrapped_dek_by_password,
                 recovery_salt,wrapped_dek_by_recovery,recovery_failures,recovery_locked_until
             ) VALUES(1,'','',1,?1,?2,?3,?4,0,0)",
            params![
                BASE64.encode(master_salt),
                wrapped_by_password,
                BASE64.encode(recovery_salt),
                wrapped_by_recovery
            ],
        )
        .map_err(|error| format!("Could not create the Vault: {error}"))?;

    let mut session = state
        .0
        .lock()
        .map_err(|_| "Vault state is unavailable.".to_string())?;
    session.dek = Some(dek);
    session.pending_recovery_dek = None;
    Ok(())
}

#[tauri::command]
pub(crate) fn unlock_vault(
    app: AppHandle,
    state: State<'_, VaultKey>,
    password: String,
    mut recovery_answers: Option<RecoveryAnswers>,
) -> Result<(), String> {
    let mut password = Zeroizing::new(password);
    validate_password(&mut password, false)?;
    {
        let mut session = state
            .0
            .lock()
            .map_err(|_| "Vault state is unavailable.".to_string())?;
        *session = VaultSession::default();
    }
    let config = load_vault_config(&app)?.ok_or("Set up the Vault before unlocking it.")?;
    if config.key_version == 0 {
        let answers = recovery_answers
            .as_mut()
            .ok_or("Set recovery answers to migrate this Vault before unlocking it.")?;
        let dek = migrate_legacy_vault(&app, &password, answers)?;
        return set_unlocked_dek(&state, dek);
    }
    if config.key_version != 1 {
        return Err("This Vault uses an unsupported encryption format.".into());
    }
    let master_salt = decode_salt(
        config
            .master_salt
            .ok_or("Vault master key metadata is unavailable.")?,
    )?;
    let wrapped_dek = config
        .wrapped_dek_by_password
        .ok_or("Vault master key metadata is unavailable.")?;
    let mut password_copy = Zeroizing::new(password.to_string());
    let kek = vault_crypto::derive_key(&mut password_copy, &master_salt)?;
    let dek = vault_crypto::unwrap_dek(&kek, &wrapped_dek)
        .map_err(|_| "The master password is incorrect.".to_string())?;
    migrate_unencrypted_hidden_items(&app, &dek)?;
    set_unlocked_dek(&state, dek)
}

#[tauri::command]
pub(crate) fn lock_vault(state: State<'_, VaultKey>) -> Result<(), String> {
    *state
        .0
        .lock()
        .map_err(|_| "Vault state is unavailable.".to_string())? = VaultSession::default();
    Ok(())
}

fn decode_salt(encoded: String) -> Result<Vec<u8>, String> {
    BASE64
        .decode(encoded)
        .map_err(|_| "Vault key metadata is invalid.".to_string())
}
