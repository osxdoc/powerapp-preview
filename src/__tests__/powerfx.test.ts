import { describe, expect, it } from 'vitest';
import { PowerAppRuntime } from '../engine/runtime';
import type { ParsedApp } from '../msapp/types';
import { colorToCss } from '../engine/enums';
import { analyzeAppCompatibility } from '../utils/diagnostics';
import { synthesizeMockDatabase } from '../mock/synthesizer';
import { normalizeTemplateKind } from '../renderer/ControlRenderer';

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
    expect(rt.evalControlProp(formCtrl, 'Mode')).toBe(2);
    expect(rt.evalScript('frm_Edit.Mode = 2')).toBe(true);

    rt.evalScript('NewForm(frm_Edit)');
    expect(rt.evalScript('frm_Edit.Mode = 1')).toBe(true);
    rt.evalScript('SubmitForm(frm_Edit)');
    expect(rt.dataSources.Tasks.length).toBe(3);
    expect(rt.dataSources.Tasks[2].ID).toBe(3);

    // Compatibility diagnostics report
    const report = analyzeAppCompatibility(app);
    expect(report.unknownControls).toEqual([{ name: 'pcf_CustomMap', templateName: 'CustomPcfMap' }]);
    expect(report.unsupportedFunctions).toEqual([{ name: 'CustomMagicFunc', count: 1 }]);
  });

  it('supports Canvas Components (GUID indexing, App.DesignWidth, ActiveScreen equality), DataSourceInfo, toggleSwitch, and width token synthesis', () => {
    const app = createMinimalApp();
    app.metadata.width = 1366;
    app.metadata.height = 768;

    const scrHome = app.screens[0];
    scrHome.name = 'scrHome';
    app.controlsByName = { scrHome };

    const compGuid = 'comp-guid-0001';
    const galNav = {
      id: '101',
      name: 'galNav',
      templateName: 'gallery',
      templateId: '',
      variantName: '',
      styleName: '',
      parentName: 'AppNavHeader',
      publishOrderIndex: 0,
      isGroupControl: false,
      groupedControls: [],
      rules: {
        Items: 'AppNavHeader.NavItems',
        Width: 'App.DesignWidth',
        TemplateSize: 'galNav.Width / CountRows(galNav.AllItems)',
      },
      children: [] as any[],
    };
    const btnNav = {
      id: '102',
      name: 'btnNav',
      templateName: 'button',
      templateId: '',
      variantName: '',
      styleName: '',
      parentName: 'galNav',
      publishOrderIndex: 1,
      isGroupControl: false,
      groupedControls: [],
      rules: {
        Text: 'ThisItem.Label',
        Color: 'If(ThisItem.Target = App.ActiveScreen, Color.Black, Color.White)',
      },
      children: [],
    };
    galNav.children.push(btnNav);

    const compDef = {
      id: '100',
      name: 'AppNavHeader',
      templateName: compGuid,
      templateId: 'http://microsoft.com/appmagic/Component',
      variantName: '',
      styleName: '',
      parentName: '',
      publishOrderIndex: 0,
      isGroupControl: false,
      groupedControls: [],
      isComponentDefinition: true,
      rules: {
        Width: 'App.DesignWidth',
        NavItems: 'Table({ Label: "Home", Target: scrHome })',
      },
      children: [galNav],
    };
    app.components['AppNavHeader'] = compDef;
    app.components[compGuid] = compDef;
    app.controlsByName['galNav'] = galNav;
    app.controlsByName['btnNav'] = btnNav;

    const compInstance = {
      id: '103',
      name: 'navHeader_Home',
      templateName: compGuid,
      templateId: 'http://microsoft.com/appmagic/Component',
      variantName: '',
      styleName: '',
      parentName: 'scrHome',
      publishOrderIndex: 0,
      isGroupControl: false,
      groupedControls: [],
      rules: {
        NavItems: 'Table({ Label: "Home", Target: scrHome }, { Label: "Settings", Target: scrSettings })',
      },
      children: [],
    };
    const tglClassic = {
      id: '104',
      name: 'tglClassic',
      templateName: 'toggleSwitch',
      templateId: '',
      variantName: '',
      styleName: '',
      parentName: 'scrHome',
      publishOrderIndex: 1,
      isGroupControl: false,
      groupedControls: [],
      rules: {
        Width: 'LookUp(LayoutTokens, TokenKey = "wdt_Panel", TokenValue)',
        Fill: 'ColorValue(LookUp(LayoutTokens, TokenKey = "clr_PnlFldFill", TokenValue))',
        Color: 'ColorValue(LookUp(LayoutTokens, TokenKey = "clr_ScrHdFnt", TokenValue))',
      },
      children: [],
    };
    const scrSettings = {
      id: '5',
      name: 'scrSettings',
      templateName: 'screen',
      templateId: '',
      variantName: '',
      styleName: '',
      parentName: '',
      publishOrderIndex: 1,
      isGroupControl: false,
      groupedControls: [],
      rules: {},
      children: [],
    };
    scrHome.children.push(compInstance, tglClassic);
    app.screens.push(scrSettings);
    app.controlsByName['navHeader_Home'] = compInstance;
    app.controlsByName['tglClassic'] = tglClassic;
    app.controlsByName['scrSettings'] = scrSettings;
    app.dataSources.push({
      name: 'LayoutTokens',
      type: 'ConnectedDataSourceInfo',
      columns: [
        { name: 'TokenKey', displayName: 'Token Key', type: 'string' },
        { name: 'TokenValue', displayName: 'Token Value', type: 'string' },
      ],
    });

    const synth = synthesizeMockDatabase(app, { FullName: 'Test User', Email: 'test@example.com', Image: '' });
    const rt = new PowerAppRuntime(app, synth.tables);
    rt.start();

    // Synthesized width token, high-contrast tab/header tokens, toggleSwitch & DataSourceInfo
    expect(Number(synth.tables.LayoutTokens.find((r) => r.TokenKey === 'wdt_Panel')?.TokenValue)).toBeGreaterThan(250);
    expect(colorToCss(rt.evalControlProp(tglClassic, 'Fill'))).toBe('rgba(226, 232, 240, 1)');
    expect(colorToCss(rt.evalControlProp(tglClassic, 'Color'))).toBe('rgba(15, 23, 42, 1)');
    expect(normalizeTemplateKind(tglClassic)).toBe('toggle');
    expect(Number(rt.evalControlProp(tglClassic, 'Width'))).toBeGreaterThan(250);
    expect(rt.evalScript('DataSourceInfo(LayoutTokens, DataSourceInfo.DisplayName, "TokenKey")')).toBe('Token Key');
    expect(
      rt.evalScript('DataSourceInfo([@LayoutTokens], DataSourceInfo.DisplayName, TokenKey)', {
        thisItem: { TokenKey: 'some_value' },
      })
    ).toBe('Token Key');
    expect(
      rt.evalScript('Parent.Width - 20', {
        parentControl: tglClassic,
        parentWidth: 420,
      })
    ).toBe(400);
    expect(rt.evalScript('DataSourceInfo(LayoutTokens, DataSourceInfo.MaxLength, "TokenKey")')).toBe(255);
    expect(rt.evalScript('DataSourceInfo(LayoutTokens, DataSourceInfo.Required, "TokenKey")')).toBe(false);
    expect(rt.evalScript('DataSourceInfo(LayoutTokens, DataSourceInfo.EditPermission)')).toBe(true);

    // Component GUID lookup, App.DesignWidth, TemplateSize & App.ActiveScreen comparison
    const compScope = {
      parentControl: compInstance,
      componentInstance: compInstance,
      componentDefName: 'AppNavHeader',
    };
    expect(rt.evalControlProp(galNav, 'Width', compScope)).toBe(1366);
    expect(rt.evalControlProp(galNav, 'TemplateSize', compScope)).toBe(683);
    expect(rt.evalScript('scrHome = App.ActiveScreen')).toBe(true);
    expect(rt.evalScript('scrSettings = App.ActiveScreen')).toBe(false);
    expect(colorToCss(rt.evalControlProp(btnNav, 'Color', { ...compScope, parentControl: galNav, thisItem: { Label: 'Home', Target: { __screenName: 'scrHome' } } }))).toBe('rgba(0, 0, 0, 1)');

    // Diagnostics sees zero unknownControls and zero unsupportedFunctions
    const report = analyzeAppCompatibility(app);
    expect(report.unknownControls).toEqual([]);
    expect(report.unsupportedFunctions).toEqual([]);
  });

  it('supports ThisItem.IsSelected, Screen.Size/ScreenSize breakpoints, Component output/behavior callbacks, SaveData/LoadData, GUID, JSONFormat, and Form validation', () => {
    const app = createMinimalApp();
    app.metadata.scaleToFit = false;
    app.metadata.width = 480;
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
        SizeBreakpoints: '[600, 900, 1200]',
      },
      children: [],
    };

    const reqCard = {
      id: '21',
      name: 'card_Req',
      templateName: 'typedDataCard',
      templateId: '',
      variantName: '',
      styleName: '',
      parentName: 'frm_Val',
      publishOrderIndex: 0,
      isGroupControl: false,
      groupedControls: [],
      rules: {
        DataField: '"Title"',
        Required: 'true',
        Update: 'txt_CardInput.Text',
      },
      children: [] as any[],
    };
    const txtCardInput = {
      id: '22',
      name: 'txt_CardInput',
      templateName: 'text',
      templateId: '',
      variantName: '',
      styleName: '',
      parentName: 'card_Req',
      publishOrderIndex: 0,
      isGroupControl: false,
      groupedControls: [],
      rules: { Default: '""' },
      children: [],
    };
    reqCard.children.push(txtCardInput);

    const frmVal = {
      id: '20',
      name: 'frm_Val',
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
        OnFailure: 'Set(varFailed, true)',
        OnSuccess: 'Set(varFailed, false)',
      },
      children: [reqCard],
    };

    const compGuid = 'comp-out-001';
    const cmpDef = {
      id: '30',
      name: 'HeaderComponent',
      templateName: compGuid,
      templateId: 'http://microsoft.com/appmagic/Component',
      variantName: '',
      styleName: '',
      parentName: '',
      publishOrderIndex: 0,
      isGroupControl: false,
      groupedControls: [],
      isComponentDefinition: true,
      rules: {
        InTitle: '"Default"',
        OutUpper: 'Upper(HeaderComponent.InTitle)',
        OnPing: 'Set(varPinged, true)',
      },
      children: [],
    };
    const cmpInst = {
      id: '31',
      name: 'cmpHeaderInst',
      templateName: compGuid,
      templateId: 'http://microsoft.com/appmagic/Component',
      variantName: '',
      styleName: '',
      parentName: 'ScreenMain',
      publishOrderIndex: 1,
      isGroupControl: false,
      groupedControls: [],
      rules: {
        InTitle: '"Portal"',
      },
      children: [],
    };
    app.components['HeaderComponent'] = cmpDef;
    app.components[compGuid] = cmpDef;

    app.screens[0].children.push(frmVal, cmpInst);
    app.controlsByName['frm_Val'] = frmVal;
    app.controlsByName['card_Req'] = reqCard;
    app.controlsByName['txt_CardInput'] = txtCardInput;
    app.controlsByName['cmpHeaderInst'] = cmpInst;

    const rt = new PowerAppRuntime(app, { Tasks: [{ ID: 1, Title: 'Existing' }] });
    rt.start();

    // Responsive Screen.Size & ScreenSize breakpoints
    rt.setViewportSize(480, 800);
    expect(rt.evalControlProp(app.screens[0], 'Size')).toBe(1);
    expect(rt.evalScript('ScreenMain.Size = ScreenSize.Small')).toBe(true);
    rt.setViewportSize(750, 900);
    expect(rt.evalScript('ScreenMain.Size = ScreenSize.Medium')).toBe(true);
    rt.setViewportSize(1024, 900);
    expect(rt.evalScript('ScreenMain.Size = ScreenSize.Large')).toBe(true);
    rt.setViewportSize(1400, 900);
    expect(rt.evalScript('ScreenMain.Size = ScreenSize.ExtraLarge')).toBe(true);

    // ThisItem.IsSelected
    expect(rt.evalScript('If(ThisItem.IsSelected, "selected", "idle")', { thisItem: { Name: 'A' }, isSelected: true })).toBe('selected');
    expect(rt.evalScript('If(ThisItem.IsSelected, "selected", "idle")', { thisItem: { Name: 'A' }, isSelected: false })).toBe('idle');

    // Component Output Properties & Behavior Callbacks
    expect(rt.evalScript('cmpHeaderInst.OutUpper')).toBe('PORTAL');
    rt.evalScript('cmpHeaderInst.OnPing()');
    expect(rt.globals.varPinged).toBe(true);

    // SaveData / LoadData / ClearData
    rt.evalScript('ClearCollect(col_Draft, { Title: "Offline Note" }); SaveData(col_Draft, "draftKey"); Clear(col_Draft)');
    expect(rt.collections.col_Draft).toEqual([]);
    expect(rt.evalScript('LoadData(col_Draft, "draftKey")')).toBe(true);
    expect(rt.collections.col_Draft).toEqual([{ Title: 'Offline Note' }]);
    rt.evalScript('ClearData("draftKey")');
    expect(rt.evalScript('LoadData(col_Draft, "draftKey")')).toBe(false);

    // GUID(), JSONFormat, Validate()
    expect(String(rt.evalScript('GUID()'))).toMatch(/^[0-9a-f-]{36}$/i);
    const jsonFormatted = String(rt.evalScript('JSON({ a: 1, img: "data:image/png;base64,abc" }, JSONFormat.IgnoreBinaryData)'));
    expect(jsonFormatted).not.toContain('data:image');
    expect(String(rt.evalScript('JSON({ a: 1 }, JSONFormat.IndentFour)'))).toContain('\n    "a": 1');
    expect(rt.evalScript('Validate(Tasks, "Title", "")')).toBeTruthy();

    // Form validation & Unsaved tracking
    expect(rt.evalControlProp(frmVal, 'Valid')).toBe(false);
    expect(rt.evalControlProp(frmVal, 'Unsaved')).toBe(false);
    rt.evalScript('SubmitForm(frm_Val)');
    expect(rt.globals.varFailed).toBe(true);
    expect(rt.evalControlProp(reqCard, 'Error')).toBe('This field is required.');

    rt.updateControlState('txt_CardInput', { text: 'Valid Title' });
    expect(rt.evalControlProp(frmVal, 'Unsaved')).toBe(true);
    expect(rt.evalControlProp(frmVal, 'Valid')).toBe(true);
    rt.evalScript('SubmitForm(frm_Val)');
    expect(rt.globals.varFailed).toBe(false);

    // Extended controls kind normalization
    const makeCtrl = (templateName: string) => ({
      id: templateName,
      name: `ctrl_${templateName}`,
      templateName,
      templateId: '',
      variantName: '',
      styleName: '',
      parentName: 'ScreenMain',
      publishOrderIndex: 0,
      isGroupControl: false,
      groupedControls: [],
      rules: {},
      children: [],
    });
    expect(normalizeTemplateKind(makeCtrl('fluidGrid'))).toBe('fluidgrid');
    expect(normalizeTemplateKind(makeCtrl('attachments'))).toBe('attachments');
    expect(normalizeTemplateKind(makeCtrl('penInput'))).toBe('peninput');
    expect(normalizeTemplateKind(makeCtrl('pdfViewer'))).toBe('pdfviewer');
    expect(normalizeTemplateKind(makeCtrl('addMedia'))).toBe('addmedia');
    expect(normalizeTemplateKind(makeCtrl('PowerApps_CoreControls_NumberInputCanvas'))).toBe('numberinput');
    expect(normalizeTemplateKind(makeCtrl('audio'))).toBe('media');
    expect(normalizeTemplateKind(makeCtrl('video'))).toBe('media');
  });
});
