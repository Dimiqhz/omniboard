import { useState } from 'react';
import { CARD_LABEL_MAX_LENGTH } from '@omniboard/contracts';
import { TextField } from '../shared/ui/text-field';
import { checkNewLabel } from './card-draft';

export interface CardLabelsFieldProps {
  readonly labels: readonly string[];
  readonly onChange: (labels: readonly string[]) => void;
}

/** Card labels: a removable list and an input for a new one (Enter adds). */
export function CardLabelsField({ labels, onChange }: CardLabelsFieldProps) {
  const [input, setInput] = useState('');
  const [error, setError] = useState<string | null>(null);

  const add = () => {
    const text = input.trim();
    if (text === '') return;
    const verdict = checkNewLabel(labels, text);
    if ('reason' in verdict) {
      setError(verdict.reason);
      return;
    }
    setError(null);
    setInput('');
    onChange([...labels, verdict.label]);
  };

  return (
    <fieldset className="ob-card-panel__field ob-card-panel__labels">
      <legend className="ob-card-panel__label">Метки</legend>
      {labels.length > 0 && (
        <ul className="ob-card-panel__label-list">
          {labels.map((label) => (
            <li key={label} className="ob-card-panel__chip">
              <span>{label}</span>
              <button
                type="button"
                className="ob-card-panel__chip-remove"
                aria-label={`Убрать метку ${label}`}
                onClick={() => {
                  onChange(labels.filter((item) => item !== label));
                }}
              >
                <svg viewBox="0 0 16 16" aria-hidden="true">
                  <path d="M4 4 12 12M12 4 4 12" />
                </svg>
              </button>
            </li>
          ))}
        </ul>
      )}
      <TextField
        label="Новая метка"
        placeholder="backend"
        value={input}
        maxLength={CARD_LABEL_MAX_LENGTH}
        hint="Enter — добавить"
        {...(error === null ? {} : { error })}
        onChange={(event) => {
          setInput(event.target.value);
        }}
        onKeyDown={(event) => {
          if (event.key !== 'Enter') return;
          event.preventDefault();
          add();
        }}
      />
    </fieldset>
  );
}
