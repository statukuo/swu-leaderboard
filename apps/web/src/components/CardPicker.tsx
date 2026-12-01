import { useCallback, useEffect, useId, useMemo, useRef, useState, type KeyboardEvent, type MouseEvent } from 'react';
import { BASES, LEADERS, cardSearchText, type Base, type CardLocale, type CardUsage, type Leader } from '@swu/shared';
import { useCardLocale } from '../hooks/useCardLocale';
import './CardPicker.less';

interface Props {
  kind: 'leader' | 'base';
  label: string;
  value: string;
  onChange: (id: string) => void;
  /** Cards this side has played before, most played first. They go to the top of the list. */
  usage?: readonly CardUsage[];
}

type Card = Leader | Base;

function cardName(card: Card, locale: CardLocale): { name: string; detail: string } {
  if ('subtitle' in card) return { name: card.name[locale], detail: card.subtitle[locale] };
  return { name: card.name[locale], detail: `${card.set.code} · ${card.hp ?? '?'} HP · ${card.aspects.join(', ')}` };
}

function normalize(value: string): string {
  return value
    .normalize('NFKD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .trim();
}

/** Card image that hides itself when the file is missing (e.g. before `npm run cards:fetch`). */
function CardImage({ card }: { card: Card }) {
  const [failed, setFailed] = useState(false);
  if (!card.image || failed) return null;
  return <img src={card.image} alt="" loading="lazy" onError={() => setFailed(true)} />;
}

/**
 * Pick a leader or base in a popup: search by name (English or Spanish, subtitle, set or aspect) or click the
 * card image. Uses a native modal <dialog>, which keeps focus inside, closes on Escape and returns focus to the
 * button that opened it.
 */
export function CardPicker({ kind, label, value, onChange, usage }: Props) {
  const locale = useCardLocale();
  const cards: readonly Card[] = kind === 'leader' ? LEADERS : BASES;
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState('');
  const searchRef = useRef<HTMLInputElement>(null);
  const dialogRef = useRef<HTMLDialogElement>(null);
  const titleId = useId();
  const labelId = useId();

  const selected = cards.find((c) => c.id === value);
  const games = useMemo(() => new Map((usage ?? []).map((u, rank) => [u.id, { games: u.games, rank }])), [usage]);
  const rankOf = useCallback((card: Card) => games.get(card.id)?.rank ?? Number.MAX_SAFE_INTEGER, [games]);
  // Played cards first, in usage order; the rest keep the catalog order (Array.sort is stable).
  const index = useMemo(
    () =>
      cards
        .map((card) => ({ card, text: cardSearchText(card) }))
        .sort((a, b) => rankOf(a.card) - rankOf(b.card)),
    [cards, rankOf],
  );
  const matches = useMemo(() => {
    const words = normalize(query).split(/\s+/).filter(Boolean);
    return index.filter(({ text }) => words.every((w) => text.includes(w))).map(({ card }) => card);
  }, [index, query]);

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;
    if (open && !dialog.open) {
      if (typeof dialog.showModal === 'function') dialog.showModal();
      else dialog.setAttribute('open', '');
      searchRef.current?.focus();
    } else if (!open && dialog.open) {
      if (typeof dialog.close === 'function') dialog.close();
      else dialog.removeAttribute('open');
    }
  }, [open]);

  function close() {
    setOpen(false);
    setQuery('');
  }

  function choose(card: Card) {
    onChange(card.id);
    close();
  }

  /** Clicks on the backdrop land on the <dialog> itself, not on its content. */
  function handleDialogClick(e: MouseEvent<HTMLDialogElement>) {
    if (e.target === e.currentTarget) close();
  }

  function handleSearchKey(e: KeyboardEvent<HTMLInputElement>) {
    if (e.key === 'Enter') {
      e.preventDefault();
      if (matches.length === 1) choose(matches[0]!);
    }
  }

  const noun = kind === 'leader' ? 'leader' : 'base';
  const current = selected ? cardName(selected, locale) : null;

  return (
    <div className="card-picker">
      <span className="card-picker__label" id={labelId}>
        {label}
      </span>
      <button
        type="button"
        className="card-picker__current"
        aria-labelledby={labelId}
        aria-describedby={`${labelId}-value`}
        aria-haspopup="dialog"
        onClick={() => setOpen(true)}
      >
        {selected && <CardImage card={selected} />}
        <span id={`${labelId}-value`}>
          {!current && value ? (
            <>
              <strong>Unknown card</strong>
              <br />
              <span className="muted">{value} (not in the card list)</span>
            </>
          ) : current ? (
            <>
              <strong>{current.name}</strong>
              <br />
              <span className="muted">{current.detail}</span>
            </>
          ) : (
            <span className="card-picker__placeholder">Choose a {noun}…</span>
          )}
        </span>
      </button>

      <dialog
        ref={dialogRef}
        className="card-picker__dialog"
        aria-labelledby={titleId}
        onClose={close}
        onClick={handleDialogClick}
      >
        <div className="card-picker__panel">
          <div className="card-picker__header">
            <h2 id={titleId}>{label}</h2>
            <button type="button" className="btn btn--small" aria-label="Close" onClick={close}>
              ✕
            </button>
          </div>
          <input
            ref={searchRef}
            type="search"
            className="card-picker__search"
            placeholder={`Search ${noun}s by name, set or aspect…`}
            aria-label={`Search ${label}`}
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            onKeyDown={handleSearchKey}
          />
          <span className="card-picker__count" aria-live="polite">
            {matches.length} {matches.length === 1 ? noun : `${noun}s`}
          </span>
          <div className="card-picker__grid">
            {matches.map((card) => {
              const { name, detail } = cardName(card, locale);
              const played = games.get(card.id)?.games;
              return (
                <button
                  key={card.id}
                  type="button"
                  className="card-picker__option"
                  aria-pressed={card.id === value}
                  aria-label={`${name}, ${detail}`}
                  onClick={() => choose(card)}
                >
                  <CardImage card={card} />
                  <span className="card-picker__option-name">{name}</span>
                  <span className="muted">{detail}</span>
                  {played !== undefined && (
                    <span className="card-picker__played">
                      Played {played} {played === 1 ? 'time' : 'times'}
                    </span>
                  )}
                </button>
              );
            })}
          </div>
        </div>
      </dialog>
    </div>
  );
}
