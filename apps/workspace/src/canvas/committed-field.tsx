import { useId, useState, type ChangeEvent, type KeyboardEvent } from 'react';
import { TextField } from '../shared/ui/text-field';
import { classNames } from '../shared/ui/class-names';

export interface CommittedFieldProps {
  readonly label: string;
  readonly value: string;
  readonly maxLength: number;
  readonly multiline?: boolean;
  readonly invalidMessage: string;
  readonly parse: (text: string) => string | null;
  readonly onCommit: (value: string) => void;
}

/**
 * A field that submits when editing ends (blur or Enter), not per keystroke, to stay within the
 * server rate limit. While not being edited it shows the document value, including others' changes.
 */
export function CommittedField({
  label,
  value,
  maxLength,
  multiline = false,
  invalidMessage,
  parse,
  onCommit,
}: CommittedFieldProps) {
  const [draft, setDraft] = useState<string | null>(null);
  const id = useId();
  const text = draft ?? value;
  const parsed = draft === null ? value : parse(draft);
  const error = parsed === null ? invalidMessage : undefined;

  const commit = () => {
    if (draft === null) return;
    if (parsed !== null && parsed !== value) onCommit(parsed);
    if (parsed !== null) setDraft(null);
  };
  const handleChange = (event: ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) => {
    setDraft(event.target.value);
  };

  if (!multiline) {
    return (
      <TextField
        label={label}
        value={text}
        maxLength={maxLength}
        error={error}
        onChange={handleChange}
        onBlur={commit}
        onKeyDown={(event: KeyboardEvent<HTMLInputElement>) => {
          if (event.key === 'Enter') commit();
          if (event.key === 'Escape') setDraft(null);
        }}
      />
    );
  }
  return (
    <div className={classNames('ob-text-field', error !== undefined && 'ob-text-field--invalid')}>
      <label className="ob-text-field__label" htmlFor={id}>
        {label}
      </label>
      <textarea
        id={id}
        className="ob-text-field__input ob-canvas-textarea"
        value={text}
        maxLength={maxLength}
        rows={4}
        aria-invalid={error === undefined ? undefined : true}
        onChange={handleChange}
        onBlur={commit}
      />
      {error !== undefined && (
        <p className="ob-text-field__note ob-text-field__note--error" role="alert">
          {error}
        </p>
      )}
    </div>
  );
}
