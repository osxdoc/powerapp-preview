import type { ControlNode, ParsedApp } from '../msapp/types';
import type { AstNode } from '../engine/ast';
import { parsePowerFx } from '../engine/parser';
import { SUPPORTED_FUNCTIONS } from '../engine/runtime';
import { normalizeTemplateKind } from '../renderer/ControlRenderer';
import { extractAppTriggers, type DateTrigger, type ThresholdTrigger } from './triggers';

export type { DateTrigger, ThresholdTrigger };

export interface CircularReferenceCycle {
  screen: string;
  properties: string[];
  controls: string[];
}

export interface AppCompatibilityReport {
  totalControls: number;
  totalFormulas: number;
  unknownControls: { name: string; templateName: string }[];
  unsupportedFunctions: { name: string; count: number }[];
  circularReferences: CircularReferenceCycle[];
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

function walkAstMemberRefs(
  node: AstNode,
  locals: Set<string>,
  onRef: (objName: string, propName: string) => void
): void {
  switch (node.type) {
    case 'Unary':
    case 'Percent':
      walkAstMemberRefs(node.operand, locals, onRef);
      break;
    case 'Binary':
      walkAstMemberRefs(node.left, locals, onRef);
      walkAstMemberRefs(node.right, locals, onRef);
      break;
    case 'Member':
      if (node.object.type === 'Identifier') {
        const low = node.object.name.toLowerCase();
        if (!locals.has(low)) {
          onRef(node.object.name, node.property);
        }
      } else {
        walkAstMemberRefs(node.object, locals, onRef);
      }
      break;
    case 'Call':
      if (
        node.callee.type === 'Identifier' &&
        node.callee.name.toLowerCase() === 'with' &&
        node.args.length >= 2 &&
        node.args[0].type === 'Record'
      ) {
        walkAstMemberRefs(node.args[0], locals, onRef);
        const innerLocals = new Set(locals);
        for (const e of node.args[0].entries) {
          innerLocals.add(e.key.toLowerCase());
        }
        for (let i = 1; i < node.args.length; i++) {
          walkAstMemberRefs(node.args[i], innerLocals, onRef);
        }
      } else {
        walkAstMemberRefs(node.callee, locals, onRef);
        for (const a of node.args) walkAstMemberRefs(a, locals, onRef);
      }
      break;
    case 'Record':
      for (const e of node.entries) walkAstMemberRefs(e.value, locals, onRef);
      break;
    case 'Table':
      for (const it of node.items) walkAstMemberRefs(it, locals, onRef);
      break;
    case 'As':
      walkAstMemberRefs(node.expr, locals, onRef);
      break;
    case 'Sequence':
      for (const s of node.statements) walkAstMemberRefs(s, locals, onRef);
      break;
  }
}

export function detectCircularReferences(app: ParsedApp): CircularReferenceCycle[] {
  const controlNames = new Set<string>();
  const controlScreen = new Map<string, string>();
  const screenControls: { screen: string; ctrl: ControlNode }[] = [];

  const collect = (screenName: string, ctrl: ControlNode) => {
    controlNames.add(ctrl.name);
    controlScreen.set(ctrl.name, screenName);
    screenControls.push({ screen: screenName, ctrl });
    for (const ch of ctrl.children) collect(screenName, ch);
  };
  for (const scr of app.screens) collect(scr.name, scr);

  const graph = new Map<string, Set<string>>();
  const displayNames = new Map<string, string>();
  const nodeCtrl = new Map<string, string>();

  const registerNode = (ctrlName: string, prop: string): string => {
    const key = `${ctrlName}::${prop.toLowerCase()}`;
    if (!displayNames.has(key)) {
      displayNames.set(key, `${ctrlName}.${prop}`);
      nodeCtrl.set(key, ctrlName);
    }
    return key;
  };

  const emptyLocals = new Set<string>();

  for (const { ctrl } of screenControls) {
    for (const [prop, script] of Object.entries(ctrl.rules)) {
      if (!script || !script.trim()) continue;
      // Behavior formulas run imperatively on user/system events, not as reactive dataflow dependencies
      if (/^On[A-Z]/.test(prop)) continue;
      let ast: AstNode;
      try {
        ast = parsePowerFx(script);
      } catch {
        continue;
      }
      const fromKey = registerNode(ctrl.name, prop);
      let edges = graph.get(fromKey);
      walkAstMemberRefs(ast, emptyLocals, (refObj, refProp) => {
        let targetCtrl: string | null = null;
        if (refObj === 'Self') {
          targetCtrl = ctrl.name;
        } else if (refObj === 'Parent') {
          if (ctrl.parentName && controlNames.has(ctrl.parentName)) {
            targetCtrl = ctrl.parentName;
          }
        } else if (controlNames.has(refObj)) {
          targetCtrl = refObj;
        }
        if (!targetCtrl) return;
        const toKey = registerNode(targetCtrl, refProp);
        if (!edges) {
          edges = new Set<string>();
          graph.set(fromKey, edges);
        }
        edges.add(toKey);
      });
    }
  }

  // Tarjan's strongly connected components (static across all If/Switch branches, matching Power Apps Studio)
  let nextIdx = 0;
  const indexMap = new Map<string, number>();
  const lowlink = new Map<string, number>();
  const stack: string[] = [];
  const onStack = new Set<string>();
  const sccs: string[][] = [];

  const strongConnect = (v: string) => {
    indexMap.set(v, nextIdx);
    lowlink.set(v, nextIdx);
    nextIdx++;
    stack.push(v);
    onStack.add(v);

    const neighbors = graph.get(v);
    if (neighbors) {
      for (const w of neighbors) {
        if (!indexMap.has(w)) {
          strongConnect(w);
          lowlink.set(v, Math.min(lowlink.get(v)!, lowlink.get(w)!));
        } else if (onStack.has(w)) {
          lowlink.set(v, Math.min(lowlink.get(v)!, indexMap.get(w)!));
        }
      }
    }

    if (lowlink.get(v) === indexMap.get(v)) {
      const comp: string[] = [];
      while (true) {
        const w = stack.pop()!;
        onStack.delete(w);
        comp.push(w);
        if (w === v) break;
      }
      if (comp.length > 1 || (comp.length === 1 && graph.get(comp[0])?.has(comp[0]))) {
        sccs.push(comp);
      }
    }
  };

  for (const v of graph.keys()) {
    if (!indexMap.has(v)) strongConnect(v);
  }

  return sccs
    .map((comp) => {
      const properties = comp.map((k) => displayNames.get(k) || k).sort((a, b) => a.localeCompare(b));
      const controls = Array.from(new Set(comp.map((k) => nodeCtrl.get(k) || ''))).filter(Boolean).sort();
      const screens = Array.from(new Set(controls.map((c) => controlScreen.get(c) || ''))).filter(Boolean);
      return {
        screen: screens.join(', ') || 'App',
        properties,
        controls,
      };
    })
    .sort((a, b) => a.screen.localeCompare(b.screen) || a.properties[0].localeCompare(b.properties[0]));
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
  const circularReferences = detectCircularReferences(app);

  return {
    totalControls,
    totalFormulas,
    unknownControls,
    unsupportedFunctions,
    circularReferences,
    thresholds,
    dateTriggers,
  };
}
