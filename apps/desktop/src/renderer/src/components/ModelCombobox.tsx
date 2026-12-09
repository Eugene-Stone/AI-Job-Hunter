import { useEffect, useId, useRef, useState, type KeyboardEvent, type ReactElement } from 'react';

interface ModelComboboxProps {
  label: string;
  value: string;
  onChange: (value: string) => void;
  options: readonly string[];
  placeholder?: string;
  hint?: string;
}

/**
 * Поле модели с прокручиваемым списком. Нативный <datalist> рисуется ОС и может
 * выходить за пределы окна, поэтому используем собственный список с max-height.
 */
export function ModelCombobox({
  label,
  value,
  onChange,
  options,
  placeholder,
  hint,
}: ModelComboboxProps): ReactElement {
  const [open, setOpen] = useState(false);
  const [highlighted, setHighlighted] = useState(-1);
  const rootRef = useRef<HTMLDivElement>(null);
  const listId = useId();

  const normalized = value.trim().toLowerCase();
  const filtered =
    normalized.length === 0 || options.includes(value)
      ? options
      : options.filter((option) => option.toLowerCase().includes(normalized));

  useEffect(() => {
    const onPointerDown = (event: MouseEvent): void => {
      if (!rootRef.current?.contains(event.target as Node)) setOpen(false);
    };
    document.addEventListener('mousedown', onPointerDown);
    return () => document.removeEventListener('mousedown', onPointerDown);
  }, []);

  const select = (option: string): void => {
    onChange(option);
    setOpen(false);
  };

  const onKeyDown = (event: KeyboardEvent<HTMLInputElement>): void => {
    if (event.key === 'Escape') {
      setOpen(false);
      return;
    }
    if (!open && (event.key === 'ArrowDown' || event.key === 'ArrowUp')) {
      setOpen(true);
      return;
    }
    if (event.key === 'ArrowDown') {
      event.preventDefault();
      setHighlighted((index) => Math.min(index + 1, filtered.length - 1));
      return;
    }
    if (event.key === 'ArrowUp') {
      event.preventDefault();
      setHighlighted((index) => Math.max(index - 1, 0));
      return;
    }
    if (event.key === 'Enter' && open) {
      const option = filtered[highlighted];
      if (option) {
        event.preventDefault();
        select(option);
      }
    }
  };

  return (
    <div className="field" ref={rootRef}>
      <span className="field__label">{label}</span>
      <div className="model-combobox">
        <input
          className="input"
          type="text"
          role="combobox"
          aria-autocomplete="list"
          aria-expanded={open}
          aria-controls={listId}
          autoComplete="off"
          value={value}
          placeholder={placeholder}
          onChange={(event) => {
            onChange(event.target.value);
            setHighlighted(-1);
            setOpen(true);
          }}
          onFocus={() => {
            setHighlighted(-1);
            setOpen(true);
          }}
          onKeyDown={onKeyDown}
        />
        {open && filtered.length > 0 ? (
          <div className="model-combobox__list" id={listId} role="listbox">
            {filtered.map((option, index) => (
              <button
                key={option}
                type="button"
                role="option"
                aria-selected={option === value}
                className={
                  index === highlighted
                    ? 'model-combobox__option model-combobox__option--active'
                    : 'model-combobox__option'
                }
                onMouseDown={(event) => event.preventDefault()}
                onMouseEnter={() => setHighlighted(index)}
                onClick={() => select(option)}
              >
                {option}
              </button>
            ))}
          </div>
        ) : null}
      </div>
      {hint ? <span className="field__hint">{hint}</span> : null}
    </div>
  );
}
