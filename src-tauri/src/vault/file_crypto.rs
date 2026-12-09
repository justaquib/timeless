use std::{
    collections::{HashMap, HashSet},
    fs::{self, File},
    io::{Read, Write},
    path::Path,
};

use serde::{Deserialize, Serialize};
use zeroize::{Zeroize, Zeroizing};

use super::vault_crypto;

const FILE_MAGIC: &[u8; 8] = b"TVLTENC1";
const CHUNK_SIZE: usize = 64 * 1024;
const NONCE_SIZE: usize = 12;
const TAG_SIZE: usize = 16;

#[derive(Clone, Deserialize, Serialize)]
#[serde(rename_all = "camelCase")]
pub(crate) struct FileManifestEntry {
    pub relative_path: String,
    pub plaintext_size: u64,
}

impl Drop for FileManifestEntry {
    fn drop(&mut self) {
        self.relative_path.zeroize();
    }
}

pub(super) fn encrypt_tree(
    source: &Path,
    target: &Path,
    key: &[u8; 32],
) -> Result<Vec<FileManifestEntry>, String> {
    let metadata = fs::symlink_metadata(source)
        .map_err(|error| io_error("Could not inspect a hidden item", source, error))?;
    let root_is_directory = metadata.is_dir();
    let mut manifest = Vec::new();
    encrypt_node(
        source,
        source,
        target,
        root_is_directory,
        key,
        &mut manifest,
    )?;
    Ok(manifest)
}

pub(super) fn decrypt_tree(
    source: &Path,
    target: &Path,
    key: &[u8; 32],
    manifest: &[FileManifestEntry],
) -> Result<(), String> {
    let metadata = fs::symlink_metadata(source)
        .map_err(|error| io_error("Could not inspect a hidden item", source, error))?;
    let root_is_directory = metadata.is_dir();
    let mut sizes = HashMap::with_capacity(manifest.len());
    for entry in manifest {
        if sizes
            .insert(entry.relative_path.as_str(), entry.plaintext_size)
            .is_some()
        {
            return Err("Hidden file metadata contains a duplicate path.".into());
        }
    }
    let mut seen = HashSet::with_capacity(manifest.len());
    decrypt_node(
        source,
        source,
        target,
        root_is_directory,
        key,
        &sizes,
        &mut seen,
    )?;
    if seen.len() != sizes.len() {
        return Err("Hidden file metadata does not match the encrypted item.".into());
    }
    Ok(())
}

fn encrypt_node(
    root: &Path,
    source: &Path,
    target: &Path,
    root_is_directory: bool,
    key: &[u8; 32],
    manifest: &mut Vec<FileManifestEntry>,
) -> Result<(), String> {
    let metadata = fs::symlink_metadata(source)
        .map_err(|error| io_error("Could not inspect a hidden item", source, error))?;
    if metadata.file_type().is_symlink() {
        return Err("Symbolic links inside hidden folders are not supported.".into());
    }
    if metadata.is_file() {
        let relative_path = relative_path(root, source, root_is_directory)?;
        let plaintext_size = encrypt_file(source, target, key, &relative_path)?;
        manifest.push(FileManifestEntry {
            relative_path,
            plaintext_size,
        });
        fs::set_permissions(target, metadata.permissions())
            .map_err(|error| io_error("Could not preserve file permissions", target, error))?;
        return Ok(());
    }
    if !metadata.is_dir() {
        return Err("Hidden folders cannot contain special filesystem items.".into());
    }

    fs::create_dir(target)
        .map_err(|error| io_error("Could not prepare an encrypted folder", target, error))?;
    let mut entries = fs::read_dir(source)
        .map_err(|error| io_error("Could not read a hidden folder", source, error))?
        .collect::<Result<Vec<_>, _>>()
        .map_err(|error| io_error("Could not read a hidden folder entry", source, error))?;
    entries.sort_by_key(|entry| entry.file_name());
    for entry in entries {
        let child_source = entry.path();
        let child_target = target.join(entry.file_name());
        encrypt_node(
            root,
            &child_source,
            &child_target,
            root_is_directory,
            key,
            manifest,
        )?;
    }
    fs::set_permissions(target, metadata.permissions())
        .map_err(|error| io_error("Could not preserve folder permissions", target, error))?;
    Ok(())
}

fn decrypt_node(
    root: &Path,
    source: &Path,
    target: &Path,
    root_is_directory: bool,
    key: &[u8; 32],
    sizes: &HashMap<&str, u64>,
    seen: &mut HashSet<String>,
) -> Result<(), String> {
    let metadata = fs::symlink_metadata(source)
        .map_err(|error| io_error("Could not inspect a hidden item", source, error))?;
    if metadata.file_type().is_symlink() {
        return Err("Encrypted folders cannot contain symbolic links.".into());
    }
    if metadata.is_file() {
        let relative = relative_path(root, source, root_is_directory)?;
        let size = *sizes
            .get(relative.as_str())
            .ok_or("Encrypted file metadata is missing.")?;
        decrypt_file(source, target, key, size, &relative)?;
        seen.insert(relative);
        fs::set_permissions(target, metadata.permissions())
            .map_err(|error| io_error("Could not preserve file permissions", target, error))?;
        return Ok(());
    }
    if !metadata.is_dir() {
        return Err("Encrypted folders cannot contain special filesystem items.".into());
    }

    fs::create_dir(target)
        .map_err(|error| io_error("Could not prepare a restored folder", target, error))?;
    let mut entries = fs::read_dir(source)
        .map_err(|error| io_error("Could not read an encrypted folder", source, error))?
        .collect::<Result<Vec<_>, _>>()
        .map_err(|error| io_error("Could not read an encrypted folder entry", source, error))?;
    entries.sort_by_key(|entry| entry.file_name());
    for entry in entries {
        let child_source = entry.path();
        let child_target = target.join(entry.file_name());
        decrypt_node(
            root,
            &child_source,
            &child_target,
            root_is_directory,
            key,
            sizes,
            seen,
        )?;
    }
    fs::set_permissions(target, metadata.permissions())
        .map_err(|error| io_error("Could not preserve folder permissions", target, error))?;
    Ok(())
}

fn relative_path(root: &Path, path: &Path, root_is_directory: bool) -> Result<String, String> {
    if !root_is_directory && path == root {
        return Ok(String::new());
    }
    path.strip_prefix(root)
        .map_err(|_| "A hidden file path is outside its root folder.".to_string())?
        .to_str()
        .map(str::to_string)
        .ok_or_else(|| "A hidden file path cannot be represented as text.".into())
}

fn encrypt_file(
    source: &Path,
    target: &Path,
    key: &[u8; 32],
    relative_path: &str,
) -> Result<u64, String> {
    let mut input = File::open(source)
        .map_err(|error| io_error("Could not open a file to hide", source, error))?;
    let initial_metadata = input
        .metadata()
        .map_err(|error| io_error("Could not inspect a file to hide", source, error))?;
    let expected_size = initial_metadata.len();
    let mut output = File::options()
        .write(true)
        .create_new(true)
        .open(target)
        .map_err(|error| io_error("Could not create encrypted file data", target, error))?;
    output
        .write_all(FILE_MAGIC)
        .map_err(|error| io_error("Could not write encrypted file data", target, error))?;

    let mut buffer = Zeroizing::new([0u8; CHUNK_SIZE]);
    let mut written = 0u64;
    let mut index = 0u64;
    loop {
        let length = input
            .read(&mut buffer[..])
            .map_err(|error| io_error("Could not read a file to hide", source, error))?;
        if length == 0 {
            break;
        }
        written = written
            .checked_add(length as u64)
            .ok_or("Hidden file size is out of range.")?;
        if written > expected_size {
            return Err("A file changed while it was being encrypted.".into());
        }
        let associated_data = chunk_associated_data(index, expected_size, relative_path);
        let (nonce, ciphertext) =
            vault_crypto::encrypt_file_chunk(key, &buffer[..length], &associated_data)?;
        output
            .write_all(&(length as u32).to_be_bytes())
            .and_then(|()| output.write_all(&nonce))
            .and_then(|()| output.write_all(&ciphertext))
            .map_err(|error| io_error("Could not write encrypted file data", target, error))?;
        index = index
            .checked_add(1)
            .ok_or("Hidden file has too many encrypted chunks.")?;
    }
    if written != expected_size {
        return Err("A file changed while it was being encrypted.".into());
    }
    let final_metadata = input
        .metadata()
        .map_err(|error| io_error("Could not recheck a file being hidden", source, error))?;
    if final_metadata.len() != expected_size
        || final_metadata.modified().ok() != initial_metadata.modified().ok()
    {
        return Err("A file changed while it was being encrypted.".into());
    }
    output
        .sync_all()
        .map_err(|error| io_error("Could not finish encrypting a file", target, error))?;
    Ok(expected_size)
}

fn decrypt_file(
    source: &Path,
    target: &Path,
    key: &[u8; 32],
    expected_size: u64,
    relative_path: &str,
) -> Result<(), String> {
    let mut input = File::open(source)
        .map_err(|error| io_error("Could not open an encrypted file", source, error))?;
    let mut magic = [0u8; FILE_MAGIC.len()];
    input
        .read_exact(&mut magic)
        .map_err(|error| io_error("Encrypted file data is incomplete", source, error))?;
    if &magic != FILE_MAGIC {
        return Err("A hidden file is not in the expected encrypted format.".into());
    }
    let mut output = File::options()
        .write(true)
        .create_new(true)
        .open(target)
        .map_err(|error| io_error("Could not create a restored file", target, error))?;
    let mut total = 0u64;
    let mut index = 0u64;
    while total < expected_size {
        let mut length_bytes = [0u8; 4];
        input
            .read_exact(&mut length_bytes)
            .map_err(|error| io_error("Encrypted file data is incomplete", source, error))?;
        let length = u32::from_be_bytes(length_bytes) as usize;
        let next_total = total
            .checked_add(length as u64)
            .ok_or("Encrypted file size is out of range.")?;
        if length == 0 || length > CHUNK_SIZE || next_total > expected_size {
            return Err("Encrypted file data has an invalid chunk length.".into());
        }
        let mut nonce = [0u8; NONCE_SIZE];
        input
            .read_exact(&mut nonce)
            .map_err(|error| io_error("Encrypted file data is incomplete", source, error))?;
        let mut ciphertext = vec![0u8; length + TAG_SIZE];
        input
            .read_exact(&mut ciphertext)
            .map_err(|error| io_error("Encrypted file data is incomplete", source, error))?;
        let associated_data = chunk_associated_data(index, expected_size, relative_path);
        let plaintext =
            vault_crypto::decrypt_file_chunk(key, &nonce, &ciphertext, &associated_data)?;
        if plaintext.len() != length {
            return Err("Encrypted file data has an invalid chunk size.".into());
        }
        output
            .write_all(&plaintext)
            .map_err(|error| io_error("Could not restore file data", target, error))?;
        total = next_total;
        index = index
            .checked_add(1)
            .ok_or("Encrypted file has too many chunks.")?;
    }
    let mut trailing = [0u8; 1];
    if input
        .read(&mut trailing)
        .map_err(|error| io_error("Could not finish reading encrypted data", source, error))?
        != 0
    {
        return Err("Encrypted file data has unexpected trailing bytes.".into());
    }
    output
        .sync_all()
        .map_err(|error| io_error("Could not finish restoring a file", target, error))
}

fn chunk_associated_data(index: u64, size: u64, relative_path: &str) -> Vec<u8> {
    let mut data = Vec::with_capacity(24 + relative_path.len());
    data.extend_from_slice(&index.to_be_bytes());
    data.extend_from_slice(&size.to_be_bytes());
    data.extend_from_slice(&(relative_path.len() as u64).to_be_bytes());
    data.extend_from_slice(relative_path.as_bytes());
    data
}

fn io_error(action: &str, path: &Path, error: std::io::Error) -> String {
    format!("{action} at {}: {error}", path.display())
}

#[cfg(test)]
#[path = "file_crypto_tests.rs"]
mod tests;
