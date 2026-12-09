import type { RecoveryAnswers } from "../domain/vault";

export function RecoveryAnswerFields({
  answers,
  disabled,
  onChange,
}: {
  answers: RecoveryAnswers;
  disabled: boolean;
  onChange: (field: keyof RecoveryAnswers, value: string) => void;
}) {
  const questions: { field: keyof RecoveryAnswers; label: string }[] = [
    { field: "birthPlace", label: "Place of birth" },
    { field: "favoriteSong", label: "Favourite song" },
    { field: "metSpouseWhere", label: "Where did you meet your spouse?" },
  ];

  return (
    <div className="space-y-3">
      {questions.map(({ field, label }) => (
        <label className="block text-xs font-medium text-slate-600" key={field}>
          {label}
          <input
            autoComplete="off"
            className="mt-1.5 w-full rounded-xl border border-slate-200 bg-white px-3.5 py-2.5 text-sm text-slate-800 outline-none focus:border-gray-500 focus:ring-2 focus:ring-gray-200"
            disabled={disabled}
            maxLength={128}
            onChange={(event) => onChange(field, event.currentTarget.value)}
            required
            spellCheck={false}
            type="text"
            value={answers[field]}
          />
        </label>
      ))}
    </div>
  );
}
