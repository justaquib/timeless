use std::{
    fs,
    path::PathBuf,
    time::{SystemTime, UNIX_EPOCH},
};

use super::*;

fn test_directory() -> PathBuf {
    let timestamp = SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .unwrap()
        .as_nanos();
    std::env::temp_dir().join(format!(
        "timeless-vault-file-crypto-{}-{timestamp}",
        std::process::id()
    ))
}

#[test]
fn encrypted_tree_round_trips_nested_and_empty_files() {
    let root = test_directory();
    let source = root.join("source");
    let stage = root.join("encrypted");
    let restored = root.join("restored");
    fs::create_dir_all(source.join("nested")).unwrap();
    let contents = vec![0x5au8; CHUNK_SIZE * 2 + 17];
    fs::write(source.join("nested/data.bin"), &contents).unwrap();
    fs::write(source.join("empty.txt"), []).unwrap();
    let key = [31u8; 32];

    let manifest = encrypt_tree(&source, &stage, &key).unwrap();
    assert_eq!(manifest.len(), 2);
    let encrypted = fs::read(stage.join("nested/data.bin")).unwrap();
    assert!(encrypted.starts_with(FILE_MAGIC));
    assert!(!encrypted.windows(8).any(|window| window == [0x5a; 8]));

    decrypt_tree(&stage, &restored, &key, &manifest).unwrap();
    assert_eq!(
        fs::read(restored.join("nested/data.bin")).unwrap(),
        contents
    );
    assert_eq!(
        fs::read(restored.join("empty.txt")).unwrap(),
        Vec::<u8>::new()
    );
    fs::remove_dir_all(root).unwrap();
}

#[test]
fn modified_encrypted_chunks_are_rejected() {
    let root = test_directory();
    let source = root.join("source.bin");
    let stage = root.join("encrypted.bin");
    let restored = root.join("restored.bin");
    fs::create_dir_all(&root).unwrap();
    fs::write(&source, "private file contents").unwrap();
    let key = [19u8; 32];
    let manifest = encrypt_tree(&source, &stage, &key).unwrap();
    let mut encrypted = fs::read(&stage).unwrap();
    *encrypted.last_mut().unwrap() ^= 1;
    fs::write(&stage, encrypted).unwrap();

    assert!(decrypt_tree(&stage, &restored, &key, &manifest).is_err());
    fs::remove_dir_all(root).unwrap();
}
