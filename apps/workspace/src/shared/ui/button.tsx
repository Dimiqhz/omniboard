import { forwardRef, type ButtonHTMLAttributes } from 'react';
import { classNames } from './class-names';
import './button.css';

export type ButtonVariant = 'secondary' | 'primary' | 'ghost';
export type ButtonSize = 'sm' | 'md' | 'lg';

export interface ButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  readonly variant?: ButtonVariant;
  readonly size?: ButtonSize;
}

export const Button = forwardRef<HTMLButtonElement, ButtonProps>(function Button(
  { variant = 'secondary', size = 'md', type = 'button', className, ...rest },
  ref,
) {
  return (
    <button
      ref={ref}
      type={type}
      className={classNames('ob-button', `ob-button--${variant}`, `ob-button--${size}`, className)}
      {...rest}
    />
  );
});
