use std::{
    fs,
    path::{Path, PathBuf},
};

use super::{
    file_crypto::{self, FileManifestEntry},
    file_ops::{
        InstalledReplacement, cleanup_stage, install_prepared, install_staged, io_error,
        path_exists, prepare_encrypted_path, temporary_sibling,
    },
};

#[cfg(windows)]
use super::file_ops::rollback_prepared_with_error;
#[cfg(windows)]
use std::os::windows::process::CommandExt;
#[cfg(windows)]
use std::process::Command;

#[cfg(windows)]
const CREATE_NO_WINDOW: u32 = 0x0800_0000;

pub(super) struct HiddenPaths {
    pub original_path: String,
    pub stored_path: String,
    pub name: String,
    pub kind: String,
    pub was_hidden: bool,
    pub encrypted_files: Vec<FileManifestEntry>,
    pub installed: InstalledReplacement,
}

pub(super) fn hide_selected_path(
    path: &str,
    app_data_dir: &Path,
    key: &[u8; 32],
) -> Result<HiddenPaths, String> {
    let selected = Path::new(path);
    if !selected.is_absolute() {
        return Err("Select an absolute file or folder path.".into());
    }
    let metadata = fs::symlink_metadata(selected)
        .map_err(|error| io_error("Could not inspect the selected item", selected, error))?;
    if metadata.file_type().is_symlink() {
        return Err("Symbolic links cannot be hidden by the Vault.".into());
    }
    if !metadata.is_file() && !metadata.is_dir() {
        return Err("Select a regular file or folder.".into());
    }

    let selected = selected
        .canonicalize()
        .map_err(|error| io_error("Could not resolve the selected path", selected, error))?;
    let app_data = app_data_dir.canonicalize().map_err(|error| {
        io_error(
            "Could not resolve the application data folder",
            app_data_dir,
            error,
        )
    })?;
    if selected.starts_with(&app_data) || app_data.starts_with(&selected) {
        return Err("The application data folder and its parent folders cannot be hidden.".into());
    }

    let name = selected
        .file_name()
        .and_then(|value| value.to_str())
        .ok_or("The selected item name cannot be represented as text.")?
        .to_string();
    let kind = if metadata.is_dir() { "folder" } else { "file" }.to_string();
    let original_path = selected
        .to_str()
        .ok_or("The selected path cannot be represented as text.")?
        .to_string();
    let (stored, was_hidden) = hidden_target(&selected)?;
    let prepared = prepare_encrypted_path(&selected, &stored, key)?;
    let installed = install_prepared(prepared)?;

    #[cfg(windows)]
    if let Err(error) = set_windows_hidden(&stored, true) {
        return Err(rollback_prepared_with_error(installed, error));
    }
    let encrypted_files = installed.encrypted_files.clone();

    Ok(HiddenPaths {
        original_path,
        stored_path: stored
            .to_str()
            .ok_or("The hidden path cannot be represented as text.")?
            .to_string(),
        name,
        kind,
        was_hidden,
        encrypted_files,
        installed,
    })
}

pub(super) fn ensure_path_hidden(path: &Path) -> Result<(), String> {
    #[cfg(windows)]
    set_windows_hidden(path, true)?;
    #[cfg(not(windows))]
    let _ = path;
    Ok(())
}

pub(super) fn restore_path(
    original_path: &str,
    stored_path: &str,
    was_hidden: bool,
    encrypted_files: &[FileManifestEntry],
    content_encrypted: bool,
    key: &[u8; 32],
) -> Result<Option<InstalledReplacement>, String> {
    let original = Path::new(original_path);
    let stored = Path::new(stored_path);
    if !content_encrypted {
        restore_legacy_path(original, stored, was_hidden)?;
        return Ok(None);
    }
    if original != stored && path_exists(original)? {
        return Err("The original path is occupied; move that item before restoring.".into());
    }
    let stage = temporary_sibling(stored, "restore")?;
    if let Err(error) = file_crypto::decrypt_tree(stored, &stage, key, encrypted_files) {
        return Err(cleanup_stage(&stage, error));
    }
    let installed = match install_staged(stored, &stage, original) {
        Ok(path) => path,
        Err(error) => return Err(cleanup_stage(&stage, error)),
    };

    #[cfg(windows)]
    if let Err(error) = set_windows_hidden(original, was_hidden) {
        return Err(rollback_prepared_with_error(installed, error));
    }
    Ok(Some(installed))
}

pub(super) fn rollback_restored_item(
    restored: Option<InstalledReplacement>,
    cause: String,
) -> String {
    let Some(restored) = restored else {
        return cause;
    };
    match super::file_ops::rollback_prepared(restored) {
        Ok(()) => cause,
        Err(error) => format!("{cause} The encrypted item could not be restored: {error}"),
    }
}

#[cfg(unix)]
fn hidden_target(path: &Path) -> Result<(PathBuf, bool), String> {
    let name = path
        .file_name()
        .and_then(|value| value.to_str())
        .ok_or("The selected item name cannot be represented as text.")?;
    if name.starts_with('.') {
        Ok((path.to_path_buf(), true))
    } else {
        let parent = path
            .parent()
            .ok_or("The selected item has no parent folder.")?;
        let target = parent.join(format!(".{name}"));
        if path_exists(&target)? {
            return Err("A hidden item with that name already exists.".into());
        }
        Ok((target, false))
    }
}

#[cfg(windows)]
fn hidden_target(path: &Path) -> Result<(PathBuf, bool), String> {
    use std::os::windows::fs::MetadataExt;

    let was_hidden = fs::metadata(path)
        .map_err(|error| io_error("Could not inspect the selected item", path, error))?
        .file_attributes()
        & 0x2
        != 0;
    Ok((path.to_path_buf(), was_hidden))
}

#[cfg(not(any(unix, windows)))]
fn hidden_target(_path: &Path) -> Result<(PathBuf, bool), String> {
    Err("Hiding files is not supported on this platform.".into())
}

#[cfg(unix)]
fn restore_legacy_path(original: &Path, stored: &Path, was_hidden: bool) -> Result<(), String> {
    if was_hidden || original == stored {
        return Ok(());
    }
    if path_exists(original)? {
        return Err("The original path is occupied; move that item before restoring.".into());
    }
    fs::rename(stored, original)
        .map_err(|error| io_error("Could not restore the hidden item", stored, error))
}

#[cfg(windows)]
fn restore_legacy_path(_original: &Path, stored: &Path, was_hidden: bool) -> Result<(), String> {
    if !was_hidden {
        set_windows_hidden(stored, false)?;
    }
    Ok(())
}

#[cfg(not(any(unix, windows)))]
fn restore_legacy_path(_original: &Path, _stored: &Path, _was_hidden: bool) -> Result<(), String> {
    Err("Restoring files is not supported on this platform.".into())
}

#[cfg(windows)]
fn set_windows_hidden(path: &Path, hidden: bool) -> Result<(), String> {
    let attribute = if hidden { "+h" } else { "-h" };
    let system_root =
        std::env::var_os("SystemRoot").ok_or("Could not locate the Windows system directory.")?;
    let attrib = PathBuf::from(system_root)
        .join("System32")
        .join("attrib.exe");
    let status = Command::new(attrib)
        .creation_flags(CREATE_NO_WINDOW)
        .arg(attribute)
        .arg(path)
        .status()
        .map_err(|error| format!("Could not update the Windows hidden attribute: {error}"))?;
    if status.success() {
        Ok(())
    } else {
        Err(format!(
            "Windows could not update the hidden attribute (status {}).",
            status
        ))
    }
}

#[cfg(test)]
#[path = "files_tests.rs"]
mod tests;
