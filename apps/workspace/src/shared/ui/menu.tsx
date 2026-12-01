import { useEffect, useId, useRef, useState, type KeyboardEvent } from 'react';
import { Button, type ButtonVariant } from './button';
import { classNames } from './class-names';
import './menu.css';

export interface MenuItem {
  readonly id: string;
  readonly label: string;
  /** Makes the item a link; navigation is handled by the browser. */
  readonly href?: string;
  /** When set, the item is a `menuitemradio` that marks the current choice. */
  readonly checked?: boolean;
  readonly onSelect?: () => void;
}

export interface MenuProps {
  /** Text of the button that opens the menu; also the menu's accessible name. */
  readonly label: string;
  readonly items: readonly MenuItem[];
  readonly align?: 'start' | 'end';
  readonly variant?: ButtonVariant;
}

type InitialFocus = 'first' | 'last';

/**
 * Menu button supporting arrows, Home/End, Esc, Tab and outside click; focus returns to the button.
 */
export function Menu({ label, items, align = 'start', variant = 'secondary' }: MenuProps) {
  const [initialFocus, setInitialFocus] = useState<InitialFocus | null>(null);
  const rootRef = useRef<HTMLDivElement>(null);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const itemRefs = useRef<(HTMLElement | null)[]>([]);
  const menuId = useId();
  const isOpen = initialFocus !== null;

  useEffect(() => {
    if (initialFocus === null) return;
    const target = initialFocus === 'first' ? 0 : items.length - 1;
    itemRefs.current[target]?.focus();
  }, [initialFocus, items.length]);

  useEffect(() => {
    if (!isOpen) return;
    const closeOnOutsidePress = (event: PointerEvent) => {
      if (event.target instanceof Node && !rootRef.current?.contains(event.target)) {
        setInitialFocus(null);
      }
    };
    document.addEventListener('pointerdown', closeOnOutsidePress);
    return () => {
      document.removeEventListener('pointerdown', closeOnOutsidePress);
    };
  }, [isOpen]);

  const close = (returnFocus: boolean) => {
    setInitialFocus(null);
    if (returnFocus) triggerRef.current?.focus();
  };

  const onTriggerKeyDown = (event: KeyboardEvent<HTMLButtonElement>) => {
    if (event.key === 'ArrowDown') setInitialFocus('first');
    else if (event.key === 'ArrowUp') setInitialFocus('last');
    else return;
    event.preventDefault();
  };

  const onMenuKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
    const refs = itemRefs.current.slice(0, items.length);
    const current = refs.findIndex((element) => element === document.activeElement);
    const move = (index: number) => {
      refs[(index + refs.length) % refs.length]?.focus();
    };
    switch (event.key) {
      case 'ArrowDown':
        move(current + 1);
        break;
      case 'ArrowUp':
        move(current - 1);
        break;
      case 'Home':
        move(0);
        break;
      case 'End':
        move(refs.length - 1);
        break;
      case 'Escape':
        close(true);
        break;
      case 'Tab':
        close(false);
        return;
      default:
        return;
    }
    event.preventDefault();
  };

  return (
    <div className="ob-menu" ref={rootRef}>
      <Button
        ref={triggerRef}
        variant={variant}
        aria-haspopup="menu"
        aria-expanded={isOpen}
        aria-controls={isOpen ? menuId : undefined}
        onClick={() => {
          if (isOpen) close(false);
          else setInitialFocus('first');
        }}
        onKeyDown={onTriggerKeyDown}
      >
        <span>{label}</span>
        <svg className="ob-menu__caret" viewBox="0 0 8 8" aria-hidden="true">
          <path d="M1 2.5 4 5.5 7 2.5" />
        </svg>
      </Button>
      {isOpen && (
        <div
          id={menuId}
          role="menu"
          aria-label={label}
          className={classNames('ob-menu__popup', align === 'end' && 'ob-menu__popup--end')}
          onKeyDown={onMenuKeyDown}
        >
          {items.map((item, index) => {
            const isRadio = item.checked !== undefined;
            const props = {
              id: `${menuId}-${item.id}`,
              role: isRadio ? 'menuitemradio' : 'menuitem',
              'aria-checked': item.checked,
              tabIndex: -1,
              className: 'ob-menu__item',
              onClick: () => {
                item.onSelect?.();
                close(item.href === undefined);
              },
              ref: (element: HTMLElement | null) => {
                itemRefs.current[index] = element;
              },
            };
            return item.href === undefined ? (
              <button key={item.id} type="button" {...props}>
                {item.label}
              </button>
            ) : (
              <a key={item.id} href={item.href} {...props}>
                {item.label}
              </a>
            );
          })}
        </div>
      )}
    </div>
  );
}
