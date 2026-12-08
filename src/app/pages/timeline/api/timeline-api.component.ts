import { NgFor, NgIf } from '@angular/common';
import { ChangeDetectionStrategy, Component } from '@angular/core';
import { RouterLink } from '@angular/router';

type ApiSource = 'Wrapper' | 'Core' | 'vis-timeline';

interface ApiEntry {
  name: string;
  type: string;
  source: ApiSource;
  description: string;
}

interface ApiSection {
  id: string;
  title: string;
  description: string;
  example: string;
  entries: ApiEntry[];
}

@Component({
  selector: 'app-timeline-api',
  standalone: true,
  imports: [NgFor, NgIf, RouterLink],
  templateUrl: './timeline-api.component.html',
  styleUrls: ['./timeline-api.component.scss'],
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class TimelineApiComponent {
  readonly installation = `npm install @oneteme/jquery-core @oneteme/jquery-organizer @oneteme/jquery-timeline vis-timeline vis-data

// Aucune feuille de style à déclarer : le thème (et le CSS de vis-timeline) est embarqué par le composant.
// Personnalisation : variables --jqt-timeline-* posées sur jquery-timeline (voir « Thème et variables CSS »).`;

  readonly sections: ApiSection[] = [
    {
      id: 'component',
      title: 'Composant <jquery-timeline>',
      description: 'Composant standalone, OnPush, qui encapsule vis-timeline et en synchronise les données par différence.',
      example: `<jquery-timeline
  [config]="config"
  [data]="rows"
  (itemClick)="onItem($event)"
  (rangeChange)="onRange($event)"
  (timelineReady)="timeline = $event">
</jquery-timeline>`,
      entries: [
        { name: 'config', type: 'TimelineProvider<T>', source: 'Wrapper', description: 'Configuration déclarative (mapping des items, groupes, recherche, légende, Organizer, export, préférences, windowing...). Obligatoire.' },
        { name: 'data', type: 'T[] | null | undefined', source: 'Wrapper', description: 'Lignes sources. `null` / `undefined` : données pas encore chargées (aucun message d’état vide). Le DataSet est mis à jour par différence, la plage visible est conservée.' },
        { name: 'itemClick / itemDoubleClick', type: 'EventEmitter<TimelineItemEvent<T>>', source: 'Wrapper', description: 'Clic / double-clic sur un item : identifiant, ligne source et événement natif. Émis dans la zone Angular.' },
        { name: 'rangeChange', type: 'EventEmitter<TimelineRangeEvent>', source: 'Wrapper', description: 'Fin de déplacement / zoom : plage visible et indicateur `byUser`.' },
        { name: 'searchChange', type: 'EventEmitter<string>', source: 'Wrapper', description: 'Requête de recherche appliquée (après debounce).' },
        { name: 'filtersChange', type: 'EventEmitter<Record<string, string[]>>', source: 'Wrapper', description: 'Valeurs sélectionnées dans « Filtrer par », par clé de filtre (panneau, préférences, réinitialisation).' },
        { name: 'groupByChange', type: 'EventEmitter<string | null>', source: 'Wrapper', description: 'Regroupement actif de l’Organizer, ou `null`.' },
        { name: 'timelineReady', type: 'EventEmitter<Timeline>', source: 'vis-timeline', description: 'Instance vis-timeline native, pour les besoins non couverts (`setWindow`, `focus`, `addCustomTime`...).' },
        { name: 'setGroupBy(key)', type: 'méthode', source: 'Wrapper', description: 'Pilotage programmatique du regroupement (via `@ViewChild`).' },
        { name: 'exportCsv() / savePreferences() / clearPreferences()', type: 'méthodes', source: 'Wrapper', description: 'Mêmes actions que les entrées du menu Organizer.' },
      ],
    },
    {
      id: 'item',
      title: 'config.item — mapping des items',
      description: 'Chaque propriété est un `DataProvider` du core (`field("clé")` ou fonction `(row, index) => valeur`).',
      example: `item: {
  id: field('id'),
  start: field('start'),
  end: field('end'),                 // null → point (ou « en cours » si inProgress)
  content: field('label'),
  group: field('lane'),
  className: (t) => httpStatusClass(t.status),
  title: (t) => \`\${t.label}<br>\${formatTimelineRange(t.start, t.end)}\`,
}`,
      entries: [
        { name: 'id', type: 'DataProvider<string | number>', source: 'Core', description: 'Identifiant unique. Par défaut : index de la ligne.' },
        { name: 'start', type: 'DataProvider<Date | number | string>', source: 'Core', description: 'Début de l’item (obligatoire).' },
        { name: 'end', type: 'DataProvider<... | null>', source: 'Core', description: 'Fin. Absente ou `null` : point, ou plage « en cours » si `inProgress` est activé.' },
        { name: 'content', type: 'DataProvider<string | HTMLElement>', source: 'Core', description: 'Contenu affiché dans l’item (obligatoire).' },
        { name: 'title', type: 'DataProvider<string | HTMLElement>', source: 'Core', description: 'Tooltip au survol.' },
        { name: 'group', type: 'DataProvider<string | number>', source: 'Core', description: 'Lane de l’item (identifiant d’un groupe de `config.groups`).' },
        { name: 'type', type: 'DataProvider<box | point | range | background>', source: 'vis-timeline', description: 'Type vis-timeline de l’item (à ne pas confondre avec `legend.type`).' },
        { name: 'className / style', type: 'DataProvider<string>', source: 'vis-timeline', description: 'Classe CSS / style inline de l’item.' },
      ],
    },
    {
      id: 'provider',
      title: 'TimelineProvider<T>',
      description: 'Autres propriétés de la configuration.',
      example: `config: TimelineProvider<Task> = {
  height: '360px',
  item: { ... },
  groups: [
    { id: 'pipeline', content: 'Pipeline' },
    { id: 'ci', content: 'CI', parent: 'pipeline' },
  ],
  inProgress: { enabled: true },
  customTimes: [{ id: 'release', time: releaseDate, title: 'Release' }],
  windowing: { threshold: 50 },
  options: { cluster: { maxItems: 3 }, zoomMin: 60_000 },
};`,
      entries: [
        { name: 'groups', type: 'TimelineGroupDef[]', source: 'Wrapper', description: 'Lanes à plat ; `parent` construit la hiérarchie (`nestedGroups`, `treeLevel`) sans la gérer à la main.' },
        { name: 'inProgress', type: '{ enabled, end?, className?, refreshMs? }', source: 'Wrapper', description: 'Items sans fin affichés comme plages courant jusqu’à `end` (par défaut « maintenant »), avec la classe `in-progress`. `refreshMs` fait grandir les barres en cours.' },
        { name: 'customTimes', type: 'TimelineCustomTime[]', source: 'vis-timeline', description: 'Barres verticales (`addCustomTime`), synchronisées par différence.' },
        { name: 'windowing', type: '{ enabled?, threshold?, padding? }', source: 'Wrapper', description: 'Au-delà de `threshold` items (50), seuls ceux de la plage visible (marge `padding`, 25 %) et les items sélectionnés sont confiés à vis-timeline.' },
        { name: 'fitOnDataChange', type: 'boolean', source: 'Wrapper', description: 'Recadre la vue à chaque nouveau jeu de `data` (défaut : au premier chargement). Méthodes `fit()` et `refresh()` disponibles sur le composant.' },
        { name: 'options', type: 'TimelineOptions', source: 'vis-timeline', description: 'Options vis-timeline fusionnées sur les défauts de la lib (`cluster`, `xss`, `zoomMin`, `locale`...). Une option retirée est réinitialisée (timeline recréée, plage conservée).' },
        { name: 'height', type: 'string', source: 'Wrapper', description: 'Hauteur CSS du composant. Par défaut : hauteur de son contenu.' },
        { name: 'labels', type: '{ empty?, noResults? }', source: 'Wrapper', description: 'Messages d’état propres à cette timeline, prioritaires sur `JQTL_I18N`.' },
      ],
    },
    {
      id: 'toolbar',
      title: 'Toolbar : recherche, Organizer (Champs, Grouper par, Filtrer par)',
      description: 'Chaque brique est optionnelle ; la toolbar n’est rendue que si l’une d’elles est active.',
      example: `search: { enabled: true, searchFields: ['label', 'lane'], hideEmptyGroups: true },
legend: {                                   // définit le filtre « Type »
  type: field('kind'),
  entries: [{ key: 'build', label: 'Build' }],
},
organizer: {
  enabled: true,
  groupBy: [{ key: 'thread', label: 'Thread', group: field('thread'), fallbackLabel: 'Sans thread' }],
  fields: [{ key: 'host', label: 'Serveur', value: field('host'), target: 'tooltip' }],
  filters: [{ key: 'status', label: 'Statut', value: field('status') }],
  initialFilters: { type: ['build'] },
  filterPanel: { collapsed: false, showCounts: true },
},
export: { enabled: true, filename: 'timeline.csv' },
preferences: { enabled: true, id: 'ci-timeline' },`,
      entries: [
        { name: 'search', type: 'TimelineSearchConfig<T>', source: 'Wrapper', description: 'Barre de recherche (même toolbar que jquery-table). Multi-termes (tous requis), insensible à la casse et aux accents. `searchFields` : clés de la ligne ou fonctions ; par défaut `content` et `title`. Masque les groupes vides pendant la recherche.' },
        { name: 'legend', type: 'TimelineLegendConfig<T>', source: 'Wrapper', description: 'Définit le filtre « Type » du panneau « Filtrer par » (`type`, `entries` pour libellés et ordre, `key`, `label`, `icon`). Une ligne sans type n’est jamais filtrée.' },
        { name: 'organizer', type: 'TimelineOrganizerConfig<T>', source: 'Wrapper', description: 'Bouton `@oneteme/jquery-organizer` : « Champs » (`fields`, informations ajoutées au libellé et/ou au tooltip), « Grouper par » (`groupBy`, lane `?` pour les valeurs vides), « Filtrer par » (`filters` + filtre Type, affichés dans un panneau repliable à gauche), plein écran. `initialFilters` présélectionne des valeurs ; `hideEmptyGroups` masque les lanes sans item quand un filtre est actif.' },
        { name: 'export', type: 'TimelineExportConfig<T>', source: 'Wrapper', description: 'Entrée « Exporter » : CSV UTF-8 (BOM) des items affichés. Colonnes par défaut : id, libellé (HTML retiré), début, fin, groupe, type.' },
        { name: 'preferences', type: 'TimelinePreferencesConfig', source: 'Wrapper', description: 'Entrée « Préférences » : mémorise filtres, filtres affichés, champs et regroupement dans `localStorage` (`jqtl_prefs_<id>`). Prime sur `initialFilters` / `fields[].visible` / `defaultGroupBy`.' },
      ],
    },
    {
      id: 'i18n',
      title: 'Textes — JQTL_I18N',
      description: 'Les textes propres à la lib sont localisables ; ceux du menu Organizer proviennent de jquery-organizer.',
      example: `providers: [
  { provide: JQTL_I18N, useValue: { searchPlaceholder: 'Search…', emptyState: 'No data' } },
]`,
      entries: [
        { name: 'searchPlaceholder / searchClear / searchCount', type: 'string', source: 'Wrapper', description: 'Barre de recherche.' },
        { name: 'filtersLabel / filterType / groupUnknown', type: 'string', source: 'Wrapper', description: 'Libellé du panneau « Filtrer par », du filtre Type et de la lane des valeurs vides.' },
        { name: 'emptyState / noResults', type: 'string', source: 'Wrapper', description: 'Aucune donnée / aucun résultat après recherche ou filtre.' },
        { name: 'preferencesSaved / preferencesCleared', type: 'string', source: 'Wrapper', description: 'Messages transitoires (4 s) après sauvegarde / réinitialisation.' },
        { name: 'exportId / exportLabel / exportStart / exportEnd / exportGroup / exportType', type: 'string', source: 'Wrapper', description: 'En-têtes de l’export CSV par défaut.' },
      ],
    },
    {
      id: 'theme',
      title: 'Thème et variables CSS',
      description: 'Le thème est scopé sous `jquery-timeline` et surchargeable via `--jqt-timeline-*` ; les couleurs communes retombent sur les variables `--jqt-*` partagées avec jquery-table.',
      example: `jquery-timeline {
  --jqt-timeline-item-bg: #0f766e;
  --jqt-timeline-item-border-color: #115e59;
  --jqt-timeline-current-time-color: #dc2626;
}

/* classes prêtes à l'emploi pour item.className */
.error · .client-error · .in-progress`,
      entries: [
        { name: '--jqt-timeline-bg / -text-color / -text-secondary-color / -text-muted-color', type: 'color', source: 'Wrapper', description: 'Surface et textes (repli : --jqt-surface-color, --jqt-text-color, --jqt-text-secondary, --jqt-text-muted).' },
        { name: '--jqt-timeline-border-color / -grid-color', type: 'color', source: 'Wrapper', description: 'Bordures et grille (repli : --jqt-border-color).' },
        { name: '--jqt-timeline-item-bg / -item-color / -item-border-color / -selected-*', type: 'color', source: 'Wrapper', description: 'Items et sélection (repli : --jqt-primary-color).' },
        { name: '--jqt-timeline-error-color / -warning-color / -in-progress-stripe', type: 'color', source: 'Wrapper', description: 'Classes `.error`, `.client-error`, `.in-progress`.' },
        { name: '--jqt-timeline-custom-time-color / -current-time-color', type: 'color', source: 'Wrapper', description: 'Barres verticales.' },
        { name: '--jqt-timeline-cluster-* / -tooltip-*', type: 'color', source: 'Wrapper', description: 'Clusters et tooltip.' },
      ],
    },
    {
      id: 'helpers',
      title: 'Fonctions utilitaires exportées',
      description: 'Fonctions pures, utilisables sans le composant. Le pipeline interne (mapping, recherche, windowing, export) n’est pas exposé.',
      example: `import { httpStatusClass, formatTimelineRange } from '@oneteme/jquery-timeline';

httpStatusClass(503);                          // 'error'
httpStatusClass(404);                          // 'client-error'
formatTimelineRange(start, end);               // '08:00:00.000 - 08:25:00.000 (25min)'`,
      entries: [
        { name: 'httpStatusClass(status, classes?)', type: 'string', source: 'Wrapper', description: '`error` (≥ 500), `client-error` (4xx), sinon chaîne vide.' },
        { name: 'formatTimelineTime / formatTimelineRange', type: 'string', source: 'Wrapper', description: 'Formatage horaire des tooltips.' },
      ],
    },
  ];
}
