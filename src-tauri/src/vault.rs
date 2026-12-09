pub(crate) mod backup;
pub(crate) mod credentials;
#[path = "vault/file_crypto.rs"]
mod file_crypto;
#[path = "vault/file_ops.rs"]
mod file_ops;
#[path = "vault/files.rs"]
mod files;
pub(crate) mod migration;
pub(crate) mod recovery;
pub(crate) mod security;
#[path = "vault/crypto.rs"]
mod vault_crypto;

use std::time::{SystemTime, UNIX_EPOCH};

use rand::{RngCore, rngs::OsRng};
use rusqlite::{OptionalExtension, params};
use serde::{Deserialize, Serialize};
use tauri::{AppHandle, Manager, State};
use tauri_plugin_dialog::DialogExt;
use zeroize::{Zeroize, Zeroizing};

use crate::database;
use file_crypto::FileManifestEntry;

pub(crate) const VERIFIER: &str = "timeless-vault-check-v1";
pub(crate) const MIN_PASSWORD_CHARACTERS: usize = 12;
pub(crate) const MAX_PASSWORD_BYTES: usize = 1024;

pub(crate) struct VaultSession {
    pub(crate) dek: Option<Zeroizing<[u8; 32]>>,
    pub(crate) pending_recovery_dek: Option<Zeroizing<[u8; 32]>>,
}

impl Default for VaultSession {
    fn default() -> Self {
        Self {
            dek: None,
            pending_recovery_dek: None,
        }
    }
}

pub(crate) struct VaultKey(pub(crate) std::sync::Mutex<VaultSession>);

impl Default for VaultKey {
    fn default() -> Self {
        Self(std::sync::Mutex::new(VaultSession::default()))
    }
}

pub(crate) struct VaultConfig {
    pub(crate) key_version: i64,
    pub(crate) legacy_salt: String,
    pub(crate) legacy_check_value: String,
    pub(crate) master_salt: Option<String>,
    pub(crate) wrapped_dek_by_password: Option<String>,
    pub(crate) recovery_salt: Option<String>,
    pub(crate) wrapped_dek_by_recovery: Option<String>,
    pub(crate) recovery_failed_attempts: u32,
    pub(crate) recovery_locked_until: i64,
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub(crate) struct VaultStatus {
    configured: bool,
    unlocked: bool,
    recovery_configured: bool,
    migration_required: bool,
    failed_attempts: u32,
    recovery_locked_until: i64,
}

#[derive(Deserialize, Serialize)]
#[serde(rename_all = "camelCase")]
pub(crate) struct HiddenItem {
    id: String,
    name: String,
    kind: String,
    #[serde(alias = "original_path")]
    original_path: String,
    #[serde(alias = "stored_path")]
    stored_path: String,
    #[serde(alias = "was_hidden")]
    was_hidden: bool,
    #[serde(alias = "updated_at")]
    updated_at: u64,
}

#[derive(Deserialize, Serialize)]
#[serde(rename_all = "camelCase")]
pub(super) struct StoredHiddenItem {
    #[serde(flatten)]
    pub(super) item: HiddenItem,
    #[serde(default)]
    pub(super) content_encrypted: bool,
    #[serde(default)]
    pub(super) encrypted_files: Vec<FileManifestEntry>,
}

impl Drop for HiddenItem {
    fn drop(&mut self) {
        self.name.zeroize();
        self.original_path.zeroize();
        self.stored_path.zeroize();
    }
}

fn with_key<T>(
    state: &State<'_, VaultKey>,
    action: impl FnOnce(&[u8; 32]) -> Result<T, String>,
) -> Result<T, String> {
    let guard = state
        .0
        .lock()
        .map_err(|_| "Vault state is unavailable.".to_string())?;
    let key = guard.dek.as_ref().ok_or("Vault is locked.")?;
    action(key)
}

pub(crate) fn load_vault_config(app: &AppHandle) -> Result<Option<VaultConfig>, String> {
    database::open(app)?
        .query_row(
            "SELECT key_version,salt,check_value,master_salt,wrapped_dek_by_password,
                    recovery_salt,wrapped_dek_by_recovery,recovery_failures,recovery_locked_until
             FROM vault_config WHERE id=1",
            [],
            |row| {
                Ok(VaultConfig {
                    key_version: row.get(0)?,
                    legacy_salt: row.get(1)?,
                    legacy_check_value: row.get(2)?,
                    master_salt: row.get(3)?,
                    wrapped_dek_by_password: row.get(4)?,
                    recovery_salt: row.get(5)?,
                    wrapped_dek_by_recovery: row.get(6)?,
                    recovery_failed_attempts: row.get(7)?,
                    recovery_locked_until: row.get(8)?,
                })
            },
        )
        .optional()
        .map_err(|error| format!("Could not read Vault configuration: {error}"))
}

pub(crate) fn validate_password(password: &mut String, creating: bool) -> Result<(), String> {
    let valid = !password.is_empty()
        && password.len() <= MAX_PASSWORD_BYTES
        && (!creating || password.chars().count() >= MIN_PASSWORD_CHARACTERS);
    if !valid {
        password.zeroize();
        return Err(if creating {
            "Choose a master password with at least 12 characters.".into()
        } else {
            "Enter your master password.".into()
        });
    }
    Ok(())
}

pub(crate) fn set_unlocked_dek(
    state: &State<'_, VaultKey>,
    key: Zeroizing<[u8; 32]>,
) -> Result<(), String> {
    let mut session = state
        .0
        .lock()
        .map_err(|_| "Vault state is unavailable.".to_string())?;
    session.dek = Some(key);
    session.pending_recovery_dek = None;
    Ok(())
}

fn make_id() -> String {
    let mut bytes = [0u8; 16];
    OsRng.fill_bytes(&mut bytes);
    bytes.iter().map(|byte| format!("{byte:02x}")).collect()
}

fn validate_id(id: &str) -> Result<(), String> {
    if id.len() != 32 || !id.bytes().all(|byte| byte.is_ascii_hexdigit()) {
        return Err("Vault item identifier is invalid.".into());
    }
    Ok(())
}

#[tauri::command]
pub(crate) fn list_hidden_vault_items(
    app: AppHandle,
    state: State<'_, VaultKey>,
) -> Result<Vec<HiddenItem>, String> {
    with_key(&state, |key| {
        let connection = database::open(&app)?;
        let mut statement = connection
            .prepare("SELECT id, encrypted_data FROM vault_hidden_items")
            .map_err(|error| format!("Could not read hidden Vault items: {error}"))?;
        let rows = statement
            .query_map([], |row| {
                Ok((row.get::<_, String>(0)?, row.get::<_, String>(1)?))
            })
            .map_err(|error| format!("Could not read hidden Vault items: {error}"))?;
        let mut items = Vec::new();
        for row in rows {
            let (id, encrypted) =
                row.map_err(|error| format!("Could not read a hidden Vault item: {error}"))?;
            let plaintext = vault_crypto::decrypt(key, &encrypted)?;
            let record: StoredHiddenItem = serde_json::from_str(&plaintext)
                .map_err(|error| format!("A hidden Vault item is invalid: {error}"))?;
            if record.item.id != id {
                return Err(
                    "A hidden Vault item identifier does not match its encrypted data.".into(),
                );
            }
            items.push(record.item);
        }
        items.sort_by(|left, right| right.updated_at.cmp(&left.updated_at));
        Ok(items)
    })
}

#[tauri::command]
pub(crate) async fn pick_vault_item(
    app: AppHandle,
    state: State<'_, VaultKey>,
    kind: String,
) -> Result<Option<String>, String> {
    if state
        .0
        .lock()
        .map_err(|_| "Vault state is unavailable.".to_string())?
        .dek
        .is_none()
    {
        return Err("Unlock the Vault before selecting an item.".into());
    }
    let selected = match kind.as_str() {
        "file" => app
            .dialog()
            .file()
            .set_title("Choose a file to hide")
            .blocking_pick_file(),
        "folder" => app
            .dialog()
            .file()
            .set_title("Choose a folder to hide")
            .blocking_pick_folder(),
        _ => return Err("Choose a file or folder.".into()),
    };
    selected
        .map(|path| {
            let path = path
                .into_path()
                .map_err(|error| format!("Could not read the selected path: {error}"))?;
            path.to_str()
                .map(str::to_string)
                .ok_or_else(|| "The selected path cannot be represented as text.".into())
        })
        .transpose()
}

#[tauri::command]
pub(crate) fn hide_vault_item(
    app: AppHandle,
    state: State<'_, VaultKey>,
    path: String,
) -> Result<Option<String>, String> {
    if state
        .0
        .lock()
        .map_err(|_| "Vault state is unavailable.".to_string())?
        .dek
        .is_none()
    {
        return Err("Unlock the Vault before hiding an item.".into());
    }
    let app_data = app
        .path()
        .app_data_dir()
        .map_err(|error| format!("Could not locate application data: {error}"))?;
    let updated_at = SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .map_err(|error| format!("Could not timestamp the hidden item: {error}"))?
        .as_millis() as u64;
    with_key(&state, |key| {
        let hidden = files::hide_selected_path(&path, &app_data, key)?;
        let files::HiddenPaths {
            original_path,
            stored_path,
            name,
            kind,
            was_hidden,
            encrypted_files,
            installed,
        } = hidden;
        let record = StoredHiddenItem {
            item: HiddenItem {
                id: make_id(),
                name,
                kind,
                original_path,
                stored_path,
                was_hidden,
                updated_at,
            },
            content_encrypted: true,
            encrypted_files,
        };
        let save_result = (|| {
            let serialized = Zeroizing::new(
                serde_json::to_string(&record)
                    .map_err(|error| format!("Could not encode hidden item data: {error}"))?,
            );
            let encrypted = vault_crypto::encrypt(key, &serialized)?;
            database::open(&app)?
                .execute(
                    "INSERT INTO vault_hidden_items(id,encrypted_data) VALUES(?1,?2)",
                    params![record.item.id.as_str(), encrypted],
                )
                .map_err(|error| format!("Could not save the hidden item: {error}"))?;
            Ok(())
        })();
        if let Err(error) = save_result {
            return Err(match file_ops::rollback_prepared(installed) {
                Ok(()) => error,
                Err(restore_error) => {
                    format!("{error} The item also could not be restored: {restore_error}")
                }
            });
        }
        Ok(file_ops::discard_committed_backup(installed).err())
    })
}

#[tauri::command]
pub(crate) fn unhide_vault_item(
    app: AppHandle,
    state: State<'_, VaultKey>,
    id: String,
) -> Result<Option<String>, String> {
    validate_id(&id)?;
    with_key(&state, |key| {
        migration::migrate_unencrypted_hidden_items(&app, key)?;
        let mut connection = database::open(&app)?;
        let transaction = connection
            .transaction()
            .map_err(|error| format!("Could not begin restoring the hidden item: {error}"))?;
        let encrypted: String = transaction
            .query_row(
                "SELECT encrypted_data FROM vault_hidden_items WHERE id=?1",
                [&id],
                |row| row.get(0),
            )
            .map_err(|error| format!("Could not find the hidden item: {error}"))?;
        let plaintext = vault_crypto::decrypt(key, &encrypted)?;
        let record: StoredHiddenItem = serde_json::from_str(&plaintext)
            .map_err(|error| format!("Hidden item data is invalid: {error}"))?;
        if record.item.id != id {
            return Err("The hidden item identifier does not match its encrypted data.".into());
        }
        let restored = files::restore_path(
            &record.item.original_path,
            &record.item.stored_path,
            record.item.was_hidden,
            &record.encrypted_files,
            record.content_encrypted,
            key,
        )?;
        let changed = match transaction.execute("DELETE FROM vault_hidden_items WHERE id=?1", [&id])
        {
            Ok(changed) => changed,
            Err(error) => {
                drop(transaction);
                return Err(files::rollback_restored_item(
                    restored,
                    format!("Could not remove the Vault record: {error}"),
                ));
            }
        };
        if changed != 1 {
            drop(transaction);
            return Err(files::rollback_restored_item(
                restored,
                "The hidden item record changed while it was being restored.".into(),
            ));
        }
        if let Err(error) = transaction.commit() {
            return Err(files::rollback_restored_item(
                restored,
                format!("Could not finish restoring the Vault item: {error}"),
            ));
        }
        Ok(restored.and_then(|installed| file_ops::discard_committed_backup(installed).err()))
    })
}
