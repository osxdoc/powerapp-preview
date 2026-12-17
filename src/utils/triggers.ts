import type { ControlNode, ParsedApp } from '../msapp/types';
import type { AstNode } from '../engine/ast';
import { parsePowerFx } from '../engine/parser';

export interface ThresholdTrigger {
  variable: string;
  operator: '<' | '<=' | '>' | '>=';
  threshold: number;
  healthyValue: number;
  triggerValue: number;
  controlName: string;
  property: string;
}

export interface DateTrigger {
  year: number;
  month: number;
  day: number;
  isoDate: string;
  label: string;
  operator: string;
  controlName: string;
  property: string;
}

const THRESHOLD_PROPS = new Set(['Visible', 'Color', 'Fill', 'DisplayMode', 'Text']);
const IGNORED_VARS = new Set(['width', 'height', 'x', 'y', 'rownumber', 'sequenceid', 'value', 'size', 'zindex']);

function walkAst(node: AstNode, visit: (n: AstNode) => void): void {
  visit(node);
  switch (node.type) {
    case 'Unary':
    case 'Percent':
      walkAst(node.operand, visit);
      break;
    case 'Binary':
      walkAst(node.left, visit);
      walkAst(node.right, visit);
      break;
    case 'Member':
      walkAst(node.object, visit);
      break;
    case 'Call':
      walkAst(node.callee, visit);
      for (const a of node.args) walkAst(a, visit);
      break;
    case 'Record':
      for (const e of node.entries) walkAst(e.value, visit);
      break;
    case 'Table':
      for (const it of node.items) walkAst(it, visit);
      break;
    case 'As':
      walkAst(node.expr, visit);
      break;
    case 'Sequence':
      for (const s of node.statements) walkAst(s, visit);
      break;
  }
}

function flipOp(op: '<' | '<=' | '>' | '>='): '<' | '<=' | '>' | '>=' {
  if (op === '<') return '>';
  if (op === '<=') return '>=';
  if (op === '>') return '<';
  return '<=';
}

function isNowOrTodayCall(n: AstNode): boolean {
  return (
    n.type === 'Call' &&
    n.callee.type === 'Identifier' &&
    (n.callee.name.toLowerCase() === 'today' || n.callee.name.toLowerCase() === 'now')
  );
}

function parseDateCall(n: AstNode): { year: number; month: number; day: number } | null {
  if (
    n.type === 'Call' &&
    n.callee.type === 'Identifier' &&
    n.callee.name.toLowerCase() === 'date' &&
    n.args.length === 3 &&
    n.args[0].type === 'Number' &&
    n.args[1].type === 'Number' &&
    n.args[2].type === 'Number'
  ) {
    return { year: n.args[0].value, month: n.args[1].value, day: n.args[2].value };
  }
  return null;
}

export function extractAppTriggers(app: ParsedApp): {
  thresholds: ThresholdTrigger[];
  dateTriggers: DateTrigger[];
} {
  const thresholdMap = new Map<string, ThresholdTrigger>();
  const dateMap = new Map<string, DateTrigger>();

  const visitControl = (ctrl: ControlNode) => {
    for (const [prop, script] of Object.entries(ctrl.rules)) {
      if (!script || !script.trim()) continue;
      let ast: AstNode;
      try {
        ast = parsePowerFx(script);
      } catch {
        continue;
      }

      const checkThresholds = THRESHOLD_PROPS.has(prop);

      walkAst(ast, (node) => {
        if (node.type !== 'Binary') return;
        if (node.op !== '<' && node.op !== '<=' && node.op !== '>' && node.op !== '>=') return;

        // 1. Threshold comparisons: varName < 2500
        if (checkThresholds) {
          let variable: string | null = null;
          let threshold: number | null = null;
          let operator = node.op;

          if (node.left.type === 'Identifier' && node.right.type === 'Number') {
            variable = node.left.name;
            threshold = node.right.value;
          } else if (node.right.type === 'Identifier' && node.left.type === 'Number') {
            variable = node.right.name;
            threshold = node.left.value;
            operator = flipOp(node.op);
          }

          if (variable && threshold !== null && threshold >= 10 && !IGNORED_VARS.has(variable.toLowerCase())) {
            const key = variable.toLowerCase();
            if (!thresholdMap.has(key)) {
              let healthyValue = threshold;
              let triggerValue = Math.max(0, Math.min(12, threshold - 1));
              if (operator === '<=') {
                healthyValue = threshold + 1;
                triggerValue = threshold;
              } else if (operator === '>') {
                healthyValue = threshold;
                triggerValue = threshold + 1;
              } else if (operator === '>=') {
                healthyValue = Math.max(0, threshold - 1);
                triggerValue = threshold;
              }
              thresholdMap.set(key, {
                variable,
                operator,
                threshold,
                healthyValue,
                triggerValue,
                controlName: ctrl.name,
                property: prop,
              });
            }
          }
        }

        // 2. Date triggers: Today() >= Date(YYYY, M, D) or Now() < Date(...)
        let dateArgs: { year: number; month: number; day: number } | null = null;
        let op: string = node.op;
        if (isNowOrTodayCall(node.left)) {
          dateArgs = parseDateCall(node.right);
        } else if (isNowOrTodayCall(node.right)) {
          dateArgs = parseDateCall(node.left);
          op = flipOp(node.op);
        }
        if (dateArgs) {
          const pad = (v: number) => String(v).padStart(2, '0');
          const isoDate = `${dateArgs.year}-${pad(dateArgs.month)}-${pad(dateArgs.day)}`;
          if (!dateMap.has(isoDate)) {
            dateMap.set(isoDate, {
              year: dateArgs.year,
              month: dateArgs.month,
              day: dateArgs.day,
              isoDate,
              label: `${pad(dateArgs.day)}.${pad(dateArgs.month)}.${dateArgs.year}`,
              operator: op,
              controlName: ctrl.name,
              property: prop,
            });
          }
        }
      });
    }
    for (const ch of ctrl.children) visitControl(ch);
  };

  if (app.appControl) visitControl(app.appControl);
  for (const s of app.screens) visitControl(s);

  return {
    thresholds: Array.from(thresholdMap.values()),
    dateTriggers: Array.from(dateMap.values()),
  };
}
