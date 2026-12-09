import { invoke } from "@tauri-apps/api/core";
import type {
  HiddenVaultItem,
  RecoveryAnswers,
  VaultCredential,
  VaultStatus,
} from "../domain/vault";

export const getVaultStatus = () => invoke<VaultStatus>("get_vault_status");
export const createVault = (password: string, recoveryAnswers: RecoveryAnswers) =>
  invoke("create_vault", { password, recoveryAnswers });
export const saveMasterPasswordBackup = (password: string) =>
  invoke<boolean>("save_master_password_backup", { password });
export const unlockVault = (password: string, recoveryAnswers: RecoveryAnswers | null) =>
  invoke("unlock_vault", { password, recoveryAnswers });
export const recoverVault = (recoveryAnswers: RecoveryAnswers) =>
  invoke("recover_vault", { answers: recoveryAnswers });
export const completeVaultRecovery = (newPassword: string) =>
  invoke<VaultStatus>("complete_vault_recovery", { newPassword });
export const recoverWithFreshVault = () => invoke<void>("recover_with_fresh_vault");
export const updateVaultRecovery = (password: string, recoveryAnswers: RecoveryAnswers) =>
  invoke("update_vault_recovery", { password, answers: recoveryAnswers });
export const lockVault = () => invoke("lock_vault");
export const listVaultCredentials = () => invoke<VaultCredential[]>("list_vault_credentials");
export const saveVaultCredential = (credential: VaultCredential) =>
  invoke("save_vault_credential", { credential });
export const deleteVaultCredential = (id: string) => invoke("delete_vault_credential", { id });
export const listHiddenVaultItems = () => invoke<HiddenVaultItem[]>("list_hidden_vault_items");
export const pickVaultItem = (kind: "file" | "folder") =>
  invoke<string | null>("pick_vault_item", { kind });
export const hideVaultItem = (path: string) => invoke<string | null>("hide_vault_item", { path });
export const unhideVaultItem = (id: string) => invoke<string | null>("unhide_vault_item", { id });
