/**
 * 主题实例 — 深色与浅色主题的完整 token 值映射。
 */
import type { OcThemeId, OcThemeTokens } from './themeTokens'

export const OC_SHARED_THEME_TOKENS = {
  '--oc-scrollbar-size': '8px',
  '--oc-opacity-disabled': '0.5',
  '--oc-bg-accent': '#1f6f68',
  '--oc-bg-glass-blur': '18px',
  '--oc-bg-glass-filter': 'blur(var(--oc-bg-glass-blur)) saturate(120%)',
  '--oc-overlay-hover': 'linear-gradient(var(--oc-bg-hover), var(--oc-bg-hover))',
  '--oc-overlay-selected': 'linear-gradient(var(--oc-bg-selected), var(--oc-bg-selected))',
  '--oc-overlay-accent': 'linear-gradient(var(--oc-bg-accent-subtle), var(--oc-bg-accent-subtle))',
  '--oc-border-accent': '#1f6f68',
  '--oc-diff-added-border': '#3E9E5F',
  '--oc-diff-removed-border': '#C0442F',
  '--oc-diff-changed-border': 'var(--oc-icon-warning)',
  '--oc-diff-divider': 'color-mix(in srgb, var(--oc-border-strong) 68%, transparent)',
  '--oc-accent': '#1f6f68',
  '--oc-accent-neighbor': '#60A2FF',
  '--oc-accent-fg': '#f4fbfa',
  '--oc-icon-default': 'currentColor',
  '--oc-icon-size-sm': '13px',
  '--oc-icon-size-md': '17px',
  '--oc-icon-size-lg': '22px',
  '--oc-icon-size-display': '44px',
  '--oc-inline-key-height': '18px',
  '--oc-inline-key-padding-inline': '5px',
  '--oc-inline-key-highlight': 'color-mix(in srgb, var(--oc-fg-default) 18%, transparent)',
  '--oc-inline-key-lowlight': 'color-mix(in srgb, var(--oc-border-strong) 46%, transparent)',
  '--oc-inline-key-shadow-offset': '3px',
  '--oc-font-sans': 'system-ui, "Segoe UI Variable Text", "Segoe UI", "PingFang SC", "Microsoft YaHei UI", "Noto Sans CJK SC", "Noto Sans SC", "Source Han Sans SC", sans-serif',
  '--oc-font-mono': '"Cascadia Code", "JetBrains Mono", "SF Mono", "Consolas", "Fira Code", monospace',
  '--oc-font-numeric': '"OpenCard Numeric", "Cascadia Code", "SF Mono", "Consolas", monospace',
  /* 字号阶梯由「设置 → 基础字号」生成（见 foundation/theme.ts），保持五档相对步进。 */
  '--oc-text-xs': '10px',
  '--oc-text-sm': '11px',
  '--oc-text-base': '12px',
  '--oc-text-lg': '13px',
  '--oc-text-xl': '16px',
  '--oc-font-preview-size': '48px',
  /*
   * 间距五档：padding 与 gap 都只取这五档。
   * 2xs 4px 行内紧贴（图标与文字、前缀与输入、点阵）
   * xs  6px 控件之间（同一行的按钮、动作区四边）
   * sm  8px 行与行、字段之间
   * md  12px 区块之间、容器内容区
   * lg  16px 区段之间、页面内容
   */
  '--oc-space-2xs': '4px',
  '--oc-space-xs': '6px',
  '--oc-space-sm': '8px',
  '--oc-space-md': '12px',
  '--oc-space-lg': '16px',
  /* 大区块之间（页面级留白、卡片堆叠）用这一档，避免和 16px 的区段间距混用。 */
  '--oc-space-2xl': '28px',
  /* 层级缩进步进：树的每层缩进、属性编辑器的三级缩进、数据表首列缩进共用。 */
  '--oc-indent-step': '14px',
  /* 控件最小点击尺寸：按 125%/150% 缩放后仍要够大，点得准。 */
  '--oc-size-sm': '24px',
  '--oc-size-md': '30px',
  '--oc-size-lg': '40px',
  '--oc-viewport-status-size': '132px',
  '--oc-color-picker-plane-height': '132px',
  '--oc-color-channel-track-height': '12px',
  '--oc-color-channel-handle-width': '8px',
  '--oc-color-channel-handle-height': '16px',
  '--oc-color-channel-handle-border-width': '2px',
  '--oc-color-channel-handle-border-color': '#FFFFFF',
  '--oc-color-channel-handle-shadow': '0 0 0 1px rgb(0 0 0 / 55%)',
  '--oc-list-max-height-sm': '144px',
  '--oc-content-width-md': '760px',
  '--oc-settings-preview-height-lg': '360px',
  '--oc-settings-preview-height-md': '240px',
  '--oc-settings-preview-shrink-distance': '240px',
  '--oc-settings-preview-glass-opacity-min': '0',
  '--oc-settings-preview-glass-opacity-max': '1',
  '--oc-z-settings-preview': '2',
  '--oc-album-card-min-width': '168px',
  '--oc-album-tile-min-width': '96px',
  '--oc-resource-control-width': '200px',
  '--oc-welcome-cover-tile-width': '168px',
  '--oc-welcome-cover-tile-aspect-ratio': '1 / 1.4142',
  '--oc-welcome-cover-wall-perspective': '900px',
  '--oc-welcome-cover-wall-rotate-x': '6deg',
  '--oc-welcome-cover-wall-rotate-y': '-9deg',
  '--oc-welcome-cover-wall-scale': '1.2',
  '--oc-welcome-cover-wall-blur': '9px',
  '--oc-welcome-cover-wall-opacity': '0.5',
  '--oc-welcome-hero-text-shadow': '0 1px 3px color-mix(in srgb, var(--oc-bg-base) 82%, transparent)',
  '--oc-welcome-background-mask': 'radial-gradient(ellipse at center, #000 0%, #000 52%, transparent 100%)',
  '--oc-welcome-cover-tile-emphasis-opacity': '0.92',
  '--oc-welcome-cover-tile-emphasis-scale': '1.18',
  '--oc-welcome-cover-wall-duration': '240s',
  '--oc-z-shell-floating-control': '10',
  '--oc-z-shell-resize-preview': '20',
  '--oc-z-popover': '100',
  '--oc-z-file-drop': '200',
  '--oc-z-tooltip': '2000',
  '--oc-dialog-width-sm': '380px',
  '--oc-dialog-width-md': '560px',
  '--oc-dialog-width-lg': '800px',
  '--oc-dialog-width-xl': '960px',
  '--oc-dialog-height-sm': '240px',
  '--oc-dialog-height-md': '360px',
  '--oc-dialog-height-lg': '560px',
  '--oc-dialog-height-workspace': '720px',
  '--oc-dialog-max-height': '720px',
  '--oc-dialog-sidebar-width': '320px',
  '--oc-dialog-sidebar-handle-width': '8px',
  /* 直接包住按钮的动作区（弹窗页脚、工具栏、操作条）四边相同的紧凑内边距。 */
  '--oc-action-padding': 'var(--oc-space-xs)',
  '--oc-z-modal': '1000',
  '--oc-z-overlay-toolbar': '3',
  '--oc-viewport-dot-pattern': 'radial-gradient(circle at center, color-mix(in srgb, var(--oc-fg-subtle) 38%, transparent) 1px, transparent 1.25px)',
  '--oc-viewport-dot-size': '18px 18px',
  '--oc-viewport-dot-position': '9px 9px',
  '--oc-viewport-alignment-snap-distance': '8px',
  '--oc-viewport-alignment-snap-release-distance': '12px',
  '--oc-property-row-height': '30px',
  '--oc-property-row-expanded-height': '112px',
  '--oc-sidebar-tree-min-height': '96px',
  '--oc-table-row-height': '34px',
  '--oc-data-grid-key-column-width': '232px',
  '--oc-data-grid-column-width': '260px',
  '--oc-data-grid-column-min-width': '180px',
  '--oc-data-grid-column-max-width': '520px',
  '--oc-data-grid-tail-column-width': '40px',
  '--oc-data-grid-column-resize-step': '16px',
  '--oc-data-grid-preload-block-distance': '240px',
  '--oc-data-grid-preload-inline-distance': '520px',
  '--oc-data-grid-z-sticky-column': '3',
  '--oc-data-grid-z-sticky-header': '4',
  '--oc-data-grid-z-corner': '5',
  '--oc-radius-control': '8px',
  '--oc-radius-surface': '14px',
  '--oc-radius-lg': '20px',
  '--oc-radius-pill': '999px',
  '--oc-border-width': '1px',
  '--oc-duration-quick': '120ms',
  '--oc-duration': '180ms',
  /* 布局位移（侧栏/面板滑动、圆角变化）用的更慢一档。 */
  '--oc-duration-layout': '260ms',
  '--oc-duration-theme': '1200ms',
  '--oc-skeleton-duration': '1200ms',
  '--oc-viewport-status-duration': '1200ms',
  '--oc-overflow-text-duration': '4s',
  '--oc-ease': 'cubic-bezier(0.2, 0, 0, 1)',
} as const satisfies Partial<OcThemeTokens>

const darkTheme: OcThemeTokens = {
  ...OC_SHARED_THEME_TOKENS,
  '--oc-scrollbar-thumb': 'rgba(180, 176, 168, 0.28)',
  '--oc-scrollbar-thumb-hover': 'rgba(200, 196, 188, 0.42)',

  '--oc-bg-base': '#15171a',
  /* 深色底上用更亮一档的青瓷，浅色底上用深一档：同一套色相，两种明度。 */
  '--oc-bg-accent': '#4fb3a8',
  '--oc-accent': '#4fb3a8',
  '--oc-accent-neighbor': '#e0a04a',
  '--oc-accent-fg': '#0f1a19',
  '--oc-border-accent': '#4fb3a8',
  '--oc-data-grid-bg-inherited': 'var(--oc-bg-base)',
  '--oc-bg-surface': '#1c1f23',
  '--oc-bg-block': '#191c20',
  '--oc-bg-raised': '#242830',

  '--oc-bg-hover': 'rgba(233, 230, 223, 0.05)',
  /*
   * 状态叠层：高光/提示一律用 `background-image` 叠在原有底色之上，只有选中/当前才改 `background-color`。
   * `background` 简写会连底色一起替换，选中与高光就会互相覆盖；叠层写法两者可以同时成立。
   */
  '--oc-bg-active': 'rgba(79, 179, 168, 0.20)',
  '--oc-bg-selected': 'rgba(79, 179, 168, 0.13)',

  '--oc-bg-input': '#262a30',

  '--oc-bg-accent-hover': '#63c6bb',
  '--oc-bg-accent-subtle': 'rgba(79, 179, 168, 0.14)',

  '--oc-bg-danger-subtle': 'rgba(224, 100, 79, 0.14)',
  '--oc-bg-warning-subtle': 'rgba(224, 160, 74, 0.14)',
  '--oc-bg-success-subtle': 'rgba(99, 192, 141, 0.14)',

  '--oc-bg-glass': 'rgba(21, 23, 26, 0.82)',
  '--oc-bg-modal-backdrop': 'rgba(10, 11, 13, 0.66)',

  '--oc-border-default': '#2e333a',
  '--oc-border-muted': '#252a30',
  '--oc-border-strong': '#3d444d',
  '--oc-accent-glow': 'rgba(79, 179, 168, 0.26)',

  '--oc-danger': '#e0644f',

  '--oc-fg-default': '#e9e6df',
  '--oc-fg-muted': '#a29c93',
  '--oc-fg-subtle': '#7d7770',
  '--oc-fg-disabled': '#5f5a54',
  '--oc-fg-accent': '#7fcfc4',
  '--oc-fg-success': '#63c08d',
  '--oc-fg-warning': '#e0a04a',
  '--oc-fg-danger': '#e0644f',

  '--oc-icon-muted': '#8b857c',
  '--oc-icon-accent': '#4fb3a8',
  '--oc-icon-success': '#63c08d',
  '--oc-icon-active': 'currentColor',
  '--oc-icon-warning': '#e0a04a',
  '--oc-icon-danger': '#e0644f',

  '--oc-icon-file-opencard': 'oklch(77% 0.16 70)',
  '--oc-icon-file-json': 'oklch(80% 0.14 88)',
  '--oc-icon-file-markdown': 'oklch(68% 0.02 255)',
  '--oc-icon-file-typescript': 'oklch(70% 0.15 255)',
  '--oc-icon-file-javascript': 'oklch(84% 0.17 102)',
  '--oc-icon-file-vue': 'oklch(72% 0.14 160)',
  '--oc-icon-file-html': 'oklch(70% 0.18 36)',
  '--oc-icon-file-css': 'oklch(68% 0.14 245)',
  '--oc-icon-file-image': 'oklch(71% 0.18 305)',
  '--oc-icon-file-config': 'oklch(72% 0.14 170)',
  '--oc-icon-folder': 'oklch(78% 0.15 85)',

  '--oc-icon-block-text': 'oklch(72% 0.14 253)',
  '--oc-icon-block-markdown': 'oklch(71% 0.15 292)',
  '--oc-icon-block-image': 'oklch(71% 0.18 320)',
  '--oc-icon-block-qrcode': 'oklch(76% 0.12 200)',
  '--oc-icon-block-shape': 'oklch(78% 0.14 85)',
  '--oc-icon-block-simple-container': 'oklch(76% 0.17 145)',
  '--oc-icon-block-flow-container': 'oklch(75% 0.15 38)',

  '--oc-shadow-sm': '0 1px 2px rgba(0, 0, 0, 0.32)',
  '--oc-shadow-md': '0 6px 16px rgba(0, 0, 0, 0.36)',
  '--oc-shadow-lg': '0 14px 34px rgba(0, 0, 0, 0.42)',
  '--oc-shadow-xl': '0 24px 60px rgba(0, 0, 0, 0.5)',

  '--oc-focus-ring': '0 0 0 2px rgba(79, 179, 168, 0.45)',
}

const lightTheme: OcThemeTokens = {
  ...OC_SHARED_THEME_TOKENS,
  '--oc-scrollbar-thumb': 'rgba(107, 102, 96, 0.28)',
  '--oc-scrollbar-thumb-hover': 'rgba(80, 74, 68, 0.44)',

  '--oc-bg-base': '#f4f2ed',
  '--oc-accent-neighbor': '#c2740b',
  '--oc-data-grid-bg-inherited': 'var(--oc-bg-base)',
  '--oc-bg-surface': '#ffffff',
  '--oc-bg-block': '#faf8f4',
  '--oc-bg-raised': '#f0ede6',

  '--oc-bg-hover': 'rgba(35, 33, 30, 0.05)',
  '--oc-bg-active': 'rgba(31, 111, 104, 0.16)',
  '--oc-bg-selected': 'rgba(31, 111, 104, 0.10)',

  '--oc-bg-input': '#ffffff',

  '--oc-bg-accent-hover': '#185b55',
  '--oc-bg-accent-subtle': 'rgba(31, 111, 104, 0.10)',

  '--oc-bg-danger-subtle': 'rgba(179, 64, 47, 0.10)',
  '--oc-bg-warning-subtle': 'rgba(169, 114, 13, 0.10)',
  '--oc-bg-success-subtle': 'rgba(46, 125, 79, 0.10)',

  '--oc-bg-glass': 'rgba(250, 248, 244, 0.72)',
  '--oc-bg-modal-backdrop': 'rgba(35, 33, 30, 0.38)',

  '--oc-border-default': '#e5e0d6',
  '--oc-border-muted': '#efece4',
  '--oc-border-strong': '#d6d0c2',
  '--oc-accent-glow': 'rgba(31, 111, 104, 0.28)',

  '--oc-danger': '#b3402f',

  '--oc-fg-default': '#23211e',
  '--oc-fg-muted': '#6b6660',
  '--oc-fg-subtle': '#98918a',
  '--oc-fg-disabled': '#b6b0a8',
  '--oc-fg-accent': '#155a54',
  '--oc-fg-success': '#2e7d4f',
  '--oc-fg-warning': '#a9720d',
  '--oc-fg-danger': '#b3402f',

  '--oc-icon-muted': '#8b857c',
  '--oc-icon-accent': '#1f6f68',
  '--oc-icon-success': '#2e7d4f',
  '--oc-icon-active': 'currentColor',
  '--oc-icon-warning': '#a9720d',
  '--oc-icon-danger': '#b3402f',

  '--oc-icon-file-opencard': 'oklch(74% 0.125 65)',
  '--oc-icon-file-json': 'oklch(76% 0.11 85)',
  '--oc-icon-file-markdown': 'oklch(70% 0.028 265)',
  '--oc-icon-file-typescript': 'oklch(67% 0.165 260)',
  '--oc-icon-file-javascript': 'oklch(77% 0.12 100)',
  '--oc-icon-file-vue': 'oklch(70% 0.11 158)',
  '--oc-icon-file-html': 'oklch(70% 0.155 34)',
  '--oc-icon-file-css': 'oklch(68% 0.13 250)',
  '--oc-icon-file-image': 'oklch(70% 0.185 305)',
  '--oc-icon-file-config': 'oklch(69% 0.093 175)',
  '--oc-icon-folder': 'oklch(77% 0.14 85)',

  '--oc-icon-block-text': 'oklch(70% 0.18 263)',
  '--oc-icon-block-markdown': 'oklch(69% 0.18 290)',
  '--oc-icon-block-image': 'oklch(71% 0.2 320)',
  '--oc-icon-block-qrcode': 'oklch(71% 0.088 200)',
  '--oc-icon-block-shape': 'oklch(73% 0.1 75)',
  '--oc-icon-block-simple-container': 'oklch(69% 0.14 145)',
  '--oc-icon-block-flow-container': 'oklch(72% 0.155 38)',

  '--oc-shadow-sm': '0 1px 2px rgba(35, 33, 30, 0.08)',
  '--oc-shadow-md': '0 6px 16px rgba(35, 33, 30, 0.12)',
  '--oc-shadow-lg': '0 14px 34px rgba(35, 33, 30, 0.16)',
  '--oc-shadow-xl': '0 24px 60px rgba(35, 33, 30, 0.18)',

  '--oc-focus-ring': '0 0 0 2px rgba(31, 111, 104, 0.45)',
}

export const DEFAULT_OC_THEME: OcThemeId = 'dark'

export const OC_THEME_REGISTRY: Record<OcThemeId, OcThemeTokens> = {
  dark: darkTheme,
  light: lightTheme,
}
