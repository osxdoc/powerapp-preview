import type React from 'react';
import type { ControlNode } from '../msapp/types';
import { colorToCss, isColor, parseColorString } from '../engine/enums';
import { isBlankValue, toBool, toNumber, toStringVal, type EvalScope, type PowerAppRuntime } from '../engine/runtime';

export function evalNum(
  rt: PowerAppRuntime,
  ctrl: ControlNode,
  prop: string,
  scope: EvalScope,
  fallback = 0
): number {
  const v = rt.evalControlProp(ctrl, prop, scope);
  if (isBlankValue(v)) return fallback;
  const n = toNumber(v);
  return Number.isFinite(n) ? n : fallback;
}

export function evalStr(
  rt: PowerAppRuntime,
  ctrl: ControlNode,
  prop: string,
  scope: EvalScope,
  fallback = ''
): string {
  const v = rt.evalControlProp(ctrl, prop, scope);
  if (isBlankValue(v)) return fallback;
  return toStringVal(v);
}

export function evalBool(
  rt: PowerAppRuntime,
  ctrl: ControlNode,
  prop: string,
  scope: EvalScope,
  fallback = false
): boolean {
  const v = rt.evalControlProp(ctrl, prop, scope);
  if (v === undefined || v === null) return fallback;
  return toBool(v);
}

export function evalColor(
  rt: PowerAppRuntime,
  ctrl: ControlNode,
  prop: string,
  scope: EvalScope,
  fallback = 'transparent'
): string {
  const v = rt.evalControlProp(ctrl, prop, scope);
  if (isBlankValue(v)) return fallback;
  if (isColor(v)) return colorToCss(v, fallback);
  if (typeof v === 'string') {
    const parsed = parseColorString(v);
    if (parsed) return colorToCss(parsed, fallback);
  }
  return fallback;
}

function relativeLuminance(cssColor: string): number | null {
  const c = parseColorString(cssColor);
  if (!c || c.a <= 0.05) return null;
  const toLin = (v: number) => {
    const s = v / 255;
    return s <= 0.03928 ? s / 12.92 : Math.pow((s + 0.055) / 1.055, 2.4);
  };
  return 0.2126 * toLin(c.r) + 0.7152 * toLin(c.g) + 0.0722 * toLin(c.b);
}

export function mapHorizontalAlign(align: string): React.CSSProperties['textAlign'] {
  switch (align.toLowerCase()) {
    case 'center':
      return 'center';
    case 'right':
      return 'right';
    case 'justify':
      return 'justify';
    default:
      return 'left';
  }
}

export function mapJustifyFromAlign(align: string): React.CSSProperties['justifyContent'] {
  switch (align.toLowerCase()) {
    case 'center':
      return 'center';
    case 'right':
      return 'flex-end';
    default:
      return 'flex-start';
  }
}

export function mapVerticalAlign(valign: string): React.CSSProperties['alignItems'] {
  switch (valign.toLowerCase()) {
    case 'top':
      return 'flex-start';
    case 'bottom':
      return 'flex-end';
    default:
      return 'center';
  }
}

export function computeBaseBoxStyle(
  rt: PowerAppRuntime,
  ctrl: ControlNode,
  scope: EvalScope,
  inFlexContainer = false,
  interactiveState: 'normal' | 'hover' | 'pressed' = 'normal'
): {
  style: React.CSSProperties;
  displayMode: 'edit' | 'view' | 'disabled';
  visible: boolean;
  tooltip: string;
} {
  const visible = evalBool(rt, ctrl, 'Visible', scope, true);
  const displayModeRaw = evalStr(rt, ctrl, 'DisplayMode', scope, 'edit').toLowerCase();
  const displayMode: 'edit' | 'view' | 'disabled' =
    displayModeRaw === 'disabled' ? 'disabled' : displayModeRaw === 'view' ? 'view' : 'edit';
  const tooltip = evalStr(rt, ctrl, 'Tooltip', scope, '');

  const x = evalNum(rt, ctrl, 'X', scope, 0);
  const y = evalNum(rt, ctrl, 'Y', scope, 0);
  const width = evalNum(rt, ctrl, 'Width', scope, 100);
  const height = evalNum(rt, ctrl, 'Height', scope, 36);
  const zIndex = evalNum(rt, ctrl, 'ZIndex', scope, 1);

  const pickColor = (normalProp: string, disabledProp: string, hoverProp: string, pressedProp: string, fallback: string) => {
    if (displayMode === 'disabled') {
      const dc = evalColor(rt, ctrl, disabledProp, scope, '');
      if (dc) return dc;
    }
    if (displayMode === 'edit' && interactiveState === 'pressed') {
      const pc = evalColor(rt, ctrl, pressedProp, scope, '');
      if (pc) return pc;
    }
    if (displayMode === 'edit' && interactiveState === 'hover') {
      const hc = evalColor(rt, ctrl, hoverProp, scope, '');
      if (hc) return hc;
    }
    return evalColor(rt, ctrl, normalProp, scope, fallback);
  };

  const fill = pickColor('Fill', 'DisabledFill', 'HoverFill', 'PressedFill', 'transparent');
  let color = pickColor('Color', 'DisabledColor', 'HoverColor', 'PressedColor', '#111827');
  if (interactiveState === 'hover' && fill !== 'transparent') {
    const lumFill = relativeLuminance(fill);
    const lumColor = relativeLuminance(color);
    if (lumFill !== null && lumColor !== null) {
      const ratio = (Math.max(lumFill, lumColor) + 0.05) / (Math.min(lumFill, lumColor) + 0.05);
      if (ratio < 1.8) {
        color = lumFill > 0.5 ? '#1d4ed8' : '#ffffff';
      }
    }
  }
  const borderColor = pickColor('BorderColor', 'DisabledBorderColor', 'HoverBorderColor', 'PressedBorderColor', 'transparent');

  const borderThickness = evalNum(rt, ctrl, 'BorderThickness', scope, 0);
  const borderStyleRaw = evalStr(rt, ctrl, 'BorderStyle', scope, 'solid').toLowerCase();
  const borderStyle = borderStyleRaw === 'none' || borderThickness <= 0 ? 'none' : (borderStyleRaw as any);

  const rtl = evalNum(rt, ctrl, 'RadiusTopLeft', scope, 0);
  const rtr = evalNum(rt, ctrl, 'RadiusTopRight', scope, 0);
  const rbr = evalNum(rt, ctrl, 'RadiusBottomRight', scope, 0);
  const rbl = evalNum(rt, ctrl, 'RadiusBottomLeft', scope, 0);

  const pt = evalNum(rt, ctrl, 'PaddingTop', scope, 4);
  const pr = evalNum(rt, ctrl, 'PaddingRight', scope, 8);
  const pb = evalNum(rt, ctrl, 'PaddingBottom', scope, 4);
  const pl = evalNum(rt, ctrl, 'PaddingLeft', scope, 8);

  const rawFont = evalStr(rt, ctrl, 'Font', scope, "'Segoe UI', -apple-system, BlinkMacSystemFont, sans-serif");
  const font = rawFont.includes(',')
    ? rawFont
    : `'${rawFont.replace(/^['"]|['"]$/g, '')}', -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif`;
  const rawSizePt = evalNum(rt, ctrl, 'Size', scope, 13);
  const tplLow = (ctrl.templateName || '').toLowerCase();
  const isModernControl = tplLow.startsWith('modern') || tplLow.includes('canvas');
  // Modern PowerApps controls use Size: 0 for default (14px) and specify Size in px instead of pt
  const sizeVal = rawSizePt > 0 ? rawSizePt : isModernControl ? 14 : 12;
  const fontSizeCss = isModernControl ? `${sizeVal}px` : `${sizeVal}pt`;
  const fontWeight = evalStr(rt, ctrl, 'FontWeight', scope, '400');
  const italic = evalBool(rt, ctrl, 'Italic', scope, false);
  const underline = evalBool(rt, ctrl, 'Underline', scope, false);
  const strikethrough = evalBool(rt, ctrl, 'Strikethrough', scope, false);
  const lineHeight = evalNum(rt, ctrl, 'LineHeight', scope, 1.25);

  // Prevent vertical clipping on compact PowerApps labels/inputs where PaddingTop+PaddingBottom exceeds Height - fontSize
  const approxFontPx = isModernControl ? sizeVal : sizeVal * 1.333;
  const maxVertPad = height > 0 ? Math.max(0, Math.floor((height - approxFontPx) / 2)) : pt;
  const effPt = height > 0 && pt + pb > height - approxFontPx ? Math.min(pt, maxVertPad) : pt;
  const effPb = height > 0 && pt + pb > height - approxFontPx ? Math.min(pb, maxVertPad) : pb;

  const textDecoration = [underline ? 'underline' : '', strikethrough ? 'line-through' : ''].filter(Boolean).join(' ') || 'none';
  const dropShadowRaw = evalStr(rt, ctrl, 'DropShadow', scope, '');
  const boxShadow = dropShadowRaw && dropShadowRaw !== 'none' ? dropShadowRaw : undefined;

  const style: React.CSSProperties = {
    position: inFlexContainer ? 'relative' : 'absolute',
    ...(inFlexContainer
      ? {
          width: width > 0 ? width : undefined,
          height: height > 0 ? height : undefined,
          flexShrink: 0,
        }
      : {
          left: x,
          top: y,
          width: Math.max(0, width),
          height: Math.max(0, height),
        }),
    zIndex,
    boxSizing: 'border-box',
    backgroundColor: fill,
    color,
    borderColor,
    borderWidth: borderStyle === 'none' ? 0 : borderThickness,
    borderStyle,
    borderRadius: `${rtl}px ${rtr}px ${rbr}px ${rbl}px`,
    boxShadow,
    padding: `${effPt}px ${pr}px ${effPb}px ${pl}px`,
    fontFamily: font,
    fontSize: fontSizeCss,
    fontWeight,
    fontStyle: italic ? 'italic' : 'normal',
    textDecoration,
    lineHeight,
    userSelect: 'none',
    transition: 'background-color 80ms ease, color 80ms ease, border-color 80ms ease',
  };

  // Auto-layout child flex properties
  if (inFlexContainer) {
    const fillPortions = evalNum(rt, ctrl, 'FillPortions', scope, 0);
    if (fillPortions > 0) {
      style.flexGrow = fillPortions;
      style.flexShrink = 1;
      style.flexBasis = 0;
    }
    const minW = evalNum(rt, ctrl, 'LayoutMinWidth', scope, 0);
    const minH = evalNum(rt, ctrl, 'LayoutMinHeight', scope, 0);
    if (minW > 0) style.minWidth = minW;
    if (minH > 0) style.minHeight = minH;
  }

  return { style, displayMode, visible, tooltip };
}

export function sanitizeHtml(html: string): string {
  return html
    .replace(/<script[\s\S]*?>[\s\S]*?<\/script>/gi, '')
    .replace(/\son[a-z]+\s*=\s*("[^"]*"|'[^']*'|[^\s>]+)/gi, '')
    .replace(/javascript:/gi, '');
}
