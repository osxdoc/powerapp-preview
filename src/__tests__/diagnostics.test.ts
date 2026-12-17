import { describe, expect, it } from 'vitest';
import type { ControlNode, ParsedApp } from '../msapp/types';
import { analyzeAppCompatibility, detectCircularReferences } from '../utils/diagnostics';

function makeCtrl(
  name: string,
  templateName: string,
  rules: Record<string, string>,
  parentName?: string,
  children: ControlNode[] = []
): ControlNode {
  return {
    id: name,
    name,
    templateName,
    templateId: `http://microsoft.com/appmagic/${templateName}`,
    variantName: '',
    styleName: '',
    parentName,
    publishOrderIndex: 0,
    isGroup: templateName === 'group',
    groupedControlNames: [],
    rules,
    children,
  };
}

function makeApp(screens: ControlNode[]): ParsedApp {
  const controlsByName: Record<string, ControlNode> = {};
  const walk = (n: ControlNode) => {
    controlsByName[n.name] = n;
    for (const ch of n.children) walk(ch);
  };
  for (const s of screens) walk(s);
  return {
    metadata: {
      name: 'TestApp',
      width: 1366,
      height: 768,
      orientation: 'landscape',
      appType: 'Desktop',
      scaleToFit: false,
      userLocale: 'en-US',
    },
    screens,
    components: {},
    controlsByName,
    dataSources: [],
    resources: {},
    dispose: () => {},
  };
}

describe('detectCircularReferences (Power Apps Studio static parity)', () => {
  it('detects cross-branch If() circular Y dependencies even when each runtime branch is acyclic', () => {
    const scr = makeCtrl('scr_MakeMail', 'screen', {}, undefined, [
      makeCtrl('panel_Left_SM', 'button', { X: '16', Y: '84', Width: '800', Height: '660' }, 'scr_MakeMail'),
      makeCtrl(
        'lbl_NextUpd',
        'label',
        { Y: 'If(Parent.Width < 600, txt_Duration.Y + 42, panel_Left_SM.Y + panel_Left_SM.Height - 98)' },
        'scr_MakeMail'
      ),
      makeCtrl(
        'lbl_Duration',
        'label',
        { Y: 'If(Parent.Width < 600, txt_DownStart.Y + 42, If(panel_Left_SM.Width < 760, lbl_NextUpd.Y - 58, lbl_DownStart.Y))' },
        'scr_MakeMail'
      ),
      makeCtrl('txt_Duration', 'text', { Y: 'lbl_Duration.Y + 18' }, 'scr_MakeMail'),
      makeCtrl(
        'lbl_DownStart',
        'label',
        { Y: 'If(Parent.Width < 600, txt_SMSDescription.Y + 78, If(panel_Left_SM.Width < 760, lbl_Duration.Y - 58, lbl_NextUpd.Y - 60))' },
        'scr_MakeMail'
      ),
      makeCtrl('txt_DownStart', 'text', { Y: 'lbl_DownStart.Y + 18' }, 'scr_MakeMail'),
      makeCtrl(
        'lbl_SMSText',
        'label',
        { Y: 'If(Parent.Width < 600, panel_Left_SM.Y + 14, lbl_DownStart.Y - 84)' },
        'scr_MakeMail'
      ),
      makeCtrl('txt_SMSDescription', 'text', { Y: 'lbl_SMSText.Y + 18' }, 'scr_MakeMail'),
    ]);

    const cycles = detectCircularReferences(makeApp([scr]));
    expect(cycles).toHaveLength(1);
    expect(cycles[0].screen).toBe('scr_MakeMail');
    expect(cycles[0].properties).toEqual([
      'lbl_DownStart.Y',
      'lbl_Duration.Y',
      'lbl_NextUpd.Y',
      'lbl_SMSText.Y',
      'txt_DownStart.Y',
      'txt_Duration.Y',
      'txt_SMSDescription.Y',
    ]);
  });

  it('detects direct self-loops via Self.<prop>', () => {
    const scr = makeCtrl('Screen1', 'screen', {}, undefined, [
      makeCtrl('btn_Bad', 'button', { Width: 'Self.Width + 10' }, 'Screen1'),
    ]);
    const cycles = detectCircularReferences(makeApp([scr]));
    expect(cycles).toHaveLength(1);
    expect(cycles[0].properties).toEqual(['btn_Bad.Width']);
  });

  it('allows valid DAG formulas, non-circular Self refs, behavior OnSelect rules, and shadowed With aliases', () => {
    const scr = makeCtrl('Screen1', 'screen', {}, undefined, [
      makeCtrl('panel', 'button', { X: '16', Y: '84', Width: 'Parent.Width - 32', Height: '500' }, 'Screen1'),
      makeCtrl(
        'btn_Right',
        'button',
        {
          Width: '140',
          X: 'Parent.Width - Self.Width - 16',
          Y: 'panel.Y + 12',
          Fill: 'RGBA(0, 122, 255, 1)',
          BorderColor: 'Self.Fill',
          Text: 'With({ btn_Right: { Text: "shadowed" } }, btn_Right.Text)',
          OnSelect: 'Set(varX, btn_Right.Text)',
        },
        'Screen1'
      ),
    ]);
    const report = analyzeAppCompatibility(makeApp([scr]));
    expect(report.circularReferences).toEqual([]);
  });
});
