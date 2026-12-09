use std::{
    fs,
    path::{Path, PathBuf},
};

use rand::{RngCore, rngs::OsRng};

use super::file_crypto::{self, FileManifestEntry};

struct InstalledPath {
    source: PathBuf,
    target: PathBuf,
    backup: PathBuf,
}

pub(super) struct PreparedReplacement {
    source: PathBuf,
    target: PathBuf,
    stage: PathBuf,
    pub encrypted_files: Vec<FileManifestEntry>,
}

pub(super) struct InstalledReplacement {
    path: InstalledPath,
    pub encrypted_files: Vec<FileManifestEntry>,
}

pub(super) fn prepare_encrypted_path(
    source: &Path,
    target: &Path,
    key: &[u8; 32],
) -> Result<PreparedReplacement, String> {
    let stage = temporary_sibling(target, "stage")?;
    let encrypted_files = match file_crypto::encrypt_tree(source, &stage, key) {
        Ok(files) => files,
        Err(error) => return Err(cleanup_stage(&stage, error)),
    };
    Ok(PreparedReplacement {
        source: source.to_path_buf(),
        target: target.to_path_buf(),
        stage,
        encrypted_files,
    })
}

pub(super) fn install_prepared(
    prepared: PreparedReplacement,
) -> Result<InstalledReplacement, String> {
    let mut installed = match install_staged(&prepared.source, &prepared.stage, &prepared.target) {
        Ok(path) => path,
        Err(error) => return Err(cleanup_stage(&prepared.stage, error)),
    };
    installed.encrypted_files = prepared.encrypted_files;
    Ok(installed)
}

pub(super) fn cleanup_prepared(prepared: PreparedReplacement) -> Result<(), String> {
    remove_any(&prepared.stage).map_err(|error| {
        io_error(
            "Could not clean up temporary encrypted data",
            &prepared.stage,
            error,
        )
    })
}

pub(super) fn rollback_prepared(installed: InstalledReplacement) -> Result<(), String> {
    rollback_install(installed.path)
}

#[cfg(windows)]
pub(super) fn rollback_prepared_with_error(
    installed: InstalledReplacement,
    cause: String,
) -> String {
    match rollback_prepared(installed) {
        Ok(()) => cause,
        Err(error) => format!("{cause} {error}"),
    }
}

pub(super) fn discard_committed_backup(installed: InstalledReplacement) -> Result<(), String> {
    remove_any(&installed.path.backup).map_err(|error| {
        io_error(
            "Could not remove a temporary plaintext backup",
            &installed.path.backup,
            error,
        )
    })
}

pub(super) fn install_staged(
    source: &Path,
    stage: &Path,
    target: &Path,
) -> Result<InstalledReplacement, String> {
    if source != target && path_exists(target)? {
        return Err("The target path is already occupied.".into());
    }
    let backup = temporary_sibling(source, "backup")?;
    fs::rename(source, &backup)
        .map_err(|error| io_error("Could not prepare a safe item replacement", source, error))?;
    if source != target {
        match path_exists(target) {
            Ok(false) => {}
            Ok(true) => {
                return Err(restore_backup(
                    &backup,
                    source,
                    "The target path became occupied.",
                ));
            }
            Err(error) => return Err(restore_backup(&backup, source, &error)),
        }
    }
    if let Err(error) = fs::rename(stage, target) {
        return Err(restore_backup(
            &backup,
            source,
            &format!("Could not install the prepared item: {error}"),
        ));
    }
    Ok(InstalledReplacement {
        path: InstalledPath {
            source: source.to_path_buf(),
            target: target.to_path_buf(),
            backup,
        },
        encrypted_files: Vec::new(),
    })
}

fn restore_backup(backup: &Path, source: &Path, cause: &str) -> String {
    match fs::rename(backup, source) {
        Ok(()) => cause.to_string(),
        Err(error) => format!(
            "{cause} The original item remains at {}: {error}",
            backup.display()
        ),
    }
}

fn rollback_install(installed: InstalledPath) -> Result<(), String> {
    remove_any(&installed.target).map_err(|error| {
        format!(
            "Could not remove the prepared item at {}: {error}",
            installed.target.display()
        )
    })?;
    fs::rename(&installed.backup, &installed.source).map_err(|error| {
        format!(
            "Could not restore the original item from {}: {error}",
            installed.backup.display()
        )
    })
}

pub(super) fn cleanup_stage(stage: &Path, cause: String) -> String {
    match remove_any(stage) {
        Ok(()) => cause,
        Err(error) => format!(
            "{cause} Temporary data remains at {}: {error}",
            stage.display()
        ),
    }
}

pub(super) fn temporary_sibling(path: &Path, purpose: &str) -> Result<PathBuf, String> {
    let parent = path
        .parent()
        .ok_or("The selected item has no parent folder.")?;
    for _ in 0..8 {
        let mut random = [0u8; 16];
        OsRng.fill_bytes(&mut random);
        let token: String = random.iter().map(|byte| format!("{byte:02x}")).collect();
        let candidate = parent.join(format!(".timeless-vault-{purpose}-{token}"));
        if !path_exists(&candidate)? {
            return Ok(candidate);
        }
    }
    Err("Could not reserve a temporary path for Vault file processing.".into())
}

pub(super) fn path_exists(path: &Path) -> Result<bool, String> {
    match fs::symlink_metadata(path) {
        Ok(_) => Ok(true),
        Err(error) if error.kind() == std::io::ErrorKind::NotFound => Ok(false),
        Err(error) => Err(io_error("Could not inspect a path", path, error)),
    }
}

fn remove_any(path: &Path) -> std::io::Result<()> {
    match fs::symlink_metadata(path) {
        Ok(metadata) if metadata.is_dir() => fs::remove_dir_all(path),
        Ok(_) => fs::remove_file(path),
        Err(error) if error.kind() == std::io::ErrorKind::NotFound => Ok(()),
        Err(error) => Err(error),
    }
}

pub(super) fn io_error(action: &str, path: &Path, error: std::io::Error) -> String {
    format!("{action} at {}: {error}", path.display())
}
