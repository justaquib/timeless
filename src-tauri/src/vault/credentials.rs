use std::time::{SystemTime, UNIX_EPOCH};

use rusqlite::params;
use serde::{Deserialize, Serialize};
use tauri::{AppHandle, State};
use zeroize::{Zeroize, Zeroizing};

use super::{VaultKey, validate_id, with_key};
use crate::database;

const MAX_SECRET_FIELD_BYTES: usize = 16_384;

#[derive(Deserialize, Serialize)]
#[serde(rename_all = "camelCase")]
pub(crate) struct VaultCredential {
    pub id: String,
    pub title: String,
    pub username: String,
    pub password: String,
    pub website: String,
    pub notes: String,
    pub updated_at: u64,
}

impl Drop for VaultCredential {
    fn drop(&mut self) {
        self.title.zeroize();
        self.password.zeroize();
        self.username.zeroize();
        self.website.zeroize();
        self.notes.zeroize();
    }
}

fn validate_credential(credential: &VaultCredential) -> Result<(), String> {
    if credential.title.trim().is_empty() {
        return Err("Give this credential a name.".into());
    }
    if credential.title.chars().count() > 256
        || credential.username.len() > MAX_SECRET_FIELD_BYTES
        || credential.password.len() > MAX_SECRET_FIELD_BYTES
        || credential.website.len() > MAX_SECRET_FIELD_BYTES
        || credential.notes.len() > MAX_SECRET_FIELD_BYTES
    {
        return Err("A credential field is too long.".into());
    }
    if credential.password.is_empty() {
        return Err("Enter a password or secret.".into());
    }
    validate_id(&credential.id)
}

#[tauri::command]
pub(crate) fn list_vault_credentials(
    app: AppHandle,
    state: State<'_, VaultKey>,
) -> Result<Vec<VaultCredential>, String> {
    with_key(&state, |key| {
        let connection = database::open(&app)?;
        let mut statement = connection
            .prepare("SELECT id, encrypted_data FROM vault_credentials")
            .map_err(|error| format!("Could not read Vault credentials: {error}"))?;
        let rows = statement
            .query_map([], |row| {
                Ok((row.get::<_, String>(0)?, row.get::<_, String>(1)?))
            })
            .map_err(|error| format!("Could not read Vault credentials: {error}"))?;
        let mut credentials = Vec::new();
        for row in rows {
            let (id, encrypted) =
                row.map_err(|error| format!("Could not read a Vault credential: {error}"))?;
            let plaintext = super::vault_crypto::decrypt(key, &encrypted)?;
            let credential: VaultCredential = serde_json::from_str(&plaintext)
                .map_err(|error| format!("A Vault credential is invalid: {error}"))?;
            if credential.id != id {
                return Err(
                    "A Vault credential identifier does not match its encrypted data.".into(),
                );
            }
            credentials.push(credential);
        }
        credentials.sort_by(|left, right| right.updated_at.cmp(&left.updated_at));
        Ok(credentials)
    })
}

#[tauri::command]
pub(crate) fn save_vault_credential(
    app: AppHandle,
    state: State<'_, VaultKey>,
    mut credential: VaultCredential,
) -> Result<(), String> {
    validate_credential(&credential)?;
    if credential.title.trim() != credential.title {
        credential.title = credential.title.trim().to_string();
    }
    credential.updated_at = SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .map_err(|error| format!("Could not timestamp the credential: {error}"))?
        .as_millis() as u64;
    let serialized = Zeroizing::new(
        serde_json::to_string(&credential)
            .map_err(|error| format!("Could not encode the credential: {error}"))?,
    );
    with_key(&state, |key| {
        let encrypted = super::vault_crypto::encrypt(key, &serialized)?;
        database::open(&app)?
            .execute(
                "INSERT INTO vault_credentials(id,encrypted_data) VALUES(?1,?2) ON CONFLICT(id) DO UPDATE SET encrypted_data=excluded.encrypted_data",
                params![credential.id.as_str(), encrypted],
            )
            .map_err(|error| format!("Could not save the Vault credential: {error}"))?;
        Ok(())
    })
}

#[tauri::command]
pub(crate) fn delete_vault_credential(
    app: AppHandle,
    state: State<'_, VaultKey>,
    id: String,
) -> Result<(), String> {
    validate_id(&id)?;
    with_key(&state, |_| {
        database::open(&app)?
            .execute("DELETE FROM vault_credentials WHERE id=?1", [id])
            .map_err(|error| format!("Could not delete the Vault credential: {error}"))?;
        Ok(())
    })
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn validation_rejects_empty_secrets_and_invalid_ids() {
        let mut credential = VaultCredential {
            id: "0123456789abcdef0123456789abcdef".into(),
            title: "Mail account".into(),
            username: "user".into(),
            password: "".into(),
            website: String::new(),
            notes: String::new(),
            updated_at: 0,
        };
        assert!(validate_credential(&credential).is_err());
        credential.password = "secret".into();
        assert!(validate_credential(&credential).is_ok());
        credential.id = "../bad".into();
        assert!(validate_credential(&credential).is_err());
    }
}
