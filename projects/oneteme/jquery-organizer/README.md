  (viewChange) | EventEmitter<OrganizerButtonEvent> | Émis à chaque interaction utilisateur |
# @oneteme/jquery-organizer

Bibliothèque Angular autonome pour la gestion décentralisée des configurations de graphiques et tableaux. Elle fournit :

- **OrganizerButtonComponent** — Bouton configurable pour sélectionner indicateurs, regroupements et filtres
- **SlicePanelComponent** — Panneau latéral collapsible pour le filtrage par catégories
- **Adapters** — Fonctions de conversion ChartConfig ↔ OrganizerConfig avec auto-détection d'unités
- **Facade** — Gestion centralisée d'état pour les champs visibles, regroupements, filtres

**Fonctionnalités principales** :
- **UnitConfig avec auto-scaling intelligent** des unités Y (ms → µs → s, etc.)
- **Template normalization** avec validation permissive des états et auto-détection de templates
- **Slice loading unification** dans le composant organizer (Promise/Observable dual-support)
- **Chart binding facade** pour simplifier l'intégration ChartConfig ↔ Organizer (50% réduction de boilerplate)

> **Documentation et démonstrations** : [ouvrir l'application de documentation](https://oneteme.github.io/jquery-charts/)
>
> L'application montre l'Organizer avec les tableaux et les trois renderers de graphiques, notamment les sélections, les regroupements, les slices, les exports et le plein écran.

## Nouveautés intégrées

- **Façade de binding** : `buildOrganizerChartBinding()` et `handleOrganizerChartEvent()` regroupent la conversion de configuration, la normalisation d'état et la décision de rechargement.
- **État contrôlé** : les événements exposent un état complet et peuvent être réinjectés dans un graphique ou un tableau sans dépendance au renderer.
- **Chargement de slices unifié** : `Promise` et `Observable` sont acceptés par `onFetchSliceData`.
- **Actions visuelles** : export, copie et plein écran peuvent être branchés via `OrganizerConfig.actions` et les callbacks associés.

---

## Quick Start

### Import

```typescript
import { OrganizerButtonModule } from '@oneteme/jquery-organizer';
import { OrganizerConfig, OrganizerState, OrganizerButtonEvent } from '@oneteme/jquery-organizer';

@NgModule({
  imports: [OrganizerButtonModule]
})
export class MyModule {}
```

### Template

```html
<organizer-button 
  [config]="organizerConfig"
  [state]="organizerState"
  (viewChange)="onOrganizerChange($event)"
  (sliceStateChange)="onSliceStateChange($event)">
</organizer-button>

<slice-panel
  *ngIf="sliceState"
  [sliceConfigs]="sliceState.sliceConfigs"
  [data]="sliceState.tasks"
  (filterChange)="onFilterChange($event)">
</slice-panel>
```

---

## Sommaire

- [Architecture](#architecture)
- [Dépendances](#dépendances)
- [OrganizerButtonComponent](#organizerbuttoncomponent)
  - [Inputs / Outputs](#inputs--outputs)
  - [OrganizerConfig](#organizerconfig)
  - [OrganizerState et OrganizerEvent](#organizerstate-et-organizerevent)
- [SlicePanelComponent](#slicepanelcomponent)
- [Système d'Unités avec Auto-Scaling](#système-dunités-avec-auto-scaling)
- [Chart Adapter](#chart-adapter)
- [Intégration avec jquery-echarts](#intégration-avec-jquery-echarts)
- [Intégration avec jquery-table](#intégration-avec-jquery-table)

---

## Architecture

Structure des fichiers et dépendances :

```
@oneteme/jquery-organizer
├── organizer-button/
│   ├── organizer-button.component.ts    (standalone)
│   └── organizer-button.module.ts
├── slice-panel/
│   ├── slice-panel.component.ts         (standalone)
│   └── slice-panel.model.ts
├── models/
│   ├── organizer-config.interface.ts    (OrganizerConfig, OrganizerState, OrganizerEvent)
│   ├── organizer-chart-adapter.ts       (chartConfigToOrganizer, resolveYUnit, etc.)
│   ├── organizer-utils.ts               (buildYFields, resolveYKey)
│   └── organizer-menu.model.ts
├── organizer-facade/
│   └── organizer-facade.ts              (Gestion centralisée d'état)
└── public-api.ts                        (Exports publics)
```

---

## Dépendances

Version minimale requise :

Avec Angular 16 à 20 (versions 0.1.x) : `npm install @oneteme/jquery-organizer@ng16`, avec `@angular/material` et `@angular/cdk` dans la même majeure qu'Angular.

| Dépendance | Version | Rôle |
|---|---|---|
| `@angular/core` | >= 16.1.0 < 21 | Framework Angular |
| `@angular/material` | ^16.1.0 à ^20.0.0 | MatMenu, MatIcon |
| `@oneteme/jquery-core` | ^0.1.0 | UnitConfig, ScaleConfig, DataProvider |

---

## OrganizerButtonComponent

Composant standalone qui affiche un bouton ouvrant un menu Material. Le menu expose les options de configuration et gère le lazy-loading des données.

### Inputs / Outputs

| Prop | Type | Description |
|---|---|---|
| `[config]` | `OrganizerConfig` | Configuration du bouton et menu |
| `[state]` | `OrganizerState` | État courant des sélections |
| `[sliceFilterValues]` | `Record<string, string[]>` | Clés brutes actuellement sélectionnées pour chaque slice (par identifiant de slice). Requis pour que `remapSliceSelection` puisse convertir la sélection lors d'un changement de variante X ; sans cette liaison, la sélection est remappée depuis une liste vide |
| `(viewChange)` | `EventEmitter<OrganizerEvent>` | Émis à chaque interaction utilisateur |
| `(sliceStateChange)` | `EventEmitter<OrganizerSliceState \| null>` | Données de filtre après fetch. Avec plusieurs slices sélectionnés, `onFetchSliceData` est appelé pour chacun : `sliceConfigs` contient un slice par filtre (avec ses `categories`) et `tasks` la concaténation des lignes. À exploiter via `(activeKeysChange)` du `slice-panel` (filtrage côté serveur) ; le prédicat `(filterChange)` n'a pas de sens ici, les lignes provenant de requêtes distinctes |

### OrganizerConfig

```typescript
export interface OrganizerConfig {
  // Champs/Indicateurs/Groupements disponibles
  xFields?: OrganizerXField[];           // Dimensions (ex: date, host) ; `submenu` les regroupe sous un sous-menu commun (ex: Statut)
  yFields?: OrganizerYField[];           // Indicateurs (ex: count, elapsed_avg) ; `multi: true` = champ activable avec les autres (opt-in, voir « Axe Y multi-champs »)
  series?: OrganizerViewField[];         // Séries du graphique ; rattachées aux indicateurs via `OrganizerYField.series` / `OrganizerYAggregate.series` (voir « Séries rattachées aux indicateurs »)
  groups?: OrganizerViewGroup[];         // Options de regroupement (`submenu` idem)
  slices?: OrganizerViewSlice[];         // Options de filtre (`submenu` idem)
  chartTypes?: OrganizerChartType[];     // Types proposés par le renderer hôte (`submenu` les regroupe, ex: Courbes et aires)

  // Callbacks
  onFetchSliceData?: (filterKey: string) => Observable<any[]> | Promise<any[]>;
  remapSliceSelection?: (selectedKeys: string[], previousKeys: string[], nextKeys: string[]) => string[] | null;
  onSliceClick?: () => void;

  // Export & Préférences
  showExport?: boolean;
  onExport?: () => void;
  showPreferences?: boolean;
  onPreferencesEdit?: () => void;
  onPreferencesSave?: () => void;
  onPreferencesClear?: () => void;

  // Actions du visuel
  showActions?: boolean;
  actions?: {
    label?: string;           // Défaut: Action ou Actions selon les entrées visibles
    showCopy?: boolean;       // Défaut: true si onCopyVisual est fourni
    showFullscreen?: boolean; // Défaut: true si onToggleFullscreen est fourni
    icon?: string;            // Icône Material optionnelle, aucune par défaut
  };
  onCopyVisual?: () => void;
  onToggleFullscreen?: () => void;

  // UI
  showReset?: boolean;                   // Défaut: false
  showStack?: boolean;                   // Affiche « Empiler » sous « Grouper par » (visible seulement si un groupement est actif) ; absent/false = pas d'option
  stackChartTypes?: string[];            // Types de graphique où « Empiler » est proposé ; absent = tous les types
  buttonLabel?: string;
  buttonIcon?: string;                   // Icône Material
  showButtonIcon?: boolean;

  switchView?: {
    currentView: 'chart' | 'table';
    onSwitch: (newView: 'chart' | 'table') => void;
  };
}
```

### Axe Y multi-champs (opt-in)

Le menu « Axe Y » reste à sélection unique tant que la config ne demande pas autre chose. Trois niveaux de personnalisation, au choix de l'hôte :

1. **Séries dans un même menu** : plusieurs séries rattachées à un seul indicateur Y ; son sous-menu propose une case par série.
2. **Séries séparées, une seule active** : un champ Y par série (`group` des indicateurs), sélection unique. Comportement par défaut.
3. **Séries séparées, activables ensemble** : même découpage, avec `multi: true` sur les indicateurs du groupe (`OrganizerChartItem.multi`, `OrganizerYField.multi`). Chaque champ `multi` s'active et se désactive indépendamment, avec son propre agrégat (sous-menu), et le dernier champ actif ne peut pas être désactivé. Un seul indicateur `multi` suffit à rendre son groupe activable.
4. **Indicateurs de premier niveau activables ensemble** : sans `group`, un indicateur avec `multi: true` est son propre champ Y. Il s'active en un clic, sans menu parent, et se combine avec les autres indicateurs `multi` de premier niveau.

Aucun champ n'est `multi` sans configuration explicite. L'état expose les champs actifs dans `selectedYAggregates` ; `selectedY` / `selectedYAggregate` restent le premier champ actif.

### Séries rattachées aux indicateurs

Les séries ne forment pas une liste à part dans le menu « Axe Y » : chaque série est rattachée à un ou plusieurs indicateurs via `series` (clés des séries, sur `OrganizerYField` ou `OrganizerYAggregate`, ou `OrganizerChartItem.series` côté adaptateur).

- Un indicateur avec **une seule série** n'affiche aucune case : la série est toujours tracée avec lui.
- Un indicateur avec **plusieurs séries** ouvre un sous-menu avec une case par série. Une série cochée est tracée ; une série décochée reste en mémoire.
- Une série **non rattachée** à un indicateur n'apparaît dans aucun menu et garde sa sélection de configuration (`selected`).
- `selectedSeries` est la mémoire des choix de l'utilisateur, pas l'état effectif : elle est conservée quand l'indicateur qui porte la série devient inactif, puis réappliquée à son retour.

Les séries d'un groupe inactif se lisent sur le premier agrégat du groupe.

### OrganizerState et OrganizerEvent

```typescript
export interface OrganizerState {
  viewMode?: 'chart' | 'table';
  visibleFields?: string[];             // Champs visibles en table
  selectedChartType?: string;            // Type de graphique choisi par l’utilisateur
  selectedX?: string;                   // Dimension X (ex: 'date')
  selectedXOption?: string;             // Variante de l'axe X (ex: 'hour'), voir « Variantes de l'axe X »
  selectedY?: string;                   // Indicateur Y (ex: 'count')
  selectedYAggregate?: string;           // Agrégat si applicable
  selectedYAggregates?: Record<string, string>; // Champs Y `multi` actifs (id du champ → agrégat) ; absent = mode multi inactif
  selectedGroupBy?: string;              // Regroupement actif
  selectedSlices?: string[];             // Filtres actifs
  selectedSeries?: string[];             // Mémoire des séries cochées (voir « Séries rattachées aux indicateurs ») ; absent = défaut de la config ; ordre de la configuration conservé
  stacked?: boolean;                     // Séries empilées ; absent = empilé
}

export interface OrganizerButtonEvent {
  type: 'fieldToggled' | 'seriesToggled' | 'xSelected' | 'ySelected' | 'groupBySelected' 
  | 'sliceSelected' | 'chartTypeSelected' | 'stackToggled' | 'reset' | 'viewSwitched';
  state: OrganizerState;                 // État complet après action
  source?: 'user' | 'api';
  resolvedYUnit?: string | UnitConfig;   // Unité auto-détectée (voir Auto-Scaling)
}
```

### Changer le type d’un graphique

`jquery-organizer` ne connaît pas le renderer. Le parent déclare les types compatibles, écoute `chartTypeSelected`, puis réinjecte l’identifiant dans le composant graphique :

```typescript
readonly organizerConfig: OrganizerConfig = {
  chartTypes: [
    { id: 'line', label: 'Courbe' },
    { id: 'column', label: 'Colonnes' },
  ],
};

state: OrganizerState = { selectedChartType: 'line' };
chartType: ChartType = 'line';

onViewChange(event: OrganizerButtonEvent): void {
  this.state = event.state;
  if (event.state.selectedChartType) {
    this.chartType = event.state.selectedChartType as ChartType;
  }
}
```

```html
<organizer-button
  [config]="organizerConfig"
  [state]="state"
  (viewChange)="onViewChange($event)">
</organizer-button>

<chart [type]="chartType" [config]="config" [data]="data"></chart>
```

---

### Variantes de l'axe X (sous-menu)

Un `OrganizerXField` peut proposer un sous-menu de variantes (ex. découper une date par heure, jour ou mois). La première variante est celle utilisée lorsque `selectedXOption` n'est pas défini. Le choix est stocké dans `state.selectedXOption` et émis dans `xSelected`.

```typescript
const config: OrganizerConfig = {
  xFields: [
    {
      id: 'date',
      label: 'Date',
      options: [
        { id: 'hour', label: 'Heure' },
        { id: 'day', label: 'Jour' },
      ],
    },
  ],
};
```

Une variante désactivée (`disabled: true`) est ignorée. Une variante inconnue pour l'axe courant est écartée. Un changement de template réinitialise `selectedXOption`.

Dans le cas d'un bridge (`buildOrganizerChartBinding` / `handleOrganizerChartEvent`), les variantes sont fournies par `OrganizerChartBridgeOptions.resolveXOptions(groupKey)`.

### Options du bridge (`OrganizerChartBridgeOptions`)

`buildOrganizerChartBinding(chartConfig, options)` et `handleOrganizerChartEvent(...)` acceptent ces options optionnelles :

| Option | Signature | Rôle |
|---|---|---|
| `onFetchSliceData` | `(filterKey) => Observable \| Promise` | Chargement des valeurs d'un slice |
| `resolveXOptions` | `(groupKey) => OrganizerXOption[] \| undefined` | Variantes de l'axe X pour un groupe |
| `resolveSliceDisplay` | `(filterKey) => { formatLabel?, compareKeys? } \| undefined` | Libellés et ordre des valeurs (tranches et empilements) |
| `remapSliceSelection` | voir `OrganizerConfig` | Conversion des tranches lors d'un changement de variante X |
| `onExportVisual` / `onExportData` / `switchView` | — | Actions et bascule de vue |

```typescript
const binding = buildOrganizerChartBinding(chartConfig, {
  resolveXOptions: groupKey => (groupKey === 'date' ? dateOptions : undefined),
  resolveSliceDisplay: filterKey => (filterKey === 'hour' ? { formatLabel: raw => `${raw} h` } : undefined),
  remapSliceSelection: (selected, previous, next) => convertKeys(selected, previous, next),
});
```

### Libellés et ordre des tranches

Un `OrganizerViewSlice` accepte deux fonctions optionnelles :

- `formatLabel(raw)` : libellé affiché pour une valeur. La clé brute reste utilisée pour le filtrage.
- `compareKeys(a, b)` : ordre d'affichage des valeurs. Par défaut, tri natif des clés.

### Icônes SVG (`iconSvg`)

Les champs `iconSvg` des fields, groupes et tranches (`OrganizerViewField`, `OrganizerViewGroup`, `OrganizerViewSlice`, `SliceConfig`, `SliceColumnDef`, `OrganizerFieldDef`) acceptent une chaîne de markup `<svg>…</svg>`, prioritaire sur `icon`. Le markup est nettoyé par une liste blanche (`sanitizeSvgMarkup` de `@oneteme/jquery-core`) : seuls les éléments de forme (`path`, `circle`, `rect`, `g`…) et les attributs de présentation sont conservés. Scripts, handlers `on*`, `href`, `style`, `foreignObject`, `use` et `image` sont retirés. Un markup invalide ou non SVG n'affiche rien.

### Remap des tranches lors d'un changement d'axe X

Changer la variante X d'un même axe (ex. jour → heure) peut rendre les valeurs de tranche sélectionnées invalides. Si `remapSliceSelection` est fourni, il convertit la sélection :

- il reçoit la sélection courante, les clés de l'ancienne liste et celles de la nouvelle ;
- il renvoie la sélection équivalente ;
- il renvoie `null` si la sélection ne peut pas être conservée : la sélection des tranches est alors vidée (le parent reçoit `selectedSlices: []`).

Sans `remapSliceSelection`, un changement d'axe X vide les tranches sélectionnées : le parent reçoit `selectedSlices: []` et `sliceStateChange` émet `null`.

### Libellés (i18n)

Tous les libellés du menu et du panneau de filtres sont en français par défaut. Fournissez `ORGANIZER_I18N` (partiel : seules les clés données sont remplacées) pour les traduire ou les adapter :

```typescript
import { ORGANIZER_I18N } from '@oneteme/jquery-organizer';

providers: [{
  provide: ORGANIZER_I18N,
  useValue: {
    customizeView: 'Customize view',
    menuType: 'Type',
    menuGroupBy: 'Group by',
    selectedCount: (n: number) => `${n} selected`,
    removeFilter: (title: string) => `Remove filter ${title}`,
  },
}]
```

Clés disponibles : voir `OrganizerI18n` (`customizeView`, `menuType`, `menuFields`, `menuGroupBy`, `menuSliceBy`, `menuTemplate`, `axisX`, `axisY`, `stack`, `actions`, `copy`, `fullscreen`, `export`, `preferences…`, `resetView`, `viewTable`, `viewChart`, `selectedCount`, `filterPanelTitle`, `emptyCategory`…). `OrganizerPanelConfig.activeCountLabel` localise le libellé « N actifs » de la façade. Dans `jquery-table`, les libellés déjà présents dans `JQT_I18N` (`viewMenuFields`, `viewMenuGroupBy`, `viewMenuSliceBy`, `exportButtonLabel`, `preferences*`, `expand/collapseFilterTitle`, `filter*`) sont repris automatiquement.

### Accessibilité et clavier

Les entrées des sous-menus exposent `role="menuitemradio"` / `menuitemcheckbox` avec `aria-checked`. À l'ouverture d'un sous-menu, le focus va à la première entrée active ; ↑ ↓ Début Fin parcourent les entrées, Échap et ← referment le sous-menu.

---

## SlicePanelComponent

Panneau latéral collapsible pour filtrer les données par catégories.

### Inputs / Outputs

| Prop | Type | Défaut | Description |
|---|---|---|---|
| `[sliceConfigs]` | `SliceConfig<T>[]` | `[]` | Définition des groupes de filtres |
| `[data]` | `T[]` | `[]` | Données brutes à filtrer |
| `[showCounts]` | `boolean` | `true` | Affiche comptage par catégorie |
| `[showToggle]` | `boolean` | `true` | Affiche bouton replier/déplier |
| `[alwaysShow]` | `boolean` | `false` | Affiche même sans données |
| `(filterChange)` | `EventEmitter<(row: T) => boolean>` | — | Prédicat de filtre |
| `[presetKeys]` | `string[][] \| null` | `null` | Clés à sélectionner par slice (alignées sur `sliceConfigs`), appliquées à chaque nouvelle valeur |
| `(collapsedChange)` | `EventEmitter<boolean>` | — | État replié |
| `(activeKeysChange)` | `EventEmitter<string[][]>` | — | Clés actives par slice, émises après chaque changement de sélection ou d'inputs |

> Les événements `(filterChange)` et `(activeKeysChange)` déclenchés par un changement d'inputs (`[data]`, `[sliceConfigs]`, `[columns]`, `[lazyStatus]`, `[presetKeys]`) sont émis après le cycle de détection (microtask). Un parent peut donc mettre à jour son état dans le handler sans erreur `ExpressionChangedAfterItHasBeenChecked`. Les actions de l'utilisateur et les méthodes publiques (`onSliceCategorySelected`, `addDynamicSlice`, etc.) émettent toujours de façon synchrone.

---

## Système d'Unités avec Auto-Scaling

Formatage intelligent et conversion dynamique des unités Y

### UnitConfig — Configuration Intelligente

Au lieu d'une simple string `unit: 'ms'`, `UnitConfig` permet l'auto-détection du meilleur format selon l'ordre de grandeur des données :

```typescript
interface UnitConfig {
  baseUnit: string;              // Unité source ('s', 'o', etc.)
  scales: ScaleConfig[];         // Formats disponibles (µs, ms, s)
  precision?: number;
  formatter?: (v: number, selectedUnit: string) => string;
}

interface ScaleConfig {
  unit: string;                  // Unité affichée ('µs', 'ms', 's')
  scale: number;                 // Facteur de conversion (1000 pour s→ms)
  threshold?: number;            // Utiliser si max(données) > threshold
}
```

### Exemple: Latence avec Auto-Scaling

```typescript
{
  key: 'avg',
  selected: true,
  unit: {
    baseUnit: 's',
    scales: [
      { unit: 'µs', scale: 1000000, threshold: 0.001 },  // < 1ms
      { unit: 'ms', scale: 1000,    threshold: 1 },      // < 1s  (DEFAULT)
      { unit: 's',  scale: 1,       threshold: Infinity } // >= 1s
    ]
  }
}
```

**Résultat :**
- Données `[0.0001, 0.0005]` → Affiche en **µs** (`100 µs`, `500 µs`)
- Données `[0.05, 0.2, 0.8]` → Affiche en **ms** (`50 ms`, `200 ms`, `800 ms`)
- Données `[1.5, 3.2, 5.1]` → Affiche en **s** (`1,5 s`, `3,2 s`, `5,1 s`)

### Affichage Adaptatif de la Précision

Les nombres sont formatés avec une précision qui s'ajuste à l'ordre de grandeur :

```
Valeur        Format         Raison
0.000123   → "0,000123"     6 décimales (très petit)
0.05       → "0,05"        2 décimales
1234       → "1 234"       0 décimale (entier avec séparateur)
50000      → "50 000"      0 décimale
```

---

## Chart Adapter

Les fonctions `organizer-chart-adapter.ts` fournissent une façade complète pour l'intégration ChartConfig ↔ OrganizerConfig :

### Normalisation d'État (Étape 1)

```typescript
// Valide permissivement un état contre une config
export function normalizeOrganizerState(
  state: OrganizerState,
  config: OrganizerConfig
): OrganizerState
// - Filtre les références invalides (selectedY, selectedGroupBy, selectedSlices)
// - Maintient les fallbacks si nécessaire
// - Auto-détecte le template matching l'état final

// Applique un template et recalcule le template actif
export function normalizeTemplateToState(
  template: OrganizerTemplate,
  currentState: OrganizerState,
  config: OrganizerConfig
): OrganizerState
// - Applique les champs du template (xField, yField, groupBy, etc.)
// - Recalcule selectedTemplate en matchant l'état final contre tous les templates
// - Gère les fallbacks si le template n'est pas complet

// Trouve le template matching l'état courant
export function resolveMatchingTemplateId(
  templates: OrganizerTemplate[],
  state: OrganizerState,
  config: OrganizerConfig
): string | undefined
// - Itère sur tous les templates et retourne le premier match
// - Utilisé pour auto-set selectedTemplate lors de changements d'état
```

### Façade de Binding (Étape 3)

```typescript
// Interface pour les callbacks
export interface OrganizerChartBridgeOptions {
  onFetchSliceData?: (filterKey: string) => Observable<any[]> | Promise<any[]>;
  onExportVisual?: () => void;
  onExportData?: () => void;
  switchView?: {
    currentView: 'chart' | 'table';
    onSwitch: (newView: 'chart' | 'table') => void;
  };
}

// Construit un binding prêt à utiliser
export function buildOrganizerChartBinding(
  chartConfig: any,
  options: OrganizerChartBridgeOptions
): OrganizerChartBinding
// Retourne: { config: OrganizerConfig, state: OrganizerState }
// - Appelle chartConfigToOrganizer + normalizeOrganizerState
// - Injecte les options (callbacks, export, etc.)

// Gestion unifiée des événements organizer
export function handleOrganizerChartEvent(
  event: OrganizerButtonEvent,
  chartConfig: any,
  currentBinding: OrganizerChartBinding,
  options: OrganizerChartBridgeOptions
): { binding: OrganizerChartBinding, shouldRefetch: boolean }
// - Applique l'événement au ChartConfig
// - Reconstruit le binding
// - Retourne shouldRefetch = true si ySelected ou templateSelected

// Utilitaires (existants, maintenant intégrés à la façade)
export function chartConfigToOrganizer(
  chartConfig: any,
  options?: OrganizerChartBridgeOptions
): OrganizerConfig

export function chartConfigToState(chartConfig: any): OrganizerState

export function applyOrganizerEventToChart(
  event: OrganizerButtonEvent,
  chartConfig: any
): void

export function resolveYUnit(
  chartConfig: any,
  selectedY?: string,
  selectedYAggregate?: string
): string | UnitConfig | undefined
```

---

## Intégration avec jquery-echarts

### Pattern Simplifié avec Binding Facade (v0.0.44+) ⭐ **Recommandé**

La **façade de binding** unifie les 3 étapes et réduit le boilerplate de ~50% :

```typescript
import { buildOrganizerChartBinding, handleOrganizerChartEvent, OrganizerChartBridgeOptions } from '@oneteme/jquery-organizer';

@Component({
  selector: 'app-kpi',
  template: `
    <organizer-button
      [config]="$latency.config"
      [state]="$latency.state"
      (viewChange)="onLatencyViewChange($event)"
      (sliceStateChange)="onLatencySliceChange($event)">
    </organizer-button>
    <chart [config]="$latency.chartProvider" [data]="$latency.data"></chart>
  `
})
export class KpiComponent {
  $latency: any; // { config, state, chartProvider, data }
  private $latencyChartConfig = REST_LATENCY_CHART_CONFIG('day');
  @ViewChild('latencyChart') private _latencyChart: ChartComponent<any, any>;

  ngOnInit() {
    // Initialisation unifiée via façade
    this.$latency = buildOrganizerChartBinding(
      this.$latencyChartConfig,
      this._latencyOrganizerOptions()
    );
    this._fetchLatency();
  }

  onLatencyViewChange(event: OrganizerButtonEvent): void {
    // Traitement événement + calcul intelligent du refetch
    const result = handleOrganizerChartEvent(
      event,
      this.$latencyChartConfig,
      this.$latency,
      this._latencyOrganizerOptions()
    );
    this.$latency = result.binding;
    
    // Refetch uniquement si nécessaire (ySelected, templateSelected, etc.)
    if (result.shouldRefetch) {
      this._fetchLatency();
    }
  }

  private _latencyOrganizerOptions(): OrganizerChartBridgeOptions {
    return {
      onFetchSliceData: (filterKey: string) => this._fetchSliceData(filterKey),
      onExportVisual: () => this._latencyChart?.exportImage('latence'),
      onExportData: () => this._latencyChart?.exportData('latence')
    };
  }

  private _fetchLatency(): void {
    const cfg = this.$latencyChartConfig;
    const ind = cfg.indicators.items.find(i => i.selected);
    const grp = cfg.groups.items.find(g => g.selected);
    
    this._httpService.getLatency({ indicator: ind, group: grp }).subscribe(data => {
      const series = buildSeries(cfg.series.items, ind, grp, null, data);
      
      this.$latency.chartProvider = {
        ...this.BASE_CHART_PROVIDER,
        series,
        xtitle: grp?.menu?.label || 'Date',  // Titre X dynamique
        yUnit: ind?.unit  // ← string | UnitConfig (auto-scaling)
      };
      
      this.$latency.data = data;
    });
  }
}
```

### Architecture des 3 Étapes

**Étape 1: Normalisation d'État**
- `normalizeOrganizerState()` valide les références et auto-détecte le template
- Utilisée automatiquement par `buildOrganizerChartBinding()`
- Stratégie permissive : filtre les références invalides sans levée d'exception

**Étape 2: Chargement des Slices (organizer-button.component.ts)**
- Méthode `syncSliceState()` gère Promise et Observable uniformément
- Unifie les chemins manuels (onSliceClick) et template-driven (onTemplateSelect)
- Émet sliceStateChange pour mise à jour du binding côté app

**Étape 3: Façade de Binding**
- `buildOrganizerChartBinding()` : Construction du binding initial
- `handleOrganizerChartEvent()` : Traitement unifié avec retour du shouldRefetch
- Encapsule applyOrganizerEventToChart + normalisation + refetch logic

### Pattern Détaillé (Utilitaires bas-niveau)

Pour des besoins avancés ou migration progressive :

```typescript
import { chartConfigToOrganizer, chartConfigToState, applyOrganizerEventToChart } from '@oneteme/jquery-organizer';

onLatencyViewChange(event: OrganizerButtonEvent): void {
  // Étape 1: Appliquer l'événement au ChartConfig
  applyOrganizerEventToChart(event, this.$latencyChartConfig);
  
  // Étape 2: Recalculer l'état (avec normalisation)
  this.$latency.config = chartConfigToOrganizer(this.$latencyChartConfig);
  this.$latency.state = chartConfigToState(this.$latencyChartConfig);
  
  // Étape 3: Refetch
  this._fetchLatency();
}
```

---

## Intégration avec jquery-table

```typescript
import { TableComponent } from '@oneteme/jquery-table';
import { OrganizerButtonModule } from '@oneteme/jquery-organizer';

@Component({
  imports: [TableComponent, OrganizerButtonModule]
})
export class TableWithOrganizerComponent {
  @ViewChild(TableComponent) table: TableComponent;

  onOrganizerViewChange(event: OrganizerButtonEvent): void {
    // Le tableau gère automatiquement les colonnes visibles
    if (event.type === 'fieldToggled') {
      this.table.applyVisibleColumns(event.state.visibleFields);
    }
    if (event.type === 'groupBySelected') {
      this.table.applyGroupBy(event.state.selectedGroupBy);
    }
  }
}
```

---

## API Exports

Exports publics de la bibliothèque :

```typescript
// Composants
export { OrganizerButtonComponent } from './organizer-button.component';
export { OrganizerButtonModule } from './organizer-button.module';
export { SlicePanelComponent } from './slice-panel.component';

// Interfaces
export { OrganizerConfig, OrganizerState, OrganizerButtonEvent, OrganizerSliceState, OrganizerChartBinding } from './organizer-config.interface';
export { OrganizerChartBridgeOptions, OrganizerTemplate } from './organizer-chart-adapter';
export { SliceConfig, SliceColumnDef, SliceCategory } from './slice-panel.model';

// Adapters & Façade (v0.0.44+)
export {
  // Binding Facade (recommandé)
  buildOrganizerChartBinding,
  handleOrganizerChartEvent,
  
  // Normalisation d'état
  normalizeOrganizerState,
  normalizeTemplateToState,
  resolveMatchingTemplateId,
  
  // Utilitaires bas-niveau
  chartConfigToOrganizer,
  chartConfigToState,
  chartConfigToUnifiedState,
  applyOrganizerEventToChart,
  resolveYUnit
} from './organizer-chart-adapter';

// Utilitaires
export { buildYFields, resolveYKey } from './organizer-utils';

// Facade
export { OrganizerFacade } from './organizer-facade/organizer-facade';
```

---

## Support

Pour des questions ou des bugs, ouvrir une issue dans le repository jquery-charts.

License: Voir LICENSE in the root.
