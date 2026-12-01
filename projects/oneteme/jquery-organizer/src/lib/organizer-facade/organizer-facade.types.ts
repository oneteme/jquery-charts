import { SliceConfig } from '../slice-panel/slice-panel.model';
import { ChartOrganizerConfig } from '@oneteme/jquery-core';
import { OrganizerIconFontSet } from '../models/organizer-config.interface';

export interface OrganizerFieldDef {
  key: string;
  header?: string;
  icon?: string;
  iconFontSet?: OrganizerIconFontSet;
  /** Icône SVG (markup brut), prioritaire sur `icon`. */
  iconSvg?: string;
  optional?: boolean;
  groupable?: boolean;
  sliceable?: boolean;
  /** Présence dans le menu Champs ; `true` par défaut. `false` retire le champ de ce menu sans affecter Group by / Slice by. */
  inFieldsMenu?: boolean;
}
export interface OrganizerPanelConfig<TField extends OrganizerFieldDef = OrganizerFieldDef> {
  config?: ChartOrganizerConfig;
  fields: TField[];
  sliceConfigs: SliceConfig<any>[];
  noneLabel?: string;
  /** Libellé de « Filtrer par » quand plusieurs filtres sont actifs ; « N actifs » par défaut. */
  activeCountLabel?: (count: number) => string;
  defaultGroupBy?: string | null;
}

export interface OrganizerFieldsState<TField extends OrganizerFieldDef = OrganizerFieldDef> {
  activeFields: TField[];
  userCustomized: boolean;
}

export interface OrganizerGroupByState {
  activeKey: string | null;
  userCustomized: boolean;
}

export interface OrganizerSliceByState<TField extends OrganizerFieldDef = OrganizerFieldDef> {
  activeDynamicFields: TField[];
  availableForDynamic: TField[];
  allDynamicFields: TField[];
  activeLabel: string;
}
