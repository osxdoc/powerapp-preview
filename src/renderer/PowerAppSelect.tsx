import React, { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import type { ControlNode } from '../msapp/types';
import { parseColorString } from '../engine/enums';
import type { EvalScope, PowerAppRuntime } from '../engine/runtime';
import { PowerAppIcon } from './icons';
import { evalBool, evalColor, evalNum, evalStr } from './styleUtils';

interface PowerAppSelectProps {
  runtime: PowerAppRuntime;
  control: ControlNode;
  scope: EvalScope;
  style: React.CSSProperties;
  displayMode: 'edit' | 'view' | 'disabled';
  tooltip: string;
  kind: 'dropdown' | 'combobox';
  getDisplayLabel: (item: unknown) => string;
}

interface PopupRect {
  left: number;
  width: number;
  top?: number;
  bottom?: number;
  maxHeight: number;
  zoomScale: number;
}

function resolveMenuSurface(cssColor: string): { backgroundColor: string; backdropFilter?: string } {
  const parsed = parseColorString(cssColor);
  if (!parsed) {
    return { backgroundColor: cssColor && cssColor !== 'transparent' ? cssColor : 'rgba(255, 255, 255, 0.96)', backdropFilter: 'blur(6px)' };
  }
  if (parsed.a <= 0.01) {
    return { backgroundColor: 'rgba(255, 255, 255, 0.94)', backdropFilter: 'blur(6px)' };
  }
  if (parsed.a < 0.99) {
    return { backgroundColor: cssColor, backdropFilter: 'blur(6px)' };
  }
  return { backgroundColor: cssColor };
}

function parseFontPx(fontSize: React.CSSProperties['fontSize']): number {
  if (typeof fontSize === 'number') return fontSize;
  if (typeof fontSize === 'string') {
    const n = parseFloat(fontSize);
    if (Number.isFinite(n)) {
      return fontSize.endsWith('pt') ? n * 1.333 : n;
    }
  }
  return 13;
}

export const PowerAppSelect: React.FC<PowerAppSelectProps> = ({
  runtime,
  control,
  scope,
  style,
  displayMode,
  tooltip,
  kind,
  getDisplayLabel,
}) => {
  const triggerRef = useRef<HTMLDivElement>(null);
  const searchRef = useRef<HTMLInputElement>(null);
  const popupRef = useRef<HTMLDivElement>(null);
  const [open, setOpen] = useState(false);
  const [hoveredTrigger, setHoveredTrigger] = useState(false);
  const [pressedTrigger, setPressedTrigger] = useState(false);
  const [hoveredIdx, setHoveredIdx] = useState<number | null>(null);
  const [activeKeyIdx, setActiveKeyIdx] = useState<number>(-1);
  const [query, setQuery] = useState('');
  const [popupRect, setPopupRect] = useState<PopupRect | null>(null);

  const rawItems = runtime.evalControlProp(control, 'Items', scope);
  const items: Record<string, unknown>[] = useMemo(
    () =>
      Array.isArray(rawItems)
        ? rawItems.map((it) => (it && typeof it === 'object' ? (it as Record<string, unknown>) : { Value: it }))
        : [],
    [rawItems]
  );

  const isModern =
    control.templateName.toLowerCase().includes('modern') ||
    control.templateName.toLowerCase().includes('canvas');
  const appearance = evalStr(runtime, control, 'Appearance', scope, '').toLowerCase();
  const selectMultiple = kind === 'combobox' && evalBool(runtime, control, 'SelectMultiple', scope, false);
  const isSearchable = kind === 'combobox' && evalBool(runtime, control, 'IsSearchable', scope, true);
  const allowEmpty = evalBool(runtime, control, 'AllowEmptySelection', scope, false);
  const placeholder = evalStr(
    runtime,
    control,
    'InputTextPlaceholder',
    scope,
    selectMultiple ? '+ Wählen…' : isSearchable ? 'Suchen…' : '—'
  );

  const rawFill = evalColor(runtime, control, 'Fill', scope, isModern ? (appearance === 'filleddarker' ? '#f1f5f9' : '#ffffff') : '#ffffff');
  const disabledFill = evalColor(runtime, control, 'DisabledFill', scope, '#f4f4f4');
  const hoverFill = evalColor(runtime, control, 'HoverFill', scope, isModern ? '#f1f5f9' : '#e6f0fa');
  const pressedFill = evalColor(runtime, control, 'PressedFill', scope, hoverFill);

  const normalColor = evalColor(runtime, control, 'Color', scope, '#0f172a');
  const disabledColor = evalColor(runtime, control, 'DisabledColor', scope, '#94a3b8');
  const hoverColor = evalColor(runtime, control, 'HoverColor', scope, normalColor);
  const pressedColor = evalColor(runtime, control, 'PressedColor', scope, normalColor);

  const selectionFill = evalColor(runtime, control, 'SelectionFill', scope, isModern ? '#eff6ff' : '#0f6cbd');
  const selectionColor = evalColor(runtime, control, 'SelectionColor', scope, isModern ? '#0f172a' : '#ffffff');

  const normalBorder = evalColor(runtime, control, 'BorderColor', scope, isModern ? '#cbd5e1' : 'transparent');
  const hoverBorder = evalColor(runtime, control, 'HoverBorderColor', scope, normalBorder);
  const focusedBorder = evalColor(runtime, control, 'FocusedBorderColor', scope, hoverBorder !== 'transparent' ? hoverBorder : '#2563eb');
  const disabledBorder = evalColor(runtime, control, 'DisabledBorderColor', scope, '#cbd5e1');
  const rawBorderThickness = evalNum(runtime, control, 'BorderThickness', scope, isModern ? 1 : 0);
  const borderThickness = isModern && rawBorderThickness <= 0 ? 1 : rawBorderThickness;

  const chevronBg = evalColor(runtime, control, 'ChevronBackground', scope, '');
  const chevronHoverBg = evalColor(runtime, control, 'ChevronHoverBackground', scope, chevronBg);
  const chevronDisabledBg = evalColor(runtime, control, 'ChevronDisabledBackground', scope, '#cbd5e1');
  const chevronFill = evalColor(runtime, control, 'ChevronFill', scope, '');
  const chevronHoverFill = evalColor(runtime, control, 'ChevronHoverFill', scope, chevronFill);
  const chevronDisabledFill = evalColor(runtime, control, 'ChevronDisabledFill', scope, '#94a3b8');

  const isDisabled = displayMode !== 'edit';
  const triggerBg = isDisabled
    ? disabledFill
    : pressedTrigger
      ? pressedFill
      : hoveredTrigger
        ? hoverFill
        : style.backgroundColor === 'transparent' && isModern
          ? appearance === 'filleddarker'
            ? '#f1f5f9'
            : '#ffffff'
          : rawFill;
  const triggerColor = isDisabled
    ? disabledColor
    : pressedTrigger
      ? pressedColor
      : hoveredTrigger
        ? hoverColor
        : normalColor;
  const triggerBorderColor = isDisabled
    ? disabledBorder
    : open
      ? focusedBorder
      : hoveredTrigger
        ? hoverBorder
        : normalBorder;

  const effectiveChevronBg = isDisabled
    ? chevronDisabledBg
    : hoveredTrigger && chevronHoverBg
      ? chevronHoverBg
      : chevronBg;
  const effectiveChevronFill = isDisabled
    ? chevronDisabledFill
    : hoveredTrigger && chevronHoverFill
      ? chevronHoverFill
      : chevronFill || triggerColor || '#475569';

  const selected = runtime.evalControlProp(control, 'Selected', scope);
  const rawSelItems = selectMultiple ? runtime.evalControlProp(control, 'SelectedItems', scope) : [];
  const selectedItems: Record<string, unknown>[] = Array.isArray(rawSelItems) ? rawSelItems : [];
  const selectedLabels = useMemo(
    () => new Set(selectedItems.map((it) => getDisplayLabel(it))),
    [selectedItems, getDisplayLabel]
  );
  const selectedIdx = items.findIndex((it) => it === selected || getDisplayLabel(it) === getDisplayLabel(selected));

  const filteredEntries = useMemo(() => {
    const q = query.trim().toLowerCase();
    const list = items.map((it, idx) => ({ it, idx, label: getDisplayLabel(it) || '—' }));
    if (allowEmpty && !selectMultiple && !q) {
      return [{ it: null as Record<string, unknown> | null, idx: -1, label: '—' }, ...list];
    }
    return q ? list.filter((e) => e.label.toLowerCase().includes(q)) : list;
  }, [items, query, allowEmpty, selectMultiple, getDisplayLabel]);

  const measurePopup = () => {
    const el = triggerRef.current;
    if (!el) return;
    const rect = el.getBoundingClientRect();
    const spaceBelow = window.innerHeight - rect.bottom - 8;
    const spaceAbove = rect.top - 8;
    const flipUp = spaceBelow < 190 && spaceAbove > spaceBelow;
    const maxHeight = Math.max(110, Math.min(280, flipUp ? spaceAbove : spaceBelow));
    const logicalH = typeof style.height === 'number' ? style.height : parseFloat(String(style.height || 0));
    const zoomScale = logicalH > 0 ? Math.min(1.5, Math.max(0.45, rect.height / logicalH)) : 1;
    setPopupRect({
      left: Math.max(4, Math.min(rect.left, window.innerWidth - Math.max(rect.width, 140) - 4)),
      width: Math.max(rect.width, 140),
      ...(flipUp ? { bottom: window.innerHeight - rect.top + 2 } : { top: rect.bottom + 2 }),
      maxHeight,
      zoomScale,
    });
  };

  useLayoutEffect(() => {
    if (!open) return;
    measurePopup();
    if (isSearchable) {
      window.setTimeout(() => searchRef.current?.focus(), 0);
    }
  }, [open]);

  useEffect(() => {
    if (!open) return;
    const close = () => setOpen(false);
    const handleScroll = (event: Event) => {
      // Capturing scroll also sees the scrollable options inside the portal.
      if (event.target instanceof Node && popupRef.current?.contains(event.target)) return;
      close();
    };
    window.addEventListener('resize', close);
    window.addEventListener('scroll', handleScroll, true);
    return () => {
      window.removeEventListener('resize', close);
      window.removeEventListener('scroll', handleScroll, true);
    };
  }, [open]);

  const toggleOpen = () => {
    if (isDisabled) return;
    setOpen((prev) => {
      if (!prev) {
        setQuery('');
        setHoveredIdx(null);
        // Opening clears the search, so account for the optional empty row in the full list.
        const hasEmptyRow = allowEmpty && !selectMultiple;
        setActiveKeyIdx(selectedIdx >= 0 ? selectedIdx + (hasEmptyRow ? 1 : 0) : 0);
      }
      return !prev;
    });
  };

  const commitSingle = (chosen: Record<string, unknown> | null) => {
    runtime.updateControlState(
      control.name,
      { selected: chosen, selectedItems: chosen ? [chosen] : [] },
      { prop: 'OnChange', scope }
    );
    setOpen(false);
  };

  const toggleMulti = (chosen: Record<string, unknown>) => {
    const lbl = getDisplayLabel(chosen);
    const next = selectedLabels.has(lbl)
      ? selectedItems.filter((it) => getDisplayLabel(it) !== lbl)
      : [...selectedItems, chosen];
    runtime.updateControlState(
      control.name,
      { selectedItems: next, selected: next[0] ?? null },
      { prop: 'OnChange', scope }
    );
  };

  const handleKeyDown = (e: React.KeyboardEvent) => {
    if (isDisabled) return;
    if (e.key === 'Escape') {
      if (open) {
        e.stopPropagation();
        setOpen(false);
      }
      return;
    }
    if (!open && (e.key === 'ArrowDown' || e.key === 'ArrowUp' || e.key === 'Enter' || e.key === ' ')) {
      e.preventDefault();
      toggleOpen();
      return;
    }
    if (!open) return;
    if (e.key === 'ArrowDown') {
      e.preventDefault();
      setActiveKeyIdx((prev) => Math.min(filteredEntries.length - 1, prev + 1));
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      setActiveKeyIdx((prev) => Math.max(0, prev - 1));
    } else if (e.key === 'Enter' && activeKeyIdx >= 0 && activeKeyIdx < filteredEntries.length) {
      e.preventDefault();
      const entry = filteredEntries[activeKeyIdx];
      if (selectMultiple && entry.it) toggleMulti(entry.it);
      else commitSingle(entry.it);
    }
  };

  const menuSurface = resolveMenuSurface(rawFill);
  const scaledFontPx = popupRect ? Math.max(10, parseFontPx(style.fontSize) * popupRect.zoomScale) : 13;
  const scaledPadY = popupRect ? Math.max(4, Math.round(7 * popupRect.zoomScale)) : 6;
  const scaledPadX = popupRect ? Math.max(6, Math.round(10 * popupRect.zoomScale)) : 10;
  const chevronBoxW = Math.min(34, Math.max(22, Number(style.height) || 32));
  const triggerRadius = style.borderRadius || (isModern ? '4px' : '0px');

  const menuPortal =
    open && popupRect
      ? createPortal(
          <>
            <div
              onClick={() => setOpen(false)}
              style={{ position: 'fixed', inset: 0, zIndex: 99998 }}
            />
            <div
              ref={popupRef}
              role="listbox"
              aria-multiselectable={selectMultiple || undefined}
              onKeyDown={handleKeyDown}
              style={{
                position: 'fixed',
                left: popupRect.left,
                top: popupRect.top,
                bottom: popupRect.bottom,
                width: popupRect.width,
                maxHeight: popupRect.maxHeight,
                backgroundColor: menuSurface.backgroundColor,
                backdropFilter: menuSurface.backdropFilter,
                WebkitBackdropFilter: menuSurface.backdropFilter,
                border: `1px solid ${focusedBorder !== 'transparent' ? focusedBorder : '#cbd5e1'}`,
                borderRadius: triggerRadius === '0px' ? '4px' : triggerRadius,
                boxShadow: '0 10px 28px rgba(15, 23, 42, 0.22)',
                display: 'flex',
                flexDirection: 'column',
                overflow: 'hidden',
                zIndex: 99999,
                fontFamily: style.fontFamily,
              }}
            >
              {isSearchable && (
                <div style={{ padding: Math.max(4, Math.round(6 * popupRect.zoomScale)), borderBottom: '1px solid rgba(148, 163, 184, 0.35)' }}>
                  <input
                    ref={searchRef}
                    type="text"
                    value={query}
                    onChange={(e) => {
                      setQuery(e.target.value);
                      setActiveKeyIdx(0);
                    }}
                    placeholder={placeholder}
                    style={{
                      width: '100%',
                      boxSizing: 'border-box',
                      padding: `${Math.max(3, Math.round(4 * popupRect.zoomScale))}px ${scaledPadX}px`,
                      fontSize: `${scaledFontPx}px`,
                      fontFamily: style.fontFamily,
                      border: '1px solid rgba(148, 163, 184, 0.5)',
                      borderRadius: 4,
                      outline: 'none',
                      color: normalColor,
                      backgroundColor: 'rgba(255, 255, 255, 0.85)',
                    }}
                  />
                </div>
              )}
              <div style={{ overflowY: 'auto', overscrollBehaviorY: 'contain', flex: 1 }}>
                {filteredEntries.length === 0 ? (
                  <div
                    style={{
                      padding: `${scaledPadY}px ${scaledPadX}px`,
                      fontSize: `${scaledFontPx}px`,
                      color: normalColor,
                      opacity: 0.6,
                    }}
                  >
                    —
                  </div>
                ) : (
                  filteredEntries.map((entry, listIdx) => {
                    const isSelected = selectMultiple
                      ? entry.it !== null && selectedLabels.has(entry.label)
                      : entry.it === null
                        ? selectedIdx < 0 || !selected
                        : entry.idx === selectedIdx;
                    const isHovered = hoveredIdx === listIdx || activeKeyIdx === listIdx;
                    const rowBg = isSelected
                      ? selectionFill
                      : isHovered
                        ? hoverFill
                        : 'transparent';
                    const rowColor = isSelected
                      ? selectionColor
                      : isHovered
                        ? hoverColor
                        : normalColor;

                    return (
                      <button
                        key={`${entry.idx}-${listIdx}`}
                        type="button"
                        role="option"
                        aria-selected={isSelected}
                        onMouseEnter={() => {
                          setHoveredIdx(listIdx);
                          setActiveKeyIdx(listIdx);
                        }}
                        onMouseLeave={() => setHoveredIdx(null)}
                        onClick={() => {
                          if (selectMultiple && entry.it) toggleMulti(entry.it);
                          else commitSingle(entry.it);
                        }}
                        style={{
                          width: '100%',
                          border: 'none',
                          backgroundColor: rowBg,
                          color: rowColor,
                          fontFamily: style.fontFamily,
                          fontSize: `${scaledFontPx}px`,
                          fontWeight: isSelected ? 600 : style.fontWeight || 400,
                          padding: `${scaledPadY}px ${scaledPadX}px`,
                          textAlign: 'left',
                          cursor: 'pointer',
                          display: 'flex',
                          alignItems: 'center',
                          gap: 6,
                          lineHeight: 1.3,
                          transition: 'background-color 60ms ease, color 60ms ease',
                        }}
                      >
                        {selectMultiple && (
                          <span style={{ width: 14, flexShrink: 0, textAlign: 'center', fontWeight: 700 }}>
                            {isSelected ? '✓' : ''}
                          </span>
                        )}
                        <span style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                          {entry.label}
                        </span>
                      </button>
                    );
                  })
                )}
              </div>
            </div>
          </>,
          document.body
        )
      : null;

  return (
    <>
      <div
        ref={triggerRef}
        title={tooltip || undefined}
        role="combobox"
        tabIndex={isDisabled ? -1 : 0}
        aria-expanded={open}
        aria-disabled={isDisabled}
        onClick={toggleOpen}
        onKeyDown={handleKeyDown}
        onMouseEnter={() => setHoveredTrigger(true)}
        onMouseLeave={() => {
          setHoveredTrigger(false);
          setPressedTrigger(false);
        }}
        onMouseDown={() => {
          if (!isDisabled) setPressedTrigger(true);
        }}
        onMouseUp={() => setPressedTrigger(false)}
        style={{
          ...style,
          backgroundColor: triggerBg,
          color: triggerColor,
          borderColor: triggerBorderColor,
          borderWidth: borderThickness,
          borderStyle: borderThickness > 0 ? 'solid' : 'none',
          borderRadius: triggerRadius,
          padding: 0,
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          overflow: 'hidden',
          outline: 'none',
          cursor: isDisabled ? 'not-allowed' : 'pointer',
        }}
      >
        {selectMultiple ? (
          <div
            style={{
              flex: 1,
              minWidth: 0,
              height: '100%',
              padding: '2px 6px',
              display: 'flex',
              alignItems: 'center',
              gap: 4,
              flexWrap: 'wrap',
              overflowY: 'auto',
            }}
          >
            {selectedItems.length === 0 ? (
              <span style={{ opacity: 0.6, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
                {placeholder}
              </span>
            ) : (
              selectedItems.map((it, idx) => (
                <span
                  key={idx}
                  onClick={(e) => e.stopPropagation()}
                  style={{
                    display: 'inline-flex',
                    alignItems: 'center',
                    gap: 4,
                    backgroundColor: selectionFill === 'transparent' ? '#e2e8f0' : selectionFill,
                    color: selectionFill === 'transparent' ? '#0f172a' : selectionColor,
                    borderRadius: 4,
                    padding: '1px 6px',
                    fontSize: '0.85em',
                  }}
                >
                  {getDisplayLabel(it)}
                  {!isDisabled && (
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        toggleMulti(it);
                      }}
                      style={{
                        border: 'none',
                        background: 'transparent',
                        color: 'inherit',
                        cursor: 'pointer',
                        padding: 0,
                        lineHeight: 1,
                      }}
                    >
                      ×
                    </button>
                  )}
                </span>
              ))
            )}
          </div>
        ) : (
          <span
            style={{
              flex: 1,
              minWidth: 0,
              paddingLeft: Math.max(6, Number(style.paddingLeft) || 8),
              paddingRight: 6,
              overflow: 'hidden',
              textOverflow: 'ellipsis',
              whiteSpace: 'nowrap',
              opacity: selected ? 1 : 0.6,
            }}
          >
            {selected ? getDisplayLabel(selected) : placeholder}
          </span>
        )}
        <div
          style={{
            width: chevronBoxW,
            height: '100%',
            flexShrink: 0,
            backgroundColor: effectiveChevronBg || 'transparent',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            transition: 'background-color 80ms ease',
          }}
        >
          <div
            style={{
              display: 'flex',
              transform: open ? 'rotate(180deg)' : 'rotate(0deg)',
              transition: 'transform 120ms ease',
            }}
          >
            <PowerAppIcon name="ChevronDown" color={effectiveChevronFill} size={15} />
          </div>
        </div>
      </div>
      {menuPortal}
    </>
  );
};
