import type { ControlNode, ParsedApp } from '../msapp/types';
import type { AstNode } from '../engine/ast';
import { parsePowerFx } from '../engine/parser';
import { SUPPORTED_FUNCTIONS } from '../engine/runtime';
import { normalizeTemplateKind } from '../renderer/ControlRenderer';
import { extractAppTriggers, type DateTrigger, type ThresholdTrigger } from './triggers';

export type { DateTrigger, ThresholdTrigger };

export interface AppCompatibilityReport {
  totalControls: number;
  totalFormulas: number;
  unknownControls: { name: string; templateName: string }[];
  unsupportedFunctions: { name: string; count: number }[];
  thresholds: ThresholdTrigger[];
  dateTriggers: DateTrigger[];
}

function collectUdfNames(app: ParsedApp): Set<string> {
  const names = new Set<string>();
  const formulas = app.appControl?.rules['Formulas'] || '';
  const regex = /(?:^|;)\s*([A-Za-z_][A-Za-z0-9_]*)\s*\([^)]*\)\s*(?::\s*[A-Za-z_][A-Za-z0-9_]*)?\s*=/gm;
  let m: RegExpExecArray | null;
  while ((m = regex.exec(formulas)) !== null) {
    names.add(m[1].toLowerCase());
  }
  return names;
}

function walkAstCalls(node: AstNode, onCallName: (name: string) => void): void {
  switch (node.type) {
    case 'Unary':
    case 'Percent':
      walkAstCalls(node.operand, onCallName);
      break;
    case 'Binary':
      walkAstCalls(node.left, onCallName);
      walkAstCalls(node.right, onCallName);
      break;
    case 'Member':
      walkAstCalls(node.object, onCallName);
      break;
    case 'Call':
      if (node.callee.type === 'Identifier') {
        onCallName(node.callee.name);
      } else {
        walkAstCalls(node.callee, onCallName);
      }
      for (const a of node.args) walkAstCalls(a, onCallName);
      break;
    case 'Record':
      for (const e of node.entries) walkAstCalls(e.value, onCallName);
      break;
    case 'Table':
      for (const it of node.items) walkAstCalls(it, onCallName);
      break;
    case 'As':
      walkAstCalls(node.expr, onCallName);
      break;
    case 'Sequence':
      for (const s of node.statements) walkAstCalls(s, onCallName);
      break;
  }
}

export function analyzeAppCompatibility(app: ParsedApp): AppCompatibilityReport {
  let totalControls = 0;
  let totalFormulas = 0;
  const unknownControls: { name: string; templateName: string }[] = [];
  const unsupportedCounts = new Map<string, number>();
  const udfNames = collectUdfNames(app);

  const visitControl = (ctrl: ControlNode) => {
    totalControls++;
    const tpl = ctrl.templateName || 'unknown';
    if (tpl !== 'appinfo' && !app.components[tpl] && normalizeTemplateKind(ctrl) === 'unknown') {
      unknownControls.push({ name: ctrl.name, templateName: tpl });
    }
    for (const [prop, script] of Object.entries(ctrl.rules)) {
      if (!script || !script.trim()) continue;
      if (ctrl.templateName === 'appinfo' && prop === 'Formulas') continue;
      totalFormulas++;
      try {
        const ast = parsePowerFx(script);
        walkAstCalls(ast, (fnName) => {
          const low = fnName.toLowerCase();
          if (!SUPPORTED_FUNCTIONS.has(low) && !udfNames.has(low)) {
            unsupportedCounts.set(fnName, (unsupportedCounts.get(fnName) || 0) + 1);
          }
        });
      } catch {
        // ignore unparseable snippet
      }
    }
    for (const ch of ctrl.children) visitControl(ch);
  };

  if (app.appControl) visitControl(app.appControl);
  for (const scr of app.screens) visitControl(scr);

  const unsupportedFunctions = Array.from(unsupportedCounts.entries())
    .map(([name, count]) => ({ name, count }))
    .sort((a, b) => b.count - a.count || a.name.localeCompare(b.name));

  const { thresholds, dateTriggers } = extractAppTriggers(app);

  return {
    totalControls,
    totalFormulas,
    unknownControls,
    unsupportedFunctions,
    thresholds,
    dateTriggers,
  };
}
