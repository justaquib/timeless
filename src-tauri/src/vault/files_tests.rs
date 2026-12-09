use std::{
    fs,
    path::{Path, PathBuf},
    time::{SystemTime, UNIX_EPOCH},
};

use super::*;

fn test_directory() -> PathBuf {
    let timestamp = SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .unwrap()
        .as_nanos();
    std::env::temp_dir().join(format!(
        "timeless-vault-files-{}-{timestamp}",
        std::process::id()
    ))
}

#[cfg(unix)]
#[test]
fn hiding_encrypts_file_contents_and_restore_recovers_them() {
    let root = test_directory();
    let app_data = root.join("app-data");
    let source = root.join("report.txt");
    let original = b"private file contents";
    let key = [47u8; 32];
    fs::create_dir_all(&app_data).unwrap();
    fs::write(&source, original).unwrap();

    let hidden = hide_selected_path(source.to_str().unwrap(), &app_data, &key).unwrap();
    let encrypted = fs::read(&hidden.stored_path).unwrap();
    assert_ne!(encrypted, original);
    assert!(!source.exists());
    let restored = restore_path(
        &hidden.original_path,
        &hidden.stored_path,
        hidden.was_hidden,
        &hidden.encrypted_files,
        true,
        &key,
    )
    .unwrap()
    .unwrap();
    super::super::file_ops::discard_committed_backup(restored).unwrap();
    assert_eq!(fs::read(&source).unwrap(), original);

    fs::remove_dir_all(root).unwrap();
}

#[cfg(unix)]
#[test]
fn hiding_a_folder_encrypts_nested_files_and_preserves_empty_directories() {
    let root = test_directory();
    let app_data = root.join("app-data");
    let source = root.join("archive");
    let nested = source.join("nested");
    let empty = source.join("empty");
    let key = [29u8; 32];
    fs::create_dir_all(&app_data).unwrap();
    fs::create_dir_all(&nested).unwrap();
    fs::create_dir_all(&empty).unwrap();
    fs::write(nested.join("secret.txt"), "private folder content").unwrap();

    let hidden = hide_selected_path(source.to_str().unwrap(), &app_data, &key).unwrap();
    let stored = Path::new(&hidden.stored_path);
    let encrypted = fs::read(stored.join("nested/secret.txt")).unwrap();
    assert_ne!(encrypted, b"private folder content");
    let restored = restore_path(
        &hidden.original_path,
        &hidden.stored_path,
        hidden.was_hidden,
        &hidden.encrypted_files,
        true,
        &key,
    )
    .unwrap()
    .unwrap();
    super::super::file_ops::discard_committed_backup(restored).unwrap();
    assert_eq!(
        fs::read_to_string(source.join("nested/secret.txt")).unwrap(),
        "private folder content"
    );
    assert!(source.join("empty").is_dir());
    fs::remove_dir_all(root).unwrap();
}

#[cfg(unix)]
#[test]
fn hiding_app_data_or_its_parent_is_rejected() {
    let root = test_directory();
    let app_data = root.join("app-data");
    fs::create_dir_all(&app_data).unwrap();
    let key = [13u8; 32];
    assert!(hide_selected_path(root.to_str().unwrap(), &app_data, &key).is_err());
    fs::remove_dir_all(root).unwrap();
}

#[cfg(unix)]
#[test]
fn already_hidden_paths_keep_their_name_after_decryption() {
    let root = test_directory();
    let app_data = root.join("app-data");
    let source = root.join(".existing");
    fs::create_dir_all(&app_data).unwrap();
    fs::write(&source, "private file").unwrap();
    let key = [61u8; 32];

    let hidden = hide_selected_path(source.to_str().unwrap(), &app_data, &key).unwrap();
    assert!(hidden.was_hidden);
    assert_eq!(hidden.original_path, hidden.stored_path);
    let restored = restore_path(
        &hidden.original_path,
        &hidden.stored_path,
        hidden.was_hidden,
        &hidden.encrypted_files,
        true,
        &key,
    )
    .unwrap()
    .unwrap();
    super::super::file_ops::discard_committed_backup(restored).unwrap();
    assert_eq!(fs::read_to_string(&source).unwrap(), "private file");
    fs::remove_dir_all(root).unwrap();
}

#[cfg(unix)]
#[test]
fn failed_filesystem_commit_can_restore_the_original_plaintext_item() {
    let root = test_directory();
    let source = root.join("document.txt");
    let original = b"original content";
    let key = [73u8; 32];
    fs::create_dir_all(&root).unwrap();
    fs::write(&source, original).unwrap();

    let prepared = super::super::file_ops::prepare_encrypted_path(&source, &source, &key).unwrap();
    let installed = super::super::file_ops::install_prepared(prepared).unwrap();
    assert_ne!(fs::read(&source).unwrap(), original);
    super::super::file_ops::rollback_prepared(installed).unwrap();
    assert_eq!(fs::read(&source).unwrap(), original);

    fs::remove_dir_all(root).unwrap();
}

#[cfg(unix)]
#[test]
fn failed_record_deletion_rolls_restored_content_back_to_encrypted_storage() {
    let root = test_directory();
    let app_data = root.join("app-data");
    let source = root.join("document.txt");
    let key = [101u8; 32];
    fs::create_dir_all(&app_data).unwrap();
    fs::write(&source, "private data").unwrap();

    let hidden = hide_selected_path(source.to_str().unwrap(), &app_data, &key).unwrap();
    let original_path = hidden.original_path.clone();
    let stored_path = hidden.stored_path.clone();
    let encrypted_files = hidden.encrypted_files.clone();
    let was_hidden = hidden.was_hidden;
    super::super::file_ops::discard_committed_backup(hidden.installed).unwrap();
    let encrypted_snapshot = fs::read(&stored_path).unwrap();

    let restored = restore_path(
        &original_path,
        &stored_path,
        was_hidden,
        &encrypted_files,
        true,
        &key,
    )
    .unwrap();
    assert_eq!(fs::read_to_string(&source).unwrap(), "private data");

    assert_eq!(
        rollback_restored_item(restored, "database failure".into()),
        "database failure"
    );
    assert!(!source.exists());
    assert_eq!(fs::read(&stored_path).unwrap(), encrypted_snapshot);
    fs::remove_dir_all(root).unwrap();
}

#[cfg(unix)]
#[test]
fn corrupted_hidden_content_stays_encrypted_when_restore_fails() {
    let root = test_directory();
    let app_data = root.join("app-data");
    let source = root.join("document.txt");
    fs::create_dir_all(&app_data).unwrap();
    fs::write(&source, "private data").unwrap();
    let key = [89u8; 32];
    let hidden = hide_selected_path(source.to_str().unwrap(), &app_data, &key).unwrap();
    let stored = Path::new(&hidden.stored_path);
    let mut ciphertext = fs::read(stored).unwrap();
    *ciphertext.last_mut().unwrap() ^= 1;
    fs::write(stored, &ciphertext).unwrap();

    assert!(
        restore_path(
            &hidden.original_path,
            &hidden.stored_path,
            hidden.was_hidden,
            &hidden.encrypted_files,
            true,
            &key,
        )
        .is_err()
    );
    assert_eq!(fs::read(stored).unwrap(), ciphertext);
    assert!(!source.exists());
    fs::remove_dir_all(root).unwrap();
}
