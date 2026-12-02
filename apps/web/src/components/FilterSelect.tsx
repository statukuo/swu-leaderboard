import { useEffect, useId, useRef, useState, type KeyboardEvent, type ReactNode } from 'react';
import './FilterSelect.less';

export interface FilterOption {
  value: string;
  label: string;
  /** Optional decorative icon shown before the label. */
  icon?: ReactNode;
}

interface Props {
  label: string;
  value: string;
  options: readonly FilterOption[];
  onChange: (value: string) => void;
}

/** Typed letters within this time add up to one search ("ta" → Takodana), like a native <select>. */
const TYPEAHEAD_MS = 700;

function OptionContent({ option, withIcons }: { option: FilterOption; withIcons: boolean }) {
  return (
    <span className="filter-select__content">
      {withIcons && (option.icon ?? <span className="filter-select__no-icon" />)}
      {option.label}
    </span>
  );
}

/**
 * Dropdown styled like the site (a native <select> list cannot be styled or show icons). Follows the WAI-ARIA
 * select-only combobox pattern: focus stays on the combobox and aria-activedescendant points at the
 * highlighted option.
 */
export function FilterSelect({ label, value, options, onChange }: Props) {
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(0);
  const rootRef = useRef<HTMLDivElement>(null);
  const typed = useRef({ text: '', at: 0 });
  const id = useId();
  const labelId = `${id}-label`;
  const listId = `${id}-list`;
  const optionId = (i: number) => `${id}-option-${i}`;
  // Leave room for an icon on every row when any option has one, so the labels line up.
  const withIcons = options.some((o) => o.icon);

  const selectedIndex = Math.max(
    0,
    options.findIndex((o) => o.value === value),
  );
  const selected = options[selectedIndex];

  useEffect(() => {
    if (!open) return;
    const closeOutside = (e: MouseEvent) => {
      if (!rootRef.current?.contains(e.target as Node)) setOpen(false);
    };
    document.addEventListener('mousedown', closeOutside);
    return () => document.removeEventListener('mousedown', closeOutside);
  }, [open]);

  useEffect(() => {
    if (open) document.getElementById(`${id}-option-${active}`)?.scrollIntoView?.({ block: 'nearest' });
  }, [open, active, id]);

  function openList() {
    setActive(selectedIndex);
    setOpen(true);
  }

  function pick(index: number) {
    onChange(options[index]!.value);
    setOpen(false);
  }

  /** Jump to the next option whose label starts with the typed text; picks it straight away when closed. */
  function typeAhead(key: string) {
    const now = Date.now();
    const text = now - typed.current.at < TYPEAHEAD_MS ? typed.current.text + key.toLowerCase() : key.toLowerCase();
    typed.current = { text, at: now };
    const from = open ? active : selectedIndex;
    // A repeated single letter moves on to the next match; a longer text may stay on the current one.
    const start = text.length === 1 ? from + 1 : from;
    for (let n = 0; n < options.length; n++) {
      const i = (start + n) % options.length;
      if (options[i]!.label.toLowerCase().startsWith(text)) {
        if (open) setActive(i);
        else onChange(options[i]!.value);
        return;
      }
    }
  }

  function handleKey(e: KeyboardEvent<HTMLDivElement>) {
    const last = options.length - 1;
    switch (e.key) {
      case 'ArrowDown':
      case 'ArrowUp':
        e.preventDefault();
        if (!open) openList();
        else setActive((a) => (e.key === 'ArrowDown' ? Math.min(a + 1, last) : Math.max(a - 1, 0)));
        break;
      case 'Home':
      case 'End':
        if (open) {
          e.preventDefault();
          setActive(e.key === 'Home' ? 0 : last);
        }
        break;
      case 'Enter':
        e.preventDefault();
        if (open) pick(active);
        else openList();
        break;
      case ' ':
        e.preventDefault();
        // While typing a multi-word name, a space belongs to the search.
        if (Date.now() - typed.current.at < TYPEAHEAD_MS) typeAhead(' ');
        else if (open) pick(active);
        else openList();
        break;
      case 'Escape':
        // Close only the list, not a dialog around it.
        if (open) {
          e.preventDefault();
          e.stopPropagation();
          setOpen(false);
        }
        break;
      case 'Tab':
        setOpen(false);
        break;
      default:
        if (e.key.length === 1 && !e.ctrlKey && !e.metaKey && !e.altKey) {
          e.preventDefault();
          typeAhead(e.key);
        }
    }
  }

  return (
    <div className="filter-select" ref={rootRef}>
      <span className="filter-select__label" id={labelId}>
        {label}
      </span>
      <div
        role="combobox"
        tabIndex={0}
        className="filter-select__button"
        aria-labelledby={labelId}
        aria-haspopup="listbox"
        aria-expanded={open}
        aria-controls={open ? listId : undefined}
        aria-activedescendant={open ? optionId(active) : undefined}
        onClick={() => (open ? setOpen(false) : openList())}
        onKeyDown={handleKey}
      >
        {selected && <OptionContent option={selected} withIcons={withIcons} />}
        <span className="filter-select__chevron" aria-hidden="true">
          ▾
        </span>
      </div>
      {open && (
        <ul role="listbox" id={listId} className="filter-select__list" aria-labelledby={labelId}>
          {options.map((option, i) => (
            <li
              key={option.value}
              id={optionId(i)}
              role="option"
              aria-selected={option.value === value}
              className={i === active ? 'filter-select__option filter-select__option--active' : 'filter-select__option'}
              // Keep focus on the combobox so the keyboard keeps working after a click.
              onMouseDown={(e) => e.preventDefault()}
              onMouseEnter={() => setActive(i)}
              onClick={() => pick(i)}
            >
              <OptionContent option={option} withIcons={withIcons} />
              {option.value === value && (
                <span className="filter-select__check" aria-hidden="true">
                  ✓
                </span>
              )}
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
