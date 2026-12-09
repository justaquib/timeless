import { useCallback, useEffect, useState } from "react";
import type { FormEvent } from "react";
import { isTauri } from "@tauri-apps/api/core";
import { toast } from "react-toastify";
import type {
  HiddenVaultItem,
  RecoveryAnswers,
  VaultCredential,
  VaultCredentialDraft,
  VaultStatus,
} from "../domain/vault";
import {
  deleteVaultCredential,
  getVaultStatus,
  hideVaultItem,
  listHiddenVaultItems,
  listVaultCredentials,
  lockVault,
  pickVaultItem,
  saveMasterPasswordBackup,
  saveVaultCredential,
  updateVaultRecovery,
  unhideVaultItem,
} from "../services/vaultApi";
import { VaultAccessContainer } from "./VaultAccessContainer";
import { VaultPasswordBackupPrompt, VaultView } from "./VaultView";

const emptyDraft: VaultCredentialDraft = {
  title: "",
  username: "",
  password: "",
  website: "",
  notes: "",
};

const emptyAnswers: RecoveryAnswers = {
  birthPlace: "",
  favoriteSong: "",
  metSpouseWhere: "",
};

export function VaultContainer() {
  const [available] = useState(() => isTauri());
  const [loading, setLoading] = useState(true);
  const [status, setStatus] = useState<VaultStatus | null>(null);
  const [statusError, setStatusError] = useState<string | null>(null);
  const [securityPassword, setSecurityPassword] = useState("");
  const [recoveryAnswers, setRecoveryAnswers] = useState<RecoveryAnswers>(emptyAnswers);
  const [masterPasswordBackup, setMasterPasswordBackup] = useState<string | null>(null);
  const [credentials, setCredentials] = useState<VaultCredential[]>([]);
  const [hiddenItems, setHiddenItems] = useState<HiddenVaultItem[]>([]);
  const [draft, setDraft] = useState<VaultCredentialDraft>(emptyDraft);
  const [editingCredentialId, setEditingCredentialId] = useState<string | null>(null);
  const [revealedCredentialIds, setRevealedCredentialIds] = useState<string[]>([]);
  const [pendingHide, setPendingHide] = useState<{ path: string; kind: "file" | "folder" } | null>(null);
  const [working, setWorking] = useState(false);

  const refreshItems = useCallback(async () => {
    const [nextCredentials, nextHiddenItems] = await Promise.all([
      listVaultCredentials(),
      listHiddenVaultItems(),
    ]);
    setCredentials(nextCredentials);
    setHiddenItems(nextHiddenItems);
  }, []);

  const loadVault = useCallback(async () => {
    setLoading(true);
    setStatusError(null);
    try {
      const nextStatus = await getVaultStatus();
      setStatus(nextStatus);
      if (nextStatus.unlocked) await refreshItems();
      return true;
    } catch (error) {
      setStatus(null);
      setStatusError(String(error));
      toast.error(`Could not open the Vault: ${String(error)}`);
      return false;
    } finally {
      setLoading(false);
    }
  }, [refreshItems]);

  useEffect(() => {
    if (!available) {
      setLoading(false);
      return;
    }
    void loadVault();
  }, [available, loadVault]);

  useEffect(() => () => {
    if (available) {
      void lockVault().catch((error: unknown) => {
        toast.error(`Could not lock the Vault: ${String(error)}`);
      });
    }
  }, [available]);

  const savePasswordBackup = async () => {
    if (!masterPasswordBackup || working) return;
    setWorking(true);
    try {
      const saved = await saveMasterPasswordBackup(masterPasswordBackup);
      if (saved) {
        setMasterPasswordBackup(null);
        toast.success("Plain-text password backup saved.");
      }
    } catch (error) {
      toast.error(`Could not save the password backup: ${String(error)}`);
    } finally {
      setWorking(false);
    }
  };

  const handleAuthenticated = async (created: boolean, masterPassword: string) => {
    if (created) setMasterPasswordBackup(masterPassword);
    return loadVault();
  };

  const updateRecovery = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (working) return;
    setWorking(true);
    try {
      await updateVaultRecovery(securityPassword, recoveryAnswers);
      setRecoveryAnswers(emptyAnswers);
      setSecurityPassword("");
      setStatus((current) => current && { ...current, recoveryConfigured: true });
      toast.success("Vault recovery answers updated.");
    } catch (error) {
      toast.error(`Could not update recovery answers: ${String(error)}`);
    } finally {
      setWorking(false);
    }
  };

  const clearPrivateState = () => {
    setCredentials([]);
    setHiddenItems([]);
    setRevealedCredentialIds([]);
    setDraft(emptyDraft);
    setEditingCredentialId(null);
    setPendingHide(null);
    setSecurityPassword("");
    setRecoveryAnswers(emptyAnswers);
  };

  const handleLock = async () => {
    setWorking(true);
    try {
      await lockVault();
      clearPrivateState();
      setMasterPasswordBackup(null);
      setStatus((current) => current && { ...current, unlocked: false });
      toast.info("Vault locked.");
    } catch (error) {
      toast.error(`Could not lock the Vault: ${String(error)}`);
    } finally {
      setWorking(false);
    }
  };

  const addCredential = () => {
    setDraft(emptyDraft);
    setEditingCredentialId("");
  };

  const editCredential = (credential: VaultCredential) => {
    const { title, username, password: secret, website, notes } = credential;
    setDraft({ title, username, password: secret, website, notes });
    setEditingCredentialId(credential.id);
  };

  const saveCredential = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (editingCredentialId === null || working) return;
    setWorking(true);
    try {
      await saveVaultCredential({
        ...draft,
        id: editingCredentialId || crypto.randomUUID().replace(/-/g, ""),
        updatedAt: Date.now(),
      });
      await refreshItems();
      setDraft(emptyDraft);
      setEditingCredentialId(null);
      toast.success("Credential saved.");
    } catch (error) {
      toast.error(`Could not save credential: ${String(error)}`);
    } finally {
      setWorking(false);
    }
  };

  const removeCredential = async (credential: VaultCredential) => {
    if (working || !window.confirm(`Permanently delete "${credential.title}" from the Vault?`)) return;
    setWorking(true);
    try {
      await deleteVaultCredential(credential.id);
      setCredentials((current) => current.filter((item) => item.id !== credential.id));
      setRevealedCredentialIds((current) => current.filter((id) => id !== credential.id));
      toast.info("Credential deleted.");
    } catch (error) {
      toast.error(`Could not delete credential: ${String(error)}`);
    } finally {
      setWorking(false);
    }
  };

  const togglePassword = (id: string) => {
    setRevealedCredentialIds((current) =>
      current.includes(id) ? current.filter((item) => item !== id) : [...current, id],
    );
  };

  const chooseItem = async (kind: "file" | "folder") => {
    setWorking(true);
    try {
      const path = await pickVaultItem(kind);
      if (path) setPendingHide({ path, kind });
    } catch (error) {
      toast.error(`Could not select a ${kind}: ${String(error)}`);
    } finally {
      setWorking(false);
    }
  };

  const confirmHide = async () => {
    if (!pendingHide || working) return;
    setWorking(true);
    try {
      const cleanupWarning = await hideVaultItem(pendingHide.path);
      setHiddenItems(await listHiddenVaultItems());
      setPendingHide(null);
      if (cleanupWarning) {
        toast.warning(`Item encrypted and hidden, but cleanup needs attention: ${cleanupWarning}`);
      } else {
        toast.success("Item encrypted and hidden.");
      }
    } catch (error) {
      toast.error(`Could not hide item: ${String(error)}`);
    } finally {
      setWorking(false);
    }
  };

  const restoreItem = async (item: HiddenVaultItem) => {
    if (working) return;
    setWorking(true);
    try {
      const cleanupWarning = await unhideVaultItem(item.id);
      setHiddenItems((current) => current.filter((hidden) => hidden.id !== item.id));
      if (cleanupWarning) {
        toast.warning(`Item restored, but cleanup needs attention: ${cleanupWarning}`);
      } else {
        toast.info(item.wasHidden ? `${item.name} removed from Vault tracking.` : `${item.name} restored.`);
      }
    } catch (error) {
      toast.error(`Could not restore ${item.name}: ${String(error)}`);
    } finally {
      setWorking(false);
    }
  };

  if (!available) {
    return (
      <div className="rounded-2xl border border-slate-200 bg-white p-6 text-center">
        <h2 className="text-sm font-semibold text-slate-800">Vault requires the desktop app</h2>
        <p className="mt-1 text-xs text-slate-500">Credential storage and file hiding are available in Timeless for desktop.</p>
      </div>
    );
  }
  if (loading) {
    return <div className="rounded-2xl border border-slate-200 bg-white p-6 text-sm text-slate-500">Loading Vault…</div>;
  }
  if (statusError || !status) {
    return (
      <>
        <div className="rounded-2xl border border-slate-200 bg-white p-6">
          <p className="text-sm font-semibold text-slate-800">Could not load the Vault</p>
          <p className="mt-1 text-xs text-rose-600">{statusError ?? "Vault status is unavailable."}</p>
          <button
            className="mt-4 rounded-lg bg-black px-3 py-2 text-xs font-semibold text-white"
            onClick={() => void loadVault()}
            type="button"
          >
            Try again
          </button>
        </div>
        {masterPasswordBackup && (
          <VaultPasswordBackupPrompt
            onDismiss={() => setMasterPasswordBackup(null)}
            onSave={() => void savePasswordBackup()}
            working={working}
          />
        )}
      </>
    );
  }
  if (!status.unlocked) {
    return <VaultAccessContainer onAuthenticated={handleAuthenticated} status={status} />;
  }

  return (
    <VaultView
      credentials={credentials}
      draft={draft}
      editingCredentialId={editingCredentialId}
      hiddenItems={hiddenItems}
      onAddCredential={addCredential}
      onCancelCredential={() => {
        setDraft(emptyDraft);
        setEditingCredentialId(null);
      }}
      onCancelHide={() => setPendingHide(null)}
      onConfirmHide={() => void confirmHide()}
      onCredentialChange={(field, value) => setDraft((current) => ({ ...current, [field]: value }))}
      onCredentialSubmit={(event) => void saveCredential(event)}
      onDeleteCredential={(credential) => void removeCredential(credential)}
      onDismissMasterPasswordBackup={() => setMasterPasswordBackup(null)}
      onEditCredential={editCredential}
      onLock={() => void handleLock()}
      onPickItem={(kind) => void chooseItem(kind)}
      onRecoveryAnswerChange={(field, value) => setRecoveryAnswers((current) => ({ ...current, [field]: value }))}
      onSaveMasterPasswordBackup={() => void savePasswordBackup()}
      onSecurityPasswordChange={setSecurityPassword}
      onTogglePassword={togglePassword}
      onUnhide={(item) => void restoreItem(item)}
      onUpdateRecovery={(event) => void updateRecovery(event)}
      pendingHide={pendingHide}
      recoveryAnswers={recoveryAnswers}
      recoveryConfigured={status.recoveryConfigured}
      revealedCredentialIds={revealedCredentialIds}
      securityPassword={securityPassword}
      showMasterPasswordBackup={masterPasswordBackup !== null}
      working={working}
    />
  );
}
