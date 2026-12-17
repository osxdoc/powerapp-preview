import { describe, expect, it } from 'vitest';
import { PowerAppRuntime } from '../engine/runtime';
import type { ParsedApp } from '../msapp/types';
import { colorToCss } from '../engine/enums';
import { analyzeAppCompatibility } from '../utils/diagnostics';

function createMinimalApp(): ParsedApp {
  const scrMain = {
    id: '4',
    name: 'ScreenMain',
    templateName: 'screen',
    templateId: '',
    variantName: '',
    styleName: '',
    parentName: '',
    publishOrderIndex: 0,
    isGroupControl: false,
    groupedControls: [],
    rules: {},
    children: [],
  };
  return {
    metadata: {
      name: 'TestApp',
      fileName: 'test.msapp',
      width: 640,
      height: 1136,
      orientation: 'portrait',
      appType: 'Phone',
      scaleToFit: true,
      maintainAspectRatio: true,
      backgroundColor: '#fff',
      userLocale: 'de-DE',
    },
    appControl: null,
    screens: [scrMain],
    components: {},
    controlsByName: { ScreenMain: scrMain },
    theme: { name: 'default', palette: {}, styles: {} },
    resources: {},
    dataSources: [],
    dispose: () => {},
  };
}

describe('Power Fx Engine', () => {
  it('evaluates comments, arithmetic, percentage, colors, and string interpolation', () => {
    const rt = new PowerAppRuntime(createMinimalApp(), {});
    expect(rt.evalScript('10 + 5 * 2 // trailing comment')).toBe(20);
    expect(rt.evalScript('/* block */ -20%')).toBe(-0.2);
    expect(colorToCss(rt.evalScript('ColorFade(RGBA(0, 0, 0, 1), 50%)'))).toBe('rgba(128, 128, 128, 1)');
    expect(colorToCss(rt.evalScript('ColorValue("#05164d")'))).toBe('rgba(5, 22, 77, 1)');
    expect(colorToCss(rt.evalScript('Color.Red'))).toBe('rgba(255, 0, 0, 1)');
    expect(rt.evalScript('Icon.Mobile')).toBe('Mobile');
    expect(rt.evalScript("Font.'Open Sans'")).toContain('Open Sans');
    rt.evalScript('Set(vName, "World")');
    expect(rt.evalScript('$"Hello {vName}!"')).toBe('Hello World!');
  });

  it('supports case-insensitive equality, in/exactin, LookUp, Filter, Sort, Split, and IsMatch', () => {
    const rt = new PowerAppRuntime(createMinimalApp(), {
      Apps: [
        { AppId: 'A2', AppName: 'Beta Ops', Active: true, BU: 'BU-A,BU-B' },
        { AppId: 'A1', AppName: 'Alpha Core', Active: true, BU: 'BU-C' },
        { AppId: 'A3', AppName: 'Legacy', Active: false, BU: 'BU-A' },
      ],
    });
    expect(rt.evalScript('"theme_Primary" = "theme_primary"')).toBe(true);
    expect(rt.evalScript('"ops" in "Beta Ops"')).toBe(true);
    expect(rt.evalScript('"ops" exactin "Beta Ops"')).toBe(false);
    expect(rt.evalScript('LookUp(Apps, AppId = "a1", AppName)')).toBe('Alpha Core');

    const sorted = rt.evalScript('Sort(Filter(Apps, Active = true), AppName)') as any[];
    expect(sorted.map((r) => r.AppId)).toEqual(['A1', 'A2']);

    const parts = rt.evalScript('Split(";BU-A;BU-B", ";")') as any[];
    expect(parts.map((p) => p.Value)).toEqual(['', 'BU-A', 'BU-B']);

    expect(rt.evalScript('IsMatch("+4915100000001", "([+][0-9]{6,24}|^$)")')).toBe(true);
    expect(rt.evalScript('IsMatch("invalid 123", "([+][0-9]{6,24}|^$)")')).toBe(false);
  });

  it('supports table column projection, AddColumns, RenameColumns, ShowColumns, ForAll As, Patch, RemoveIf', () => {
    const rt = new PowerAppRuntime(createMinimalApp(), {
      Subs: [
        { ID: 1, RefUser: 'u@example.com', RefApp: 'APP-1' },
        { ID: 2, RefUser: 'u@example.com', RefApp: 'APP-2' },
      ],
      Apps: [{ AppId: 'APP-1', Active: true }],
    });

    rt.evalScript(
      'ClearCollect(col_My, AddColumns(Filter(Subs, RefUser = "u@example.com").RefApp, Active, !IsBlank(LookUp(Apps, AppId = RefApp))))'
    );
    expect(rt.collections.col_My).toEqual([
      { RefApp: 'APP-1', Active: true },
      { RefApp: 'APP-2', Active: false },
    ]);

    rt.evalScript('ClearCollect(col_Renamed, RenameColumns(ShowColumns(Apps, AppId, Active), AppId, RefApp))');
    expect(rt.collections.col_Renamed).toEqual([{ Active: true, RefApp: 'APP-1' }]);

    rt.evalScript('ForAll(col_My As Item, If(!Item.Active, Collect(col_Inactive, { Code: Item.RefApp })))');
    expect(rt.collections.col_Inactive).toEqual([{ Code: 'APP-2' }]);

    rt.evalScript('Patch(Subs, Defaults(Subs), { RefUser: "u@example.com", RefApp: "APP-3" })');
    expect(rt.dataSources.Subs.length).toBe(3);

    rt.evalScript('RemoveIf(Subs, RefApp = "APP-2")');
    expect(rt.dataSources.Subs.map((r) => r.RefApp)).toEqual(['APP-1', 'APP-3']);
  });

  it('supports Choices(), Forms (NewForm/EditForm/ViewForm/SubmitForm), UDFs, system objects, and extended functions', () => {
    const app = createMinimalApp();
    app.appControl = {
      id: '1',
      name: 'App',
      templateName: 'appinfo',
      templateId: '',
      variantName: '',
      styleName: '',
      parentName: '',
      publishOrderIndex: 0,
      isGroupControl: false,
      groupedControls: [],
      rules: {
        Formulas: 'fnDouble(x: Number): Number = x * 2; cBase = 10;',
      },
      children: [],
    };
    const cardCtrl = {
      id: '11',
      name: 'card_Title',
      templateName: 'typedDataCard',
      templateId: '',
      variantName: '',
      styleName: '',
      parentName: 'frm_Edit',
      publishOrderIndex: 0,
      isGroupControl: false,
      groupedControls: [],
      rules: { DataField: '"Title"', Update: '"Updated Task"' },
      children: [],
    };
    const formCtrl = {
      id: '10',
      name: 'frm_Edit',
      templateName: 'form',
      templateId: '',
      variantName: '',
      styleName: '',
      parentName: 'ScreenMain',
      publishOrderIndex: 0,
      isGroupControl: false,
      groupedControls: [],
      rules: {
        DataSource: 'Tasks',
        Item: 'First(Tasks)',
        OnSuccess: 'Set(varSaved, Self.LastSubmit.Title)',
      },
      children: [cardCtrl],
    };
    const unknownCtrl = {
      id: '12',
      name: 'pcf_CustomMap',
      templateName: 'CustomPcfMap',
      templateId: '',
      variantName: '',
      styleName: '',
      parentName: 'ScreenMain',
      publishOrderIndex: 1,
      isGroupControl: false,
      groupedControls: [],
      rules: { Text: 'CustomMagicFunc(123)' },
      children: [],
    };
    app.screens[0].children.push(formCtrl, unknownCtrl);
    app.controlsByName['frm_Edit'] = formCtrl;
    app.controlsByName['card_Title'] = cardCtrl;
    app.controlsByName['pcf_CustomMap'] = unknownCtrl;

    const rt = new PowerAppRuntime(app, {
      Tasks: [
        { ID: 1, Title: 'Initial', Status: { Value: 'Open' } },
        { ID: 2, Title: 'Second', Status: { Value: 'Done' } },
      ],
    });
    rt.setUrlParams({ ticketId: 'INC-42' });
    rt.setConnected(false);

    // UDF & Named Formula
    expect(rt.evalScript('fnDouble(cBase + 5)')).toBe(30);

    // Choices()
    const choices = rt.evalScript('Choices(Tasks.Status)') as any[];
    expect(choices).toEqual([{ Value: 'Open' }, { Value: 'Done' }]);

    // System objects & Param/Language
    expect(rt.evalScript('Param("TICKETID")')).toBe('INC-42');
    expect(rt.evalScript('Connection.Connected')).toBe(false);
    expect(rt.evalScript('Language()')).toBe('de-DE');
    expect(rt.evalScript('Host.OSType')).toBe('macOS');
    expect((rt.evalScript('Calendar.MonthsLong()') as any[]).length).toBe(12);

    // Match, MatchAll, Replace, Shuffle, Date/Time helpers
    expect((rt.evalScript('Match("Ticket INC-42", "INC-(\\d+)")') as any).FullMatch).toBe('INC-42');
    expect((rt.evalScript('MatchAll("a1 b2 c3", "\\d")') as any[]).length).toBe(3);
    expect(rt.evalScript('Replace("abcdef", 3, 2, "XY")')).toBe('abXYef');
    expect((rt.evalScript('Shuffle([1, 2, 3])') as any[]).length).toBe(3);
    expect(rt.evalScript('Hour(DateTime(2026, 5, 10, 14, 35, 20))')).toBe(14);
    expect(rt.evalScript('Minute(DateTime(2026, 5, 10, 14, 35, 20))')).toBe(35);
    expect(rt.evalScript('Second(DateTime(2026, 5, 10, 14, 35, 20))')).toBe(20);
    expect(rt.evalScript('IsToday(Today())')).toBe(true);
    expect(rt.evalScript('Month(EDate(Date(2026, 1, 15), 2))')).toBe(3);
    expect(rt.evalScript('Day(EOMonth(Date(2026, 2, 10), 0))')).toBe(28);
    expect(rt.evalScript('Weekday(Date(2026, 12, 17), 2)')).toBe(4); // Thursday

    // Forms lifecycle: Edit -> SubmitForm -> View -> NewForm -> SubmitForm
    rt.evalScript('EditForm(frm_Edit); SubmitForm(frm_Edit)');
    expect(rt.globals.varSaved).toBe('Updated Task');
    expect(rt.dataSources.Tasks[0].Title).toBe('Updated Task');

    rt.evalScript('ViewForm(frm_Edit)');
    expect(rt.evalControlProp(formCtrl, 'Mode')).toBe('view');

    rt.evalScript('NewForm(frm_Edit); SubmitForm(frm_Edit)');
    expect(rt.dataSources.Tasks.length).toBe(3);
    expect(rt.dataSources.Tasks[2].ID).toBe(3);

    // Compatibility diagnostics report
    const report = analyzeAppCompatibility(app);
    expect(report.unknownControls).toEqual([{ name: 'pcf_CustomMap', templateName: 'CustomPcfMap' }]);
    expect(report.unsupportedFunctions).toEqual([{ name: 'CustomMagicFunc', count: 1 }]);
  });
});
