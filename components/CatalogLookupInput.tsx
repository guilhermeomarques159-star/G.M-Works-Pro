'use client';

import React, { useId, useMemo, useRef, useState } from 'react';

export interface CatalogMatch {
  num: string;
  title: string;
}

function normalizeText(value: string): string {
  return value
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .trim();
}

export function searchCatalogEntries(
  catalog: Record<string, string>,
  rawQuery: string,
  maxResults = 14
): CatalogMatch[] {
  const trimmed = rawQuery.trim();
  if (!trimmed) return [];

  const normQuery = normalizeText(trimmed);
  const strippedPrefix = normQuery.replace(/^(?:n[º°o]?\.?\s*|esbo[cç]o\s*|c[âa]ntico\s*)+/i, '').trim();
  const isNumericQuery = /^\d+$/.test(strippedPrefix);
  const numericKey = isNumericQuery ? String(parseInt(strippedPrefix, 10)) : '';
  const tokens = normQuery.split(/\s+/).filter(Boolean);

  const scored: { item: CatalogMatch; score: number }[] = [];

  for (const [num, title] of Object.entries(catalog)) {
    const normTitle = normalizeText(title);

    if (isNumericQuery && numericKey) {
      if (num === numericKey) {
        scored.push({ item: { num, title }, score: 1000 });
        continue;
      }
      if (num.startsWith(numericKey)) {
        scored.push({ item: { num, title }, score: 800 - Number(num) * 0.01 });
        continue;
      }
      if (normTitle.includes(numericKey)) {
        scored.push({ item: { num, title }, score: 300 });
        continue;
      }
      continue;
    }

    if (normTitle === normQuery) {
      scored.push({ item: { num, title }, score: 950 });
      continue;
    }
    if (normTitle.startsWith(normQuery)) {
      scored.push({ item: { num, title }, score: 750 - Number(num) * 0.01 });
      continue;
    }
    if (normTitle.includes(normQuery)) {
      scored.push({ item: { num, title }, score: 600 - Number(num) * 0.01 });
      continue;
    }

    const haystack = `${num} ${normTitle}`;
    if (tokens.length > 1 && tokens.every((tok) => haystack.includes(tok))) {
      scored.push({ item: { num, title }, score: 450 - Number(num) * 0.01 });
    }
  }

  scored.sort((a, b) => {
    if (b.score !== a.score) return b.score - a.score;
    return Number(a.item.num) - Number(b.item.num);
  });

  return scored.slice(0, maxResults).map((s) => s.item);
}

interface CatalogLookupInputProps {
  id?: string;
  value: string;
  onChange: (nextValue: string) => void;
  onSelectEntry: (num: string, title: string) => void;
  catalog: Record<string, string>;
  formatBadge?: (num: string) => string;
  autoResolveExactNumberOnBlur?: boolean;
  placeholder?: string;
  ariaLabel?: string;
  className?: string;
  wrapperClassName?: string;
  inputMode?: 'text' | 'numeric';
  required?: boolean;
  autoFocus?: boolean;
  kindLabel?: string;
  dropdownAlign?: 'left' | 'right';
  onEscape?: () => void;
  onCustomEnter?: () => void;
}

export default function CatalogLookupInput({
  id,
  value,
  onChange,
  onSelectEntry,
  catalog,
  formatBadge,
  autoResolveExactNumberOnBlur = true,
  placeholder,
  ariaLabel,
  className = '',
  wrapperClassName = '',
  inputMode = 'text',
  required,
  autoFocus,
  kindLabel,
  dropdownAlign = 'left',
  onEscape,
  onCustomEnter,
}: CatalogLookupInputProps) {
  const [open, setOpen] = useState(false);
  const [highlightIndex, setHighlightIndex] = useState(0);
  const containerRef = useRef<HTMLDivElement | null>(null);
  const listboxId = useId();

  const matches = useMemo(
    () => (open ? searchCatalogEntries(catalog, value) : []),
    [open, catalog, value]
  );

  const clampedHighlight =
    matches.length === 0 ? -1 : Math.min(highlightIndex, matches.length - 1);

  const selectEntry = (match: CatalogMatch) => {
    setOpen(false);
    setHighlightIndex(0);
    onSelectEntry(match.num, match.title);
  };

  const tryAutoResolvePureNumber = (): boolean => {
    const trimmed = value.trim();
    if (!/^\d+$/.test(trimmed)) return false;
    const normNum = String(parseInt(trimmed, 10));
    const foundTitle = catalog[normNum];
    if (!foundTitle) return false;
    setOpen(false);
    onSelectEntry(normNum, foundTitle);
    return true;
  };

  return (
    <div
      ref={containerRef}
      className={`relative min-w-0 ${wrapperClassName}`}
    >
      <input
        id={id}
        type="text"
        role="combobox"
        inputMode={inputMode}
        required={required}
        autoFocus={autoFocus}
        value={value}
        aria-label={ariaLabel}
        aria-autocomplete="list"
        aria-controls={listboxId}
        aria-expanded={open && matches.length > 0}
        placeholder={placeholder}
        onChange={(e) => {
          onChange(e.target.value);
          setOpen(true);
          setHighlightIndex(0);
        }}
        onBlur={() => {
          setOpen(false);
          if (autoResolveExactNumberOnBlur) {
            tryAutoResolvePureNumber();
          }
        }}
        onKeyDown={(e) => {
          if (e.key === 'ArrowDown' && matches.length > 0) {
            e.preventDefault();
            setOpen(true);
            setHighlightIndex((prev) =>
              prev + 1 >= matches.length ? 0 : prev + 1
            );
            return;
          }
          if (e.key === 'ArrowUp' && matches.length > 0) {
            e.preventDefault();
            setOpen(true);
            setHighlightIndex((prev) =>
              prev - 1 < 0 ? matches.length - 1 : prev - 1
            );
            return;
          }
          if (e.key === 'Escape') {
            if (open) {
              e.stopPropagation();
              setOpen(false);
            } else {
              onEscape?.();
            }
            return;
          }
          if (e.key === 'Enter') {
            if (open && clampedHighlight >= 0 && matches[clampedHighlight]) {
              e.preventDefault();
              selectEntry(matches[clampedHighlight]);
              return;
            }
            if (autoResolveExactNumberOnBlur && tryAutoResolvePureNumber()) {
              e.preventDefault();
              return;
            }
            onCustomEnter?.();
          }
        }}
        className={className}
      />

      {open && matches.length > 0 && (
        <div
          id={listboxId}
          role="listbox"
          className={`absolute top-full mt-1 z-50 min-w-full w-max max-w-[min(92vw,420px)] max-h-60 overflow-y-auto rounded-xl bg-white dark:bg-[#1E1D24] border border-[#18171C]/15 dark:border-white/15 shadow-lg py-1 ${
            dropdownAlign === 'right' ? 'right-0' : 'left-0'
          }`}
        >
          {kindLabel && (
            <div className="px-3 py-1 text-[10px] font-semibold uppercase tracking-wider text-[#18171C]/50 dark:text-[#F4F4F6]/50 border-b border-[#18171C]/8 dark:border-white/[0.06]">
              {kindLabel}
            </div>
          )}
          {matches.map((item, idx) => {
            const isHighlighted = idx === clampedHighlight;
            const badgeText = formatBadge ? formatBadge(item.num) : item.num;
            return (
              <button
                key={item.num}
                type="button"
                role="option"
                aria-selected={isHighlighted}
                onMouseDown={(e) => {
                  e.preventDefault();
                  selectEntry(item);
                }}
                className={`w-full min-h-[44px] px-3 py-2 text-left flex items-center gap-2.5 text-xs sm:text-sm transition-colors ${
                  isHighlighted
                    ? 'bg-[#2756CA]/12 dark:bg-[#7AA2FF]/15 text-[#18171C] dark:text-[#F4F4F6]'
                    : 'text-[#18171C] dark:text-[#F4F4F6] hover:bg-[#F4F4F6] dark:hover:bg-white/[0.06]'
                }`}
              >
                <span className="px-2 py-0.5 rounded-md bg-[#2756CA]/12 dark:bg-[#7AA2FF]/18 text-[#2756CA] dark:text-[#7AA2FF] font-display font-bold text-xs tabular-nums shrink-0">
                  {badgeText}
                </span>
                <span className="min-w-0 flex-1 break-words leading-snug">
                  {item.title}
                </span>
              </button>
            );
          })}
        </div>
      )}
    </div>
  );
}
