import React, { useCallback, useContext, useEffect, useMemo, useRef, useState } from "react";
import { Check, ChevronRight } from "lucide-react";
import type { AppMenuItem } from "../../electron-api";
import { I18nContext } from "../../i18n/i18n";
import styles from "./LiquidMenuBar.module.css";

export const LIQUID_MENU_BAR_HEIGHT = 36;

export interface LiquidMenuBarProps {
  /** Active wallet chain name (e.g. "main", "test", "regtest") for quiet right-edge telemetry. */
  chainName?: string;
  /** Whether the Nym Mixnet transport is currently ready. */
  mixnetReady?: boolean;
  /** Optional explicit menu items override (primarily for tests or standalone previews). */
  items?: AppMenuItem[];
  /** Optional platform override (defaults to window.electronAPI?.platform). */
  platform?: string;
}

const DEFAULT_LABELS: Record<string, string> = {
  file: "File",
  quit: "Quit",
  wallet: "Wallet",
  "add-wallet": "Add new Wallet",
  seed: "Wallet Seed Phrase / Viewing Key",
  "wallet-settings": "Wallet Settings",
  rescan: "Rescan Wallet",
  "delete-wallet": "Delete Wallet",
  "pay-uri": "Pay URI",
  shield: "Shield",
  "sync-all": "Sync all Wallets",
  insight: "Financial Insight",
  settings: "Settings",
  "open-settings": "Settings…",
  currency: "Select Currency",
  language: "Language",
  nym: "Nym Mixnet",
  explorers: "Block Explorers",
  security: "App Security",
  "background-sync": "Background Sync",
  help: "Help",
  about: "About Zingo PC",
  "check-updates": "Check github.com for updates",
  "report-bug": "Report a bug…",
};

function stripMnemonic(label: string): string {
  return label.replace(/&(.)/g, (_m, ch: string) => (ch === "&" ? "&" : ch));
}

export function formatAccelerator(accel?: string | null): string | null {
  if (!accel || !accel.trim()) return null;
  return accel
    .replace(/CommandOrControl/g, "Ctrl")
    .replace(/CmdOrCtrl/g, "Ctrl")
    .replace(/\bComma\b/g, ",")
    .replace(/\bPeriod\b/g, ".");
}

function buildFallbackMenu(translate?: (key: string) => string): AppMenuItem[] {
  const label = (key: string): string => {
    if (translate) {
      const translated = translate(`menu.${key}`);
      if (translated && !translated.startsWith("[missing")) {
        return stripMnemonic(translated);
      }
    }
    return DEFAULT_LABELS[key] ?? key;
  };

  return [
    {
      id: "file",
      label: label("file"),
      type: "submenu",
      enabled: true,
      submenu: [
        { id: "file.quit", label: label("quit"), type: "normal", accelerator: "Ctrl+Q", enabled: true },
      ],
    },
    {
      id: "wallet",
      label: label("wallet"),
      type: "submenu",
      enabled: true,
      submenu: [
        {
          id: "wallet.add-wallet",
          label: label("add-wallet"),
          type: "normal",
          accelerator: "Ctrl+Shift+N",
          enabled: true,
        },
        { id: "wallet.sep-1", label: "", type: "separator", enabled: false },
        { id: "wallet.seed", label: label("seed"), type: "normal", accelerator: "Ctrl+Shift+K", enabled: true },
        {
          id: "wallet.wallet-settings",
          label: label("wallet-settings"),
          type: "normal",
          accelerator: "Ctrl+Shift+W",
          enabled: true,
        },
        { id: "wallet.rescan", label: label("rescan"), type: "normal", accelerator: "Ctrl+Shift+R", enabled: true },
        {
          id: "wallet.delete-wallet",
          label: label("delete-wallet"),
          type: "normal",
          accelerator: "Ctrl+Shift+D",
          enabled: true,
        },
        { id: "wallet.sep-2", label: "", type: "separator", enabled: false },
        { id: "wallet.pay-uri", label: label("pay-uri"), type: "normal", accelerator: "Ctrl+Shift+P", enabled: true },
        { id: "wallet.shield", label: label("shield"), type: "normal", accelerator: "Ctrl+Shift+H", enabled: true },
        { id: "wallet.sync-all", label: label("sync-all"), type: "normal", accelerator: "Ctrl+Shift+Y", enabled: true },
        { id: "wallet.insight", label: label("insight"), type: "normal", accelerator: "Ctrl+Shift+F", enabled: true },
      ],
    },
    {
      id: "settings",
      label: label("settings"),
      type: "submenu",
      enabled: true,
      submenu: [
        {
          id: "settings.open-settings",
          label: label("open-settings"),
          type: "normal",
          accelerator: "Ctrl+,",
          enabled: true,
        },
        { id: "settings.sep-1", label: "", type: "separator", enabled: false },
        { id: "settings.currency", label: label("currency"), type: "normal", enabled: true },
        { id: "settings.language", label: label("language"), type: "normal", enabled: true },
        { id: "settings.nym", label: label("nym"), type: "normal", accelerator: "Ctrl+Shift+M", enabled: true },
        { id: "settings.sep-2", label: "", type: "separator", enabled: false },
        {
          id: "settings.explorers",
          label: label("explorers"),
          type: "normal",
          accelerator: "Ctrl+Shift+E",
          enabled: true,
        },
        {
          id: "settings.security",
          label: label("security"),
          type: "normal",
          accelerator: "Ctrl+Shift+S",
          enabled: true,
        },
        {
          id: "settings.background-sync",
          label: label("background-sync"),
          type: "normal",
          accelerator: "Ctrl+B",
          enabled: true,
        },
      ],
    },
    {
      id: "help",
      label: label("help"),
      type: "submenu",
      enabled: true,
      submenu: [
        { id: "help.about", label: label("about"), type: "normal", enabled: true },
        { id: "help.sep-1", label: "", type: "separator", enabled: false },
        { id: "help.check-updates", label: label("check-updates"), type: "normal", enabled: true },
        { id: "help.report-bug", label: label("report-bug"), type: "normal", enabled: true },
      ],
    },
  ];
}

function isActionableItem(item: AppMenuItem): boolean {
  return item.type !== "separator" && item.enabled !== false;
}

function hasNestedSubmenu(item: AppMenuItem): boolean {
  return item.type === "submenu" && Array.isArray(item.submenu) && item.submenu.length > 0;
}

function findNextEnabledIndex(items: AppMenuItem[], currentIndex: number, step: 1 | -1): number {
  const count = items.length;
  if (count === 0) return -1;
  for (let offset = 1; offset <= count; offset += 1) {
    const idx =
      currentIndex < 0
        ? step === 1
          ? offset - 1
          : count - offset
        : (currentIndex + step * offset + count) % count;
    if (isActionableItem(items[idx])) return idx;
  }
  return -1;
}

function findEdgeEnabledIndex(items: AppMenuItem[], edge: "first" | "last"): number {
  if (edge === "first") {
    return items.findIndex(isActionableItem);
  }
  for (let i = items.length - 1; i >= 0; i -= 1) {
    if (isActionableItem(items[i])) return i;
  }
  return -1;
}

function formatNetworkLabel(chainName?: string): string | null {
  if (!chainName) return null;
  const lower = chainName.toLowerCase();
  if (lower === "main" || lower === "mainnet") return "Mainnet";
  if (lower === "test" || lower === "testnet") return "Testnet";
  if (lower === "regtest") return "Regtest";
  return chainName;
}

export const LiquidMenuBar: React.FC<LiquidMenuBarProps> = ({
  chainName,
  mixnetReady = false,
  items: itemsOverride,
  platform: platformOverride,
}) => {
  const i18n = useContext(I18nContext);
  const resolvedPlatform =
    platformOverride ?? (typeof window !== "undefined" ? window.electronAPI?.platform : undefined);
  const isDarwin = resolvedPlatform === "darwin";

  const fallbackMenus = useMemo(() => buildFallbackMenu(i18n?.t), [i18n?.t]);
  const [liveMenus, setLiveMenus] = useState<AppMenuItem[] | null>(null);

  // Strict single-open exclusive state: physically impossible to render overlapping menus.
  const [openMenuId, setOpenMenuId] = useState<string | null>(null);
  const [switchedMenu, setSwitchedMenu] = useState<boolean>(false);
  const [activeItemIndex, setActiveItemIndex] = useState<number>(-1);
  const [openSubmenuId, setOpenSubmenuId] = useState<string | null>(null);
  const [activeSubmenuIndex, setActiveSubmenuIndex] = useState<number>(-1);
  const [submenuFlipLeft, setSubmenuFlipLeft] = useState<boolean>(false);
  const [rovingTopIndex, setRovingTopIndex] = useState<number>(0);
  const [popoverLeft, setPopoverLeft] = useState<number>(8);

  const barRef = useRef<HTMLDivElement | null>(null);
  const triggerRefs = useRef<Array<HTMLButtonElement | null>>([]);
  const itemRefs = useRef<Array<HTMLButtonElement | null>>([]);
  const submenuItemRefs = useRef<Array<HTMLButtonElement | null>>([]);
  const pendingFocusRef = useRef<{ level: "menu" | "submenu"; index: number } | null>(null);
  const openedViaRef = useRef<"pointer" | "keyboard">("pointer");

  useEffect(() => {
    if (isDarwin || itemsOverride) return;
    const apiMenu = typeof window !== "undefined" ? window.electronAPI?.menu : undefined;
    if (!apiMenu) return;

    let alive = true;
    Promise.resolve()
      .then(() => apiMenu.getModel())
      .then((model) => {
        if (alive && Array.isArray(model) && model.length > 0) {
          setLiveMenus(model);
        }
      })
      .catch(() => undefined);

    const dispose =
      typeof apiMenu.onUpdate === "function"
        ? apiMenu.onUpdate((updated) => {
            if (alive && Array.isArray(updated) && updated.length > 0) {
              setLiveMenus(updated);
            }
          })
        : () => {};

    return () => {
      alive = false;
      dispose();
    };
  }, [isDarwin, itemsOverride]);

  const topMenus = useMemo<AppMenuItem[]>(() => {
    const source = itemsOverride ?? liveMenus ?? fallbackMenus;
    return source.filter((entry) => entry.type !== "separator" && entry.label);
  }, [itemsOverride, liveMenus, fallbackMenus]);

  const openTopIndex = useMemo(
    () => (openMenuId ? topMenus.findIndex((m) => m.id === openMenuId) : -1),
    [openMenuId, topMenus],
  );
  const openMenu = openTopIndex >= 0 ? topMenus[openTopIndex] : null;
  const openItems = useMemo(() => openMenu?.submenu ?? [], [openMenu]);

  const openSubmenuParent = useMemo(
    () => (openSubmenuId ? openItems.find((item) => item.id === openSubmenuId && hasNestedSubmenu(item)) ?? null : null),
    [openItems, openSubmenuId],
  );
  const openSubmenuItems = useMemo(() => openSubmenuParent?.submenu ?? [], [openSubmenuParent]);

  const computePopoverLeft = useCallback((topIndex: number) => {
    const barEl = barRef.current;
    const triggerEl = triggerRefs.current[topIndex];
    if (!barEl || !triggerEl) {
      setPopoverLeft(8);
      return;
    }
    const barRect = barEl.getBoundingClientRect();
    const triggerRect = triggerEl.getBoundingClientRect();
    const rawLeft = triggerRect.left - barRect.left;
    const maxLeft = Math.max(8, (barRect.width || window.innerWidth) - 276);
    setPopoverLeft(Math.max(8, Math.min(rawLeft, maxLeft)));
  }, []);

  const closeAllMenus = useCallback(
    (restoreTriggerFocus = false, blurPointerFocus = true) => {
      const openedVia = openedViaRef.current;
      setOpenMenuId(null);
      setSwitchedMenu(false);
      setActiveItemIndex(-1);
      setOpenSubmenuId(null);
      setActiveSubmenuIndex(-1);
      pendingFocusRef.current = null;
      if (restoreTriggerFocus && openedVia === "keyboard") {
        const idx = openTopIndex >= 0 ? openTopIndex : rovingTopIndex;
        const target = triggerRefs.current[idx];
        if (target) target.focus();
      } else if (blurPointerFocus && openedVia === "pointer") {
        const active = document.activeElement as HTMLElement | null;
        if (active && barRef.current && barRef.current.contains(active)) {
          active.blur();
        }
      }
    },
    [openTopIndex, rovingTopIndex],
  );

  const openTopMenuAt = useCallback(
    (index: number, options?: { focusEdge?: "first" | "last"; switched?: boolean; via?: "pointer" | "keyboard" }) => {
      const menu = topMenus[index];
      if (!menu) return;
      if (options?.via) {
        openedViaRef.current = options.via;
      }
      const children = menu.submenu ?? [];
      setRovingTopIndex(index);
      setOpenMenuId(menu.id);
      setSwitchedMenu(Boolean(options?.switched));
      setOpenSubmenuId(null);
      setActiveSubmenuIndex(-1);
      computePopoverLeft(index);

      if (options?.focusEdge) {
        const targetIdx = findEdgeEnabledIndex(children, options.focusEdge);
        setActiveItemIndex(targetIdx);
        if (targetIdx >= 0) {
          pendingFocusRef.current = { level: "menu", index: targetIdx };
        }
      } else {
        setActiveItemIndex(-1);
        pendingFocusRef.current = null;
      }
    },
    [computePopoverLeft, topMenus],
  );

  // Move keyboard focus after opening/switching menu or submenu.
  useEffect(() => {
    const pending = pendingFocusRef.current;
    if (!pending) return;
    if (pending.level === "menu") {
      const el = itemRefs.current[pending.index];
      if (el) {
        el.focus();
        pendingFocusRef.current = null;
      }
    } else if (pending.level === "submenu") {
      const el = submenuItemRefs.current[pending.index];
      if (el) {
        el.focus();
        pendingFocusRef.current = null;
      }
    }
  }, [openMenuId, openSubmenuId, activeItemIndex, activeSubmenuIndex]);

  // Outside click, window blur, and global Escape dismissal.
  useEffect(() => {
    if (!openMenuId) return;

    const handlePointerDown = (event: MouseEvent | PointerEvent) => {
      const target = event.target as Node | null;
      if (barRef.current && target && barRef.current.contains(target)) return;
      closeAllMenus(false);
    };

    const handleWindowBlur = () => {
      closeAllMenus(false);
    };

    const handleGlobalKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape" && !event.defaultPrevented) {
        event.preventDefault();
        closeAllMenus(true);
      }
    };

    document.addEventListener("pointerdown", handlePointerDown);
    document.addEventListener("mousedown", handlePointerDown);
    window.addEventListener("blur", handleWindowBlur);
    window.addEventListener("keydown", handleGlobalKeyDown);
    return () => {
      document.removeEventListener("pointerdown", handlePointerDown);
      document.removeEventListener("mousedown", handlePointerDown);
      window.removeEventListener("blur", handleWindowBlur);
      window.removeEventListener("keydown", handleGlobalKeyDown);
    };
  }, [openMenuId, closeAllMenus]);

  const invokeMenuItem = useCallback(
    (item: AppMenuItem) => {
      if (!isActionableItem(item) || hasNestedSubmenu(item)) return;
      closeAllMenus(false);
      const apiMenu = typeof window !== "undefined" ? window.electronAPI?.menu : undefined;
      if (apiMenu && typeof apiMenu.invoke === "function") {
        Promise.resolve()
          .then(() => apiMenu.invoke(item.id))
          .catch(() => undefined);
      }
    },
    [closeAllMenus],
  );

  const openSubmenuForItem = useCallback(
    (item: AppMenuItem, itemIndex: number, focusFirst: boolean) => {
      if (!hasNestedSubmenu(item)) {
        setOpenSubmenuId(null);
        setActiveSubmenuIndex(-1);
        return;
      }
      const btn = itemRefs.current[itemIndex];
      if (btn) {
        const rect = btn.getBoundingClientRect();
        const viewportWidth = window.innerWidth || 1280;
        setSubmenuFlipLeft(rect.right + 236 > viewportWidth - 12);
      } else {
        setSubmenuFlipLeft(false);
      }
      setOpenSubmenuId(item.id);
      if (focusFirst && item.submenu) {
        const firstIdx = findEdgeEnabledIndex(item.submenu, "first");
        setActiveSubmenuIndex(firstIdx);
        if (firstIdx >= 0) {
          pendingFocusRef.current = { level: "submenu", index: firstIdx };
        }
      } else {
        setActiveSubmenuIndex(-1);
      }
    },
    [],
  );

  const handleTopTriggerClick = useCallback(
    (menuId: string, index: number) => {
      if (openMenuId === menuId) {
        closeAllMenus(false);
      } else {
        openTopMenuAt(index, { switched: openMenuId !== null, via: "pointer" });
      }
    },
    [closeAllMenus, openMenuId, openTopMenuAt],
  );

  const handleTopTriggerHover = useCallback(
    (menuId: string, index: number) => {
      // Hovering when closed ONLY styles the trigger and NEVER opens a menu.
      // Hovering another top trigger while ANY menu is open immediately switches exclusively.
      if (openMenuId !== null && openMenuId !== menuId) {
        openTopMenuAt(index, { switched: true, via: "pointer" });
      }
    },
    [openMenuId, openTopMenuAt],
  );

  const moveTopTrigger = useCallback(
    (nextIndex: number, focusFirstIfOpen: boolean) => {
      if (topMenus.length === 0) return;
      const wrapped = (nextIndex + topMenus.length) % topMenus.length;
      setRovingTopIndex(wrapped);
      if (openMenuId !== null) {
        openTopMenuAt(wrapped, {
          focusEdge: focusFirstIfOpen ? "first" : undefined,
          switched: true,
        });
        if (!focusFirstIfOpen) {
          triggerRefs.current[wrapped]?.focus();
        }
      } else {
        triggerRefs.current[wrapped]?.focus();
      }
    },
    [openMenuId, openTopMenuAt, topMenus.length],
  );

  const handleTopTriggerKeyDown = useCallback(
    (event: React.KeyboardEvent<HTMLButtonElement>, index: number) => {
      switch (event.key) {
        case "ArrowRight":
          event.preventDefault();
          moveTopTrigger(index + 1, false);
          break;
        case "ArrowLeft":
          event.preventDefault();
          moveTopTrigger(index - 1, false);
          break;
        case "Home":
          event.preventDefault();
          moveTopTrigger(0, false);
          break;
        case "End":
          event.preventDefault();
          moveTopTrigger(topMenus.length - 1, false);
          break;
        case "ArrowDown":
          event.preventDefault();
          openTopMenuAt(index, { focusEdge: "first", switched: false, via: "keyboard" });
          break;
        case "ArrowUp":
          event.preventDefault();
          openTopMenuAt(index, { focusEdge: "last", switched: false, via: "keyboard" });
          break;
        case "Enter":
        case " ":
          event.preventDefault();
          if (openMenuId === topMenus[index]?.id) {
            closeAllMenus(true);
          } else {
            openTopMenuAt(index, { focusEdge: "first", switched: false, via: "keyboard" });
          }
          break;
        case "Escape":
          if (openMenuId !== null) {
            event.preventDefault();
            closeAllMenus(true);
          }
          break;
        case "Tab":
          if (openMenuId !== null) {
            closeAllMenus(false, false);
          }
          break;
        default:
          break;
      }
    },
    [closeAllMenus, moveTopTrigger, openMenuId, openTopMenuAt, topMenus],
  );

  const handleMenuKeyDown = useCallback(
    (event: React.KeyboardEvent<HTMLDivElement>) => {
      if (!openMenu) return;

      // Delegate when focus is inside an active nested submenu.
      if (openSubmenuParent && activeSubmenuIndex >= 0) {
        switch (event.key) {
          case "ArrowDown": {
            event.preventDefault();
            const next = findNextEnabledIndex(openSubmenuItems, activeSubmenuIndex, 1);
            if (next >= 0) {
              setActiveSubmenuIndex(next);
              submenuItemRefs.current[next]?.focus();
            }
            return;
          }
          case "ArrowUp": {
            event.preventDefault();
            const prev = findNextEnabledIndex(openSubmenuItems, activeSubmenuIndex, -1);
            if (prev >= 0) {
              setActiveSubmenuIndex(prev);
              submenuItemRefs.current[prev]?.focus();
            }
            return;
          }
          case "Home": {
            event.preventDefault();
            const first = findEdgeEnabledIndex(openSubmenuItems, "first");
            if (first >= 0) {
              setActiveSubmenuIndex(first);
              submenuItemRefs.current[first]?.focus();
            }
            return;
          }
          case "End": {
            event.preventDefault();
            const last = findEdgeEnabledIndex(openSubmenuItems, "last");
            if (last >= 0) {
              setActiveSubmenuIndex(last);
              submenuItemRefs.current[last]?.focus();
            }
            return;
          }
          case "ArrowLeft":
          case "Escape": {
            event.preventDefault();
            event.stopPropagation();
            const parentIdx = openItems.findIndex((item) => item.id === openSubmenuParent.id);
            setOpenSubmenuId(null);
            setActiveSubmenuIndex(-1);
            if (parentIdx >= 0) {
              setActiveItemIndex(parentIdx);
              itemRefs.current[parentIdx]?.focus();
            }
            return;
          }
          case "ArrowRight": {
            event.preventDefault();
            moveTopTrigger(openTopIndex + 1, true);
            return;
          }
          case "Enter":
          case " ": {
            event.preventDefault();
            const subItem = openSubmenuItems[activeSubmenuIndex];
            if (subItem) invokeMenuItem(subItem);
            return;
          }
          case "Tab": {
            closeAllMenus(false, false);
            return;
          }
          default:
            return;
        }
      }

      switch (event.key) {
        case "ArrowDown": {
          event.preventDefault();
          const next = findNextEnabledIndex(openItems, activeItemIndex, 1);
          if (next >= 0) {
            setActiveItemIndex(next);
            setOpenSubmenuId(null);
            itemRefs.current[next]?.focus();
          }
          break;
        }
        case "ArrowUp": {
          event.preventDefault();
          const prev = findNextEnabledIndex(openItems, activeItemIndex, -1);
          if (prev >= 0) {
            setActiveItemIndex(prev);
            setOpenSubmenuId(null);
            itemRefs.current[prev]?.focus();
          }
          break;
        }
        case "Home": {
          event.preventDefault();
          const first = findEdgeEnabledIndex(openItems, "first");
          if (first >= 0) {
            setActiveItemIndex(first);
            setOpenSubmenuId(null);
            itemRefs.current[first]?.focus();
          }
          break;
        }
        case "End": {
          event.preventDefault();
          const last = findEdgeEnabledIndex(openItems, "last");
          if (last >= 0) {
            setActiveItemIndex(last);
            setOpenSubmenuId(null);
            itemRefs.current[last]?.focus();
          }
          break;
        }
        case "ArrowRight": {
          event.preventDefault();
          const current = activeItemIndex >= 0 ? openItems[activeItemIndex] : null;
          if (current && hasNestedSubmenu(current)) {
            openSubmenuForItem(current, activeItemIndex, true);
          } else {
            moveTopTrigger(openTopIndex + 1, true);
          }
          break;
        }
        case "ArrowLeft": {
          event.preventDefault();
          moveTopTrigger(openTopIndex - 1, true);
          break;
        }
        case "Enter":
        case " ": {
          event.preventDefault();
          const current = activeItemIndex >= 0 ? openItems[activeItemIndex] : null;
          if (!current) break;
          if (hasNestedSubmenu(current)) {
            openSubmenuForItem(current, activeItemIndex, true);
          } else {
            invokeMenuItem(current);
          }
          break;
        }
        case "Escape": {
          event.preventDefault();
          event.stopPropagation();
          closeAllMenus(true);
          break;
        }
        case "Tab": {
          closeAllMenus(false, false);
          break;
        }
        default:
          break;
      }
    },
    [
      activeItemIndex,
      activeSubmenuIndex,
      closeAllMenus,
      invokeMenuItem,
      moveTopTrigger,
      openItems,
      openMenu,
      openSubmenuForItem,
      openSubmenuItems,
      openSubmenuParent,
      openTopIndex,
    ],
  );

  if (isDarwin) {
    return null;
  }

  const hasCheckableMain = openItems.some(
    (item) => item.type === "checkbox" || item.type === "radio" || typeof item.checked === "boolean",
  );
  const hasCheckableSubmenu = openSubmenuItems.some(
    (item) => item.type === "checkbox" || item.type === "radio" || typeof item.checked === "boolean",
  );
  const networkLabel = formatNetworkLabel(chainName);

  // Reset per-render ref arrays cleanly before mapping children.
  itemRefs.current = [];
  submenuItemRefs.current = [];

  return (
    <header ref={barRef} className={`${styles.bar} zeno-glass-chrome`} data-testid="liquid-menu-bar">
      <div role="menubar" aria-label="Application menu" className={styles.menubar}>
        {topMenus.map((menu, index) => {
          const isOpen = openMenuId === menu.id;
          return (
            <button
              key={menu.id}
              ref={(el) => {
                triggerRefs.current[index] = el;
              }}
              type="button"
              role="menuitem"
              aria-haspopup="menu"
              aria-expanded={isOpen}
              data-menu-id={menu.id}
              tabIndex={index === rovingTopIndex ? 0 : -1}
              className={isOpen ? `${styles.trigger} ${styles.triggerOpen}` : styles.trigger}
              onClick={() => handleTopTriggerClick(menu.id, index)}
              onPointerEnter={() => handleTopTriggerHover(menu.id, index)}
              onMouseEnter={() => handleTopTriggerHover(menu.id, index)}
              onKeyDown={(e) => handleTopTriggerKeyDown(e, index)}
            >
              {menu.label}
            </button>
          );
        })}
      </div>

      <div className={styles.meta} aria-hidden="true">
        <span className={styles.metaBrand}>Zeno</span>
        {networkLabel && (
          <>
            <span className="zeno-meta-sep">·</span>
            <span className={`${styles.metaTelemetry} zeno-status-inline`}>
              <span className={mixnetReady ? `zeno-status-dot ${styles.metaDotReady}` : "zeno-status-dot"} />
              <span>{networkLabel}</span>
            </span>
          </>
        )}
      </div>

      {openMenu && (
        <div
          role="menu"
          aria-label={openMenu.label}
          data-open-menu-id={openMenu.id}
          data-switched={switchedMenu ? "true" : undefined}
          className={
            openSubmenuParent
              ? `${styles.popover} ${styles.popoverHasSubmenu} zeno-glass-sheet`
              : `${styles.popover} zeno-glass-sheet`
          }
          style={{ left: popoverLeft }}
          onKeyDown={handleMenuKeyDown}
        >
          {openItems.map((item, idx) => {
            if (item.type === "separator") {
              return <div key={item.id} role="separator" className={styles.separator} />;
            }

            const isSub = hasNestedSubmenu(item);
            const isSubOpen = isSub && openSubmenuId === item.id;
            const isActive = activeItemIndex === idx || isSubOpen;
            const shortcut = formatAccelerator(item.accelerator);
            const role =
              item.type === "checkbox" ? "menuitemcheckbox" : item.type === "radio" ? "menuitemradio" : "menuitem";

            return (
              <div key={item.id} className={styles.itemWrap}>
                <button
                  ref={(el) => {
                    itemRefs.current[idx] = el;
                  }}
                  type="button"
                  role={role}
                  aria-checked={role === "menuitem" ? undefined : Boolean(item.checked)}
                  aria-haspopup={isSub ? "menu" : undefined}
                  aria-expanded={isSub ? isSubOpen : undefined}
                  disabled={!item.enabled}
                  tabIndex={activeItemIndex === idx ? 0 : -1}
                  data-menu-item-id={item.id}
                  className={isActive ? `${styles.item} ${styles.itemActive}` : styles.item}
                  onPointerEnter={() => {
                    setActiveItemIndex(idx);
                    if (isSub) {
                      openSubmenuForItem(item, idx, false);
                    } else if (openSubmenuId !== null) {
                      setOpenSubmenuId(null);
                      setActiveSubmenuIndex(-1);
                    }
                  }}
                  onMouseEnter={() => {
                    setActiveItemIndex(idx);
                    if (isSub) {
                      openSubmenuForItem(item, idx, false);
                    } else if (openSubmenuId !== null) {
                      setOpenSubmenuId(null);
                      setActiveSubmenuIndex(-1);
                    }
                  }}
                  onClick={() => {
                    if (isSub) {
                      openSubmenuForItem(item, idx, true);
                    } else {
                      invokeMenuItem(item);
                    }
                  }}
                >
                  <span className={styles.itemLeading}>
                    {hasCheckableMain && (
                      <span className={styles.checkSlot} aria-hidden="true">
                        {item.checked ? <Check size={13} strokeWidth={2.2} /> : null}
                      </span>
                    )}
                    <span className={styles.itemLabel}>{item.label}</span>
                  </span>
                  {isSub ? (
                    <ChevronRight size={13} strokeWidth={1.8} className={styles.submenuChevron} aria-hidden="true" />
                  ) : shortcut ? (
                    <span className={styles.shortcut}>{shortcut}</span>
                  ) : null}
                </button>

                {isSubOpen && openSubmenuItems.length > 0 && (
                  <div
                    role="menu"
                    aria-label={item.label}
                    data-open-submenu-id={item.id}
                    className={
                      submenuFlipLeft
                        ? `${styles.submenuPopover} ${styles.submenuFlipLeft} zeno-glass-sheet`
                        : `${styles.submenuPopover} zeno-glass-sheet`
                    }
                  >
                    {openSubmenuItems.map((subItem, subIdx) => {
                      if (subItem.type === "separator") {
                        return <div key={subItem.id} role="separator" className={styles.separator} />;
                      }
                      const subRole =
                        subItem.type === "checkbox"
                          ? "menuitemcheckbox"
                          : subItem.type === "radio"
                            ? "menuitemradio"
                            : "menuitem";
                      const subShortcut = formatAccelerator(subItem.accelerator);
                      return (
                        <button
                          key={subItem.id}
                          ref={(el) => {
                            submenuItemRefs.current[subIdx] = el;
                          }}
                          type="button"
                          role={subRole}
                          aria-checked={subRole === "menuitem" ? undefined : Boolean(subItem.checked)}
                          disabled={!subItem.enabled}
                          tabIndex={activeSubmenuIndex === subIdx ? 0 : -1}
                          data-menu-item-id={subItem.id}
                          className={
                            activeSubmenuIndex === subIdx ? `${styles.item} ${styles.itemActive}` : styles.item
                          }
                          onPointerEnter={() => setActiveSubmenuIndex(subIdx)}
                          onMouseEnter={() => setActiveSubmenuIndex(subIdx)}
                          onClick={() => invokeMenuItem(subItem)}
                        >
                          <span className={styles.itemLeading}>
                            {hasCheckableSubmenu && (
                              <span className={styles.checkSlot} aria-hidden="true">
                                {subItem.checked ? <Check size={13} strokeWidth={2.2} /> : null}
                              </span>
                            )}
                            <span className={styles.itemLabel}>{subItem.label}</span>
                          </span>
                          {subShortcut ? <span className={styles.shortcut}>{subShortcut}</span> : null}
                        </button>
                      );
                    })}
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}
    </header>
  );
};

export default LiquidMenuBar;
