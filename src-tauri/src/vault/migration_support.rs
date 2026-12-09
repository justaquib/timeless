use zeroize::Zeroize;

use super::file_ops;

pub(super) struct HiddenItemMigration {
    pub(super) id: String,
    pub(super) stored_path: String,
    pub(super) encrypted_data: String,
    pub(super) prepared: Option<file_ops::PreparedReplacement>,
}

impl Drop for HiddenItemMigration {
    fn drop(&mut self) {
        self.stored_path.zeroize();
    }
}

pub(super) fn rollback_installed(
    installed: Vec<file_ops::InstalledReplacement>,
    cause: String,
) -> String {
    let errors = installed
        .into_iter()
        .rev()
        .filter_map(|replacement| file_ops::rollback_prepared(replacement).err())
        .collect::<Vec<_>>();
    if errors.is_empty() {
        cause
    } else {
        format!(
            "{cause} Could not roll back all file changes: {}",
            errors.join("; ")
        )
    }
}

pub(super) fn cleanup_hidden_items(items: &mut [HiddenItemMigration], cause: String) -> String {
    let errors = items
        .iter_mut()
        .filter_map(|item| item.prepared.take())
        .filter_map(|prepared| file_ops::cleanup_prepared(prepared).err())
        .collect::<Vec<_>>();
    if errors.is_empty() {
        cause
    } else {
        format!(
            "{cause} Temporary encrypted files remain: {}",
            errors.join("; ")
        )
    }
}
