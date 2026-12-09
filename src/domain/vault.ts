export interface VaultStatus {
  configured: boolean;
  unlocked: boolean;
  recoveryConfigured: boolean;
  migrationRequired: boolean;
  failedAttempts: number;
  recoveryLockedUntil: number;
}

export interface RecoveryAnswers {
  birthPlace: string;
  favoriteSong: string;
  metSpouseWhere: string;
}

export interface VaultCredential {
  id: string;
  title: string;
  username: string;
  password: string;
  website: string;
  notes: string;
  updatedAt: number;
}

export type VaultCredentialDraft = Omit<VaultCredential, "id" | "updatedAt">;

export interface HiddenVaultItem {
  id: string;
  name: string;
  kind: "file" | "folder";
  originalPath: string;
  storedPath: string;
  wasHidden: boolean;
  updatedAt: number;
}

export type VaultPasswordStrength = "weak" | "fair" | "strong";

export function estimateVaultPasswordStrength(password: string): VaultPasswordStrength | null {
  if (!password) return null;

  const characterTypes = [
    /[a-z]/.test(password),
    /[A-Z]/.test(password),
    /\d/.test(password),
    /[^a-zA-Z0-9]/.test(password),
  ].filter(Boolean).length;
  const hasRepeatedRun = /(.)\1{3}/.test(password);

  if (password.length >= 16 && characterTypes >= 3 && !hasRepeatedRun) return "strong";
  if (password.length >= 12 && characterTypes >= 2 && !hasRepeatedRun) return "fair";
  return "weak";
}

const passwordCharacterTypes = [
  "abcdefghjkmnpqrstuvwxyz",
  "ABCDEFGHJKMNPQRSTUVWXYZ",
  "23456789",
  "!@#$%&*+-=?_",
];
const passwordCharacters = passwordCharacterTypes.join("");

function secureRandomIndex(max: number): number {
  const bytes = new Uint8Array(1);
  const limit = 256 - (256 % max);
  do {
    crypto.getRandomValues(bytes);
  } while (bytes[0] >= limit);
  return bytes[0] % max;
}

export function suggestVaultPassword(): string {
  for (;;) {
    const characters = passwordCharacterTypes.map(
      (characterType) => characterType[secureRandomIndex(characterType.length)],
    );
    while (characters.length < 24) {
      characters.push(passwordCharacters[secureRandomIndex(passwordCharacters.length)]);
    }

    for (let index = characters.length - 1; index > 0; index -= 1) {
      const swapIndex = secureRandomIndex(index + 1);
      [characters[index], characters[swapIndex]] = [characters[swapIndex], characters[index]];
    }

    const suggestion = characters.join("");
    if (estimateVaultPasswordStrength(suggestion) === "strong") return suggestion;
  }
}
