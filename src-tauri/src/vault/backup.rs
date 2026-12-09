use base64::{Engine as _, engine::general_purpose::STANDARD as BASE64};
use std::{
    fs::{self, OpenOptions},
    io::Write,
    path::Path,
};

#[cfg(unix)]
use std::os::unix::fs::{OpenOptionsExt, PermissionsExt};

use tauri::{AppHandle, State};
use tauri_plugin_dialog::DialogExt;
use zeroize::Zeroizing;

use super::VaultKey;

#[tauri::command]
pub(crate) fn save_master_password_backup(
    app: AppHandle,
    state: State<'_, VaultKey>,
    password: String,
) -> Result<bool, String> {
    let password = Zeroizing::new(password);
    if password.is_empty() {
        return Err("There is no master password to save.".into());
    }
    if state
        .0
        .lock()
        .map_err(|_| "Vault state is unavailable.".to_string())?
        .dek
        .is_none()
    {
        return Err("Unlock the Vault before saving its master password.".into());
    }
    verify_master_password(&app, &password)?;

    let Some(selected) = app
        .dialog()
        .file()
        .set_title("Save an unencrypted Vault password backup")
        .set_file_name("timeless-vault-master-password.txt")
        .add_filter("Plain text", &["txt"])
        .blocking_save_file()
    else {
        return Ok(false);
    };
    let path = selected
        .into_path()
        .map_err(|error| format!("Could not read the backup path: {error}"))?;
    write_password_file(&path, password.as_bytes())?;
    Ok(true)
}

fn verify_master_password(app: &AppHandle, password: &str) -> Result<(), String> {
    let config =
        super::load_vault_config(app)?.ok_or("Set up the Vault before saving a backup.")?;
    if config.key_version != 1 {
        return Err("Migrate the Vault before saving a master password backup.".into());
    }
    let salt = BASE64
        .decode(
            config
                .master_salt
                .ok_or("Vault master key metadata is unavailable.")?,
        )
        .map_err(|_| "Vault configuration is invalid.".to_string())?;
    let wrapped_dek = config
        .wrapped_dek_by_password
        .ok_or("Vault master key metadata is unavailable.")?;
    let mut password_copy = Zeroizing::new(password.to_string());
    let key = super::vault_crypto::derive_key(&mut password_copy, &salt)?;
    super::vault_crypto::unwrap_dek(&key, &wrapped_dek)
        .map_err(|_| "The master password does not match the Vault.".to_string())?;
    Ok(())
}

fn write_password_file(path: &Path, password: &[u8]) -> Result<(), String> {
    match fs::symlink_metadata(path) {
        Ok(metadata) if metadata.file_type().is_symlink() || !metadata.is_file() => {
            return Err("Choose a regular file for the password backup.".into());
        }
        Ok(_) => {}
        Err(error) if error.kind() == std::io::ErrorKind::NotFound => {}
        Err(error) => return Err(format!("Could not inspect the backup file: {error}")),
    }

    let mut options = OpenOptions::new();
    options.write(true).create(true);
    #[cfg(unix)]
    options.mode(0o600);
    let mut file = options
        .open(path)
        .map_err(|error| format!("Could not open the backup file: {error}"))?;

    #[cfg(unix)]
    {
        let mut permissions = file
            .metadata()
            .map_err(|error| format!("Could not secure the backup file: {error}"))?
            .permissions();
        permissions.set_mode(0o600);
        file.set_permissions(permissions)
            .map_err(|error| format!("Could not secure the backup file: {error}"))?;
    }

    file.set_len(0)
        .map_err(|error| format!("Could not prepare the backup file: {error}"))?;
    file.write_all(password)
        .map_err(|error| format!("Could not write the backup file: {error}"))?;
    file.sync_all()
        .map_err(|error| format!("Could not finish saving the backup file: {error}"))?;
    Ok(())
}

#[cfg(test)]
mod tests {
    use std::time::{SystemTime, UNIX_EPOCH};

    use super::write_password_file;

    #[test]
    fn writes_a_plaintext_backup_with_private_unix_permissions() {
        let timestamp = SystemTime::now()
            .duration_since(UNIX_EPOCH)
            .unwrap()
            .as_nanos();
        let path = std::env::temp_dir().join(format!(
            "timeless-vault-password-backup-{}-{timestamp}.txt",
            std::process::id()
        ));
        let password = b"unit-test-master-password";

        write_password_file(&path, password).unwrap();
        assert_eq!(std::fs::read(&path).unwrap(), password);
        #[cfg(unix)]
        {
            use std::os::unix::fs::PermissionsExt;

            assert_eq!(
                std::fs::metadata(&path).unwrap().permissions().mode() & 0o777,
                0o600,
            );
        }
        std::fs::remove_file(path).unwrap();
    }
}
