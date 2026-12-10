import { Component, Input, Output, EventEmitter, ChangeDetectionStrategy, OnDestroy, ViewChild, ViewEncapsulation, inject } from '@angular/core';
import { DomSanitizer, SafeHtml } from '@angular/platform-browser';
import { sanitizeSvgMarkup } from '@oneteme/jquery-core';
import { CommonModule } from '@angular/common';
import { MatButtonModule } from '@angular/material/button';
import { MatIconModule } from '@angular/material/icon';
import { MatMenuModule, MatMenuTrigger } from '@angular/material/menu';
import { MatDividerModule } from '@angular/material/divider';
import { Subject, Subscription, forkJoin, from, isObservable } from 'rxjs';
import { defaultIfEmpty, take, takeUntil } from 'rxjs/operators';

import { OrganizerChartType, OrganizerConfig, OrganizerButtonEvent, OrganizerSeriesField, OrganizerSliceState, OrganizerState, OrganizerViewGroup, OrganizerViewSlice, OrganizerXField, OrganizerYField } from '../models';
import { createMenuEntriesMemo, multiYValues, normalizeOrganizerState, OrganizerMenuEntry, resolveMatchingTemplateId } from '../models/organizer-utils';
import { buildCategoriesFromRows } from '../slice-panel/slice-categories';
import { TemplateManager } from './template-manager.utility';
import { ORGANIZER_I18N, OrganizerI18n, resolveOrganizerI18n } from '../organizer-i18n.token';
import { OrganizerMenuNavDirective } from './organizer-menu-nav.directive';

/** Demande de remappage des sélections de slices lors d'un changement de variante de l'axe X. */
interface SliceRemapRequest {
  /** Sélection actuelle, alignée sur les slices sélectionnés. */
  selectedKeys: string[][];
  onRemapFailed: () => void;
}

@Component({
  standalone: true,
  imports: [ CommonModule, MatButtonModule, MatIconModule, MatMenuModule, MatDividerModule, OrganizerMenuNavDirective ],
  selector: 'organizer-button',
  templateUrl: './organizer-button.component.html',
  styleUrls: ['./organizer-button.component.scss'],
  encapsulation: ViewEncapsulation.None,
  changeDetection: ChangeDetectionStrategy.OnPush
})
export class OrganizerButtonComponent implements OnDestroy {
  @Input() config!: OrganizerConfig;
  @Input() state?: OrganizerState;
  @Input() hideMenuValues = false;
  /** Sélection courante des tranches de l'axe X, par identifiant de slice (clés brutes du filtre). */
  @Input() sliceFilterValues: Record<string, string[]> = {};
  @Output() viewChange = new EventEmitter<OrganizerButtonEvent>();
  @Output() sliceStateChange = new EventEmitter<OrganizerSliceState | null>();

  private destroy$ = new Subject<void>();
  private destroyed = false;
  private sliceRequestId = 0;
  private sliceSubscription?: Subscription;
  /** Clés distinctes de la dernière liste chargée par slice : elles servent de source au remappage. */
  private sliceSourceKeys = new Map<string, string[]>();

  @ViewChild('mainMenuTrigger') mainMenuTrigger?: MatMenuTrigger;

  readonly i18n: OrganizerI18n = resolveOrganizerI18n(inject(ORGANIZER_I18N, { optional: true }));

  private readonly groupMenu = createMenuEntriesMemo<OrganizerViewGroup>();
  private readonly sliceMenu = createMenuEntriesMemo<OrganizerViewSlice>();
  private readonly xMenu = createMenuEntriesMemo<OrganizerXField>();
  private readonly chartTypeMenu = createMenuEntriesMemo<OrganizerChartType>();

  /** Entrées de l'axe X : les champs d'un même sous-menu (ex. « Statut ») sont regroupés. */
  xMenuEntries(): OrganizerMenuEntry<OrganizerXField>[] {
    return this.xMenu(this.config?.xFields);
  }

  /** Entrées du menu Type : les types d'un même sous-menu (ex. « Barres ») sont regroupés. */
  chartTypeMenuEntries(): OrganizerMenuEntry<OrganizerChartType>[] {
    return this.chartTypeMenu(this.config?.chartTypes);
  }

  isChartTypeEntryActive(entry: OrganizerMenuEntry<OrganizerChartType>): boolean {
    return !!entry.items?.some(type => type.id === this.state?.selectedChartType);
  }

  /** Entrées de « Grouper par » : les groupes d'un même sous-menu sont regroupés. */
  groupMenuEntries(): OrganizerMenuEntry<OrganizerViewGroup>[] {
    return this.groupMenu(this.config?.groups);
  }

  /** Entrées de « Filtrer par » : les tranches d'un même sous-menu sont regroupées. */
  slicesMenuEntries(): OrganizerMenuEntry<OrganizerViewSlice>[] {
    return this.sliceMenu(this.config?.slices);
  }

  isXEntryActive(entry: OrganizerMenuEntry<OrganizerXField>): boolean {
    return !!entry.items?.some(field => field.id === this.state?.selectedX);
  }

  isGroupEntryActive(entry: OrganizerMenuEntry<OrganizerViewGroup>): boolean {
    return !!entry.items?.some(group => group.id === this.state?.selectedGroupBy);
  }

  isSliceEntryActive(entry: OrganizerMenuEntry<OrganizerViewSlice>): boolean {
    return !!entry.items?.some(slice => this.state?.selectedSlices?.includes(slice.id));
  }

  private _sanitizer = inject(DomSanitizer);
  private readonly _svgHtmlCache = new Map<string, SafeHtml>();

  /** Nettoyé par liste blanche avant rendu : le sanitizer Angular retirerait <svg>/<path>. */
  svgHtml(svg: string | undefined): SafeHtml | null {
    if (!svg) return null;
    let safe = this._svgHtmlCache.get(svg);
    if (!safe) {
      safe = this._sanitizer.bypassSecurityTrustHtml(sanitizeSvgMarkup(svg));
      this._svgHtmlCache.set(svg, safe);
    }
    return safe;
  }

  ngOnDestroy(): void {
    this.destroyed = true;
    this.destroy$.next();
    this.destroy$.complete();
  }

  isFieldVisible(fieldId: string): boolean {
    const visible = this.state?.visibleFields;
    if (!visible) {
      return this.config.fields?.find(f => f.id === fieldId)?.visible !== false;
    }
    return visible.includes(fieldId);
  }

  fieldsSummary(): string {
    const total = this.config.fields?.length ?? 0;
    const visible = this.state?.visibleFields?.length ?? total;
    return `${visible}/${total}`;
  }

  onFieldToggle(fieldId: string, visible: boolean): void {
    const current = this.state?.visibleFields
      ?? (this.config.fields ?? []).filter(f => f.visible !== false).map(f => f.id);
    let updated: string[];
    if (visible) {
      updated = current.includes(fieldId) ? current : [...current, fieldId];
    } else {
      updated = current.filter(f => f !== fieldId);
    }
    this.emitChange('fieldToggled', { visibleFields: updated });
  }

  onXFieldSelect(fieldId: string): void {
    // Évite une requête inutile si le X est déjà sélectionné
    if (this.state?.selectedX === fieldId) {
      return;
    }
    this.changeX({ selectedX: fieldId, selectedXOption: undefined });
  }

  onXOptionSelect(fieldId: string, optionId: string): void {
    const option = this.config.xFields?.find(f => f.id === fieldId)?.options?.find(o => o.id === optionId);
    if (!option || option.disabled || this.isXOptionActive(fieldId, optionId)) {
      return;
    }
    this.changeX({ selectedX: fieldId, selectedXOption: optionId });
  }

  // Un changement d'axe X invalide les tranches sélectionnées : elles sont vidées ici et le parent est notifié,
  // pour que le filtre et le panneau restent cohérents avec le graphique.
  // Exception : une variante du même axe (ex. jour → heure) conserve les tranches si la config sait les convertir.
  private changeX(update: Pick<OrganizerState, 'selectedX' | 'selectedXOption'>): void {
    const selectedSlices = this.state?.selectedSlices ?? [];
    const sameField = this.state?.selectedX === update.selectedX;
    if (selectedSlices.length && sameField && this.config.remapSliceSelection) {
      this.emitChange('xSelected', { ...update, selectedSlices });
      this.syncSliceState(selectedSlices, undefined, {
        selectedKeys: selectedSlices.map(id => this.sliceFilterValues[id] ?? []),
        onRemapFailed: () => this.emitChange('xSelected', { ...update, selectedSlices: [] }),
      });
      return;
    }
    this.cancelSliceRequest();
    this.emitChange('xSelected', { ...update, selectedSlices: [] });
    if (selectedSlices.length) {
      this.sliceStateChange.emit(null);
    }
  }

  onYFieldSelect(fieldId: string): void {
    const field = this.config.yFields?.find(f => f.id === fieldId);
    if (field?.multi) {
      this.toggleMultiYField(field);
      return;
    }
    // Évite une requête inutile si le Y est déjà sélectionné
    if (this.state?.selectedY === fieldId) {
      return;
    }
    this.emitChange('ySelected', {
      selectedY: fieldId,
      selectedYAggregate: undefined
    });
  }

  onYAggregateSelect(yFieldId: string, aggregateId: string): void {
    const field = this.config.yFields?.find(f => f.id === yFieldId);
    if (field?.multi) {
      this.emitMultiYSelections({ ...this.state?.selectedYAggregates, [yFieldId]: aggregateId });
      return;
    }
    // Évite une requête inutile si l'aggregate est déjà sélectionné
    if (this.state?.selectedYAggregate === aggregateId && this.state?.selectedY === yFieldId) {
      return;
    }
    this.emitChange('ySelected', {
      selectedY: yFieldId,
      selectedYAggregate: aggregateId
    });
  }

  /** Active ou désactive un champ `multi` (sa première valeur à l'activation). Au moins un champ reste actif. */
  private toggleMultiYField(field: OrganizerYField): void {
    const current = { ...this.state?.selectedYAggregates };
    if (current[field.id] !== undefined) {
      if (Object.keys(current).length <= 1) return;
      delete current[field.id];
    } else {
      const first = multiYValues(field)[0];
      if (!first) return;
      current[field.id] = first;
    }
    this.emitMultiYSelections(current);
  }

  /** Émet la sélection multi ; le premier champ actif sert de sélection principale (`selectedY`). */
  private emitMultiYSelections(selectedYAggregates: Record<string, string>): void {
    const primary = this.config.yFields?.find(f => selectedYAggregates[f.id] !== undefined);
    this.emitChange('ySelected', {
      selectedY: primary?.id,
      selectedYAggregate: primary?.aggregates ? selectedYAggregates[primary.id] : undefined,
      selectedYAggregates,
    });
  }

  onGroupBySelect(groupId: string): void {
    const current = this.state?.selectedGroupBy;
    this.emitChange('groupBySelected', { selectedGroupBy: current === groupId ? undefined : groupId });
  }

  /** Empiler n'a d'effet qu'avec un groupement actif et un type de graphique empilable. */
  showStackToggle(): boolean {
    const stackable = !this.config.stackChartTypes || (!!this.state?.selectedChartType && this.config.stackChartTypes.includes(this.state.selectedChartType));
    return !!this.config.showStack && !!this.state?.selectedGroupBy && stackable;
  }

  /** Empile les séries (sélectionné par défaut, absent de l'état = empilé). */
  isStacked(): boolean {
    return this.state?.stacked !== false;
  }

  onStackToggle(): void {
    this.emitChange('stackToggled', { stacked: !this.isStacked() });
  }

  /** Variante de « Grouper par » : n'affecte ni l'axe X ni les filtres. Sélectionne le groupe si besoin ; sur l'option active, retire le groupe. */
  onGroupOptionSelect(groupId: string, optionId: string): void {
    const option = this.config.groups?.find(g => g.id === groupId)?.options?.find(o => o.id === optionId);
    if (!option || option.disabled) return;
    if (this.isGroupOptionActive(groupId, optionId)) {
      this.emitChange('groupBySelected', { selectedGroupBy: undefined });
      return;
    }
    this.emitChange('groupByOptionSelected', { selectedGroupBy: groupId, selectedGroupByOption: optionId });
  }

  /**
   * Variante d'un filtre : n'affecte ni l'axe X ni les autres menus. Si le filtre est sélectionné, ses tranches
   * sont rechargées avec la nouvelle variante puis remappées ; sinon il est simplement sélectionné.
   * Sur l'option active d'un filtre sélectionné, le filtre est retiré.
   */
  onSliceOptionSelect(sliceId: string, optionId: string): void {
    const option = this.config.slices?.find(s => s.id === sliceId)?.options?.find(o => o.id === optionId);
    if (!option || option.disabled) return;
    if (this.isSliceOptionActive(sliceId, optionId)) {
      this.onSliceClick(sliceId);
      return;
    }

    const selectedSliceOptions = { ...(this.state?.selectedSliceOptions ?? {}), [sliceId]: optionId };
    const selectedSlices = this.state?.selectedSlices ?? [];
    if (!selectedSlices.includes(sliceId)) {
      this.emitChange('sliceOptionSelected', { selectedSliceOptions });
      this.onSliceClick(sliceId);
      return;
    }

    this.emitChange('sliceOptionSelected', { selectedSliceOptions, selectedSlices });
    this.syncSliceState(selectedSlices, undefined, {
      selectedKeys: selectedSlices.map(id => this.sliceFilterValues[id] ?? []),
      onRemapFailed: () => this.emitChange('sliceOptionSelected', { selectedSliceOptions, selectedSlices: [] }),
    });
  }

  onChartTypeSelect(chartType: string): void {
    const option = this.config.chartTypes?.find(type => type.id === chartType);
    if (!option || option.disabled || this.state?.selectedChartType === chartType) return;
    this.emitChange('chartTypeSelected', { selectedChartType: chartType });
  }

  onTemplateSelect(templateId: string): void {
    if (!this.config.templates?.length) return;

    const template = this.config.templates?.find(t => t.id === templateId);
    if (!template) return;

    const newState = TemplateManager.applyTemplate(template, this.state, this.config);
    this.emitChange('templateSelected', newState, true);
    this.syncSliceState(newState.selectedSlices);
  }

  onSliceClick(sliceId?: string): void {
    if (this.config.onSliceClick) {
      this.config.onSliceClick();
    }

    const selectedSlices = this.state?.selectedSlices || [];
    let updated: string[];
    if (sliceId) {
      const submenuId = this.config.slices?.find(s => s.id === sliceId)?.submenu?.id;
      const siblingIds = submenuId
        ? (this.config.slices ?? []).filter(s => s.submenu?.id === submenuId && s.id !== sliceId).map(s => s.id)
        : [];
      updated = selectedSlices.includes(sliceId)
        ? selectedSlices.filter(id => id !== sliceId)
        : [...selectedSlices.filter(id => !siblingIds.includes(id)), sliceId];
    } else {
      updated = selectedSlices;
    }

    if (updated.length === 0 || !sliceId || !this.config.onFetchSliceData) {
      this.cancelSliceRequest();
      this.sliceStateChange.emit(null);
      this.emitChange('sliceSelected', { selectedSlices: updated });
      return;
    }

    this.syncSliceState(updated, () => {
      this.emitChange('sliceSelected', { selectedSlices: updated });
    });
  }

  /** Invalide la requête de slices en cours : sa réponse tardive ne doit ni rouvrir le panneau ni ré-émettre l'ancienne sélection. */
  private cancelSliceRequest(): number {
    this.sliceSubscription?.unsubscribe();
    this.sliceSubscription = undefined;
    return ++this.sliceRequestId;
  }

  private syncSliceState(selectedSlices: string[] | undefined, onLoaded?: () => void, remap?: SliceRemapRequest): void {
    // Une nouvelle demande annule la précédente : seule la réponse la plus récente est prise en compte.
    const requestId = this.cancelSliceRequest();

    const onFetchSliceData = this.config.onFetchSliceData;
    const slices = (selectedSlices ?? [])
      .map(id => this.config.slices?.find(s => s.id === id))
      .filter((s): s is OrganizerViewSlice => !!s);
    if (!slices.length || !onFetchSliceData) {
      this.sliceStateChange.emit(null);
      onLoaded?.();
      remap?.onRemapFailed();
      return;
    }

    // Première valeur de chaque requête : un flux qui se complète sans valeur donne une liste vide
    // et un flux qui émet plusieurs fois ne déclenche pas plusieurs rechargements.
    const requests = slices.map(s => {
      const response = onFetchSliceData(s.id);
      return (isObservable(response) ? response : from(response)).pipe(take(1), defaultIfEmpty([] as any[]));
    });
    const result = forkJoin(requests);
    const handleData = (results: any[][]) => {
      if (this.destroyed || requestId !== this.sliceRequestId) return;
      const nextKeys = results.map((rows, i) => buildCategoriesFromRows(rows, row => row?.[slices[i].id]).map(c => c.key));
      const selectedKeys = remap ? this.remapSlices(slices, remap.selectedKeys, nextKeys) : undefined;
      slices.forEach((s, i) => this.sliceSourceKeys.set(s.id, nextKeys[i]));
      if (remap && !selectedKeys) {
        this.sliceStateChange.emit(null);
        remap.onRemapFailed();
        return;
      }
      // La config peut avoir été mise à jour pendant la requête (ex. nouvelle granularité) : libellés relus ici.
      const current = slices.map(s => this.config.slices?.find(c => c.id === s.id) ?? s);
      // Un slice : le panneau déduit les catégories des lignes. Plusieurs slices : chaque requête ne renvoie que sa colonne,
      // les catégories sont donc construites ici et les lignes simplement concaténées.
      const single = slices.length === 1;
      this.sliceStateChange.emit({
        sliceConfigs: current.map((s, i) => ({
          title: s.label ?? s.id,
          columnKey: s.id,
          ...(s.formatLabel ? { formatLabel: s.formatLabel } : {}),
          ...(s.compareKeys ? { compareKeys: s.compareKeys } : {}),
          ...(single ? {} : { categories: buildCategoriesFromRows(results[i], row => row?.[s.id], { ...s, emptyLabel: this.i18n.emptyCategory }) })
        })),
        tasks: results.flat(),
        filterApplied: false,  // Panel vient d'être ouvert, pas de filtre sélectionné encore
        ...(selectedKeys ? { selectedKeys } : {})
      });
      onLoaded?.();
    };
    const handleError = (error: unknown) => {
      if (this.destroyed || requestId !== this.sliceRequestId) return;
      console.error('[OrganizerButton] Slice data loading failed', error);
      this.sliceStateChange.emit(null);
      onLoaded?.();
      remap?.onRemapFailed();
    };

    this.sliceSubscription = result.pipe(takeUntil(this.destroy$)).subscribe({ next: handleData, error: handleError });
  }

  /** Convertit la sélection de chaque slice ; renvoie `undefined` si l'une d'elles ne peut pas être conservée. */
  private remapSlices(slices: OrganizerViewSlice[], selectedKeys: string[][], nextKeys: string[][]): string[][] | undefined {
    const remapSelection = this.config.remapSliceSelection;
    if (!remapSelection) return undefined;
    const remapped = slices.map((s, i) => remapSelection(selectedKeys[i] ?? [], this.sliceSourceKeys.get(s.id) ?? [], nextKeys[i]));
    return remapped.every((keys): keys is string[] => keys !== null) ? remapped : undefined;
  }

  onExport(): void {
    if (this.config.onExport) this.config.onExport();
    this.mainMenuTrigger?.closeMenu();
  }

  onExportVisual(): void {
    if (this.config.onExportVisual) this.config.onExportVisual();
    this.mainMenuTrigger?.closeMenu();
  }

  onExportData(): void {
    if (this.config.onExportData) this.config.onExportData();
    this.mainMenuTrigger?.closeMenu();
  }

  hasExportSubMenu(): boolean {
    return !!(this.config.onExportVisual || this.config.onExportData);
  }

  isCopyActionVisible(): boolean {
    return !!this.config.onCopyVisual && this.config.actions?.showCopy !== false;
  }

  isFullscreenActionVisible(): boolean {
    return !!this.config.onToggleFullscreen && this.config.actions?.showFullscreen !== false;
  }

  hasActions(): boolean {
    return this.config.showActions === true && (this.isCopyActionVisible() || this.isFullscreenActionVisible());
  }

  hasMenuItemsBeforeActions(): boolean {
    return this.hasChartFields()
      || this.hasTableFields()
      || (this.config.chartTypes?.length ?? 0) > 0
      || (this.config.groups?.length ?? 0) > 0
      || (this.config.slices?.length ?? 0) > 0
      || (this.config.templates?.length ?? 0) > 0;
  }

  hasOtherMenuItems(): boolean {
    return this.hasMenuItemsBeforeActions()
      || !!this.config.showExport
      || !!this.config.showPreferences
      || this.hasSwitchView();
  }

  actionsLabel(): string {
    if (this.config.actions?.label) return this.config.actions.label;
    return this.isCopyActionVisible() && this.isFullscreenActionVisible() ? this.i18n.actions : this.i18n.action;
  }

  onCopyVisual(): void {
    this.config.onCopyVisual?.();
    this.mainMenuTrigger?.closeMenu();
  }

  onToggleFullscreen(): void {
    this.config.onToggleFullscreen?.();
    this.mainMenuTrigger?.closeMenu();
  }

  hasSwitchView(): boolean {
    return !!this.config.switchView;
  }

  onSwitchView(): void {
    const sv = this.config.switchView;
    if (!sv) return;
    const newView: 'chart' | 'table' = sv.currentView === 'chart' ? 'table' : 'chart';
    sv.onSwitch(newView);
    this.emitChange('viewSwitched', { viewMode: newView });
    this.mainMenuTrigger?.closeMenu();
  }

  onPreferencesEdit(): void {
    if (this.config.onPreferencesEdit) this.config.onPreferencesEdit();
    this.mainMenuTrigger?.closeMenu();
  }

  onPreferencesSave(): void {
    if (this.config.onPreferencesSave) this.config.onPreferencesSave();
    this.mainMenuTrigger?.closeMenu();
  }

  onPreferencesClear(): void {
    if (this.config.onPreferencesClear) this.config.onPreferencesClear();
    this.mainMenuTrigger?.closeMenu();
  }

  onReset(): void {
    const hadSlices = !!this.state?.selectedSlices?.length;
    this.cancelSliceRequest();
    if (hadSlices) {
      this.sliceStateChange.emit(null);
    }
    const visibleFields = this.config.fields
      ?.filter(field => field.visible !== false)
      .map(field => field.id);
    this.emitChange('reset', {
      visibleFields,
      selectedX: undefined,
      selectedY: undefined,
      selectedYAggregate: undefined,
      selectedGroupBy: undefined,
      selectedSlices: [],
      stacked: true
    });
    this.mainMenuTrigger?.closeMenu();
  }

  activeXLabel(): string {
    const id = this.state?.selectedX;
    if (!id) return '';
    const xField = this.config.xFields?.find(f => f.id === id);
    const base = xField?.label ?? id;
    const optionId = this.state?.selectedXOption;
    const option = xField?.options?.find(o => o.id === optionId);
    return option ? `${base} · ${option.label}` : base;
  }

  activeYLabel(): string {
    const multi = this.state?.selectedYAggregates;
    if (multi && Object.keys(multi).length) {
      return (this.config.yFields ?? [])
        .filter(f => multi[f.id] !== undefined)
        .map(f => this.yLabelWithAggregate(f, multi[f.id]))
        .join(' + ');
    }
    const yId = this.state?.selectedY;
    if (!yId) return '';
    const yField = this.config.yFields?.find(f => f.id === yId);
    return this.yLabelWithAggregate(yField, this.state?.selectedYAggregate, yId);
  }

  private yLabelWithAggregate(yField: OrganizerYField | undefined, aggregateId: string | undefined, fallbackId = ''): string {
    const base = yField?.label ?? fallbackId;
    if (aggregateId) {
      const agg = yField?.aggregates?.find(a => a.id === aggregateId);
      return agg ? `${base} · ${agg.label}` : base;
    }
    return base;
  }

  activeGroupByLabel(): string {
    const id = this.state?.selectedGroupBy;
    if (!id) return '';
    const group = this.config.groups?.find(g => g.id === id);
    const base = group?.label ?? id;
    const optionId = this.state?.selectedGroupByOption;
    const option = group?.options?.find(o => o.id === optionId);
    return option ? `${base} · ${option.label}` : base;
  }

  activeChartTypeLabel(): string {
    const id = this.state?.selectedChartType;
    if (!id) return '';
    return this.config.chartTypes?.find(type => type.id === id)?.label ?? id;
  }

  activeSlicesLabel(): string {
    const ids = this.state?.selectedSlices;
    if (!ids?.length) return '';
    if (ids.length === 1) {
      return this.config.slices?.find(s => s.id === ids[0])?.label ?? ids[0];
    }
    return this.i18n.selectedCount(ids.length);
  }

  activeTemplateLabel(): string {
    const id = this.state?.selectedTemplate;
    if (!id) return '';
    return this.config.templates?.find(t => t.id === id)?.label ?? id;
  }

  hasChartFields(): boolean {
    return (this.config.xFields?.length ?? 0) > 0
      || (this.config.yFields?.length ?? 0) > 0;
  }

  /** Séries rattachées à l'indicateur : celles de l'agrégat actif, sinon du premier agrégat (ou du champ simple). */
  yScopeSeries(yField: OrganizerYField): OrganizerSeriesField[] {
    if (yField.aggregates?.length) {
      const active = yField.aggregates.find(agg => this.isYAggregateActive(yField.id, agg.id));
      return active?.series ?? yField.aggregates[0].series ?? [];
    }
    return yField.series ?? [];
  }

  /** Un sous-menu de séries n'apparaît qu'à partir de deux séries rattachées. */
  hasYSeriesMenu(yField: OrganizerYField): boolean {
    return this.yScopeSeries(yField).length > 1;
  }

  /** Entrée « Afficher ce champ » : pour un champ multi, ou un champ simple qui n'a pas d'agrégats. */
  isYFieldEntry(yField: OrganizerYField): boolean {
    return !!yField.multi || !yField.aggregates?.length;
  }

  isSeriesSelected(seriesId: string): boolean {
    return this.state?.selectedSeries?.includes(seriesId) ?? true;
  }

  onSeriesToggle(seriesId: string, selected: boolean): void {
    const all = (this.config.series ?? []).map(s => s.id);
    const current = this.state?.selectedSeries ?? all;
    // Conserve l'ordre de la configuration, quel que soit l'ordre des clics
    const updated = all.filter(id => id === seriesId ? selected : current.includes(id));
    this.emitChange('seriesToggled', { selectedSeries: updated });
  }

  hasChartTypes(): boolean {
    return (this.config.chartTypes?.length ?? 0) > 0;
  }

  hasTableFields(): boolean {
    return (this.config.fields?.length ?? 0) > 0;
  }

  isYActive(yFieldId: string): boolean {
    if (this.isMultiYField(yFieldId)) return this.state?.selectedYAggregates?.[yFieldId] !== undefined;
    return this.state?.selectedY === yFieldId;
  }

  isYAggregateActive(yFieldId: string, aggregateId: string): boolean {
    if (this.isMultiYField(yFieldId)) return this.state?.selectedYAggregates?.[yFieldId] === aggregateId;
    return this.state?.selectedY === yFieldId && this.state?.selectedYAggregate === aggregateId;
  }

  private isMultiYField(yFieldId: string): boolean {
    return !!this.config.yFields?.find(f => f.id === yFieldId)?.multi;
  }

  isXOptionActive(xFieldId: string, optionId: string): boolean {
    if (this.state?.selectedX !== xFieldId) return false;
    const defaultOptionId = this.config.xFields?.find(f => f.id === xFieldId)?.options?.[0]?.id;
    return (this.state?.selectedXOption ?? defaultOptionId) === optionId;
  }

  isGroupOptionActive(groupId: string, optionId: string): boolean {
    if (this.state?.selectedGroupBy !== groupId) return false;
    const defaultOptionId = this.config.groups?.find(g => g.id === groupId)?.options?.[0]?.id;
    return (this.state?.selectedGroupByOption ?? defaultOptionId) === optionId;
  }

  isSliceOptionActive(sliceId: string, optionId: string): boolean {
    if (!this.state?.selectedSlices?.includes(sliceId)) return false;
    const defaultOptionId = this.config.slices?.find(s => s.id === sliceId)?.options?.[0]?.id;
    return (this.state?.selectedSliceOptions?.[sliceId] ?? defaultOptionId) === optionId;
  }

  isChartTypeActive(chartType: string): boolean {
    return this.state?.selectedChartType === chartType;
  }

  /** `fullState` : `stateUpdate` remplace l'état courant au lieu d'être fusionné avec lui. */
  private emitChange(type: OrganizerButtonEvent['type'], stateUpdate: Partial<OrganizerState> | OrganizerState, fullState = false): void {
    const rawState = fullState ? (stateUpdate as OrganizerState) : { ...this.state, ...stateUpdate };
    const normalizedState = normalizeOrganizerState(rawState, this.config);
    const event: OrganizerButtonEvent = {
      type,
      state: {
        ...normalizedState,
        selectedTemplate: resolveMatchingTemplateId(this.config.templates, normalizedState, this.config)
      },
      source: 'user'
    };
    this.viewChange.emit(event);
  }
}
