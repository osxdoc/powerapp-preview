import React, { useEffect, useRef, useState } from 'react';
import type { ControlNode } from '../msapp/types';
import { isBlankValue, toNumber, toStringVal, type EvalScope, type PowerAppRuntime } from '../engine/runtime';
import { PowerAppIcon } from './icons';
import {
  computeBaseBoxStyle,
  evalBool,
  evalColor,
  evalNum,
  evalStr,
  mapHorizontalAlign,
  mapJustifyFromAlign,
  mapVerticalAlign,
  sanitizeHtml,
} from './styleUtils';

interface ControlRendererProps {
  runtime: PowerAppRuntime;
  control: ControlNode;
  scope: EvalScope;
  inFlexContainer?: boolean;
  forcedWidth?: number;
}

export function normalizeTemplateKind(ctrl: ControlNode): string {
  const name = (ctrl.templateName || '').toLowerCase();
  const id = (ctrl.templateId || '').toLowerCase();

  if (name === 'group') return 'group';
  if (name === 'screen') return 'screen';
  if (name === 'hostcontrol') return 'hostcontrol';
  if (name === 'gallerytemplate') return 'gallerytemplate';
  if (name === 'gallery') return 'gallery';
  if (name === 'groupcontainer' || id.includes('groupcontainer')) return 'container';
  if (name === 'button' || name === 'modernbutton' || name.includes('buttoncanvas') || id.includes('buttoncanvas')) return 'button';
  if (name === 'label' || name === 'moderntext' || name.includes('textcanvas') || id.includes('textcanvas')) return 'label';
  if (name === 'text' || name.includes('textinput')) return 'textinput';
  if (name === 'richtexteditor' || id.includes('richtexteditor')) return 'richtexteditor';
  if (name === 'htmlviewer' || name === 'htmltext') return 'htmlviewer';
  if (name === 'icon') return 'icon';
  if (name === 'image') return 'image';
  if (name === 'rectangle') return 'rectangle';
  if (name === 'circle') return 'circle';
  if (name === 'dropdown' || name === 'moderndropdown' || name.includes('dropdowncanvas')) return 'dropdown';
  if (name === 'combobox' || name === 'moderncombobox' || name.includes('comboboxcanvas')) return 'combobox';
  if (name === 'checkbox' || name.includes('checkboxcanvas')) return 'checkbox';
  if (name === 'toggle' || name === 'toggleswitch' || name.includes('togglecanvas')) return 'toggle';
  if (name === 'radio' || name.includes('radiogroup')) return 'radio';
  if (name === 'slider' || name.includes('slidercanvas')) return 'slider';
  if (name === 'datepicker' || name.includes('datepicker')) return 'datepicker';
  if (name === 'rating') return 'rating';
  if (name === 'listbox') return 'listbox';
  if (name === 'tablist' || name.includes('tablist')) return 'tablist';
  if (name === 'link' || name.includes('linkcanvas')) return 'link';
  if (name === 'badge' || name.includes('badgecanvas')) return 'badge';
  if (name === 'spinner' || name.includes('spinnercanvas')) return 'spinner';
  if (name === 'header' || name === 'headercanvas' || id.includes('headercanvas')) return 'header';
  if (name === 'progressbar' || name === 'progressbarcanvas' || id.includes('progressbarcanvas')) return 'progressbar';
  if (name === 'avatar' || name === 'avatarcanvas' || id.includes('avatarcanvas')) return 'avatar';
  if (name === 'infobutton' || name === 'infobuttoncanvas' || id.includes('infobuttoncanvas')) return 'infobutton';
  if (name === 'timer') return 'timer';
  if (name === 'datatable' || name.includes('tablecanvas')) return 'datatable';
  if (name === 'form' || name === 'formviewer') return 'form';
  if (name === 'typeddatacard' || name === 'datacard') return 'datacard';
  if (name === 'barchart' || name === 'columnchart' || name === 'linechart' || name === 'piechart') return 'chart';
  return 'unknown';
}

function getDisplayLabel(item: unknown): string {
  if (item === null || item === undefined) return '';
  if (typeof item !== 'object') return toStringVal(item);
  const rec = item as Record<string, unknown>;
  if ('Value' in rec) return toStringVal(rec.Value);
  if ('Title' in rec) return toStringVal(rec.Title);
  if ('Name' in rec) return toStringVal(rec.Name);
  const firstVal = Object.values(rec).find((v) => typeof v === 'string' || typeof v === 'number');
  return firstVal !== undefined ? toStringVal(firstVal) : '';
}

export const ControlRenderer: React.FC<ControlRendererProps> = ({
  runtime,
  control,
  scope,
  inFlexContainer = false,
  forcedWidth,
}) => {
  const [hover, setHover] = useState(false);
  const [pressed, setPressed] = useState(false);
  const [infoOpen, setInfoOpen] = useState(false);
  const rteRef = useRef<HTMLDivElement>(null);

  const kind = normalizeTemplateKind(control);

  // Groups, galleryTemplate, and headless hostControl are structural metadata, not rendered visually
  if (kind === 'group' || kind === 'gallerytemplate' || kind === 'hostcontrol') {
    return null;
  }

  // Canvas component instance: render its component definition children if present
  const compDef = runtime.app.components[control.templateName];
  const interactiveState: 'normal' | 'hover' | 'pressed' = pressed ? 'pressed' : hover ? 'hover' : 'normal';
  const { style, displayMode, visible, tooltip } = computeBaseBoxStyle(
    runtime,
    control,
    scope,
    inFlexContainer,
    interactiveState
  );

  // Timer effect hook must stay unconditional wrt React hooks rules
  useEffect(() => {
    if (kind !== 'timer' || !visible) return;
    const autoStart = evalBool(runtime, control, 'AutoStart', scope, false);
    const duration = Math.max(100, evalNum(runtime, control, 'Duration', scope, 5000));
    const repeat = evalBool(runtime, control, 'Repeat', scope, false);
    if (!autoStart) return;
    const timerId = window.setInterval(() => {
      runtime.triggerBehavior(control, 'OnTimerEnd', scope);
      if (!repeat) window.clearInterval(timerId);
    }, duration);
    return () => window.clearInterval(timerId);
  }, [kind, visible, control.name, runtime]);

  // Keep contentEditable RichTextEditor synced when externally reset/updated without disrupting active typing
  const rteHtml = kind === 'richtexteditor' ? sanitizeHtml(toStringVal(runtime.evalControlProp(control, 'HtmlText', scope))) : '';
  useEffect(() => {
    const el = rteRef.current;
    if (kind !== 'richtexteditor' || !el) return;
    if (document.activeElement !== el && el.innerHTML !== rteHtml) {
      el.innerHTML = rteHtml;
    }
  }, [kind, rteHtml]);

  if (!visible) return null;

  const hasOnSelect = Boolean(runtime.getRawRule(control, 'OnSelect') && runtime.getRawRule(control, 'OnSelect')?.trim() !== 'false');
  const isInteractive = displayMode === 'edit' && hasOnSelect;

  const mouseHandlers = {
    onMouseEnter: () => setHover(true),
    onMouseLeave: () => {
      setHover(false);
      setPressed(false);
    },
    onMouseDown: () => {
      if (displayMode === 'edit') setPressed(true);
    },
    onMouseUp: () => setPressed(false),
  };

  const handleSelectClick = (e: React.MouseEvent) => {
    if (displayMode !== 'edit') return;
    if (hasOnSelect) {
      e.stopPropagation();
      runtime.triggerBehavior(control, 'OnSelect', scope);
    }
  };

  if (compDef) {
    const compScope: EvalScope = {
      ...scope,
      parentControl: control,
      componentInstance: control,
      componentDefName: compDef.name,
    };
    return (
      <div style={{ ...style, padding: 0, overflow: 'hidden' }} title={tooltip || undefined}>
        {compDef.children
          .slice()
          .sort((a, b) => evalNum(runtime, a, 'ZIndex', compScope, 1) - evalNum(runtime, b, 'ZIndex', compScope, 1))
          .map((ch) => (
            <ControlRenderer key={ch.id} runtime={runtime} control={ch} scope={compScope} />
          ))}
      </div>
    );
  }

  // --- BUTTON ---
  if (kind === 'button') {
    const text = evalStr(runtime, control, 'Text', scope, '');
    const align = evalStr(runtime, control, 'Align', scope, 'center');
    const valign = evalStr(runtime, control, 'VerticalAlign', scope, 'middle');
    const isDecorativePanel = displayMode === 'disabled' && text === '';
    const isModernBtn = control.templateName.toLowerCase().includes('modern') || control.templateName.toLowerCase().includes('canvas');
    const appearance = evalStr(runtime, control, 'Appearance', scope, '').toLowerCase();
    const modernFill =
      isModernBtn && style.backgroundColor === 'transparent'
        ? appearance === 'primary'
          ? '#0f6cbd'
          : appearance === 'outline' || appearance === 'subtle' || appearance === 'transparent'
            ? '#ffffff'
            : '#f3f4f6'
        : style.backgroundColor;
    const modernColor =
      isModernBtn && appearance === 'primary' && !runtime.getRawRule(control, 'Color')
        ? '#ffffff'
        : style.color;
    const modernBorder =
      isModernBtn && appearance === 'outline' && !style.borderWidth
        ? '1px solid #cbd5e1'
        : undefined;

    return (
      <button
        type="button"
        disabled={displayMode !== 'edit'}
        title={tooltip || undefined}
        {...mouseHandlers}
        onClick={handleSelectClick}
        style={{
          ...style,
          backgroundColor: modernFill,
          color: modernColor,
          border: modernBorder,
          display: 'flex',
          alignItems: mapVerticalAlign(valign),
          justifyContent: mapJustifyFromAlign(align),
          textAlign: mapHorizontalAlign(align),
          cursor: displayMode === 'edit' ? 'pointer' : 'default',
          pointerEvents: isDecorativePanel ? 'none' : 'auto',
          overflow: 'hidden',
          whiteSpace: 'pre-wrap',
          outline: 'none',
        }}
      >
        {text}
      </button>
    );
  }

  // --- LABEL / MODERN TEXT ---
  if (kind === 'label') {
    const text = evalStr(runtime, control, 'Text', scope, '');
    const align = evalStr(runtime, control, 'Align', scope, 'left');
    const valign = evalStr(runtime, control, 'VerticalAlign', scope, 'middle');
    const wrap = evalBool(runtime, control, 'Wrap', scope, true);
    const autoHeight = evalBool(runtime, control, 'AutoHeight', scope, false);
    const overflowRaw = evalStr(runtime, control, 'Overflow', scope, 'hidden').toLowerCase();
    const boxHeight = evalNum(runtime, control, 'Height', scope, 0);
    const sizePt = evalNum(runtime, control, 'Size', scope, 13);
    const singleLineOnly = !autoHeight && boxHeight > 0 && boxHeight < sizePt * 1.333 * 1.8 && !text.includes('\n');

    return (
      <div
        title={tooltip || undefined}
        {...mouseHandlers}
        onClick={handleSelectClick}
        style={{
          ...style,
          height: autoHeight ? 'auto' : style.height,
          minHeight: autoHeight ? style.height : undefined,
          display: 'flex',
          alignItems: mapVerticalAlign(valign),
          justifyContent: mapJustifyFromAlign(align),
          textAlign: mapHorizontalAlign(align),
          whiteSpace: wrap && !singleLineOnly ? 'pre-wrap' : 'nowrap',
          overflow: overflowRaw === 'auto' || overflowRaw === 'scroll' ? 'auto' : 'hidden',
          wordBreak: 'break-word',
          cursor: isInteractive ? 'pointer' : 'default',
          pointerEvents: hasOnSelect ? 'auto' : 'none',
        }}
      >
        <span style={{ width: '100%' }}>{text}</span>
      </div>
    );
  }

  // --- TEXT INPUT ---
  if (kind === 'textinput') {
    const liveText = toStringVal(runtime.evalControlProp(control, 'Text', scope));
    const hint = evalStr(runtime, control, 'HintText', scope, '');
    const mode = evalStr(runtime, control, 'Mode', scope, 'singleline').toLowerCase();
    const align = evalStr(runtime, control, 'Align', scope, 'left');
    const format = evalStr(runtime, control, 'Format', scope, 'text').toLowerCase();

    // DisplayMode.View renders as non-interactive styled box (very common in PowerApps headers/readout fields!)
    if (displayMode === 'view') {
      return (
        <div
          title={tooltip || undefined}
          {...mouseHandlers}
          onClick={handleSelectClick}
          style={{
            ...style,
            display: 'flex',
            alignItems: mode === 'multiline' ? 'flex-start' : 'center',
            justifyContent: mapJustifyFromAlign(align),
            textAlign: mapHorizontalAlign(align),
            overflow: 'hidden',
            whiteSpace: mode === 'multiline' ? 'pre-wrap' : 'nowrap',
            textOverflow: 'ellipsis',
            cursor: hasOnSelect ? 'pointer' : 'default',
          }}
        >
          {mode === 'password' ? '•'.repeat(liveText.length) : liveText || <span style={{ opacity: 0.45 }}>{hint}</span>}
        </div>
      );
    }

    const commonInputStyle: React.CSSProperties = {
      ...style,
      textAlign: mapHorizontalAlign(align),
      outline: 'none',
      userSelect: 'text',
      cursor: displayMode === 'disabled' ? 'not-allowed' : 'text',
      resize: 'none',
    };

    const onChange = (val: string) => {
      runtime.updateControlState(control.name, { text: val }, { prop: 'OnChange', scope });
    };

    if (mode === 'multiline') {
      return (
        <textarea
          value={liveText}
          placeholder={hint}
          disabled={displayMode === 'disabled'}
          title={tooltip || undefined}
          {...mouseHandlers}
          onChange={(e) => onChange(e.target.value)}
          onClick={handleSelectClick}
          style={commonInputStyle}
        />
      );
    }

    return (
      <input
        type={mode === 'password' ? 'password' : format === 'number' ? 'number' : 'text'}
        value={liveText}
        placeholder={hint}
        disabled={displayMode === 'disabled'}
        title={tooltip || undefined}
        {...mouseHandlers}
        onChange={(e) => onChange(e.target.value)}
        onClick={handleSelectClick}
        style={commonInputStyle}
      />
    );
  }

  // --- RICH TEXT EDITOR ---
  if (kind === 'richtexteditor') {
    const execCmd = (cmd: string) => {
      const el = rteRef.current;
      if (!el || displayMode !== 'edit') return;
      el.focus();
      document.execCommand(cmd, false);
      runtime.updateControlState(control.name, { text: sanitizeHtml(el.innerHTML) }, { prop: 'OnChange', scope });
    };

    return (
      <div
        title={tooltip || undefined}
        style={{
          ...style,
          padding: 0,
          backgroundColor: style.backgroundColor === 'transparent' ? '#ffffff' : style.backgroundColor,
          borderWidth: style.borderWidth || 1,
          borderStyle: style.borderStyle === 'none' ? 'solid' : style.borderStyle,
          borderColor: style.borderColor === 'transparent' ? '#cbd5e1' : style.borderColor,
          display: 'flex',
          flexDirection: 'column',
          overflow: 'hidden',
        }}
      >
        <div
          style={{
            height: 28,
            backgroundColor: '#f8fafc',
            borderBottom: '1px solid #e2e8f0',
            padding: '0 6px',
            display: 'flex',
            alignItems: 'center',
            gap: 4,
            fontSize: 12,
            color: '#475569',
            flexShrink: 0,
          }}
        >
          <button type="button" className="rte-tool-btn" onMouseDown={(e) => { e.preventDefault(); execCmd('bold'); }} title="Fett">
            <strong>B</strong>
          </button>
          <button type="button" className="rte-tool-btn" onMouseDown={(e) => { e.preventDefault(); execCmd('italic'); }} title="Kursiv">
            <em>I</em>
          </button>
          <button type="button" className="rte-tool-btn" onMouseDown={(e) => { e.preventDefault(); execCmd('underline'); }} title="Unterstrichen">
            <span style={{ textDecoration: 'underline' }}>U</span>
          </button>
          <span style={{ opacity: 0.35, margin: '0 2px' }}>|</span>
          <button type="button" className="rte-tool-btn" onMouseDown={(e) => { e.preventDefault(); execCmd('insertUnorderedList'); }} title="Liste">
            • List
          </button>
        </div>
        <div
          ref={rteRef}
          contentEditable={displayMode === 'edit'}
          suppressContentEditableWarning
          role="textbox"
          aria-multiline="true"
          data-placeholder="Rich Text..."
          className="pa-rte-editable"
          onInput={(e) => {
            const html = sanitizeHtml((e.currentTarget as HTMLDivElement).innerHTML);
            runtime.updateControlState(control.name, { text: html }, { prop: 'OnChange', scope });
          }}
          style={{
            flex: 1,
            width: '100%',
            overflowY: 'auto',
            outline: 'none',
            padding: '8px 10px',
            fontFamily: style.fontFamily,
            fontSize: style.fontSize,
            color: style.color,
            backgroundColor: 'transparent',
            userSelect: 'text',
            cursor: displayMode === 'edit' ? 'text' : 'default',
          }}
        />
      </div>
    );
  }

  // --- HTML VIEWER ---
  if (kind === 'htmlviewer') {
    const html = evalStr(runtime, control, 'HtmlText', scope, '');
    const autoHeight = evalBool(runtime, control, 'AutoHeight', scope, false);
    return (
      <div
        title={tooltip || undefined}
        onClick={handleSelectClick}
        style={{
          ...style,
          height: autoHeight ? 'auto' : style.height,
          overflowY: 'auto',
          userSelect: 'text',
        }}
        dangerouslySetInnerHTML={{ __html: sanitizeHtml(html) }}
      />
    );
  }

  // --- ICON ---
  if (kind === 'icon') {
    const iconName = evalStr(runtime, control, 'Icon', scope, control.variantName || 'Cancel');
    const w = evalNum(runtime, control, 'Width', scope, 32);
    const h = evalNum(runtime, control, 'Height', scope, 32);
    const iconSize = Math.min(w, h) * 0.72;

    return (
      <div
        role={isInteractive ? 'button' : undefined}
        title={tooltip || undefined}
        {...mouseHandlers}
        onClick={handleSelectClick}
        style={{
          ...style,
          padding: 0,
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
          cursor: isInteractive ? 'pointer' : 'default',
          opacity: displayMode === 'disabled' ? 0.45 : 1,
        }}
      >
        <PowerAppIcon name={iconName} color={String(style.color || '#111827')} size={iconSize} />
      </div>
    );
  }

  // --- IMAGE ---
  if (kind === 'image') {
    const imgVal = evalStr(runtime, control, 'Image', scope, '');
    const src = runtime.app.resources[imgVal] || imgVal;
    const pos = evalStr(runtime, control, 'ImagePosition', scope, 'contain').toLowerCase();
    const rot = evalNum(runtime, control, 'ImageRotation', scope, 0);

    return (
      <div
        title={tooltip || undefined}
        {...mouseHandlers}
        onClick={handleSelectClick}
        style={{
          ...style,
          padding: 0,
          overflow: 'hidden',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
          cursor: isInteractive ? 'pointer' : 'default',
        }}
      >
        {src ? (
          <img
            src={src}
            alt={control.name}
            draggable={false}
            style={{
              width: '100%',
              height: '100%',
              objectFit: (['contain', 'cover', 'fill', 'none'].includes(pos) ? pos : 'contain') as any,
              transform: rot ? `rotate(${rot}deg)` : undefined,
              display: 'block',
            }}
          />
        ) : null}
      </div>
    );
  }

  // --- RECTANGLE / CIRCLE ---
  if (kind === 'rectangle' || kind === 'circle') {
    return (
      <div
        title={tooltip || undefined}
        {...mouseHandlers}
        onClick={handleSelectClick}
        style={{
          ...style,
          padding: 0,
          borderRadius: kind === 'circle' ? '50%' : style.borderRadius,
          cursor: isInteractive ? 'pointer' : 'default',
        }}
      />
    );
  }

  // --- DROPDOWN / COMBOBOX ---
  if (kind === 'dropdown' || kind === 'combobox') {
    const rawItems = runtime.evalControlProp(control, 'Items', scope);
    const items: Record<string, unknown>[] = Array.isArray(rawItems)
      ? rawItems.map((it) => (it && typeof it === 'object' ? (it as Record<string, unknown>) : { Value: it }))
      : [];
    const selectMultiple = kind === 'combobox' && evalBool(runtime, control, 'SelectMultiple', scope, false);
    const chevronBg = evalColor(runtime, control, 'ChevronBackground', scope, '');
    const chevronFill = evalColor(runtime, control, 'ChevronFill', scope, '');
    const isModernDrop = control.templateName.toLowerCase().includes('modern') || control.templateName.toLowerCase().includes('canvas');
    const appearance = evalStr(runtime, control, 'Appearance', scope, '').toLowerCase();
    const dropBg =
      isModernDrop && style.backgroundColor === 'transparent'
        ? appearance === 'filleddarker'
          ? '#f1f5f9'
          : '#ffffff'
        : style.backgroundColor;
    const dropBorder =
      isModernDrop && (!style.borderWidth || style.borderColor === 'transparent')
        ? '1px solid #cbd5e1'
        : undefined;

    if (selectMultiple) {
      const rawSelItems = runtime.evalControlProp(control, 'SelectedItems', scope);
      const selectedItems: Record<string, unknown>[] = Array.isArray(rawSelItems) ? rawSelItems : [];
      const selectedLabels = new Set(selectedItems.map((it) => getDisplayLabel(it)));

      return (
        <div
          title={tooltip || undefined}
          style={{
            ...style,
            backgroundColor: dropBg,
            border: dropBorder,
            padding: '2px 6px',
            display: 'flex',
            alignItems: 'center',
            gap: 4,
            flexWrap: 'wrap',
            overflowY: 'auto',
          }}
        >
          {selectedItems.map((it, idx) => {
            const lbl = getDisplayLabel(it);
            return (
              <span
                key={idx}
                style={{
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: 4,
                  backgroundColor: '#e2e8f0',
                  color: '#0f172a',
                  borderRadius: 4,
                  padding: '1px 6px',
                  fontSize: '0.85em',
                }}
              >
                {lbl}
                {displayMode === 'edit' && (
                  <button
                    type="button"
                    onClick={() => {
                      const next = selectedItems.filter((_, i) => i !== idx);
                      runtime.updateControlState(
                        control.name,
                        { selectedItems: next, selected: next[0] ?? null },
                        { prop: 'OnChange', scope }
                      );
                    }}
                    style={{ border: 'none', background: 'transparent', cursor: 'pointer', padding: 0, lineHeight: 1 }}
                  >
                    ×
                  </button>
                )}
              </span>
            );
          })}
          {displayMode === 'edit' && (
            <select
              value=""
              onChange={(e) => {
                if (!e.target.value) return;
                const chosen = items[Number(e.target.value)];
                if (!chosen) return;
                const lbl = getDisplayLabel(chosen);
                const next = selectedLabels.has(lbl)
                  ? selectedItems.filter((it) => getDisplayLabel(it) !== lbl)
                  : [...selectedItems, chosen];
                runtime.updateControlState(
                  control.name,
                  { selectedItems: next, selected: next[0] ?? null },
                  { prop: 'OnChange', scope }
                );
              }}
              style={{
                flex: 1,
                minWidth: 64,
                border: 'none',
                background: 'transparent',
                color: style.color,
                fontSize: style.fontSize,
                outline: 'none',
              }}
            >
              <option value="">+ Wählen…</option>
              {items.map((it, idx) => (
                <option key={idx} value={String(idx)}>
                  {selectedLabels.has(getDisplayLabel(it)) ? '✓ ' : ''}
                  {getDisplayLabel(it)}
                </option>
              ))}
            </select>
          )}
        </div>
      );
    }

    const selected = runtime.evalControlProp(control, 'Selected', scope);
    const selectedIdx = items.findIndex((it) => {
      if (it === selected) return true;
      return getDisplayLabel(it) === getDisplayLabel(selected);
    });

    return (
      <div
        title={tooltip || undefined}
        style={{
          ...style,
          backgroundColor: dropBg,
          border: dropBorder,
          padding: 0,
          display: 'flex',
          alignItems: 'center',
          overflow: 'hidden',
        }}
      >
        <select
          disabled={displayMode !== 'edit'}
          value={selectedIdx >= 0 ? String(selectedIdx) : '0'}
          onChange={(e) => {
            const idx = Number(e.target.value);
            const chosen = items[idx] ?? null;
            runtime.updateControlState(
              control.name,
              { selected: chosen, selectedItems: chosen ? [chosen] : [] },
              { prop: 'OnChange', scope }
            );
          }}
          style={{
            width: '100%',
            height: '100%',
            border: 'none',
            background: 'transparent',
            color: style.color,
            fontFamily: style.fontFamily,
            fontSize: style.fontSize,
            fontWeight: style.fontWeight,
            padding: '0 8px',
            outline: 'none',
            cursor: displayMode === 'edit' ? 'pointer' : 'default',
          }}
        >
          {items.map((it, idx) => (
            <option key={idx} value={String(idx)} style={{ color: '#111827', background: '#ffffff' }}>
              {getDisplayLabel(it) || '—'}
            </option>
          ))}
        </select>
        {chevronBg && (
          <div
            style={{
              position: 'absolute',
              right: 0,
              top: 0,
              bottom: 0,
              width: 32,
              backgroundColor: chevronBg,
              color: chevronFill || '#ffffff',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              pointerEvents: 'none',
            }}
          >
            <PowerAppIcon name="ChevronDown" color={chevronFill || '#ffffff'} size={16} />
          </div>
        )}
      </div>
    );
  }

  // --- CHECKBOX ---
  if (kind === 'checkbox') {
    const checked = Boolean(runtime.evalControlProp(control, 'Value', scope));
    const labelText = evalStr(runtime, control, 'Text', scope, evalStr(runtime, control, 'Label', scope, ''));
    return (
      <label
        title={tooltip || undefined}
        style={{
          ...style,
          display: 'flex',
          alignItems: 'center',
          gap: 8,
          cursor: displayMode === 'edit' ? 'pointer' : 'default',
        }}
      >
        <input
          type="checkbox"
          checked={checked}
          disabled={displayMode !== 'edit'}
          onChange={(e) => {
            const next = e.target.checked;
            runtime.updateControlState(
              control.name,
              { checked: next },
              { prop: next ? 'OnCheck' : 'OnUncheck', scope }
            );
            runtime.triggerBehavior(control, 'OnChange', scope);
          }}
        />
        <span>{labelText}</span>
      </label>
    );
  }

  // --- TOGGLE ---
  if (kind === 'toggle') {
    const checked = Boolean(runtime.evalControlProp(control, 'Value', scope));
    const showLabel = evalBool(runtime, control, 'ShowLabel', scope, true);
    const textPos = evalStr(runtime, control, 'TextPosition', scope, 'right').toLowerCase();
    const trueText = evalStr(runtime, control, 'TrueText', scope, 'On');
    const falseText = evalStr(runtime, control, 'FalseText', scope, 'Off');
    const trueFill = evalColor(runtime, control, 'TrueFill', scope, '#2563eb');
    const falseFill = evalColor(runtime, control, 'FalseFill', scope, '#94a3b8');
    const ctrlH = evalNum(runtime, control, 'Height', scope, 36);
    const trackH = Math.min(22, Math.max(16, ctrlH - 10));
    const trackW = Math.round(trackH * 1.85);
    const knob = trackH - 4;

    return (
      <div
        title={tooltip || undefined}
        {...mouseHandlers}
        onClick={() => {
          if (displayMode !== 'edit') return;
          const next = !checked;
          runtime.updateControlState(
            control.name,
            { checked: next },
            { prop: next ? 'OnCheck' : 'OnUncheck', scope }
          );
          runtime.triggerBehavior(control, 'OnChange', scope);
        }}
        style={{
          ...style,
          display: 'flex',
          flexDirection: textPos === 'left' ? 'row-reverse' : 'row',
          alignItems: 'center',
          justifyContent: textPos === 'left' ? 'space-between' : 'flex-start',
          gap: 8,
          overflow: 'hidden',
          opacity: displayMode === 'disabled' ? 0.6 : 1,
          cursor: displayMode === 'edit' ? 'pointer' : 'default',
        }}
      >
        <div
          style={{
            width: trackW,
            height: trackH,
            borderRadius: trackH / 2,
            backgroundColor: checked ? trueFill : falseFill,
            position: 'relative',
            transition: 'background-color 150ms',
            flexShrink: 0,
          }}
        >
          <div
            style={{
              width: knob,
              height: knob,
              borderRadius: '50%',
              backgroundColor: '#ffffff',
              position: 'absolute',
              top: 2,
              left: checked ? trackW - knob - 2 : 2,
              transition: 'left 150ms',
              boxShadow: '0 1px 2px rgba(0,0,0,0.25)',
            }}
          />
        </div>
        {showLabel && (
          <span
            style={{
              whiteSpace: 'nowrap',
              overflow: 'hidden',
              textOverflow: 'ellipsis',
              minWidth: 0,
            }}
          >
            {checked ? trueText : falseText}
          </span>
        )}
      </div>
    );
  }

  // --- SLIDER ---
  if (kind === 'slider') {
    const val = toNumber(runtime.evalControlProp(control, 'Value', scope));
    const min = evalNum(runtime, control, 'Min', scope, 0);
    const max = evalNum(runtime, control, 'Max', scope, 100);
    return (
      <div style={{ ...style, display: 'flex', alignItems: 'center' }} title={tooltip || undefined}>
        <input
          type="range"
          min={min}
          max={max}
          value={val}
          disabled={displayMode !== 'edit'}
          onChange={(e) =>
            runtime.updateControlState(control.name, { value: Number(e.target.value) }, { prop: 'OnChange', scope })
          }
          style={{ width: '100%' }}
        />
      </div>
    );
  }

  // --- DATE PICKER ---
  if (kind === 'datepicker') {
    const sel = runtime.evalControlProp(control, 'SelectedDate', scope);
    const dateObj = sel instanceof Date && !Number.isNaN(sel.getTime()) ? sel : new Date();
    const iso = `${dateObj.getFullYear()}-${String(dateObj.getMonth() + 1).padStart(2, '0')}-${String(dateObj.getDate()).padStart(2, '0')}`;
    return (
      <input
        type="date"
        value={iso}
        disabled={displayMode !== 'edit'}
        title={tooltip || undefined}
        onChange={(e) => {
          const parsed = e.target.value ? new Date(e.target.value + 'T00:00:00') : null;
          runtime.updateControlState(control.name, { selectedDate: parsed }, { prop: 'OnChange', scope });
        }}
        style={{ ...style, outline: 'none' }}
      />
    );
  }

  // --- RADIO / LISTBOX / TABLIST ---
  if (kind === 'radio' || kind === 'listbox' || kind === 'tablist') {
    const rawItems = runtime.evalControlProp(control, 'Items', scope);
    const items: Record<string, unknown>[] = Array.isArray(rawItems)
      ? rawItems.map((it) => (it && typeof it === 'object' ? (it as Record<string, unknown>) : { Value: it }))
      : [];
    const selected = runtime.evalControlProp(control, 'Selected', scope);
    const isHorizontal = kind === 'tablist' || evalStr(runtime, control, 'Layout', scope, 'vertical').toLowerCase() === 'horizontal';

    return (
      <div
        title={tooltip || undefined}
        style={{
          ...style,
          display: 'flex',
          flexDirection: isHorizontal ? 'row' : 'column',
          gap: kind === 'tablist' ? 4 : 6,
          overflow: 'auto',
        }}
      >
        {items.map((it, idx) => {
          const active = it === selected || getDisplayLabel(it) === getDisplayLabel(selected);
          return (
            <div
              key={idx}
              onClick={() => {
                if (displayMode !== 'edit') return;
                runtime.updateControlState(control.name, { selected: it }, { prop: 'OnChange', scope });
                runtime.triggerBehavior(control, 'OnSelect', scope);
              }}
              style={{
                display: 'flex',
                alignItems: 'center',
                gap: 6,
                padding: kind === 'tablist' ? '6px 12px' : '4px 6px',
                borderBottom: kind === 'tablist' && active ? '2px solid #0f6cbd' : undefined,
                backgroundColor: kind === 'listbox' && active ? 'rgba(15, 108, 189, 0.14)' : undefined,
                fontWeight: active ? 600 : undefined,
                cursor: displayMode === 'edit' ? 'pointer' : 'default',
              }}
            >
              {kind === 'radio' && <input type="radio" readOnly checked={active} />}
              <span>{getDisplayLabel(it)}</span>
            </div>
          );
        })}
      </div>
    );
  }

  // --- RATING ---
  if (kind === 'rating') {
    const val = Math.round(toNumber(runtime.evalControlProp(control, 'Value', scope)));
    const max = Math.max(1, evalNum(runtime, control, 'Max', scope, 5));
    const fill = evalColor(runtime, control, 'RatingFill', scope, '#f59e0b');
    return (
      <div style={{ ...style, display: 'flex', alignItems: 'center', gap: 4 }}>
        {Array.from({ length: max }, (_, i) => (
          <span
            key={i}
            onClick={() =>
              displayMode === 'edit' &&
              runtime.updateControlState(control.name, { value: i + 1 }, { prop: 'OnChange', scope })
            }
            style={{
              cursor: displayMode === 'edit' ? 'pointer' : 'default',
              color: i < val ? fill : '#cbd5e1',
              fontSize: '1.3em',
            }}
          >
            ★
          </span>
        ))}
      </div>
    );
  }

  // --- LINK / BADGE / SPINNER ---
  if (kind === 'link') {
    const text = evalStr(runtime, control, 'Text', scope, 'Link');
    const url = evalStr(runtime, control, 'Url', scope, '');
    return (
      <a
        href={url || '#'}
        target="_blank"
        rel="noreferrer"
        onClick={(e) => {
          if (!url) e.preventDefault();
          handleSelectClick(e);
        }}
        style={{ ...style, color: style.color || '#0f6cbd', textDecoration: 'underline', display: 'inline-flex', alignItems: 'center' }}
      >
        {text}
      </a>
    );
  }

  if (kind === 'badge') {
    const text = evalStr(runtime, control, 'Content', scope, evalStr(runtime, control, 'Text', scope, 'Badge'));
    return (
      <div
        style={{
          ...style,
          display: 'inline-flex',
          alignItems: 'center',
          justifyContent: 'center',
          borderRadius: 999,
          backgroundColor: style.backgroundColor === 'transparent' ? '#0f6cbd' : style.backgroundColor,
          color: style.color || '#ffffff',
        }}
      >
        {text}
      </div>
    );
  }

  if (kind === 'spinner') {
    const label = evalStr(runtime, control, 'Label', scope, '');
    return (
      <div style={{ ...style, display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 8 }}>
        <div className="pa-spinner" />
        {label && <span>{label}</span>}
      </div>
    );
  }

  // --- MODERN HEADER / PROGRESSBAR / AVATAR / INFOBUTTON ---
  if (kind === 'header') {
    const title = evalStr(runtime, control, 'Title', scope, evalStr(runtime, control, 'Text', scope, runtime.app.metadata.name));
    const logo = evalStr(runtime, control, 'Logo', scope, '');
    const logoSrc = runtime.app.resources[logo] || logo || runtime.app.metadata.logoUrl;
    const userImg = evalBool(runtime, control, 'IsProfilePictureVisible', scope, false);
    const bg = style.backgroundColor === 'transparent' ? '#0f6cbd' : style.backgroundColor;
    const fg = runtime.getRawRule(control, 'Color') ? style.color : '#ffffff';

    return (
      <div
        style={{
          ...style,
          backgroundColor: bg,
          color: fg,
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          padding: '0 16px',
          gap: 12,
        }}
      >
        <div style={{ display: 'flex', alignItems: 'center', gap: 10, minWidth: 0 }}>
          {logoSrc && (
            <img src={logoSrc} alt="" style={{ height: '65%', maxHeight: 32, borderRadius: 4, objectFit: 'contain' }} />
          )}
          <span style={{ fontWeight: 600, fontSize: '1.15em', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
            {title}
          </span>
        </div>
        {userImg && (
          <div
            style={{
              width: 30,
              height: 30,
              borderRadius: '50%',
              backgroundColor: 'rgba(255,255,255,0.2)',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              fontSize: 12,
              fontWeight: 600,
              flexShrink: 0,
            }}
          >
            {runtime.user.FullName.split(' ').map((p) => p[0]).join('').slice(0, 2).toUpperCase()}
          </div>
        )}
      </div>
    );
  }

  if (kind === 'progressbar') {
    const val = toNumber(runtime.evalControlProp(control, 'Value', scope));
    const max = Math.max(1, evalNum(runtime, control, 'Max', scope, 100));
    const pct = Math.max(0, Math.min(100, (val / max) * 100));
    const barColor = evalColor(runtime, control, 'ProgressColor', scope, '#0f6cbd');
    return (
      <div style={{ ...style, display: 'flex', alignItems: 'center', padding: '0 4px' }} title={tooltip || undefined}>
        <div style={{ width: '100%', height: 6, backgroundColor: '#e2e8f0', borderRadius: 99, overflow: 'hidden' }}>
          <div style={{ width: `${pct}%`, height: '100%', backgroundColor: barColor, borderRadius: 99, transition: 'width 150ms' }} />
        </div>
      </div>
    );
  }

  if (kind === 'avatar') {
    const name = evalStr(runtime, control, 'Name', scope, runtime.user.FullName);
    const imgVal = evalStr(runtime, control, 'Image', scope, '');
    const src = runtime.app.resources[imgVal] || imgVal;
    const initials = name
      .split(/\s+/)
      .filter(Boolean)
      .map((p) => p[0])
      .join('')
      .slice(0, 2)
      .toUpperCase() || 'U';
    return (
      <div
        title={name}
        style={{
          ...style,
          padding: 0,
          borderRadius: '50%',
          overflow: 'hidden',
          backgroundColor: style.backgroundColor === 'transparent' ? '#0f6cbd' : style.backgroundColor,
          color: runtime.getRawRule(control, 'Color') ? style.color : '#ffffff',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
          fontWeight: 600,
        }}
      >
        {src ? <img src={src} alt={name} style={{ width: '100%', height: '100%', objectFit: 'cover' }} /> : initials}
      </div>
    );
  }

  if (kind === 'infobutton') {
    const content = evalStr(runtime, control, 'Content', scope, tooltip || 'Information');
    return (
      <div style={{ ...style, padding: 0, display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
        <button
          type="button"
          onClick={(e) => {
            e.stopPropagation();
            setInfoOpen((o) => !o);
          }}
          title={content}
          style={{
            border: 'none',
            background: 'transparent',
            cursor: 'pointer',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            padding: 2,
          }}
        >
          <PowerAppIcon name="Information" color={String(style.color || '#475569')} size={18} />
        </button>
        {infoOpen && (
          <div
            style={{
              position: 'absolute',
              top: '100%',
              left: 0,
              zIndex: 9999,
              minWidth: 200,
              maxWidth: 280,
              backgroundColor: '#ffffff',
              color: '#0f172a',
              border: '1px solid #cbd5e1',
              borderRadius: 8,
              padding: '8px 10px',
              fontSize: 12,
              boxShadow: '0 6px 20px rgba(0,0,0,0.16)',
            }}
          >
            {content}
          </div>
        )}
      </div>
    );
  }

  // --- GALLERY ---
  if (kind === 'gallery') {
    const rawItems = runtime.evalControlProp(control, 'Items', scope);
    const items: Record<string, unknown>[] = Array.isArray(rawItems)
      ? rawItems.map((it) => (it && typeof it === 'object' ? (it as Record<string, unknown>) : { Value: it }))
      : [];
    const layout = evalStr(runtime, control, 'Layout', scope, control.variantName.toLowerCase().includes('horizontal') ? 'horizontal' : 'vertical').toLowerCase();
    const isHoriz = layout === 'horizontal';
    const wrapCount = Math.max(1, evalNum(runtime, control, 'WrapCount', scope, 1));
    const templatePadding = evalNum(runtime, control, 'TemplatePadding', scope, 5);
    const galW = evalNum(runtime, control, 'Width', scope, 300);
    const galH = evalNum(runtime, control, 'Height', scope, 300);
    const templateSizeRaw = evalNum(runtime, control, 'TemplateSize', scope, isHoriz ? 160 : 72);
    const templateSize = templateSizeRaw > 0 ? templateSizeRaw : 72;

    const itemChildren = control.children
      .filter((c) => c.templateName !== 'galleryTemplate')
      .sort((a, b) => evalNum(runtime, a, 'ZIndex', scope, 1) - evalNum(runtime, b, 'ZIndex', scope, 1));
    const galleryTplNode = control.children.find((c) => c.templateName === 'galleryTemplate');

    const cellWidth = isHoriz ? templateSize : Math.floor((galW - templatePadding * (wrapCount + 1)) / wrapCount);
    const cellHeight = isHoriz ? Math.floor((galH - templatePadding * (wrapCount + 1)) / wrapCount) : templateSize;

    return (
      <div
        title={tooltip || undefined}
        style={{
          ...style,
          padding: templatePadding,
          overflowY: isHoriz ? 'hidden' : 'auto',
          overflowX: isHoriz ? 'auto' : 'hidden',
          display: wrapCount > 1 ? 'grid' : 'flex',
          flexDirection: isHoriz ? 'row' : 'column',
          gridTemplateColumns: wrapCount > 1 && !isHoriz ? `repeat(${wrapCount}, 1fr)` : undefined,
          gridTemplateRows: wrapCount > 1 && isHoriz ? `repeat(${wrapCount}, 1fr)` : undefined,
          gap: templatePadding,
          alignContent: 'flex-start',
        }}
      >
        {items.map((item, idx) => {
          const itemScope: EvalScope = {
            ...scope,
            thisItem: item,
            thisRecord: item,
            parentControl: control,
            templateWidth: cellWidth,
            templateHeight: cellHeight,
          };
          const tplFill = evalColor(runtime, control, 'TemplateFill', itemScope, 'transparent');
          return (
            <div
              key={idx}
              onClick={(e) => {
                e.stopPropagation();
                runtime.updateControlState(control.name, { selected: item });
                if (galleryTplNode && galleryTplNode.rules['OnSelect']) {
                  runtime.triggerBehavior(galleryTplNode, 'OnSelect', itemScope);
                } else if (control.rules['OnSelect']) {
                  runtime.triggerBehavior(control, 'OnSelect', itemScope);
                }
              }}
              style={{
                position: 'relative',
                width: isHoriz ? templateSize : '100%',
                height: isHoriz ? '100%' : templateSize,
                minHeight: isHoriz ? undefined : templateSize,
                minWidth: isHoriz ? templateSize : undefined,
                flexShrink: 0,
                backgroundColor: tplFill,
                boxSizing: 'border-box',
                cursor: galleryTplNode?.rules['OnSelect'] ? 'pointer' : 'default',
              }}
            >
              {itemChildren.map((child) => (
                <ControlRenderer key={child.id} runtime={runtime} control={child} scope={itemScope} />
              ))}
            </div>
          );
        })}
      </div>
    );
  }

  // --- AUTO-LAYOUT / MANUAL CONTAINER & FORM / DATACARD ---
  if (kind === 'container' || kind === 'form' || kind === 'datacard') {
    const layoutMode = evalStr(runtime, control, 'LayoutMode', scope, '').toLowerCase();
    const isAutoLayout =
      layoutMode === 'auto' ||
      (layoutMode !== 'manual' && control.variantName.toLowerCase().includes('autolayout'));
    const direction = evalStr(
      runtime,
      control,
      'LayoutDirection',
      scope,
      control.variantName.toLowerCase().includes('horizontal') ? 'horizontal' : 'vertical'
    ).toLowerCase();
    const gap = evalNum(runtime, control, 'LayoutGap', scope, 0);
    const justify = evalStr(runtime, control, 'LayoutJustifyContent', scope, 'flex-start');
    const alignItems = evalStr(runtime, control, 'LayoutAlignItems', scope, 'flex-start');
    const wrap = evalBool(runtime, control, 'LayoutWrap', scope, false);

    // Resolve Form Item / Mode or DataCard Default context for children (e.g. Parent.Default)
    let childScope: EvalScope = { ...scope, parentControl: control };
    if (kind === 'form') {
      const formModeVal = runtime.evalControlProp(control, 'Mode', scope);
      const formModeStr = toStringVal(formModeVal).toLowerCase();
      if (formModeVal === 1 || formModeStr === '1' || formModeStr === 'new') {
        childScope = { ...childScope, thisItem: {}, thisRecord: {} };
      } else {
        const formItem = runtime.evalControlProp(control, 'Item', scope);
        if (formItem && typeof formItem === 'object') {
          childScope = {
            ...childScope,
            thisItem: formItem as Record<string, unknown>,
            thisRecord: formItem as Record<string, unknown>,
          };
        }
      }
    }

    const effectiveCardWidth =
      kind === 'datacard' ? (forcedWidth ?? evalNum(runtime, control, 'Width', scope, 150)) : undefined;
    if (kind === 'datacard' && effectiveCardWidth !== undefined) {
      childScope = { ...childScope, parentWidth: effectiveCardWidth };
    }

    const sortedChildren = control.children
      .slice()
      .sort((a, b) =>
        kind === 'form'
          ? evalNum(runtime, a, 'Y', childScope, 0) - evalNum(runtime, b, 'Y', childScope, 0) ||
            evalNum(runtime, a, 'X', childScope, 0) - evalNum(runtime, b, 'X', childScope, 0)
          : evalNum(runtime, a, 'ZIndex', childScope, 1) - evalNum(runtime, b, 'ZIndex', childScope, 1)
      );

    // Form grid calculation: honor NumberOfColumns and DataCard.WidthFit
    const numCols = kind === 'form' ? Math.max(1, Math.round(evalNum(runtime, control, 'NumberOfColumns', scope, 1))) : 1;
    const formWidth = kind === 'form' ? evalNum(runtime, control, 'Width', scope, 400) : 0;
    const rowCardCounts = new Map<number, number>();
    if (kind === 'form') {
      for (const ch of sortedChildren) {
        if (!evalBool(runtime, ch, 'Visible', childScope, true)) continue;
        const rowY = Math.round(evalNum(runtime, ch, 'Y', childScope, 0));
        rowCardCounts.set(rowY, (rowCardCounts.get(rowY) || 0) + 1);
      }
    }

    // Prevent vertical clipping on DataCard child labels (e.g. AutoHeight captions under values)
    let boxStyle: React.CSSProperties = style;
    if (kind === 'datacard') {
      let maxChildBottom = 0;
      for (const ch of sortedChildren) {
        if (!evalBool(runtime, ch, 'Visible', childScope, true)) continue;
        const cy = evalNum(runtime, ch, 'Y', childScope, 0);
        const chH = evalNum(runtime, ch, 'Height', childScope, 24);
        maxChildBottom = Math.max(maxChildBottom, cy + chH);
      }
      const minH = evalNum(runtime, control, 'Height', scope, 50);
      boxStyle = {
        ...style,
        width: effectiveCardWidth,
        height: Math.max(minH, maxChildBottom + 4),
      };
    }

    const overflowX = evalStr(runtime, control, 'LayoutOverflowX', scope, kind === 'form' ? 'auto' : 'hidden').toLowerCase();
    const overflowY = evalStr(runtime, control, 'LayoutOverflowY', scope, kind === 'form' ? 'auto' : 'hidden').toLowerCase();

    return (
      <div
        title={tooltip || undefined}
        onClick={handleSelectClick}
        style={{
          ...boxStyle,
          padding: 0,
          overflowX: kind === 'datacard' ? 'visible' : overflowX === 'auto' || overflowX === 'scroll' ? 'auto' : 'hidden',
          overflowY: kind === 'datacard' ? 'visible' : overflowY === 'auto' || overflowY === 'scroll' ? 'auto' : 'hidden',
          ...(kind === 'form'
            ? {
                display: 'flex',
                flexDirection: 'row',
                flexWrap: 'wrap',
                alignContent: 'flex-start',
                alignItems: 'flex-start',
              }
            : isAutoLayout
              ? {
                  display: 'flex',
                  flexDirection: direction === 'horizontal' ? 'row' : 'column',
                  justifyContent: justify,
                  alignItems,
                  gap,
                  flexWrap: wrap ? 'wrap' : 'nowrap',
                }
              : {}),
        }}
      >
        {sortedChildren.map((ch) => {
          let cardForcedWidth: number | undefined;
          if (kind === 'form') {
            const widthFit = evalBool(runtime, ch, 'WidthFit', childScope, false);
            if (widthFit || numCols === 1) {
              const rowY = Math.round(evalNum(runtime, ch, 'Y', childScope, 0));
              const countInRow = Math.max(1, rowCardCounts.get(rowY) || 1);
              cardForcedWidth = Math.floor(formWidth / countInRow);
            }
          }
          return (
            <ControlRenderer
              key={ch.id}
              runtime={runtime}
              control={ch}
              scope={childScope}
              inFlexContainer={kind === 'form' || isAutoLayout}
              forcedWidth={cardForcedWidth}
            />
          );
        })}
      </div>
    );
  }

  // --- DATA TABLE ---
  if (kind === 'datatable') {
    const rawItems = runtime.evalControlProp(control, 'Items', scope);
    const items: Record<string, unknown>[] = Array.isArray(rawItems) ? rawItems : [];
    const cols = items[0] ? Object.keys(items[0]).filter((k) => !k.startsWith('__')).slice(0, 6) : [];
    return (
      <div style={{ ...style, overflow: 'auto', padding: 0, backgroundColor: style.backgroundColor === 'transparent' ? '#ffffff' : style.backgroundColor }}>
        <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: '0.9em' }}>
          <thead>
            <tr style={{ backgroundColor: '#f1f5f9', borderBottom: '1px solid #cbd5e1' }}>
              {cols.map((c) => (
                <th key={c} style={{ textAlign: 'left', padding: '6px 8px', fontWeight: 600 }}>
                  {c}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {items.map((row, rIdx) => (
              <tr
                key={rIdx}
                onClick={() => runtime.updateControlState(control.name, { selected: row })}
                style={{ borderBottom: '1px solid #e2e8f0', cursor: 'pointer' }}
              >
                {cols.map((c) => (
                  <td key={c} style={{ padding: '6px 8px' }}>
                    {toStringVal(row[c])}
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    );
  }

  // --- CHART FALLBACK ---
  if (kind === 'chart') {
    const rawItems = runtime.evalControlProp(control, 'Items', scope);
    const items: Record<string, unknown>[] = Array.isArray(rawItems) ? rawItems.slice(0, 8) : [];
    const values = items.map((r) => {
      const num = Object.values(r).find((v) => typeof v === 'number');
      return typeof num === 'number' ? num : 10;
    });
    const maxVal = Math.max(1, ...values);
    return (
      <div style={{ ...style, display: 'flex', alignItems: 'flex-end', gap: 6, padding: 12 }}>
        {values.map((v, i) => (
          <div
            key={i}
            style={{
              flex: 1,
              height: `${Math.max(10, (v / maxVal) * 100)}%`,
              backgroundColor: '#2563eb',
              borderRadius: '4px 4px 0 0',
            }}
          />
        ))}
      </div>
    );
  }

  // --- TIMER (headless unless visible text) ---
  if (kind === 'timer') {
    const text = evalStr(runtime, control, 'Text', scope, '00:00:00');
    return (
      <div style={{ ...style, display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
        {text}
      </div>
    );
  }

  // --- GENERIC FALLBACK FOR UNKNOWN / PCF CONTROLS ---
  const fallbackText = evalStr(runtime, control, 'Text', scope, control.name);
  return (
    <div
      title={`${control.name} (${control.templateName})`}
      style={{
        ...style,
        border: style.borderWidth ? undefined : '1px dashed #94a3b8',
        backgroundColor: style.backgroundColor === 'transparent' ? 'rgba(148,163,184,0.12)' : style.backgroundColor,
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        fontSize: '11px',
        color: '#475569',
      }}
    >
      {fallbackText}
    </div>
  );
};
