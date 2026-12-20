import { describe, expect, it } from 'vitest';
import JSZip from 'jszip';
import { extractMsappsFromArchive, loadMsapp } from '../msapp/loader';
import { createMockRowForSchema, synthesizeMockDatabase } from '../mock/synthesizer';
import { PowerAppRuntime } from '../engine/runtime';
import { isColor } from '../engine/enums';

function ctrl(
  id: string,
  name: string,
  templateName: string,
  rules: Record<string, string>,
  children: any[] = [],
  extra: Record<string, unknown> = {}
) {
  return {
    Type: 'ControlInfo',
    ControlUniqueId: id,
    Name: name,
    Template: { Name: templateName, Id: `http://microsoft.com/appmagic/${templateName}` },
    VariantName: extra.variantName || '',
    StyleName: extra.styleName || '',
    Parent: extra.parent || '',
    PublishOrderIndex: Number(extra.publishOrderIndex || 0),
    IsGroupControl: templateName === 'group',
    GroupedControlsKey: extra.groupedControls || [],
    Rules: Object.entries(rules).map(([Property, InvariantScript]) => ({
      Property,
      InvariantScript,
    })),
    Children: children,
  };
}

function dsEntity(name: string, cols: { name: string; type: string; title?: string }[]) {
  const properties: Record<string, any> = {};
  for (const c of cols) {
    properties[c.name] = { type: c.type, title: c.title || c.name };
  }
  return {
    Name: name,
    Type: 'ConnectedDataSourceInfo',
    DataEntityMetadataJson: {
      table1: JSON.stringify({
        schema: { items: { properties } },
      }),
    },
  };
}

async function buildClassicRelationalMsapp(): Promise<Uint8Array> {
  const zip = new JSZip();
  const bom = '\uFEFF';
  zip.file(
    'Properties.json',
    bom +
      JSON.stringify({
        DocumentLayoutWidth: 640,
        DocumentLayoutHeight: 1136,
        DocumentLayoutOrientation: 'portrait',
        DocumentLayoutScaleToFit: true,
        DocumentAppType: 'Phone',
      })
  );
  zip.file(
    'Resources\\PublishInfo.json',
    JSON.stringify({
      AppName: 'SampleSubscriptionApp',
      LogoFileName: 'logo.svg',
      UserLocale: 'de-DE',
    })
  );
  zip.file('Resources\\logo.svg', '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 16 16"><circle cx="8" cy="8" r="6"/></svg>');
  zip.file(
    'References\\Resources.json',
    JSON.stringify({
      Resources: [
        { Name: 'BrandSpinner', FileName: 'spinner.svg', Path: 'Assets\\Images\\spinner.svg', Content: 'Image' },
      ],
    })
  );
  zip.file('Assets\\Images\\spinner.svg', '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 16 16"><rect width="16" height="16"/></svg>');
  zip.file(
    'References\\Themes.json',
    JSON.stringify({
      CurrentTheme: 'defaultTheme',
      CustomThemes: [
        {
          name: 'defaultTheme',
          palette: [{ name: 'PrimaryColor', value: 'RGBA(15, 108, 189, 1)' }],
          styles: [{ name: 'defaultLabelStyle', propertyValuesMap: [{ property: 'Color', value: '%Palette.PrimaryColor%' }] }],
        },
      ],
    })
  );
  zip.file(
    'References\\DataSources.json',
    JSON.stringify({
      DataSources: [
        { Name: 'MailService', Type: 'ServiceInfo' },
        dsEntity('ThemeConfig', [
          { name: 'ID', type: 'integer' },
          { name: 'SettingKey', type: 'string' },
          { name: 'SettingValue', type: 'string' },
        ]),
        dsEntity('ItemsCatalog', [
          { name: 'ID', type: 'integer' },
          { name: 'AppId', type: 'string' },
          { name: 'AppName', type: 'string' },
          { name: 'Active', type: 'boolean' },
        ]),
        dsEntity('UsersDir', [
          { name: 'ID', type: 'integer' },
          { name: 'Fullname', type: 'string' },
          { name: 'Email', type: 'string' },
          { name: 'SMS', type: 'string' },
        ]),
        dsEntity('UserLinks', [
          { name: 'ID', type: 'integer' },
          { name: 'RefUser', type: 'string' },
          { name: 'RefApp', type: 'string' },
        ]),
      ],
    })
  );

  zip.file(
    'Controls\\1.json',
    JSON.stringify({
      TopParent: ctrl('1', 'App', 'appinfo', {
        StartScreen: 'ScreenMain',
        OnStart: `
          ClearCollect(col_Theme, ThemeConfig);
          Set(varUser, User());
          Set(varUser, { Email: Lower(varUser.Email), FullName: varUser.FullName, Image: varUser.Image });
          Set(varFound, LookUp(UsersDir, Email = varUser.Email));
          Set(varUserActive, Not(IsBlank(varFound)));
          ClearCollect(col_Catalog, Filter(ItemsCatalog, Active = true));
          ClearCollect(col_MyLinks, AddColumns(Filter(UserLinks, RefUser = varUser.Email).RefApp, Active, !IsBlank(LookUp(col_Catalog, AppId = RefApp))));
        `,
      }),
    })
  );

  zip.file(
    'Controls\\4.json',
    JSON.stringify({
      TopParent: ctrl(
        '4',
        'ScreenMain',
        'screen',
        {
          Fill: 'ColorValue(LookUp(col_Theme, SettingKey = "clr_ScreenBg", SettingValue))',
          OnVisible: 'UpdateContext({ lclShowModal: false, lclEditPhone: false })',
        },
        [
          ctrl('10', 'txt_UserName', 'text', {
            Default: 'varUser.FullName',
            Height: 'LookUp(col_Theme, SettingKey = "hgt_Header", SettingValue)',
          }, [], { parent: 'ScreenMain' }),
          ctrl('11', 'txt_Phone', 'text', { Default: 'varFound.SMS' }, [], { parent: 'ScreenMain' }),
          ctrl('12', 'ico_EditPhone', 'icon', { OnSelect: 'UpdateContext({ lclEditPhone: true })' }, [], { parent: 'ScreenMain' }),
          ctrl('13', 'ico_CancelPhone', 'icon', { OnSelect: 'Reset(txt_Phone); UpdateContext({ lclEditPhone: false })' }, [], { parent: 'ScreenMain' }),
          ctrl('14', 'lbl_PhoneWarn', 'label', {
            Visible: '!IsMatch(txt_Phone.Text, "([+][0-9]{6,24}|^$)") && lclEditPhone',
            Text: '"Invalid phone"',
          }, [], { parent: 'ScreenMain' }),
          ctrl('15', 'ico_OpenModal', 'icon', { OnSelect: 'UpdateContext({ lclShowModal: true })' }, [], { parent: 'ScreenMain' }),
          ctrl('16', 'ico_CloseModal', 'icon', { OnSelect: 'UpdateContext({ lclShowModal: false })' }, [], { parent: 'ScreenMain' }),
          ctrl('17', 'ico_TestNotify', 'icon', {
            OnSelect: 'MailService.SendEmailV2(txt_Phone.Text, "Test", "Body"); Notify("Sent", NotificationType.Information)',
          }, [], { parent: 'ScreenMain' }),
          ctrl('18', 'btn_GoCatalog', 'button', { OnSelect: 'Navigate(ScreenCatalog)' }, [], { parent: 'ScreenMain' }),
          ctrl(
            '19',
            'gal_MyLinks',
            'gallery',
            {
              Items: 'Sort(AddColumns(Filter(col_MyLinks, Active), AppName, LookUp(col_Catalog, AppId = RefApp, AppName)), AppName)',
            },
            [
              ctrl('20', 'galleryTemplate1', 'galleryTemplate', {}, [], { parent: 'gal_MyLinks' }),
              ctrl('21', 'lbl_RowName', 'label', { Text: 'ThisItem.AppName' }, [], { parent: 'gal_MyLinks' }),
            ],
            { parent: 'ScreenMain' }
          ),
        ]
      ),
    })
  );

  zip.file(
    'Controls\\5.json',
    JSON.stringify({
      TopParent: ctrl(
        '5',
        'ScreenCatalog',
        'screen',
        { Fill: 'RGBA(255, 255, 255, 1)' },
        [
          ctrl(
            '30',
            'gal_Catalog',
            'gallery',
            { Items: 'Filter(col_Catalog, IsBlank(LookUp(col_MyLinks, RefApp = AppId)))' },
            [ctrl('31', 'galleryTemplate2', 'galleryTemplate', {}, [], { parent: 'gal_Catalog' })],
            { parent: 'ScreenCatalog' }
          ),
        ]
      ),
    })
  );

  return zip.generateAsync({ type: 'uint8array' });
}

async function buildModernFormulaTemplateMsapp(): Promise<Uint8Array> {
  const zip = new JSZip();
  zip.file(
    'Properties.json',
    JSON.stringify({
      DocumentLayoutWidth: 390,
      DocumentLayoutHeight: 844,
      DocumentLayoutOrientation: 'portrait',
      DocumentLayoutScaleToFit: false,
      DocumentAppType: 'Phone',
    })
  );
  zip.file('Resources\\PublishInfo.json', JSON.stringify({ AppName: 'ModernTemplateApp', UserLocale: 'en-US' }));
  zip.file(
    'References\\DataSources.json',
    JSON.stringify({
      DataSources: [
        dsEntity('ThemeDefaults', [
          { name: 'ID', type: 'integer' },
          { name: 'SettingKey', type: 'string' },
          { name: 'SettingValue', type: 'string' },
        ]),
        dsEntity('Incidents', [
          { name: 'ID', type: 'integer' },
          { name: 'TicketNo', type: 'string' },
          { name: 'AppName', type: 'string' },
          { name: 'AppActive', type: 'boolean' },
          { name: 'Status', type: 'object' },
          { name: 'Created', type: 'string', title: 'Erstellt' },
        ]),
        dsEntity('DirectoryUsers', [
          { name: 'ID', type: 'integer' },
          { name: 'Fullname', type: 'string' },
          { name: 'Email', type: 'string' },
          { name: 'SMS', type: 'string' },
          { name: 'SequenceID', type: 'number' },
        ]),
        dsEntity('NotificationTemplates', [
          { name: 'ID', type: 'integer' },
          { name: 'TemplateName', type: 'string' },
          { name: 'MailSubject', type: 'string' },
          { name: 'MailText', type: 'string' },
          { name: 'SMSText', type: 'string' },
        ]),
      ],
    })
  );

  zip.file(
    'Controls\\1.json',
    JSON.stringify({
      TopParent: ctrl('1', 'App', 'appinfo', {
        StartScreen: 'ScreenEditor',
        Formulas: 'scaleFactor = Max(0.85, Min(App.Width / 375, App.Height / 667));',
        OnStart: `
          Set(gblNow, Now());
          ClearCollect(col_Theme, ThemeDefaults);
          ClearCollect(col_Users, DirectoryUsers);
          Set(varTotalUsers, CountRows(col_Users));
          ClearCollect(col_Incidents, Incidents);
        `,
      }),
    })
  );

  zip.file(
    'Controls\\4.json',
    JSON.stringify({
      TopParent: ctrl(
        '4',
        'ScreenEditor',
        'screen',
        { Fill: 'RGBA(242, 242, 247, 1)' },
        [
          ctrl('10', 'lbl_Title', 'label', { Height: '40 * scaleFactor', Text: '"Editor"' }, [], { parent: 'ScreenEditor' }),
          ctrl('11', 'pnl_HiddenOverlay', 'rectangle', { Visible: 'lclShowOverlay' }, [], { parent: 'ScreenEditor' }),
          ctrl('12', 'drd_Status', 'modernDropdown', { Items: '["NEW", "UPDATE", "END"]' }, [], { parent: 'ScreenEditor' }),
          ctrl('13', 'cmb_Template', 'dropdown', { Items: 'Sort(NotificationTemplates, TemplateName)' }, [], { parent: 'ScreenEditor' }),
          ctrl('14', 'txt_Ticket', 'text', { Default: '""' }, [], { parent: 'ScreenEditor' }),
          ctrl('15', 'txt_ShortSummary', 'text', { Default: '""' }, [], { parent: 'ScreenEditor' }),
          ctrl('16', 'rtxt_Body', 'richTextEditor', { Default: '""', OnChange: '' }, [], { parent: 'ScreenEditor' }),
          ctrl('17', 'txt_TimeUtc', 'text', {
            Default: 'lclTimeUtc',
            BorderThickness: 'If(!IsBlank(txt_TimeUtc.Text) && (!IsMatch(txt_TimeUtc.Text, "^\\d{4}-\\d{2}-\\d{2} \\d{2}:\\d{2}$") || IsBlank(DateTimeValue(txt_TimeUtc.Text))), 2, 1)',
          }, [], { parent: 'ScreenEditor' }),
          ctrl('18', 'ico_SetNowUtc', 'icon', {
            OnSelect: 'UpdateContext({ lclTimeUtc: Substitute(Left(Text(Now(), DateTimeFormat.UTC), 16), "T", " ") }); Reset(txt_TimeUtc)',
          }, [], { parent: 'ScreenEditor' }),
          ctrl('19', 'btn_BuildPreview', 'button', {
            OnSelect: `
              Set(varMailSubject, cmb_Template.Selected.MailSubject);
              Set(varMailSubject, Substitute(varMailSubject, "__STATUS__", drd_Status.Selected.Value));
              Set(varMailSubject, Substitute(varMailSubject, "__APPLICATION__", "Portal Alpha"));
              Set(varMailSubject, Substitute(varMailSubject, "__TICKET_NUMBER__", txt_Ticket.Text));
              Set(varMailText, cmb_Template.Selected.MailText);
              Set(varMailText, Substitute(varMailText, "__STATUS__", drd_Status.Selected.Value));
              Set(varMailText, Substitute(varMailText, "__APPLICATION__", "Portal Alpha"));
              Set(varMailText, Substitute(varMailText, "__DESCRIPTION__", rtxt_Body.HtmlText));
              Set(varMailText, Substitute(varMailText, "__TAG_COLOR__", LookUp(col_Theme, SettingKey = "clr_Badge" & drd_Status.Selected.Value, SettingValue)));
              Set(varSMSText, cmb_Template.Selected.SMSText);
              Set(varSMSText, Substitute(varSMSText, "__SMSDESCRIPTION__", txt_ShortSummary.Text));
              Navigate(ScreenPreview)
            `,
          }, [], { parent: 'ScreenEditor' }),
        ]
      ),
    })
  );

  zip.file(
    'Controls\\5.json',
    JSON.stringify({
      TopParent: ctrl(
        '5',
        'ScreenPreview',
        'screen',
        { Fill: 'RGBA(255, 255, 255, 1)' },
        [
          ctrl('40', 'html_Preview', 'htmlViewer', { HtmlText: 'varMailText' }, [], { parent: 'ScreenPreview' }),
          ctrl('41', 'lbl_LowUserWarn', 'label', {
            Visible: 'varTotalUsers < 500',
            Text: '"Warning: threshold not met"',
          }, [], { parent: 'ScreenPreview' }),
          ctrl('42', 'lbl_CutoffNotice', 'label', {
            Text: 'If(Today() >= Date(2030, 6, 1), "Legacy mode discontinued since 01.06.2030", "Legacy mode active until 01.06.2030")',
          }, [], { parent: 'ScreenPreview' }),
          ctrl(
            '43',
            'gal_ActiveIncidents',
            'gallery',
            {
              Items: `Filter(
                ForAll(GroupBy(col_Incidents, TicketNo, GroupedItems), First(SortByColumns(GroupedItems, "Created", SortOrder.Descending))) As Inc,
                Inc.AppActive = true && Inc.Status.Value in ["NEW", "UPDATE"]
              )`,
            },
            [ctrl('44', 'galleryTemplate3', 'galleryTemplate', {}, [], { parent: 'gal_ActiveIncidents' })],
            { parent: 'ScreenPreview' }
          ),
          ctrl(
            '45',
            'gal_RecentIncidents',
            'gallery',
            {
              Items: `Filter(
                ForAll(GroupBy(col_Incidents, TicketNo, GroupedItems), First(SortByColumns(GroupedItems, "Created", SortOrder.Descending))),
                AppActive = true && Status.Value = "END" && Erstellt >= DateAdd(gblNow, -24, TimeUnit.Hours)
              )`,
            },
            [ctrl('46', 'galleryTemplate4', 'galleryTemplate', {}, [], { parent: 'gal_RecentIncidents' })],
            { parent: 'ScreenPreview' }
          ),
        ]
      ),
    })
  );

  return zip.generateAsync({ type: 'uint8array' });
}

describe('Synthetic .msapp loader, mock DB, and runtime integration', () => {
  it('loads Windows-path .msapp with BOM, assets, relational mock DB, and interactive flows', async () => {
    const buf = await buildClassicRelationalMsapp();
    const app = await loadMsapp(buf, 'SampleSubscriptionApp.msapp');

    expect(app.metadata.name).toBe('SampleSubscriptionApp');
    expect(app.metadata.width).toBe(640);
    expect(app.metadata.height).toBe(1136);
    expect(app.screens.map((s) => s.name)).toEqual(['ScreenMain', 'ScreenCatalog']);
    expect(app.resources['BrandSpinner']).toBeTruthy();
    expect(app.metadata.logoUrl).toBeTruthy();

    const user = { FullName: 'Max Mustermann', Email: 'max.mustermann@example.com', Image: '' };
    const synth = synthesizeMockDatabase(app, user, { rowsPerTable: 8 });
    const mocks = synth.tables;

    expect(mocks.ThemeConfig.length).toBeGreaterThanOrEqual(2);
    expect(mocks.ItemsCatalog.length).toBe(8);
    expect(mocks.UsersDir.length).toBeGreaterThanOrEqual(12);
    expect(mocks.UserLinks.filter((r) => r.RefUser === user.Email.toLowerCase()).length).toBe(4);
    expect(synth.relations.some((r) => r.fromColumn === 'RefApp' && r.toColumn === 'AppId')).toBe(true);

    const extraRow = createMockRowForSchema(
      app.dataSources.find((d) => d.name === 'ItemsCatalog'),
      mocks.ItemsCatalog,
      user,
      'ItemsCatalog'
    );
    expect(extraRow.ID).toBe(9);
    expect(extraRow.AppName).toBeTruthy();

    const rt = new PowerAppRuntime(app, mocks, user);
    rt.start();

    expect(rt.activeScreenName).toBe('ScreenMain');
    expect(rt.globals.varUserActive).toBe(true);
    expect(rt.collections.col_MyLinks.length).toBe(4);
    expect(rt.collections.col_MyLinks.every((r) => r.Active === true)).toBe(true);

    const subItems = rt.evalControlProp(app.controlsByName['gal_MyLinks'], 'Items') as any[];
    expect(subItems.length).toBe(4);
    expect(subItems[0].AppName).toBeTruthy();

    expect(isColor(rt.evalControlProp(app.screens[0], 'Fill', { selfControl: app.screens[0] }))).toBe(true);
    expect(rt.evalControlProp(app.controlsByName['txt_UserName'], 'Text')).toBe('Max Mustermann');
    expect(Number(rt.evalControlProp(app.controlsByName['txt_UserName'], 'Height'))).toBeGreaterThan(20);

    // Modal open & close
    rt.triggerBehavior(app.controlsByName['ico_OpenModal'], 'OnSelect');
    expect(rt.getScreenContext().lclShowModal).toBe(true);
    rt.triggerBehavior(app.controlsByName['ico_CloseModal'], 'OnSelect');
    expect(rt.getScreenContext().lclShowModal).toBe(false);

    // Regex validation warning
    rt.triggerBehavior(app.controlsByName['ico_EditPhone'], 'OnSelect');
    rt.updateControlState('txt_Phone', { text: 'invalid' });
    expect(rt.evalControlProp(app.controlsByName['lbl_PhoneWarn'], 'Visible')).toBe(true);
    rt.triggerBehavior(app.controlsByName['ico_CancelPhone'], 'OnSelect');
    expect(rt.getScreenContext().lclEditPhone).toBe(false);

    // Simulated connector + Notify
    rt.triggerBehavior(app.controlsByName['ico_TestNotify'], 'OnSelect');
    expect(rt.connectorLogs.some((l) => l.action === 'SendEmailV2')).toBe(true);
    expect(rt.notifications.length).toBe(1);

    // Navigation to catalog
    rt.triggerBehavior(app.controlsByName['btn_GoCatalog'], 'OnSelect');
    expect(rt.activeScreenName).toBe('ScreenCatalog');
    const available = rt.evalControlProp(app.controlsByName['gal_Catalog'], 'Items') as any[];
    expect(available.length).toBeGreaterThan(0);

    app.dispose();
  });

  it('supports App.Formulas, GroupBy, Templates/Substitute, Threshold overrides, and Simulated Clock', async () => {
    const buf = await buildModernFormulaTemplateMsapp();
    const app = await loadMsapp(buf, 'ModernTemplateApp.msapp');
    const user = { FullName: 'Max Mustermann', Email: 'max.mustermann@example.com', Image: '' };
    const synth = synthesizeMockDatabase(app, user, { rowsPerTable: 10 });
    const rt = new PowerAppRuntime(app, synth.tables, user);
    rt.start();

    expect(rt.activeScreenName).toBe('ScreenEditor');
    expect(Number(rt.evalScript('scaleFactor'))).toBeGreaterThan(0.85);
    expect(Number(rt.evalControlProp(app.controlsByName['lbl_Title'], 'Height'))).toBeGreaterThan(30);
    expect(rt.evalControlProp(app.controlsByName['pnl_HiddenOverlay'], 'Visible')).toBe(false);

    // UTC clock button & timestamp validation
    rt.triggerBehavior(app.controlsByName['ico_SetNowUtc'], 'OnSelect');
    const utcStr = String(rt.evalControlProp(app.controlsByName['txt_TimeUtc'], 'Text'));
    expect(utcStr).toMatch(/^\d{4}-\d{2}-\d{2} \d{2}:\d{2}$/);
    expect(rt.evalControlProp(app.controlsByName['txt_TimeUtc'], 'BorderThickness')).toBe(1);

    // RichTextEditor with empty OnChange notifies listeners
    let notified = 0;
    const unsub = rt.subscribe(() => notified++);
    rt.updateControlState('rtxt_Body', { text: '<b>Root cause:</b> Timeout.' }, { prop: 'OnChange' });
    unsub();
    expect(notified).toBeGreaterThan(0);
    expect(rt.evalControlProp(app.controlsByName['rtxt_Body'], 'HtmlText')).toBe('<b>Root cause:</b> Timeout.');

    // Auto-synthesized templates & Substitute execution -> ScreenPreview
    const firstTpl = synth.tables.NotificationTemplates[0];
    expect(String(firstTpl.MailSubject)).toContain('__APPLICATION__');
    expect(String(firstTpl.MailText)).toContain('__DESCRIPTION__');
    expect(String(firstTpl.MailText)).toContain('__TAG_COLOR__');
    expect(String(firstTpl.SMSText)).toContain('__SMSDESCRIPTION__');

    rt.updateControlState('txt_Ticket', { text: 'TKT-9988' });
    rt.updateControlState('txt_ShortSummary', { text: 'Short summary notice.' });
    rt.triggerBehavior(app.controlsByName['btn_BuildPreview'], 'OnSelect');

    expect(rt.activeScreenName).toBe('ScreenPreview');
    expect(String(rt.globals.varMailSubject)).toContain('Portal Alpha');
    expect(String(rt.globals.varMailSubject)).toContain('TKT-9988');
    expect(String(rt.globals.varMailText)).toContain('Timeout.');
    expect(String(rt.globals.varMailText)).toContain('#dc2626');
    expect(String(rt.globals.varSMSText)).toContain('Short summary notice.');

    // GroupBy + Filter As + DisplayName alias ('Erstellt')
    const activeItems = rt.evalControlProp(app.controlsByName['gal_ActiveIncidents'], 'Items') as any[];
    const recentItems = rt.evalControlProp(app.controlsByName['gal_RecentIncidents'], 'Items') as any[];
    expect(activeItems.length).toBeGreaterThan(0);
    expect(recentItems.length).toBeGreaterThan(0);

    // Threshold auto-satisfaction & manual override
    expect(rt.detectedThresholds.some((t) => t.variable === 'varTotalUsers' && t.threshold === 500)).toBe(true);
    expect(rt.globals.varTotalUsers).toBe(500);
    expect(rt.evalControlProp(app.controlsByName['lbl_LowUserWarn'], 'Visible')).toBe(false);

    rt.setVariableOverride('varTotalUsers', 12);
    expect(rt.evalControlProp(app.controlsByName['lbl_LowUserWarn'], 'Visible')).toBe(true);
    rt.setVariableOverride('varTotalUsers', 500);
    expect(rt.evalControlProp(app.controlsByName['lbl_LowUserWarn'], 'Visible')).toBe(false);

    // Date trigger & simulated app clock
    expect(rt.detectedDateTriggers.some((d) => d.isoDate === '2030-06-01')).toBe(true);
    rt.setSimulatedNow(new Date(2030, 5, 2, 12, 0));
    expect(String(rt.evalControlProp(app.controlsByName['lbl_CutoffNotice'], 'Text'))).toContain('discontinued since 01.06.2030');

    app.dispose();
  });

  it('extracts and loads PowerApps Export .zip packages and multi-app Solution .zip archives', async () => {
    const msappA = await buildClassicRelationalMsapp();
    const msappB = await buildModernFormulaTemplateMsapp();

    // 1. Single-app PowerApps Export Package (.zip with manifest.json)
    const exportPkg = new JSZip();
    exportPkg.file(
      'manifest.json',
      JSON.stringify({
        resources: {
          'guid-111': { details: { displayName: 'ExportedPortalApp' } },
        },
      })
    );
    exportPkg.file('Microsoft.PowerApps/apps/guid-111/app.msapp', msappA);
    const pkgBytes = await exportPkg.generateAsync({ type: 'uint8array' });

    const loadedFromPkg = await loadMsapp(pkgBytes, 'ExportPackage.zip');
    expect(loadedFromPkg.screens.map((s) => s.name)).toEqual(['ScreenMain', 'ScreenCatalog']);
    loadedFromPkg.dispose();

    const extractedPkg = await extractMsappsFromArchive(pkgBytes, 'ExportPackage.zip');
    expect(extractedPkg.entries.length).toBe(1);
    expect(extractedPkg.entries[0].name).toBe('ExportedPortalApp.msapp');

    // 2. Multi-app Power Platform Solution (.zip with CanvasApps/*.msapp)
    const solutionZip = new JSZip();
    solutionZip.file('CanvasApps/portal_app.msapp', msappA);
    solutionZip.file('CanvasApps/editor_app.msapp', msappB);
    const solBytes = await solutionZip.generateAsync({ type: 'uint8array' });

    const extractedSol = await extractMsappsFromArchive(solBytes, 'MySolution.zip');
    expect(extractedSol.entries.length).toBe(2);
    const app1 = await loadMsapp(extractedSol.entries[0].bytes, extractedSol.entries[0].name);
    const app2 = await loadMsapp(extractedSol.entries[1].bytes, extractedSol.entries[1].name);
    expect(app1.screens.length).toBe(2);
    expect(app2.screens.length).toBe(2);
    app1.dispose();
    app2.dispose();
  });

  it('loads legacy Entities.json .msapp, nested wrapper .zip, and .pa.yaml .msapp', async () => {
    // 1. Legacy pre-2019 Entities.json format
    const legacyZip = new JSZip();
    legacyZip.file('PublishInfo.json', JSON.stringify({ AppName: 'LegacyApp', LogoFileName: 'logo.svg' }));
    legacyZip.file('logo.svg', '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 10 10"/>');
    legacyZip.file(
      'Themes.json',
      JSON.stringify({ CurrentTheme: 'defaultTheme', CustomThemes: [{ name: 'defaultTheme', palette: [], styles: [] }] })
    );
    legacyZip.file(
      'Entities.json',
      JSON.stringify({
        Entities: [
          { Type: 'ResourceInfo', Name: 'HeroImg', FileName: 'hero.svg', Path: 'Assets\\Images\\hero.svg' },
          ctrl('1', 'App', 'appinfo', {}),
          ctrl('2', 'Screen1', 'screen', {}, [ctrl('3', 'lbl_Hi', 'label', { Text: '"Legacy Hello"' })]),
        ],
        Components: [],
      })
    );
    legacyZip.file('Assets\\Images\\hero.svg', '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 10 10"/>');
    const legacyBytes = await legacyZip.generateAsync({ type: 'uint8array' });
    const legacyApp = await loadMsapp(legacyBytes, 'LegacyApp.msapp');
    expect(legacyApp.metadata.name).toBe('LegacyApp');
    expect(legacyApp.metadata.logoUrl).toBeTruthy();
    expect(legacyApp.resources['HeroImg']).toBeTruthy();
    expect(legacyApp.screens.map((s) => s.name)).toEqual(['Screen1']);
    expect(legacyApp.controlsByName['lbl_Hi'].rules['Text']).toBe('"Legacy Hello"');
    legacyApp.dispose();

    // 2. Nested wrapper .zip containing an app export zip + an unrelated Flow zip
    const innerAppZip = new JSZip();
    innerAppZip.file('Microsoft.PowerApps/apps/123/app.msapp', legacyBytes);
    const innerFlowZip = new JSZip();
    innerFlowZip.file('Microsoft.Flow/flows/manifest.json', '{}');
    const bundleZip = new JSZip();
    bundleZip.file('AppExport.zip', await innerAppZip.generateAsync({ type: 'uint8array' }));
    bundleZip.file('FlowExport.zip', await innerFlowZip.generateAsync({ type: 'uint8array' }));
    const bundleBytes = await bundleZip.generateAsync({ type: 'uint8array' });
    const extractedBundle = await extractMsappsFromArchive(bundleBytes, 'Bundle.zip');
    expect(extractedBundle.entries.length).toBe(1);
    const bundledApp = await loadMsapp(extractedBundle.entries[0].bytes, extractedBundle.entries[0].name);
    expect(bundledApp.screens.map((s) => s.name)).toEqual(['Screen1']);
    bundledApp.dispose();

    // 3. Modern .pa.yaml-only .msapp
    const yamlZip = new JSZip();
    yamlZip.file('Properties.json', JSON.stringify({ DocumentLayoutWidth: 1366, DocumentLayoutHeight: 768 }));
    yamlZip.file('Src\\App.pa.yaml', 'App:\n  Control: App\n  Children:\n  - Host:\n      Control: Host\n');
    yamlZip.file(
      'Src\\Screen1.pa.yaml',
      [
        'Screen1:',
        '  Control: Screen',
        '  Children:',
        '  - Container1:',
        '      Control: GroupContainer',
        '      Variant: horizontalAutoLayoutContainer',
        '      Properties:',
        '        Width: =Parent.Width * 0.5',
        '      Children:',
        '      - lbl_Yaml:',
        '          Control: Label',
        '          Properties:',
        '            Text: ="YAML Works"',
      ].join('\n')
    );
    const yamlBytes = await yamlZip.generateAsync({ type: 'uint8array' });
    const yamlApp = await loadMsapp(yamlBytes, 'YamlApp.msapp');
    expect(yamlApp.screens.map((s) => s.name)).toEqual(['Screen1']);
    expect(yamlApp.controlsByName['Container1'].templateName).toBe('groupcontainer');
    expect(yamlApp.controlsByName['lbl_Yaml'].rules['Text']).toBe('"YAML Works"');
    yamlApp.dispose();
  });

  it('loads ModernThemes, component CustomProperties defaults, unpacked source ZIPs, and identifies flow-only ZIPs', async () => {
    // 1. ModernThemes.json + Component CustomProperties defaults
    const mtZip = new JSZip();
    mtZip.file('Properties.json', JSON.stringify({ DocumentLayoutWidth: 1366, DocumentLayoutHeight: 768 }));
    mtZip.file('References/ModernThemes.json', JSON.stringify({ Themes: [{ ThemeName: 'SteelTheme' }] }));
    mtZip.file(
      'Components/4.json',
      JSON.stringify({
        TopParent: {
          Type: 'ControlInfo',
          ControlUniqueId: '4',
          Name: 'cmpHeader',
          Template: {
            Name: 'cmpHeader',
            IsComponentDefinition: true,
            CustomProperties: [{ Name: 'HeaderTitle', Default: '"Default Title"' }],
          },
          Rules: [],
          Children: [],
        },
      })
    );
    mtZip.file('Controls/5.json', JSON.stringify({ TopParent: ctrl('5', 'Screen1', 'screen', {}) }));
    const mtApp = await loadMsapp(await mtZip.generateAsync({ type: 'uint8array' }), 'ModernTheme.msapp');
    expect(mtApp.theme.modernThemeName).toBe('SteelTheme');
    expect(mtApp.components['cmpHeader'].rules['HeaderTitle']).toBe('"Default Title"');
    mtApp.dispose();

    // 2. Unpacked source subfolder ZIP (e.g. GitHub repo zip with `<repo>/Src/*.pa.yaml`)
    const repoZip = new JSZip();
    repoZip.file('my-repo-main/README.md', '# App');
    repoZip.file('my-repo-main/Src/App.pa.yaml', 'App:\n  Control: App\n');
    repoZip.file('my-repo-main/Src/Home.pa.yaml', 'Home:\n  Control: Screen\n  Children:\n  - lbl_1:\n      Control: Label\n      Properties:\n        Text: ="Hi"\n');
    const repoBytes = await repoZip.generateAsync({ type: 'uint8array' });
    const extractedRepo = await extractMsappsFromArchive(repoBytes, 'my-repo-main.zip');
    expect(extractedRepo.entries.length).toBe(1);
    const repoApp = await loadMsapp(extractedRepo.entries[0].bytes, extractedRepo.entries[0].name);
    expect(repoApp.screens.map((s) => s.name)).toEqual(['Home']);
    repoApp.dispose();

    // 3. Flow-only ZIP throws specific FLOW_ONLY_ARCHIVE error
    const flowZip = new JSZip();
    flowZip.file('Microsoft.Flow/flows/abc/definition.json', '{}');
    flowZip.file('manifest.json', '{}');
    const flowBytes = await flowZip.generateAsync({ type: 'uint8array' });
    await expect(extractMsappsFromArchive(flowBytes, 'FlowOnly.zip')).rejects.toThrow('FLOW_ONLY_ARCHIVE');
  });
});
