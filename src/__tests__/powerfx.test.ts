import { describe, expect, it } from 'vitest';
import { PowerAppRuntime, toNumber, toStringVal } from '../engine/runtime';
import { parsePowerFxWithDiagnostics } from '../engine/parser';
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
    expect(normalizeTemplateKind(makeCtrl('pcfDataField'))).toBe('hostcontrol');
    expect(normalizeTemplateKind(makeCtrl('Microsoft_CoreControls_Label'))).toBe('label');
    expect(normalizeTemplateKind(makeCtrl('cat_PowerCAT.Pivot'))).toBe('tablist');
    expect(normalizeTemplateKind(makeCtrl('arrow'))).toBe('shape');
    expect(normalizeTemplateKind(makeCtrl('star'))).toBe('shape');
  });

  it('handles cycle guards, safe object coercions, invalid dates, connector mocks, and added Power Fx functions', () => {
    const app = createMinimalApp();
    const modernText = {
      id: '90',
      name: 'txt_Modern',
      templateName: 'PowerApps_CoreControls_TextInputCanvas',
      templateId: '',
      variantName: '',
      styleName: '',
      parentName: 'ScreenMain',
      publishOrderIndex: 0,
      isGroupControl: false,
      groupedControls: [],
      rules: { Value: 'txt_Modern.Value' },
      children: [],
    };
    const lblA = {
      id: '91',
      name: 'lbl_A',
      templateName: 'label',
      templateId: '',
      variantName: '',
      styleName: '',
      parentName: 'ScreenMain',
      publishOrderIndex: 0,
      isGroupControl: false,
      groupedControls: [],
      rules: { Text: 'lbl_B.Text' },
      children: [],
    };
    const lblB = {
      id: '92',
      name: 'lbl_B',
      templateName: 'label',
      templateId: '',
      variantName: '',
      styleName: '',
      parentName: 'ScreenMain',
      publishOrderIndex: 0,
      isGroupControl: false,
      groupedControls: [],
      rules: { Text: 'lbl_A.Text' },
      children: [],
    };
    app.screens[0].children.push(modernText, lblA, lblB);
    app.controlsByName['txt_Modern'] = modernText;
    app.controlsByName['lbl_A'] = lblA;
    app.controlsByName['lbl_B'] = lblB;
    app.resources['SampleImage'] = 'data:image/svg+xml;utf8,<svg/>';

    const rt = new PowerAppRuntime(app, {}, { FullName: 'Test User', Email: 'test@example.com', Image: '' });
    rt.start();

    // 1. No stack overflow on self-referential TextInputCanvas.Value or mutual cycle
    expect(rt.evalControlProp(modernText, 'Value')).toBeUndefined();
    expect(rt.evalControlProp(lblA, 'Text')).toBeUndefined();

    // 2. Safe coercions on null-proto objects, single-value records, and { value: [] }
    const nullProto = Object.create(null);
    nullProto.foo = 'bar';
    expect(() => toStringVal(nullProto)).not.toThrow();
    expect(toStringVal(nullProto)).toBe('');
    expect(toNumber(nullProto)).toBe(0);
    expect(toStringVal({ Value: 'OK' })).toBe('OK');
    expect(toNumber({ Value: '42' })).toBe(42);
    expect(toStringVal({ value: [] })).toBe('');
    expect(toStringVal(Number.NaN)).toBe('');

    // 3. Invalid dates return null / false instead of NaN
    expect(rt.evalScript('Year(Blank())')).toBeNull();
    expect(rt.evalScript('Month("")')).toBeNull();
    expect(rt.evalScript('Day("not-a-date")')).toBeNull();
    expect(rt.evalScript('IsToday(Blank())')).toBe(false);

    // 4. UserPhotoV2 returns image URL string instead of { value: [] }
    expect(typeof rt.evalScript('Office365Users.UserPhotoV2("test@example.com")')).toBe('string');
    expect(rt.evalScript('Office365Users.UserPhotoV2("test@example.com")')).toBe('data:image/svg+xml;utf8,<svg/>');

    // 5. Added Power Fx math/utility/collection functions
    expect(rt.evalScript('Sin(0)')).toBe(0);
    expect(rt.evalScript('Cos(0)')).toBe(1);
    expect(rt.evalScript('Exp(0)')).toBe(1);
    expect(rt.evalScript('Hex2Dec("FF")')).toBe(255);
    expect(rt.evalScript('Dec2Hex(255, 4)')).toBe('00FF');
    expect(rt.evalScript('AsType({ Name: "A" }, Accounts).Name')).toBe('A');
    expect(rt.evalScript('IsType({ Name: "A" }, Accounts)')).toBe(true);
    rt.evalScript('Copy("hello world")');
    expect(rt.connectorLogs.some((l) => l.action === 'Copy' && l.args[0] === 'hello world')).toBe(true);

    rt.evalScript('ClearCollect(colU, { ID: 1, Label: "old" }); Update(colU, First(colU), { ID: 1, Label: "new" })');
    expect(rt.collections.colU[0].Label).toBe('new');
  });

  it('supports Distinct dual Value/Result, smart & AST-inferred connectors, ModernThemes, component behaviors, and parser diagnostics', () => {
    const app = createMinimalApp();
    app.theme.modernThemeName = 'TeamsTheme';
    app.dataSources = [
      {
        name: 'DeskReservations',
        type: 'ConnectedDataSourceInfo',
        columns: [
          { name: 'ID', displayName: 'ID', type: 'integer' },
          { name: 'ReservedBy', displayName: 'ReservedBy', type: 'object' },
        ],
      },
    ];
    const compDef = {
      id: 'comp-1',
      name: 'cmpNav',
      templateName: 'cmpNav',
      templateId: '',
      variantName: '',
      styleName: '',
      parentName: '',
      publishOrderIndex: 0,
      isGroupControl: false,
      groupedControls: [],
      isComponentDefinition: true,
      rules: { OnCustomAction: 'Set(varFromComp, "triggered")' },
      children: [],
    };
    const compInst = {
      id: 'comp-inst-1',
      name: 'cmpNav_1',
      templateName: 'cmpNav',
      templateId: '',
      variantName: '',
      styleName: '',
      parentName: 'ScreenMain',
      publishOrderIndex: 0,
      isGroupControl: false,
      groupedControls: [],
      rules: {},
      children: [],
    };
    const galCustom = {
      id: 'gal-custom',
      name: 'gal_Custom',
      templateName: 'gallery',
      templateId: '',
      variantName: '',
      styleName: '',
      parentName: 'ScreenMain',
      publishOrderIndex: 0,
      isGroupControl: false,
      groupedControls: [],
      rules: { Items: 'MyApi.ListWidgets().value' },
      children: [
        {
          id: 'lbl-wid',
          name: 'lbl_WidgetTitle',
          templateName: 'label',
          templateId: '',
          variantName: '',
          styleName: '',
          parentName: 'gal_Custom',
          publishOrderIndex: 0,
          isGroupControl: false,
          groupedControls: [],
          rules: { Text: 'ThisItem.WidgetTitle' },
          children: [],
        },
      ],
    };
    const galFilterPerson = {
      id: 'gal-person',
      name: 'gal_MyRes',
      templateName: 'gallery',
      templateId: '',
      variantName: '',
      styleName: '',
      parentName: 'ScreenMain',
      publishOrderIndex: 0,
      isGroupControl: false,
      groupedControls: [],
      rules: { Items: 'Filter(DeskReservations, ReservedBy.Email = User().Email)' },
      children: [],
    };
    app.components['cmpNav'] = compDef;
    app.screens[0].children.push(compInst, galCustom, galFilterPerson);
    app.controlsByName['cmpNav_1'] = compInst;
    app.controlsByName['gal_Custom'] = galCustom;
    app.controlsByName['gal_MyRes'] = galFilterPerson;

    const user = { FullName: 'Test User', Email: 'test@example.com', Image: '' };
    const synth = synthesizeMockDatabase(app, user, { rowsPerTable: 5 });
    const rt = new PowerAppRuntime(app, synth.tables, user);
    rt.start();

    // 1. Person column auto-detection populates current user rows
    const myRes = rt.evalControlProp(galFilterPerson, 'Items') as any[];
    expect(myRes.length).toBeGreaterThanOrEqual(2);

    // 2. Distinct exposes both Value and Result
    const distinctRows = rt.evalScript('Distinct(["A", "B", "A"], Value)') as any[];
    expect(distinctRows.length).toBe(2);
    expect(distinctRows[0].Value).toBe('A');
    expect(distinctRows[0].Result).toBe('A');

    // 3. SearchUser V1 returns array, SearchUserV2 returns { value }, AI.Predict returns text
    expect(Array.isArray(rt.evalScript('Office365Users.SearchUser({ searchTerm: "a" })'))).toBe(true);
    const v2 = rt.evalScript('Office365Users.SearchUserV2({ searchTerm: "a" })') as any;
    expect(Array.isArray(v2.value)).toBe(true);
    expect(rt.evalScript('AIModel.Predict("hello").text')).toBeTruthy();

    // 4. AST-inferred connector mock returns consumed WidgetTitle field
    const widgets = rt.evalControlProp(galCustom, 'Items') as any[];
    expect(widgets.length).toBe(3);
    expect(String(widgets[0].WidgetTitle)).toContain('WidgetTitle');

    // 5. ModernTheme resolved from App.Theme
    expect(rt.evalScript('App.Theme.Name')).toBe('TeamsTheme');

    // 6. Component custom behavior call
    rt.evalScript('cmpNav_1.OnCustomAction()');
    expect(rt.globals.varFromComp).toBe('triggered');

    // 7. Parser diagnostics report clean vs unexpected tokens
    const okDiag = parsePowerFxWithDiagnostics('If(true, 1, 2)');
    expect(okDiag.fallbacks.length).toBe(0);
    expect(okDiag.trailingTokens).toBe(0);
    const badDiag = parsePowerFxWithDiagnostics('If(true, ???, 2)');
    expect(badDiag.fallbacks.length).toBeGreaterThan(0);

    // 8. Remaining control mappings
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
    expect(normalizeTemplateKind(makeCtrl('Microsoft_CoreControls_Slider'))).toBe('slider');
    expect(normalizeTemplateKind(makeCtrl('Microsoft_CoreControls_Toggle'))).toBe('toggle');
    expect(normalizeTemplateKind(makeCtrl('Map'))).toBe('map');
    expect(normalizeTemplateKind(makeCtrl('AddressInput'))).toBe('textinput');
  });
});
