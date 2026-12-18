---
version: alpha
name: Zeno
description: >-
  The design system of Zeno (powered by ZingoLib), the shielded Zcash desktop
  wallet. It pairs a luminous pearl-alabaster optical atmosphere with a 3-tier
  Liquid Glass material system, crisp architectural typography in Google Sans
  Flex and Google Sans Code, borderless Swiss horological telemetry (zero
  rounded-full pastel status pills), and smoked-obsidian optical glass islands
  for Nym Mixnet and shielded ZNS cryptographic flows.
# Values mirror src/theme/tokens.css; src/theme/tokens.test.ts fails when
# the two disagree.
colors:
  # Surfaces
  bgCanvas: "#EEF2F8"
  bgSurface: "#F7F9FD"
  bgChrome: "#EDF1F8"
  bottomSheetBorder: "#0F172A1A"
  borderFocus: "#0F172A33"
  borderSubtle: "#0F172A12"
  bgScrim: "#0D11173D"
  # Text and neutrals
  fgDefault: "#0D1117"
  fgMuted: "#525B6B"
  fgOptionIcon: "#525B6B"
  borderMuted: "#C4CBD8"
  bgMuted: "#E6EBF3"
  bgMutedSubtle: "#0F172A0A"
  # Accent
  fgAccent: "#0D7A56"
  borderAccent: "#0D7A5638"
  bgAccent: "#0E1118"
  bgAccentSubtle: "#0D7A5612"
  fgOnAccent: "#FFFFFF"
  fgAccentDisabled: "#959DAB"
  borderAccentDisabled: "#0F172A14"
  bgAccentDisabled: "#E9EDF4"
  # Status
  fgSyncing: "#9A6008"
  borderSyncing: "#9A600838"
  fgScanPending: "#0D7A56"
  fgWarning: "#9A6008"
  borderWarning: "#B4530938"
  bgWarning: "#FFFBEB"
  bgWarningSubtle: "#B4530914"
  fgDanger: "#B91C2E"
  borderDanger: "#B91C2E3D"
  bgDanger: "#B91C2E"
  bgDangerSubtle: "#B91C2E12"
  # Special roles
  fgViewOnly: "#2563EB"
  bgViewOnlySubtle: "#2563EB12"
  bgNym: "#0E1118"
  fgNym: "#0D7A56"
  bgNymSubtle: "#0D7A5612"
  bgSwitchNym: "#0D7A56"
  bgSwitchNymDeep: "#095C40"
  # Switch
  bgSwitchOff: "#CBD0DA"
  bgSwitchOnDeep: "#095C40"
  fgSwitchThumb: "#FFFFFF"
  # Price moves
  fgPriceUp: "#0D7A56"
  fgPriceDown: "#B91C2E"
  # Pools
  fgOrchard: "#0F6B7A"
  borderOrchard: "#0F6B7A30"
  bgOrchard: "#EFF9FB"
  fgSapling: "#1D7344"
  borderSapling: "#1D734430"
  bgSapling: "#F0FAF4"
  fgIronwood: "#8A5A1A"
  borderIronwood: "#8A5A1A30"
  bgIronwood: "#FCF7EE"
  fgTransparent: "#9A6008"
  bgTransparent: "#B4530912"
  # Brand and fixed colours
  bgSproutPot: "#8A5A1A"
  fgSwapKitMark: "#0D1117"
  fgQrInk: "#0D1117"
  bgQrPaper: "#FFFFFF"
  # Categories (contact avatars, chart series, ZNS identity)
  fgCategory1: "#0D7A56"
  bgCategory1: "#0D7A5614"
  fgCategory2: "#2563EB"
  bgCategory2: "#2563EB14"
  fgCategory3: "#9A6008"
  bgCategory3: "#9A600814"
  fgCategory4: "#B91C2E"
  bgCategory4: "#B91C2E14"
  fgCategory5: "#3B49DF"
  bgCategory5: "#3B49DF12"
glass:
  canvasGradient: "linear-gradient(142deg, #E8EEF6 0%, #F4F7FC 38%, #EDF1F8 68%, #E3EAF4 100%)"
  causticCool: "rgba(102, 140, 226, 0.18)"
  causticWarm: "rgba(222, 194, 154, 0.18)"
  causticPearl: "rgba(255, 255, 255, 0.90)"
  chromeBg: "linear-gradient(160deg, rgba(255, 255, 255, 0.78) 0%, rgba(244, 248, 255, 0.56) 100%)"
  chromeBlur: "blur(20px) saturate(165%)"
  chromeBorder: "rgba(255, 255, 255, 0.84)"
  chromeShadow: "inset 0 1px 0 rgba(255, 255, 255, 0.96), inset 0 -1px 0 rgba(15, 23, 42, 0.04), 0 16px 40px -12px rgba(15, 23, 42, 0.09), 0 2px 6px rgba(15, 23, 42, 0.04)"
  vaultBg: "linear-gradient(160deg, rgba(255, 255, 255, 0.74) 0%, rgba(247, 250, 255, 0.58) 100%)"
  vaultBlur: "blur(18px) saturate(165%)"
  vaultBorder: "rgba(255, 255, 255, 0.88)"
  vaultShadow: "inset 0 1px 0 rgba(255, 255, 255, 0.98), inset 0 -1px 0 rgba(15, 23, 42, 0.05), 0 0 0 1px rgba(15, 23, 42, 0.05), 0 20px 50px -14px rgba(15, 23, 42, 0.11), 0 2px 8px rgba(15, 23, 42, 0.04)"
  sheetBg: "linear-gradient(162deg, rgba(255, 255, 255, 0.88) 0%, rgba(246, 249, 255, 0.76) 100%)"
  sheetShadow: "inset 0 1px 0 rgba(255, 255, 255, 0.98), 0 0 0 1px rgba(15, 23, 42, 0.06), 0 28px 72px -12px rgba(15, 23, 42, 0.18), 0 4px 16px rgba(15, 23, 42, 0.06)"
  insetBg: "linear-gradient(180deg, rgba(241, 245, 252, 0.64) 0%, rgba(248, 250, 255, 0.48) 100%)"
  hairline: "rgba(15, 23, 42, 0.075)"
  specularEdge: "linear-gradient(90deg, rgba(255, 255, 255, 0) 0%, rgba(255, 255, 255, 0.96) 28%, rgba(255, 255, 255, 0.96) 72%, rgba(255, 255, 255, 0) 100%)"
  hoverBg: "linear-gradient(160deg, rgba(255, 255, 255, 0.88) 0%, rgba(248, 251, 255, 0.72) 100%)"
  hoverShadow: "inset 0 1px 0 rgba(255, 255, 255, 1), 0 0 0 1px rgba(15, 23, 42, 0.07), 0 22px 54px -12px rgba(15, 23, 42, 0.13), 0 3px 10px rgba(15, 23, 42, 0.05)"
  obsidianBg: "linear-gradient(155deg, rgba(13, 17, 25, 0.95) 0%, rgba(21, 27, 39, 0.90) 100%)"
  obsidianBlur: "blur(14px) saturate(150%)"
  obsidianBorder: "rgba(255, 255, 255, 0.14)"
  obsidianShadow: "inset 0 1px 0 rgba(255, 255, 255, 0.18), inset 0 -1px 0 rgba(0, 0, 0, 0.35), 0 18px 40px -10px rgba(10, 14, 24, 0.42), 0 2px 8px rgba(10, 14, 24, 0.24)"
  obsidianFg: "#F4F7FC"
  obsidianMuted: "rgba(226, 232, 244, 0.68)"
  dangerBg: "linear-gradient(160deg, rgba(255, 245, 246, 0.88) 0%, rgba(254, 234, 237, 0.72) 100%)"
  dangerBorder: "rgba(185, 28, 46, 0.28)"
  dangerFg: "#9F1224"
  dangerShadow: "inset 0 1px 0 rgba(255, 255, 255, 0.92), 0 12px 30px -10px rgba(159, 18, 36, 0.14)"
  warningBg: "linear-gradient(160deg, rgba(255, 251, 242, 0.84) 0%, rgba(252, 243, 224, 0.68) 100%)"
  warningBorder: "rgba(180, 118, 28, 0.24)"
  warningShadow: "inset 0 1px 0 rgba(255, 255, 255, 0.94), 0 10px 26px -10px rgba(154, 96, 8, 0.09)"
  facetBg: "linear-gradient(180deg, rgba(255, 255, 255, 0.82) 0%, rgba(242, 246, 253, 0.58) 100%)"
  facetBorder: "rgba(15, 23, 42, 0.09)"
  facetShadow: "inset 0 1px 0 rgba(255, 255, 255, 0.94), 0 1px 2px rgba(15, 23, 42, 0.04)"
fonts:
  sans: "\"Google Sans Flex\", -apple-system, BlinkMacSystemFont, \"Segoe UI\", system-ui, sans-serif"
  mono: "\"Google Sans Code\", \"SF Mono\", ui-monospace, Menlo, Consolas, monospace"
typography:
  2xs: { fontSize: "11px", lineHeight: "16px" }
  xs: { fontSize: "12px", lineHeight: "16px" }
  sm: { fontSize: "13px", lineHeight: "18px" }
  body: { fontSize: "14px", lineHeight: "20px" }
  md: { fontSize: "16px", lineHeight: "22px" }
  lg: { fontSize: "18px", lineHeight: "24px" }
  xl: { fontSize: "22px", lineHeight: "28px" }
  2xl: { fontSize: "28px", lineHeight: "34px" }
  hero: { fontSize: "36px", lineHeight: "40px" }
weights:
  regular: "400"
  semibold: "500"
  bold: "600"
spacing:
  4: "4px"
  8: "8px"
  12: "12px"
  16: "16px"
  20: "20px"
  24: "24px"
  32: "32px"
  48: "48px"
rounded:
  xs: "4px"
  sm: "8px"
  md: "12px"
  lg: "16px"
  pill: "999px"
sizes:
  menuBarHeight: "36px"
  controlHeight: "38px"
  controlHeightSm: "32px"
  contentMax: "1120px"
  sidebarWidth: "260px"
  walletPanelWidth: "360px"
  sidebarRailWidth: "68px"
  canvasPadY: "20px"
  canvasPadX: "24px"
  iconSm: "14px"
  iconMd: "16px"
  iconLg: "20px"
  iconStroke: "1.65"
  modalWidth: "480px"
  drawerWidth: "400px"
  summaryWidth: "306px"
  addressListWidth: "322px"
  addressListHeight: "262px"
  qrColumnWidth: "188px"
  routesWidth: "338px"
  contactFormWidth: "334px"
  settingsNavWidth: "210px"
  insightDonutWidth: "340px"
  fullScreenCardWidth: "440px"
  fullScreenWideWidth: "460px"
  modalWideWidth: "520px"
  serverListHeight: "140px"
  serverModalListHeight: "260px"
  contactPickerHeight: "320px"
  scanPreviewHeight: "320px"
  mixnetDetailsHeight: "420px"
  syncAllListHeight: "260px"
  modalLargeWidth: "580px"
  migrationPoolSize: "96px"
  migrationDoneSize: "72px"
  migrationStateSize: "54px"
  migrationNoteSize: "52px"
  migrationPhaseHeight: "76px"
  migrationListHeight: "260px"
  seedTileSize: "36px"
  seedSlotFieldHeight: "58px"
  seedDoneSize: "72px"
  avatarMediumSize: "36px"
  insightBarHeight: "5px"
  tooltipWidth: "280px"
  progressHeight: "3px"
  shadowOverlay: "0 28px 72px -12px rgba(15, 23, 42, 0.16), 0 4px 16px rgba(15, 23, 42, 0.06)"
motion:
  durationInstant: "120ms"
  durationFast: "140ms"
  durationBase: "200ms"
  durationDrawer: "220ms"
  durationExpand: "240ms"
  durationMedium: "260ms"
  easeEmphasized: "cubic-bezier(0.2, 0, 0, 1)"
  easeStandard: "cubic-bezier(0.4, 0, 0.2, 1)"
  easeOut: "cubic-bezier(0.22, 1, 0.36, 1)"
  easeIn: "cubic-bezier(0.4, 0, 1, 1)"
  easeLinear: "linear"
focus:
  ring: "#2563EB"
  ringWidth: "2px"
  ringOffset: "2px"
---

## Overview

Zingo PC is dark and calm: deep blue surfaces, one green accent, and colour
used for meaning, never for decoration. It is the same system as
zingo-mobile, sized for a desktop window (default 1350 × 700, minimum
1150 × 600) and driven by mouse and keyboard.

The redesign changes how the app looks, not what it does. Every feature of
a screen stays when the screen is redesigned.

## How the system governs the UI

`src/theme/tokens.css`, the shared components and this file govern every UI
change, as zingo-adrs record 0023 sets for zingo-mobile.

1. A prototype gives the layout, the content and the flow. Each of its
   values maps to the nearest token, type size or component.
2. A token keeps its value unless the designer changes it. Colours change
   in zingo-mobile first, since both apps share them.
3. A value or a variant the system lacks goes into `tokens.css`, or into the
   shared component as a variant, before a screen uses it. This file changes
   in the same commit.
4. Departures from the system are listed under Exceptions, each one approved
   by the designer.

## Liquid Glass Material System (`src/theme/liquid-glass.css`)

Zeno uses a disciplined 3-tier optical Liquid Glass hierarchy layered over a
luminous pearl-alabaster architectural atmosphere (`.zeno-backdrop`) and the
cursor-reactive `MixnetField` optical refraction canvas:

- **Tier 1 — `.zeno-glass-chrome`:** Floating Sidebar, Top Liquid Menu Bar
  (`--menu-bar-height: 36px`), and Wallet Bar (`blur(28px) saturate(185%)`,
  luminous top specular rim, crisp white optical edge).
- **Tier 2 — `.zeno-glass-vault` & `.zeno-glass-sheet`:** Hero Balance Vault,
  workspace split panels, Modals, Verification Cards, Drawers, and Dropdown
  Menus (`blur(32px) saturate(195%)`, hairline top light-edge sheen, refined
  `--glass-hairline` inner dividers).
- **Tier 3 — `.zeno-glass-obsidian`:** Targeted cryptographic islands ONLY
  (Mixnet Ready dock, Canonical Shielded Memo strips, Primary CTAs). Smoked
  sapphire-obsidian optical glass with crisp inner top light rim.
- **Anti-Slop Telemetry & Micro-Facets:** Rounded-full pastel status pills are
  forbidden. Status states (`StatusPill` / `.zeno-status-inline`) render as
  borderless Swiss horological telemetry (5px solid optical dot + crisp ink,
  zero capsule border, zero pastel fill). Structural tags (`Badge` /
  `.zeno-facet`) render as sharp 6px frosted glass micro-facets with subtle
  specular edges.
- **Semantic Guardrails:** `.zeno-glass-danger` (translucent crimson-pearl
  frosted glass, `#9F1224` ink) for critical security guardrails such as
  Address Mismatch; `.zeno-glass-warning` (warm brushed-champagne frosted
  glass) for calm notices such as seed backup reminders.

## Colors

Names are mobile's roles in kebab case: `bgCanvas` is `--bg-canvas`.

- **Surfaces.** `bg-canvas` is the window; `bg-surface` holds cards, panels
  and modals; `bottom-sheet-border` is the edge of a card or field at rest;
  `border-subtle` is the hairline between rows inside a card; `bg-scrim`
  dims the window behind a modal.
- **Text.** `fg-default` for text people read, `fg-muted` for labels,
  captions and secondary text. `fg-muted` passes WCAG AA (4.5:1) on every
  dark background.
- **Accent.** The one green: the main action, success, selection. Text on a
  filled accent, danger or Nym button is `fg-on-accent`.
- **Status.** `fg-syncing` while scanning, `fg-warning` for pending and
  attention, `fg-danger` for errors and destructive actions only.
- **Nym.** `bg-nym` / `fg-nym` say that something travels over the Nym
  mixnet, and nothing else. See the `nym` button below.
- **Pools.** Orchard, Sapling, Ironwood and Transparent each keep their own
  `fg-`, `border-` and `bg-` set wherever a pool is named.
- **Categories.** `fg-category-1` to `5` colour contact avatars and chart
  series. A contact keeps its category for life.
- **Fixed colours.** A QR code is `fg-qr-ink` on `bg-qr-paper`, whatever the
  theme.

## Typography

The system's own faces: `--font-sans` for text and `--font-mono` for
addresses, transaction ids and keys. Every figure uses
`font-variant-numeric: tabular-nums`.

Nine sizes, each with its line height (`--text-*`, `--leading-*`):

| Token | Size | Use |
| --- | --- | --- |
| `hero` | 36 | The total balance |
| `2xl` | 28 | The amount in a modal's hero |
| `xl` | 22 | A view's title |
| `lg` | 18 | A section heading, the lock screen |
| `md` | 16 | A card's title, a progress title |
| `body` | 14 | Body text and buttons: the default |
| `sm` | 13 | Row titles and inputs |
| `xs` | 12 | Captions, metadata, tables |
| `2xs` | 11 | Tags, badges, monospace ids |

Weights are 400, 600 and 700 only.

## Layout

- Spacing uses `--space-4` to `--space-32`, mobile's scale, plus
  `--space-48` between desktop sections. A value between steps maps to the
  nearest one.
- The canvas has `--canvas-pad-y` × `--canvas-pad-x` around its content,
  and content stops at `--content-max`.
- Controls (buttons, fields, selects) are `--control-height` tall; small
  buttons and icon buttons are `--control-height-sm`.
- Buttons and fields take their natural width; they never stretch to fill
  a row.

### App frame

The sidebar (`--sidebar-width`, `--bg-surface`) holds, top to bottom: the
brand and the fold button, the wallet switcher, the screen links, and the
status block (server, Nym). The switcher's wallet list floats `--wallet-panel-width`
wide over the sidebar's edge and the screen beside it. Folded it is `--sidebar-rail-width` and
shows icons only; every name moves to the tooltip and the accessible name.
The main column holds the background-sync strip over the screen, and only
the screen scrolls.

- The active link carries an accent bar at its left edge and an accent icon.
- A status button is neutral, `warn` (amber) or `err` (red); the dot carries
  the colour and the button's frame repeats it.

## Shapes

- `--radius-xs` (4): checkboxes.
- `--radius-sm` (8): tags, icon tiles, small fields, menu items.
- `--radius-md` (12): fields, rows, banners, inner cards.
- `--radius-lg` (16): cards and modals. Desktop only; mobile's sheets use
  their own 28.
- `--radius-pill`: buttons, chips, avatars, toggles.

## Icons

Lucide, through `lucide-react`, drawn by `src/components/ui/Icon.tsx` with a
stroke of `--icon-stroke` (1.85) at every size. Redesigned screens use the
token sizes `sm` (14), `md` (16) and `token-lg` (20). An icon with a `title`
is named for screen readers and shows it as a tooltip; without one it is
decorative.

## Components

### Button hierarchy

- `primary`: the main action. One per view or modal footer.
- `secondary`: a real alternative, one per group, never stacked.
- `quiet`: Back, Cancel, Close, Not now, Skip.
- `text`: an inline link that moves forward. Never Back or Cancel.
- `danger` / `dangerText`: destructive actions only.
- `nym`: only on an action that travels over Nym, and only while Nym is on
  for the session: Send, Shield, the Orchard migration and the swap deposit
  when selling ZEC. With Nym off the same action is `primary`. While Nym
  connects or retries it stays `nym`, disabled, with the route under it.
  Turning Nym on, swap quotes and buying ZEC are never `nym`.

`src/components/ui/Button.tsx` draws them all, at `regular` or `small`
(banners, rows, toolbars), with an optional leading icon and a `busy`
state that shows a spinner and waits. A filled button that is disabled
turns `bg-accent-disabled`. `IconButton` is the round, borderless button
with one icon; its `label` is required and shows as its tooltip.

### Fields

`TextField`, `TextArea` and `Select` share one frame: a label above (with
an optional aside on its right, such as a link or a count), the control,
and a help line below. The control sits on `bg-canvas` with a
`radius-md` edge, `--control-height` tall.

- The edge is `bottom-sheet-border` at rest and `border-focus` in focus,
  `border-accent` when the content is valid and `border-danger` when it is
  not. The help line takes the same tone, and `warning` colours only the
  help line.
- `mono` sets addresses, keys and ids in `--font-mono`.
- `trailing` puts up to three `IconButton`s inside the field, on its right
  (paste, scan, contacts).
- `Select` is the system's own select, drawn as a field.

`Checkbox` and `Radio` carry their label, and the whole line toggles them.
`Switch` is an on/off setting: `accent` for settings, `nym` for the
session's Nym switch only.

### Surfaces and status

- `Card` is a panel on `bg-surface` with a `radius-lg` edge; `Inset` is a
  block inside it on `bg-canvas` (detail rows, a memo, an amount).
- `ListRow` is one line of a list: leading mark, title and subtitle,
  trailing column. With an action it is a button that highlights on hover.
- `Badge` (square corners) says what a thing is: Fully shielded, Contact,
  ZNS. `StatusPill` (round) says a state that changes: Confirmed, Pending,
  Failed. Both take a tone: accent, warning, danger, muted, nym, viewOnly,
  transparent, contact (category 2) or zns (category 5).
- `AlertBanner` is a notice inside a view. `warning` sits on `bg-warning`,
  `danger` on `bg-danger-subtle` and is announced as an alert, `info` on
  `bg-muted-subtle`.
- `EmptyState` is what a list shows with nothing in it. `Skeleton` holds
  the place of loading content.
- `Avatar` is a round mark, 32, 36 (`--avatar-medium-size`, a ranked
  list's rows) or 48: contacts take their category colour and their first
  letter, transactions a neutral icon, or danger when failed, network fees
  warning, with an optional corner mark (the other asset of a swap). A mark
  that is not a letter (`#`, `+3`) goes in as its text.
- `Chip` is a pill that picks one of a few presets, each its own button:
  a chart's range. The one on is accent.

### Overlays and progress

- `Modal` is a dialog in the middle of the window, `--modal-width` wide;
  `Drawer` slides in from the right, `--drawer-width` wide. Both sit on
  `bg-surface` over `bg-scrim`, cast `--shadow-overlay`, are named by
  their title (a state that heads itself, as the send progress, goes
  without one and names the dialog by `label`), close from an X, Escape or the scrim, and take a footer:
  quiet Cancel first, the main action last. While an action runs they are
  not `dismissible`: no X, no Escape.
- `InfoTip` is an info button whose explanation shows while it is hovered
  or focused, up to `--tooltip-width`. A plain hint on a control uses its
  `title`.
- `ProgressBar` (`--progress-height`) shows a share: `syncing` while it
  scans, `accent` when done. `ProgressRing` is the round one at 16, 20 or
  32, and spins when the value is unknown.
- `StepIndicator` lists the steps of a running action, such as the send
  progress: done, now, to do or failed.

### Inventory

Every component lives in `src/components/ui`: Icon, Button, IconButton,
TextField, TextArea, Select, Checkbox, Radio, Switch, Card, Inset, ListRow,
Badge, StatusPill, AlertBanner, EmptyState, Skeleton, Avatar, Chip, Screen, Segmented,
DetailList, DetailRow, Modal,
Drawer, InfoTip, ProgressBar, ProgressRing and StepIndicator. A screen uses
these; a piece the list lacks lands here first.

## Motion

Durations and curves are mobile's `motion.ts`, plus three desktop-only
durations:

- `--duration-instant` (120): hover, focus and icon state.
- `--duration-fast` (140): tooltips, toasts, switches.
- `--duration-base` (200): modals in and out.
- `--duration-drawer` (220): side drawers.
- `--duration-expand` (240): expanding sections.
- `--duration-medium` (260): larger moves inside a view.
- Curves: `--ease-emphasized` for state and layout, `--ease-out` for
  surfaces coming in, `--ease-in` for surfaces leaving, `--ease-standard`
  for small moves, `--ease-linear` for spinners and countdowns.

Every transition uses these tokens. With `prefers-reduced-motion`, motion
drops to a cut.

## Keyboard

Every control shows `--focus-ring` when it has keyboard focus
(`:focus-visible`). Mouse clicks show no ring.

`Ctrl+Shift+B` (`⌘⇧B`) folds and unfolds the sidebar, for the session only.
`Ctrl+B` stays Background Sync.

## Language

The UI ships in English (default), Spanish, Portuguese, Russian and
Turkish through i18n-js, as zingo-mobile does. `src/i18n/I18nProvider.tsx`
picks the saved language, else the first system language the app speaks,
else English; `useI18n()` from `src/i18n/i18n.tsx` gives `t`, `language` and
`setLanguage`. Tests render with `StaticI18n` (English, nothing saved).

- Strings live in `src/i18n/translations/<lang>.json` under mobile's keys. A
  string mobile already has keeps its key and takes mobile's text in all
  five languages; only strings mobile lacks are written here.
- A key missing in a language shows the English text.
- Each screen pull request moves its strings into these files.

## Exceptions

None yet.

## Known gaps

The app frame, the Dashboard, Send, Receive, History, Swap (form, review, deposit, detail and asset picker), Messages, the Address Book, Settings, the Dashboard's extras (discreet mode, Customize, quick panels), Financial Insight, the start and lock screens, Add wallet with its settings and delete dialogs, Pay URI, and Sync all with its banner, the Orchard → Ironwood migration, and the seed backup with its seed dialog are done. Send's summary sits
in a column `--summary-width` wide beside the recipients; Receive's address list in one
`--address-list-width` wide, at most `--address-list-height` tall, beside the open address,
whose QR takes `--qr-column-width`; Swap's routes in one `--routes-width` wide beside the
swap; the Address Book's form in one `--contact-form-width` wide beside the list; Settings' tabs in a column `--settings-nav-width` wide beside the open tab; Insight's donut card in one `--insight-donut-width` wide beside the recipients, under the activity chart, each recipient's share a bar `--insight-bar-height` tall; the start and lock screens' card is `--full-screen-card-width` wide, `--full-screen-wide-width` for a fatal error; Add wallet is a `--modal-wide-width` modal whose server list scrolls past `--server-list-height`; the Server panel's list scrolls past `--server-modal-list-height`; the contact picker's contacts past `--contact-picker-height`; the QR scanner's camera preview is at most `--scan-preview-height` tall; the Nym technical details scroll past `--mixnet-details-height`; Sync all's wallet list scrolls past `--sync-all-list-height`; the migration is a `--modal-large-width` modal whose pools are `--migration-pool-size` tiles, its phase art `--migration-note-size` notes in rows `--migration-phase-height` tall, its state marks `--migration-state-size` (`--migration-done-size` when done), and its batch list scrolls past `--migration-list-height`; the seed backup lists its facts beside `--seed-tile-size` tiles, takes each word in a `--seed-slot-field-height` field and ends on a `--seed-done-size` mark. Strings shared with screens not
yet redesigned stay in English until those land: the swap status
(`swapRowLabel`), the slippage descriptions, the hash and tracker labels, the fee types, the shield reason,
the send route (`describeSendRoute`) and what `src/swap` writes itself (quote errors,
providers' reasons, the rate-limit countdown). Every screen keeps its current styles (`Global.css`
variables, now pointing at the tokens; English-only text; icons at relative
sizes `base`, `lg`, `2x`, `3x`; no canvas padding) until its redesign lands. Each redesign pull request moves its screen onto the
tokens and removes it from this list. The native menu stays in English for
now.

## Changing the system

Change the token in `src/theme/tokens.css` and the front matter of this
file in the same commit; a colour changes in zingo-mobile first. The test
`src/theme/tokens.test.ts` compares both.
