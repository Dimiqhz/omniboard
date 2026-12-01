import { forwardRef, useId, type InputHTMLAttributes } from 'react';
import { classNames } from './class-names';
import './text-field.css';

export interface TextFieldProps extends Omit<InputHTMLAttributes<HTMLInputElement>, 'id'> {
  readonly label: string;
  /** Error text shown below the field; also marks the field invalid. */
  readonly error?: string;
  readonly hint?: string;
}

export const TextField = forwardRef<HTMLInputElement, TextFieldProps>(function TextField(
  { label, error, hint, className, ...rest },
  ref,
) {
  const id = useId();
  const hintId = `${id}-hint`;
  const errorId = `${id}-error`;
  const describedBy =
    [hint === undefined ? null : hintId, error === undefined ? null : errorId]
      .filter((value) => value !== null)
      .join(' ') || undefined;

  return (
    <div className={classNames('ob-text-field', error !== undefined && 'ob-text-field--invalid')}>
      <label className="ob-text-field__label" htmlFor={id}>
        {label}
      </label>
      <input
        ref={ref}
        id={id}
        className={classNames('ob-text-field__input', className)}
        aria-invalid={error === undefined ? undefined : true}
        aria-describedby={describedBy}
        {...rest}
      />
      {hint !== undefined && (
        <p id={hintId} className="ob-text-field__note">
          {hint}
        </p>
      )}
      {error !== undefined && (
        <p id={errorId} className="ob-text-field__note ob-text-field__note--error" role="alert">
          {error}
        </p>
      )}
    </div>
  );
});
