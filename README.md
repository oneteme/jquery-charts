<p align="center">
  <img src="src/assets/logo/app-logo.webp" alt="jQuery Charts Logo" width="160"/>
  <h1 align="center">jQuery Charts</h1>
</p>
<p align="center">
  <a href="https://angular.io/">
    <img src="https://img.shields.io/badge/Angular-16.1-dd0031.svg?logo=angular&logoColor=white" alt="Angular 16">
  </a>
  <a href="https://www.npmjs.com/package/@oneteme/jquery-core">
    <img src="https://img.shields.io/npm/v/@oneteme/jquery-core.svg?label=jquery-core&color=cb3837&logo=npm&logoColor=white" alt="npm jquery-core">
  </a>
  <a href="https://github.com/oneteme/jquery-charts/blob/main/LICENSE">
    <img src="https://img.shields.io/badge/license-Apache%202.0-blue.svg" alt="License">
  </a>
</p>
<p align="center">
  A modular chart and table library for Angular, providing a unified configuration API across multiple rendering engines, with advanced UI controls for data exploration and filtering.
</p>

---

## Table of Contents

- [Packages](#packages)
- [Installation](#installation)
- [Development Setup](#development-setup)
- [Project Structure](#project-structure)
- [Chart Types](#chart-types)
- [Contributing](#contributing)
- [License](#license)

---

## Packages

| Package | Description | Version |
|---------|-------------|---------|
| [`@oneteme/jquery-core`](https://www.npmjs.com/package/@oneteme/jquery-core) | Shared data model and utilities | [![npm](https://img.shields.io/npm/v/@oneteme/jquery-core.svg)](https://www.npmjs.com/package/@oneteme/jquery-core) |
| [`@oneteme/jquery-apexcharts`](https://www.npmjs.com/package/@oneteme/jquery-apexcharts) | Renderer -- [ApexCharts](https://apexcharts.com/) | [![npm](https://img.shields.io/npm/v/@oneteme/jquery-apexcharts.svg)](https://www.npmjs.com/package/@oneteme/jquery-apexcharts) |
| [`@oneteme/jquery-highcharts`](https://www.npmjs.com/package/@oneteme/jquery-highcharts) | Renderer -- [Highcharts](https://www.highcharts.com/) *(commercial license)* | [![npm](https://img.shields.io/npm/v/@oneteme/jquery-highcharts.svg)](https://www.npmjs.com/package/@oneteme/jquery-highcharts) |
| [`@oneteme/jquery-echarts`](https://www.npmjs.com/package/@oneteme/jquery-echarts) | Renderer -- [Apache ECharts](https://echarts.apache.org/) *(beta)* | [![npm](https://img.shields.io/npm/v/@oneteme/jquery-echarts/beta.svg)](https://www.npmjs.com/package/@oneteme/jquery-echarts) |
| [`@oneteme/jquery-table`](https://www.npmjs.com/package/@oneteme/jquery-table) | Declarative table built on Angular Material | [![npm](https://img.shields.io/npm/v/@oneteme/jquery-table.svg)](https://www.npmjs.com/package/@oneteme/jquery-table) |
| [`@oneteme/jquery-organizer`](projects/oneteme/jquery-organizer) | UI controls for data exploration: indicator/group/filter selection with auto-scaling units | [![npm](https://img.shields.io/npm/v/@oneteme/jquery-organizer.svg)](https://www.npmjs.com/package/@oneteme/jquery-organizer) |
| [`@oneteme/jquery-timeline`](projects/oneteme/jquery-timeline) | Declarative timeline built on [vis-timeline](https://visjs.github.io/vis-timeline/) *(in development)* | [![npm](https://img.shields.io/npm/v/@oneteme/jquery-timeline.svg)](https://www.npmjs.com/package/@oneteme/jquery-timeline) |

All renderers share the same `@oneteme/jquery-core` configuration API. Switching from one renderer to another requires only changing the imported package.

---

## Key Features

### Unified Configuration API
- Single configuration model works across all chart renderers
- Easily switch between ApexCharts, Highcharts, or ECharts without code changes

### Advanced Data Exploration
The **jquery-organizer** library provides:
- **OrganizerButtonComponent** — Configurable UI controls for selecting indicators, groupings, and filters
- **SlicePanelComponent** — Collapsible sidebar for category-based filtering
- **Binding Facade** — Simplified integration pattern that reduces boilerplate by ~50%
- **Template Normalization** — Automatic state validation and template auto-detection
- **Slice Loading Unification** — Unified Promise/Observable support for filter data loading

### Smart Unit Auto-Scaling
- Automatic unit conversion and formatting for time and size metrics
- Intelligent precision handling based on data magnitude
- Example: latency data automatically formats as µs → ms → s based on values

### Declarative Table Component
- Built on Angular Material with jquery-table
- Seamless integration with organizer controls
- Support for grouping, filtering, and sorting

---

## Installation

### Angular compatibility

| Library version | Angular | npm tag |
| --- | --- | --- |
| 0.1.x | 16 to 20 | `ng16` |

All `@oneteme/jquery-*` libraries share the same version number. On Angular 16 to 20, add the `@ng16` tag to the `@oneteme` packages you install and pin `@angular/material` and `@angular/cdk` to your Angular major, for example `npm install @oneteme/jquery-table@ng16 @angular/material@18 @angular/cdk@18`.

Install `@oneteme/jquery-core` and one renderer:

```bash
# ApexCharts (open source)
npm install @oneteme/jquery-core @oneteme/jquery-apexcharts

# Apache ECharts (open source, beta)
npm install @oneteme/jquery-core @oneteme/jquery-echarts

# Highcharts (commercial license required)
npm install @oneteme/jquery-core @oneteme/jquery-highcharts highcharts

# Table component
npm install @oneteme/jquery-core @oneteme/jquery-table

# UI controls for data exploration (organizer)
npm install @oneteme/jquery-core @oneteme/jquery-organizer

# Timeline component (vis-timeline)
npm install @oneteme/jquery-core @oneteme/jquery-organizer @oneteme/jquery-timeline vis-timeline vis-data
```

---

## Development Setup

```bash
git clone https://github.com/oneteme/jquery-charts.git
cd jquery-charts
npm install
```

Start the demo application:

```bash
npm run start
```

Build a specific library:

```bash
npm run b1   # jquery-highcharts
npm run b2   # jquery-apexcharts
npm run b3   # jquery-table
npm run b4   # jquery-echarts
npm run b5   # jquery-organizer
npm run b6   # jquery-timeline
```

Build all libraries and start the application in watch mode:

```bash
npm run dev
```

---

## Project Structure

```
jquery-charts/
+-- projects/
|   +-- oneteme/
|       +-- jquery-core/         # Shared data model and utilities
|       +-- jquery-apexcharts/   # ApexCharts renderer
|       +-- jquery-highcharts/   # Highcharts renderer
|       +-- jquery-echarts/      # Apache ECharts renderer (beta)
|       +-- jquery-table/        # Angular Material table component
|       +-- jquery-organizer/    # UI controls for data exploration & filtering
|       +-- jquery-timeline/     # vis-timeline wrapper (search, organizer, default theme)
|
+-- src/                         # Demo application
    +-- app/
    |   +-- core/                # Services
    |   +-- data/                # Sample data
    |   +-- pages/               # Demo pages
    |   +-- components/          # Shared components
    +-- assets/
```

---

## Chart Types

| Type | Description |
|------|-------------|
| `bar` | Vertical and horizontal bar charts, stacked, grouped |
| `columnpyramid` | Bar chart with pyramid columns |
| `line` | Line and step charts |
| `area` | Filled area charts |
| `pie` / `donut` | Pie and donut charts |
| `scatter` | Point distribution charts |
| `heatmap` | Color-coded matrix charts |
| `radar` | Multi-variable comparison charts |
| `treemap` | Hierarchical data visualization |
| `funnel` | Sequential flow visualization |
| `range` | Range area and range bar charts |

> Not all types are supported by every renderer. Refer to each package README for details.

---

## Contributing

1. Fork the repository
2. Create a feature branch: `git checkout -b feature/my-feature`
3. Commit your changes following [Conventional Commits](https://www.conventionalcommits.org/)
4. Push and open a Pull Request

---

## License

This project is licensed under the [Apache 2.0 License](LICENSE).

### Third-Party Licenses

- [ApexCharts](https://github.com/apexcharts/apexcharts.js/blob/master/LICENSE) -- MIT License
- [Apache ECharts](https://github.com/apache/echarts/blob/master/LICENSE) -- Apache 2.0 License
- [Highcharts](https://www.highcharts.com/license) -- Commercial license required for commercial use
