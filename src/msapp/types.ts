export interface ControlRule {
  property: string;
  script: string;
  category?: string;
}

export interface ControlNode {
  id: string;
  name: string;
  templateName: string;
  templateId: string;
  variantName: string;
  styleName: string;
  parentName: string;
  publishOrderIndex: number;
  isGroupControl: boolean;
  groupedControls: string[];
  isComponentDefinition?: boolean;
  componentName?: string;
  customProperties?: string[];
  rules: Record<string, string>;
  children: ControlNode[];
}

export interface DataColumnSchema {
  name: string;
  displayName: string;
  type: 'string' | 'number' | 'integer' | 'boolean' | 'date' | 'object' | 'unknown';
}

export interface DataSourceSchema {
  name: string;
  type: 'ConnectedDataSourceInfo' | 'ServiceInfo' | 'StaticDataSourceInfo' | 'CollectionDataSourceInfo' | 'Unknown';
  datasetName?: string;
  columns: DataColumnSchema[];
  staticRows?: Record<string, unknown>[];
  actions?: string[];
}

export interface ThemeData {
  name: string;
  palette: Record<string, string>;
  styles: Record<string, Record<string, string>>;
  modernThemeName?: string;
  modernPrimaryColor?: string;
}

export interface AppMetadata {
  name: string;
  fileName: string;
  width: number;
  height: number;
  orientation: 'portrait' | 'landscape';
  appType: 'Phone' | 'Tablet' | 'Custom' | string;
  scaleToFit: boolean;
  maintainAspectRatio: boolean;
  backgroundColor: string;
  logoUrl?: string;
  userLocale: string;
}

export interface ParsedApp {
  metadata: AppMetadata;
  appControl: ControlNode | null;
  screens: ControlNode[];
  components: Record<string, ControlNode>;
  controlsByName: Record<string, ControlNode>;
  theme: ThemeData;
  resources: Record<string, string>;
  dataSources: DataSourceSchema[];
  dispose: () => void;
}
