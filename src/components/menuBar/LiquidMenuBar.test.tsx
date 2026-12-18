import React from "react";
import fs from "fs";
import path from "path";
import { act, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import type { AppMenuItem } from "../../electron-api";
import LiquidMenuBar, { LIQUID_MENU_BAR_HEIGHT, formatAccelerator } from "./LiquidMenuBar";

const SAMPLE_MODEL: AppMenuItem[] = [
  {
    id: "file",
    label: "File",
    type: "submenu",
    enabled: true,
    submenu: [
      { id: "file.quit", label: "Quit", type: "normal", accelerator: "Ctrl+Q", enabled: true },
    ],
  },
  {
    id: "wallet",
    label: "Wallet",
    type: "submenu",
    enabled: true,
    submenu: [
      { id: "wallet.add-wallet", label: "Add new Wallet", type: "normal", accelerator: "Ctrl+Shift+N", enabled: true },
      { id: "wallet.sep-1", label: "", type: "separator", enabled: false },
      { id: "wallet.disabled", label: "Unavailable Action", type: "normal", enabled: false },
      { id: "wallet.rescan", label: "Rescan Wallet", type: "normal", accelerator: "Ctrl+Shift+R", enabled: true },
    ],
  },
  {
    id: "settings",
    label: "Settings",
    type: "submenu",
    enabled: true,
    submenu: [
      { id: "settings.open-settings", label: "Settings…", type: "normal", accelerator: "CommandOrControl+,", enabled: true },
      { id: "settings.sep-1", label: "", type: "separator", enabled: false },
      {
        id: "settings.currency",
        label: "Select Currency",
        type: "submenu",
        enabled: true,
        submenu: [
          { id: "settings.currency.usd", label: "USD ($)", type: "radio", enabled: true, checked: true },
          { id: "settings.currency.eur", label: "EUR (€)", type: "radio", enabled: true, checked: false },
        ],
      },
      { id: "settings.nym", label: "Nym Mixnet", type: "normal", accelerator: "Ctrl+Shift+M", enabled: true },
    ],
  },
  {
    id: "help",
    label: "Help",
    type: "submenu",
    enabled: true,
    submenu: [
      { id: "help.about", label: "About Zingo PC", type: "normal", enabled: true },
    ],
  },
];

function installMockElectronMenu(options?: {
  platform?: string;
  model?: AppMenuItem[];
}) {
  const invoke = jest.fn().mockResolvedValue({ ok: true });
  const getModel = jest.fn().mockResolvedValue(options?.model ?? SAMPLE_MODEL);
  let updateListener: ((items: AppMenuItem[]) => void) | null = null;
  const dispose = jest.fn();
  const onUpdate = jest.fn((listener: (items: AppMenuItem[]) => void) => {
    updateListener = listener;
    return dispose;
  });

  Object.defineProperty(window, "electronAPI", {
    configurable: true,
    writable: true,
    value: {
      platform: options?.platform ?? "linux",
      menu: { getModel, invoke, onUpdate },
    },
  });

  return {
    getModel,
    invoke,
    onUpdate,
    dispose,
    emitUpdate: (items: AppMenuItem[]) => {
      if (updateListener) updateListener(items);
    },
  };
}

describe("LiquidMenuBar", () => {
  afterEach(() => {
    // Clean up mocked window.electronAPI between tests.
    Object.defineProperty(window, "electronAPI", {
      configurable: true,
      writable: true,
      value: undefined,
    });
  });

  it("exports the exact 36px chrome height and normalizes shortcut display", () => {
    expect(LIQUID_MENU_BAR_HEIGHT).toBe(36);
    expect(formatAccelerator("CommandOrControl+,")).toBe("Ctrl+,");
    expect(formatAccelerator("Ctrl+Comma")).toBe("Ctrl+,");
    expect(formatAccelerator("CommandOrControl+Shift+M")).toBe("Ctrl+Shift+M");
    expect(formatAccelerator(null)).toBeNull();
  });

  it("renders nothing on macOS (darwin)", () => {
    installMockElectronMenu({ platform: "darwin" });
    render(<LiquidMenuBar />);
    expect(screen.queryByRole("menubar")).not.toBeInTheDocument();
    expect(screen.queryByTestId("liquid-menu-bar")).not.toBeInTheDocument();
  });

  it("renders menubar on Linux with single-Tab-stop roving tabindex and does not open on idle hover", async () => {
    installMockElectronMenu({ platform: "linux" });
    render(<LiquidMenuBar chainName="main" mixnetReady />);

    const menubar = await screen.findByRole("menubar", { name: "Application menu" });
    const triggers = within(menubar).getAllByRole("menuitem");
    expect(triggers.map((t) => t.textContent)).toEqual(["File", "Wallet", "Settings", "Help"]);

    // Roving tabindex: only the first trigger is in the Tab sequence.
    expect(triggers[0]).toHaveAttribute("tabindex", "0");
    expect(triggers[1]).toHaveAttribute("tabindex", "-1");
    expect(triggers[2]).toHaveAttribute("tabindex", "-1");
    expect(triggers[3]).toHaveAttribute("tabindex", "-1");

    // Hovering while closed must NOT open any dropdown menu.
    fireEvent.pointerEnter(triggers[1]);
    fireEvent.mouseEnter(triggers[1]);
    expect(screen.queryAllByRole("menu")).toHaveLength(0);
  });

  it("enforces strict single-open state: clicking Wallet then hovering Settings closes Wallet and shows ONLY Settings", async () => {
    const user = userEvent.setup();
    installMockElectronMenu({ platform: "linux" });
    render(<LiquidMenuBar />);

    const walletTrigger = await screen.findByRole("menuitem", { name: "Wallet" });
    const settingsTrigger = screen.getByRole("menuitem", { name: "Settings" });
    const helpTrigger = screen.getByRole("menuitem", { name: "Help" });

    // Click Wallet -> strictly ONE open dropdown in DOM (Wallet).
    await user.click(walletTrigger);
    let menus = screen.getAllByRole("menu");
    expect(menus).toHaveLength(1);
    expect(menus[0]).toHaveAttribute("data-open-menu-id", "wallet");
    expect(walletTrigger).toHaveAttribute("aria-expanded", "true");
    expect(settingsTrigger).toHaveAttribute("aria-expanded", "false");
    expect(screen.getByRole("menuitem", { name: /Add new Wallet/i })).toBeInTheDocument();

    // Hover Settings while Wallet is open -> immediately closes Wallet, renders ONLY Settings.
    fireEvent.pointerEnter(settingsTrigger);
    menus = screen.getAllByRole("menu");
    expect(menus).toHaveLength(1);
    expect(menus[0]).toHaveAttribute("data-open-menu-id", "settings");
    expect(menus[0]).toHaveAttribute("data-switched", "true");
    expect(walletTrigger).toHaveAttribute("aria-expanded", "false");
    expect(settingsTrigger).toHaveAttribute("aria-expanded", "true");
    expect(screen.queryByText("Add new Wallet")).not.toBeInTheDocument();
    expect(screen.getByRole("menuitem", { name: /Nym Mixnet/i })).toBeInTheDocument();
    expect(screen.getByText("Ctrl+,")).toBeInTheDocument();

    // Hover Help while Settings is open -> immediately closes Settings, renders ONLY Help.
    fireEvent.pointerEnter(helpTrigger);
    menus = screen.getAllByRole("menu");
    expect(menus).toHaveLength(1);
    expect(menus[0]).toHaveAttribute("data-open-menu-id", "help");
    expect(screen.queryByText("Nym Mixnet")).not.toBeInTheDocument();
    expect(screen.getByRole("menuitem", { name: /About Zingo PC/i })).toBeInTheDocument();
  });

  it("closes on Escape, outside click, window blur, and Tab", async () => {
    const user = userEvent.setup();
    installMockElectronMenu({ platform: "linux" });
    render(
      <div>
        <LiquidMenuBar />
        <button type="button">Outside target</button>
      </div>,
    );

    const walletTrigger = await screen.findByRole("menuitem", { name: "Wallet" });

    // 1a. Escape on a pointer-opened menu closes and blurs the trigger (no stuck focus outline).
    await user.click(walletTrigger);
    expect(screen.getAllByRole("menu")).toHaveLength(1);
    await user.keyboard("{Escape}");
    expect(screen.queryAllByRole("menu")).toHaveLength(0);
    expect(walletTrigger).not.toHaveFocus();

    // 1b. Escape on a keyboard-opened menu closes and restores focus to the top-level trigger.
    walletTrigger.focus();
    await user.keyboard("{ArrowDown}");
    expect(screen.getAllByRole("menu")).toHaveLength(1);
    await user.keyboard("{Escape}");
    expect(screen.queryAllByRole("menu")).toHaveLength(0);
    expect(walletTrigger).toHaveFocus();

    // 2. Outside pointerdown closes cleanly.
    await user.click(walletTrigger);
    expect(screen.getAllByRole("menu")).toHaveLength(1);
    fireEvent.pointerDown(screen.getByRole("button", { name: "Outside target" }));
    expect(screen.queryAllByRole("menu")).toHaveLength(0);

    // 3. Window blur closes cleanly.
    await user.click(walletTrigger);
    expect(screen.getAllByRole("menu")).toHaveLength(1);
    fireEvent.blur(window);
    expect(screen.queryAllByRole("menu")).toHaveLength(0);

    // 4. Tab closes cleanly without trapping focus.
    await user.click(walletTrigger);
    expect(screen.getAllByRole("menu")).toHaveLength(1);
    await user.keyboard("{Tab}");
    expect(screen.queryAllByRole("menu")).toHaveLength(0);
  });

  it("supports full keyboard navigation across triggers, items, and nested submenus", async () => {
    const user = userEvent.setup();
    const { invoke } = installMockElectronMenu({ platform: "linux" });
    render(<LiquidMenuBar />);

    const fileTrigger = await screen.findByRole("menuitem", { name: "File" });
    const walletTrigger = screen.getByRole("menuitem", { name: "Wallet" });
    const settingsTrigger = screen.getByRole("menuitem", { name: "Settings" });

    // Focus File trigger and arrow right to Wallet (closed roving navigation).
    fileTrigger.focus();
    await user.keyboard("{ArrowRight}");
    expect(walletTrigger).toHaveFocus();
    expect(screen.queryAllByRole("menu")).toHaveLength(0);

    // ArrowDown opens Wallet and focuses first enabled item.
    await user.keyboard("{ArrowDown}");
    const addWalletItem = screen.getByRole("menuitem", { name: /Add new Wallet/i });
    expect(addWalletItem).toHaveFocus();

    // ArrowDown skips separator and disabled item, landing on Rescan Wallet.
    await user.keyboard("{ArrowDown}");
    const rescanItem = screen.getByRole("menuitem", { name: /Rescan Wallet/i });
    expect(rescanItem).toHaveFocus();

    // ArrowRight inside Wallet switches immediately to Settings and focuses its first item.
    await user.keyboard("{ArrowRight}");
    expect(settingsTrigger).toHaveAttribute("aria-expanded", "true");
    expect(screen.getAllByRole("menu")).toHaveLength(1);
    expect(screen.getByRole("menuitem", { name: /Settings…/i })).toHaveFocus();

    // ArrowDown moves to Select Currency submenu item; ArrowRight opens nested submenu.
    await user.keyboard("{ArrowDown}");
    const currencyItem = screen.getByRole("menuitem", { name: /Select Currency/i });
    expect(currencyItem).toHaveFocus();
    await user.keyboard("{ArrowRight}");

    const usdRadio = screen.getByRole("menuitemradio", { name: "USD ($)" });
    const eurRadio = screen.getByRole("menuitemradio", { name: "EUR (€)" });
    expect(usdRadio).toHaveAttribute("aria-checked", "true");
    expect(eurRadio).toHaveAttribute("aria-checked", "false");
    expect(usdRadio).toHaveFocus();

    // Escape inside nested submenu closes ONLY the submenu and returns focus to parent item.
    await user.keyboard("{Escape}");
    expect(screen.queryByRole("menuitemradio", { name: "USD ($)" })).not.toBeInTheDocument();
    expect(screen.getAllByRole("menu")).toHaveLength(1);
    expect(currencyItem).toHaveFocus();

    // Open submenu again, select EUR, and press Enter -> invokes exact item id and closes all menus.
    await user.keyboard("{ArrowRight}{ArrowDown}{Enter}");
    expect(invoke).toHaveBeenCalledWith("settings.currency.eur");
    expect(screen.queryAllByRole("menu")).toHaveLength(0);
  });

  it("invokes window.electronAPI.menu.invoke when clicking an item and stays synced with menu:updated", async () => {
    const user = userEvent.setup();
    const { invoke, emitUpdate } = installMockElectronMenu({ platform: "linux" });
    render(<LiquidMenuBar />);

    const walletTrigger = await screen.findByRole("menuitem", { name: "Wallet" });
    await user.click(walletTrigger);
    await user.click(screen.getByRole("menuitem", { name: /Add new Wallet/i }));

    expect(invoke).toHaveBeenCalledTimes(1);
    expect(invoke).toHaveBeenCalledWith("wallet.add-wallet");
    expect(screen.queryAllByRole("menu")).toHaveLength(0);

    // Push a live menu rebuild (e.g. language switch) from main process.
    act(() => {
      emitUpdate([
        {
          id: "wallet",
          label: "Billetera",
          type: "submenu",
          enabled: true,
          submenu: [{ id: "wallet.rescan", label: "Reescanear", type: "normal", enabled: true }],
        },
      ]);
    });

    await waitFor(() => {
      expect(screen.getByRole("menuitem", { name: "Billetera" })).toBeInTheDocument();
    });
  });

  it("keeps Electron IPC menu channels guarded and native menu bar hidden on non-macOS", () => {
    const repoRoot = path.join(__dirname, "..", "..", "..");
    const electronSrc = fs.readFileSync(path.join(repoRoot, "public", "electron.js"), "utf8");
    const preloadSrc = fs.readFileSync(path.join(repoRoot, "public", "preload.js"), "utf8");

    // guardIpcHandle must run BEFORE menu:get-model and menu:invoke are registered.
    const guardIdx = electronSrc.indexOf("guardIpcHandle(ipcMain, APP_ORIGIN)");
    const getModelIdx = electronSrc.indexOf('ipcMain.handle("menu:get-model"');
    const invokeIdx = electronSrc.indexOf('ipcMain.handle("menu:invoke"');
    expect(guardIdx).toBeGreaterThan(-1);
    expect(getModelIdx).toBeGreaterThan(guardIdx);
    expect(invokeIdx).toBeGreaterThan(guardIdx);

    // Native menu bar hidden on non-macOS while Menu.setApplicationMenu stays active.
    expect(electronSrc).toContain("autoHideMenuBar: true");
    expect(electronSrc).toContain("setMenuBarVisibility(false)");
    expect(electronSrc).toContain("Menu.setApplicationMenu(menu)");

    // Preload strictly allowlists the new menu channels.
    expect(preloadSrc).toContain('"menu:get-model",');
    expect(preloadSrc).toContain('"menu:invoke",');
    expect(preloadSrc).toContain('"menu:updated",');
  });
});
