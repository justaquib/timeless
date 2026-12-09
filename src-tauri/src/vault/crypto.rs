use aes_gcm::{
    Aes256Gcm, KeyInit, Nonce,
    aead::{Aead, OsRng, Payload},
};
use argon2::{Algorithm, Argon2, Params, Version};
use base64::{Engine as _, engine::general_purpose::STANDARD as BASE64};
use rand::RngCore;
use zeroize::{Zeroize, Zeroizing};

const NONCE_LENGTH: usize = 12;
const ARGON_MEMORY_KIB: u32 = 64 * 1024;
const ARGON_ITERATIONS: u32 = 3;
const ARGON_PARALLELISM: u32 = 1;
const LEGACY_ARGON_MEMORY_KIB: u32 = 19 * 1024;
const LEGACY_ARGON_ITERATIONS: u32 = 2;

pub(super) fn derive_key(
    password: &mut String,
    salt: &[u8],
) -> Result<Zeroizing<[u8; 32]>, String> {
    derive_key_with_parameters(
        password,
        salt,
        ARGON_MEMORY_KIB,
        ARGON_ITERATIONS,
        ARGON_PARALLELISM,
    )
}

pub(super) fn derive_legacy_key(
    password: &mut String,
    salt: &[u8],
) -> Result<Zeroizing<[u8; 32]>, String> {
    derive_key_with_parameters(
        password,
        salt,
        LEGACY_ARGON_MEMORY_KIB,
        LEGACY_ARGON_ITERATIONS,
        ARGON_PARALLELISM,
    )
}

fn derive_key_with_parameters(
    password: &mut String,
    salt: &[u8],
    memory_kib: u32,
    iterations: u32,
    parallelism: u32,
) -> Result<Zeroizing<[u8; 32]>, String> {
    let mut key = Zeroizing::new([0u8; 32]);
    let params = Params::new(memory_kib, iterations, parallelism, Some(32))
        .map_err(|error| format!("Could not configure Vault key derivation: {error}"));
    let result = params.and_then(|params| {
        Argon2::new(Algorithm::Argon2id, Version::V0x13, params)
            .hash_password_into(password.as_bytes(), salt, &mut key[..])
            .map_err(|error| format!("Could not derive the Vault key: {error}"))
    });
    password.zeroize();
    result.map(|()| key)
}

pub(super) fn encrypt(key: &[u8; 32], plaintext: &str) -> Result<String, String> {
    encrypt_bytes(key, plaintext.as_bytes())
}

pub(super) fn encrypt_bytes(key: &[u8; 32], plaintext: &[u8]) -> Result<String, String> {
    let cipher = Aes256Gcm::new_from_slice(key)
        .map_err(|_| "The Vault encryption key is invalid.".to_string())?;
    let mut nonce_bytes = [0u8; NONCE_LENGTH];
    OsRng.fill_bytes(&mut nonce_bytes);
    let ciphertext = cipher
        .encrypt(Nonce::from_slice(&nonce_bytes), plaintext)
        .map_err(|_| "Could not encrypt Vault data.".to_string())?;
    let mut combined = nonce_bytes.to_vec();
    combined.extend_from_slice(&ciphertext);
    Ok(BASE64.encode(combined))
}

pub(super) fn encrypt_file_chunk(
    key: &[u8; 32],
    plaintext: &[u8],
    associated_data: &[u8],
) -> Result<([u8; NONCE_LENGTH], Vec<u8>), String> {
    let cipher = Aes256Gcm::new_from_slice(key)
        .map_err(|_| "The Vault encryption key is invalid.".to_string())?;
    let mut nonce = [0u8; NONCE_LENGTH];
    OsRng.fill_bytes(&mut nonce);
    let ciphertext = cipher
        .encrypt(
            Nonce::from_slice(&nonce),
            Payload {
                msg: plaintext,
                aad: associated_data,
            },
        )
        .map_err(|_| "Could not encrypt a hidden file.".to_string())?;
    Ok((nonce, ciphertext))
}

pub(super) fn decrypt_file_chunk(
    key: &[u8; 32],
    nonce: &[u8; NONCE_LENGTH],
    ciphertext: &[u8],
    associated_data: &[u8],
) -> Result<Zeroizing<Vec<u8>>, String> {
    let cipher = Aes256Gcm::new_from_slice(key)
        .map_err(|_| "The Vault encryption key is invalid.".to_string())?;
    let plaintext = cipher
        .decrypt(
            Nonce::from_slice(nonce),
            Payload {
                msg: ciphertext,
                aad: associated_data,
            },
        )
        .map_err(|_| "Could not decrypt a hidden file.".to_string())?;
    Ok(Zeroizing::new(plaintext))
}

pub(super) fn decrypt(key: &[u8; 32], encoded: &str) -> Result<Zeroizing<String>, String> {
    let plaintext = decrypt_bytes(key, encoded)?;
    let text = std::str::from_utf8(&plaintext)
        .map_err(|_| "Decrypted Vault data is not valid text.".to_string())?;
    Ok(Zeroizing::new(text.to_owned()))
}

pub(super) fn decrypt_bytes(key: &[u8; 32], encoded: &str) -> Result<Zeroizing<Vec<u8>>, String> {
    let combined = Zeroizing::new(
        BASE64
            .decode(encoded.as_bytes())
            .map_err(|_| "Vault data is not valid encrypted data.".to_string())?,
    );
    if combined.len() <= NONCE_LENGTH {
        return Err("Vault data is incomplete.".into());
    }
    let (nonce_bytes, ciphertext) = combined.split_at(NONCE_LENGTH);
    let cipher = Aes256Gcm::new_from_slice(key)
        .map_err(|_| "The Vault encryption key is invalid.".to_string())?;
    let plaintext = cipher
        .decrypt(Nonce::from_slice(nonce_bytes), ciphertext)
        .map_err(|_| "Could not decrypt Vault data.".to_string())?;
    Ok(Zeroizing::new(plaintext))
}

pub(super) fn unwrap_dek(kek: &[u8; 32], wrapped_dek: &str) -> Result<Zeroizing<[u8; 32]>, String> {
    let plaintext = decrypt_bytes(kek, wrapped_dek)?;
    if plaintext.len() != 32 {
        return Err("Wrapped Vault key has an invalid length.".into());
    }
    let mut dek = Zeroizing::new([0u8; 32]);
    dek.copy_from_slice(&plaintext);
    Ok(dek)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn encrypted_vault_data_round_trips_and_rejects_tampering() {
        let key = [42u8; 32];
        let encoded = encrypt(&key, "private value").unwrap();
        assert_eq!(decrypt(&key, &encoded).unwrap().as_str(), "private value");

        let mut bytes = BASE64.decode(encoded).unwrap();
        *bytes.last_mut().unwrap() ^= 1;
        assert!(decrypt(&key, &BASE64.encode(bytes)).is_err());
    }

    #[test]
    fn argon2id_derivation_is_repeatable_and_clears_password_input() {
        let salt = [7u8; 16];
        let mut first_password = "a strong vault password".to_string();
        let first_key = derive_key(&mut first_password, &salt).unwrap();
        assert!(first_password.is_empty());

        let mut second_password = "a strong vault password".to_string();
        let second_key = derive_key(&mut second_password, &salt).unwrap();
        assert_eq!(&first_key[..], &second_key[..]);
    }

    #[test]
    fn rewrapping_a_dek_does_not_change_item_ciphertext() {
        let dek = [42u8; 32];
        let first_kek = [17u8; 32];
        let second_kek = [23u8; 32];
        let item_ciphertext = encrypt(&dek, "existing vault data").unwrap();
        let first_wrap = encrypt_bytes(&first_kek, &dek).unwrap();
        let unwrapped = unwrap_dek(&first_kek, &first_wrap).unwrap();
        let second_wrap = encrypt_bytes(&second_kek, &unwrapped[..]).unwrap();
        let recovered_dek = unwrap_dek(&second_kek, &second_wrap).unwrap();

        assert_eq!(
            decrypt(&recovered_dek, &item_ciphertext).unwrap().as_str(),
            "existing vault data"
        );
        assert_ne!(first_wrap, second_wrap);
    }
}
