import { useEffect, useState } from "react";
import type { FormEvent } from "react";
import { toast } from "react-toastify";
import {
  estimateVaultPasswordStrength,
  suggestVaultPassword,
} from "../domain/vault";
import type { RecoveryAnswers, VaultStatus } from "../domain/vault";
import {
  completeVaultRecovery,
  createVault,
  getVaultStatus,
  lockVault,
  recoverVault,
  recoverWithFreshVault,
  unlockVault,
} from "../services/vaultApi";
import { VaultAccessView, type VaultAccessMode } from "./VaultAccessView";

const emptyAnswers: RecoveryAnswers = {
  birthPlace: "",
  favoriteSong: "",
  metSpouseWhere: "",
};

export function VaultAccessContainer({
  status,
  onAuthenticated,
}: {
  status: VaultStatus;
  onAuthenticated: (created: boolean, masterPassword: string) => Promise<boolean>;
}) {
  const [mode, setMode] = useState<VaultAccessMode>("authenticate");
  const [password, setPassword] = useState("");
  const [passwordConfirmation, setPasswordConfirmation] = useState("");
  const [answers, setAnswers] = useState<RecoveryAnswers>(emptyAnswers);
  const [newPassword, setNewPassword] = useState("");
  const [newPasswordConfirmation, setNewPasswordConfirmation] = useState("");
  const [working, setWorking] = useState(false);
  const [freshVaultCreated, setFreshVaultCreated] = useState(false);
  const [failedAttempts, setFailedAttempts] = useState(status.failedAttempts);
  const [lockedUntil, setLockedUntil] = useState(status.recoveryLockedUntil);
  const [clockNow, setClockNow] = useState(Date.now());

  useEffect(() => {
    const timer = window.setInterval(() => setClockNow(Date.now()), 1_000);
    return () => window.clearInterval(timer);
  }, []);

  useEffect(() => {
    setFailedAttempts(status.failedAttempts);
    setLockedUntil(status.recoveryLockedUntil);
  }, [status.failedAttempts, status.recoveryLockedUntil]);

  const accessStatus = freshVaultCreated
    ? {
        ...status,
        configured: false,
        unlocked: false,
        recoveryConfigured: false,
        migrationRequired: false,
        failedAttempts: 0,
        recoveryLockedUntil: 0,
      }
    : status;

  const authenticate = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (working) return;
    const creating = !status.configured;
    if (creating && password !== passwordConfirmation) {
      toast.error("The master passwords do not match.");
      return;
    }

    setWorking(true);
    try {
      if (creating) await createVault(password, answers);
      else await unlockVault(password, status.migrationRequired ? answers : null);
      const loaded = await onAuthenticated(creating, creating ? password : "");
      if (loaded) toast.success(creating ? "Vault created." : "Vault unlocked.");
    } catch (error) {
      toast.error(String(error));
    } finally {
      setPassword("");
      setPasswordConfirmation("");
      setAnswers(emptyAnswers);
      setWorking(false);
    }
  };

  const verifyRecoveryAnswers = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (working) return;
    setWorking(true);
    try {
      await recoverVault(answers);
      setFailedAttempts(0);
      setLockedUntil(0);
      setMode("newPassword");
      setNewPassword("");
      setNewPasswordConfirmation("");
      toast.info("Recovery answers verified. Set a new master password.");
    } catch (error) {
      toast.error(String(error));
      try {
        const latestStatus = await getVaultStatus();
        setFailedAttempts(latestStatus.failedAttempts);
        setLockedUntil(latestStatus.recoveryLockedUntil);
      } catch (statusError) {
        toast.error(`Could not refresh recovery lockout status: ${String(statusError)}`);
      }
    } finally {
      setAnswers(emptyAnswers);
      setWorking(false);
    }
  };

  const setRecoveredPassword = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (working || newPassword !== newPasswordConfirmation) return;
    setWorking(true);
    try {
      await completeVaultRecovery(newPassword);
      const loaded = await onAuthenticated(false, "");
      if (loaded) toast.success("Master password updated. Vault recovered.");
    } catch (error) {
      toast.error(String(error));
    } finally {
      setNewPassword("");
      setNewPasswordConfirmation("");
      setWorking(false);
    }
  };

  const cancelRecovery = async () => {
    if (working) return;
    setWorking(true);
    try {
      await lockVault();
      setMode("authenticate");
      setAnswers(emptyAnswers);
      setNewPassword("");
      setNewPasswordConfirmation("");
    } catch (error) {
      toast.error(`Could not cancel recovery: ${String(error)}`);
    } finally {
      setWorking(false);
    }
  };

  const freshVaultRecovery = async () => {
    if (working) return;
    const confirmed = window.confirm(
      "Recover with a Fresh Vault?\n\nThis permanently erases all Vault credentials, hidden-item records, and key metadata. This cannot be undone. Hidden encrypted files and separately saved plain-text password backups may remain on disk because their locations are not available to this locked Vault.\n\nContinue?",
    );
    if (!confirmed) return;
    setWorking(true);
    try {
      await recoverWithFreshVault();
      setFreshVaultCreated(true);
      setFailedAttempts(0);
      setLockedUntil(0);
      setAnswers(emptyAnswers);
      setNewPassword("");
      setNewPasswordConfirmation("");
      setMode("authenticate");
      toast.info("Old Vault records and keys erased. Create a new Vault with a new master password.");
    } catch (error) {
      toast.error(`Could not recover with a Fresh Vault: ${String(error)}`);
    } finally {
      setWorking(false);
    }
  };

  const handleAnswerChange = (field: keyof RecoveryAnswers, value: string) =>
    setAnswers((current) => ({ ...current, [field]: value }));

  const handlePasswordSuggestion = () => {
    try {
      const suggestion = suggestVaultPassword();
      if (mode === "newPassword") {
        setNewPassword(suggestion);
        setNewPasswordConfirmation(suggestion);
      } else {
        setPassword(suggestion);
        setPasswordConfirmation(suggestion);
      }
    } catch (error) {
      toast.error(`Could not suggest a password: ${String(error)}`);
    }
  };

  return (
    <VaultAccessView
      answers={answers}
      mode={mode}
      newPassword={newPassword}
      newPasswordConfirmation={newPasswordConfirmation}
      onAnswerChange={handleAnswerChange}
      onAuthenticate={(event) => void authenticate(event)}
      onCancelRecovery={() => void cancelRecovery()}
      onCompleteRecovery={(event) => void setRecoveredPassword(event)}
      onNewPasswordChange={setNewPassword}
      onNewPasswordConfirmationChange={setNewPasswordConfirmation}
      onPasswordChange={setPassword}
      onPasswordConfirmationChange={setPasswordConfirmation}
      onStartRecovery={() => {
        setAnswers(emptyAnswers);
        setMode("recoveryAnswers");
      }}
      onSubmitRecovery={(event) => void verifyRecoveryAnswers(event)}
      onSuggestPassword={handlePasswordSuggestion}
      password={password}
      passwordConfirmation={passwordConfirmation}
      passwordStrength={estimateVaultPasswordStrength(
        mode === "newPassword" ? newPassword : password,
      )}
      failedAttempts={failedAttempts}
      lockoutRemainingMilliseconds={Math.max(0, lockedUntil - clockNow)}
      onFreshVault={() => void freshVaultRecovery()}
      status={accessStatus}
      working={working}
    />
  );
}
