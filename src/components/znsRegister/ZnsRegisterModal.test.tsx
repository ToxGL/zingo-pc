import React from "react";
import ReactModal from "react-modal";
import { act, fireEvent, render, screen, waitFor } from "../../test-utils";
import ZnsRegisterModal, {
  estimateZecForUsd,
  formatExpiry,
  isValidCanonicalZnsName,
  normalizeZnsNameInput,
  termChoiceToClaimTerm,
  termUsdPrice,
  ZnsAvailabilityResult,
  ZnsBuildClaimResult,
} from "./ZnsRegisterModal";
import {
  CreationTypeEnum,
  InfoClass,
  PerformanceLevelEnum,
  ServerChainNameEnum,
  ServerSelectionEnum,
  UnifiedAddressClass,
  WalletType,
} from "../appstate";
import { ipcRenderer } from "../../electronBridge";
import { MixnetView } from "../../rpc/components/mixnetPresenter";

jest.mock("../../electronBridge");

const mockNavigate = jest.fn();
jest.mock("react-router-dom", () => ({
  ...jest.requireActual("react-router-dom"),
  useNavigate: () => mockNavigate,
}));

const MAINNET_UA_1 =
  "u1examplemainunifiedaddress000000000000000000000000000000000000000000000000000000000000000001";
const MAINNET_UA_2 =
  "u1examplemainunifiedaddress000000000000000000000000000000000000000000000000000000000000000002";
const TESTNET_UA_1 =
  "utest1exampletestunifiedaddress00000000000000000000000000000000000000000000000000000000000001";
const MAINNET_TREASURY =
  "u1exampleminttreasuryaddress00000000000000000000000000000000000000000000000000000000000000009";
const TESTNET_TREASURY =
  "utest1exampleminttreasuryaddress0000000000000000000000000000000000000000000000000000000000009";
const OTHER_OWNER_UA =
  "u1exampleexistingowneraddress0000000000000000000000000000000000000000000000000000000000000007";

const makeWallet = (id: number, alias: string, chain_name: ServerChainNameEnum): WalletType => ({
  id,
  alias,
  chain_name,
  uri: "https://server",
  fileName: "wallet.dat",
  creationType: CreationTypeEnum.Seed,
  performanceLevel: PerformanceLevelEnum.High,
  selection: ServerSelectionEnum.auto,
});

const mainWallet = makeWallet(1, "Main wallet", ServerChainNameEnum.mainChainName);
const testWallet = makeWallet(2, "Test wallet", ServerChainNameEnum.testChainName);
const regtestWallet = makeWallet(3, "Regtest wallet", ServerChainNameEnum.regtestChainName);

const mainInfo = Object.assign(new InfoClass(), {
  chainName: ServerChainNameEnum.mainChainName,
  currencyName: "ZEC",
});
const testInfo = Object.assign(new InfoClass(), {
  chainName: ServerChainNameEnum.testChainName,
  currencyName: "TAZ",
});

const READY_MIXNET: MixnetView = {
  statusKey: "mixnet.status.ready",
  narration: null,
  sendBlocked: false,
  recovery: "none",
};

const OFF_MIXNET: MixnetView = {
  statusKey: "mixnet.status.off",
  narration: null,
  sendBlocked: false,
  recovery: "reenable",
};

const ua1 = new UnifiedAddressClass(0, 0, MAINNET_UA_1, true, true, false);
const ua2 = new UnifiedAddressClass(0, 1, MAINNET_UA_2, true, false, false);
const testUa = new UnifiedAddressClass(0, 0, TESTNET_UA_1, true, true, false);

const availableAlice: ZnsAvailabilityResult = {
  ok: true,
  name: "alice",
  available: true,
  annualUsd: 188,
  foreverUsd: 752,
  treasuryAddress: MAINNET_TREASURY,
  network: "mainnet",
  transport: "nym",
  checkedAt: 1700000000000,
};

const takenBob: ZnsAvailabilityResult = {
  ok: true,
  name: "bob",
  available: false,
  currentOwner: OTHER_OWNER_UA,
  expiresAt: "2028-06-15T00:00:00Z",
  annualUsd: 920,
  foreverUsd: 3680,
  treasuryAddress: MAINNET_TREASURY,
  network: "mainnet",
  transport: "nym",
  checkedAt: 1700000000000,
};

const builtClaim1y: ZnsBuildClaimResult = {
  ok: true,
  memo: `ZNS:claim:1y:alice:${MAINNET_UA_1}`,
  treasuryAddress: MAINNET_TREASURY,
  normalizedName: "alice",
  termField: "1y",
  network: "mainnet",
  annualUsd: 188,
  foreverUsd: 752,
  termUsd: 188,
  estimatedZats: 470000000,
  estimatedZec: "4.7",
  zip321Uri: `zcash:${MAINNET_TREASURY}?amount=4.7`,
};

beforeAll(() => {
  ReactModal.setAppElement(document.createElement("div"));
});

beforeEach(() => {
  mockNavigate.mockReset();
  (ipcRenderer.invoke as jest.Mock).mockReset();
});

afterEach(() => {
  jest.useRealTimers();
});

describe("ZnsRegisterModal pure helpers", () => {
  it("normalizes case, whitespace, and a single .zcash or .zec suffix", () => {
    expect(normalizeZnsNameInput("  Alice.ZCASH  ")).toBe("alice");
    expect(normalizeZnsNameInput("Bob99.Zec")).toBe("bob99");
    expect(normalizeZnsNameInput("SATOSHI")).toBe("satoshi");
    expect(normalizeZnsNameInput("alice.zcash.zcash")).toBe("alice.zcash");
  });

  it("validates canonical [a-z0-9]{1,62} ZNS names", () => {
    expect(isValidCanonicalZnsName("a")).toBe(true);
    expect(isValidCanonicalZnsName("alice2026")).toBe(true);
    expect(isValidCanonicalZnsName("a".repeat(62))).toBe(true);

    expect(isValidCanonicalZnsName("")).toBe(false);
    expect(isValidCanonicalZnsName("a".repeat(63))).toBe(false);
    expect(isValidCanonicalZnsName("Alice")).toBe(false);
    expect(isValidCanonicalZnsName("alice-bob")).toBe(false);
    expect(isValidCanonicalZnsName("alice.eth")).toBe(false);
    expect(isValidCanonicalZnsName("alice bob")).toBe(false);
  });

  it("maps term choices to claim terms and protocol USD tiers", () => {
    expect(termChoiceToClaimTerm("1y")).toEqual({ years: 1 });
    expect(termChoiceToClaimTerm("2y")).toEqual({ years: 2 });
    expect(termChoiceToClaimTerm("5y")).toEqual({ years: 5 });
    expect(termChoiceToClaimTerm("forever")).toBe("forever");

    expect(termUsdPrice("1y", 188, 752)).toBe(188);
    expect(termUsdPrice("2y", 188, 752)).toBe(376);
    expect(termUsdPrice("5y", 188, 752)).toBe(940);
    expect(termUsdPrice("forever", 188, 752)).toBe(752);
  });

  it("estimates ZEC rounding up to the next zatoshi and handles missing price", () => {
    expect(estimateZecForUsd(188, 40)).toEqual({ zats: 470000000, zec: "4.7" });
    expect(estimateZecForUsd(18, 37)).toEqual({
      zats: Math.ceil((18 / 37) * 100_000_000),
      zec: expect.any(String),
    });
    expect(estimateZecForUsd(188, 0)).toBeNull();
    expect(estimateZecForUsd(188, -10)).toBeNull();
    expect(estimateZecForUsd(0, 40)).toBeNull();
  });

  it("formats expiry dates safely", () => {
    expect(formatExpiry("2028-06-15T12:34:56Z")).toBe("2028-06-15");
    expect(formatExpiry("forever")).toBe("Forever");
    expect(formatExpiry("never")).toBe("Forever");
    expect(formatExpiry("")).toBeNull();
    expect(formatExpiry(undefined)).toBeNull();
  });
});

describe("ZnsRegisterModal", () => {
  it("normalizes input, validates canonical rules, and checks availability over Nym", async () => {
    (ipcRenderer.invoke as jest.Mock).mockResolvedValue(availableAlice);
    render(<ZnsRegisterModal onClose={jest.fn()} renameWallet={jest.fn()} />, {
      contextOverrides: {
        currentWallet: mainWallet,
        addressesUnified: [ua1],
        info: mainInfo,
        zecPrice: 40,
        mixnetView: READY_MIXNET,
      },
    });

    const input = screen.getByRole("textbox", { name: /Desired Zcash Name/i });
    const checkBtn = screen.getByRole("button", { name: /Check availability/i });
    const nextBtn = screen.getByRole("button", { name: /Next: Choose Term/i });

    // Invalid name shows error and blocks check
    fireEvent.change(input, { target: { value: "alice-bad!" } });
    expect(screen.getByText(/Use 1–62 lowercase letters and numbers/i)).toBeInTheDocument();
    expect(checkBtn).toBeDisabled();
    expect(nextBtn).toBeDisabled();

    // Valid name with mixed case and .zec suffix normalizes live
    fireEvent.change(input, { target: { value: "  Alice.ZEC  " } });
    expect(screen.getByText(/Canonical name: alice\.zcash/i)).toBeInTheDocument();
    expect(checkBtn).toBeEnabled();

    fireEvent.click(checkBtn);
    await waitFor(() =>
      expect(ipcRenderer.invoke).toHaveBeenCalledWith("zns:check-availability", "alice", "main", { fresh: true }),
    );

    expect(await screen.findByText(/alice\.zcash is available/i)).toBeInTheDocument();
    expect(screen.getByText(/Checked via Nym Mixnet/i)).toBeInTheDocument();
    expect(screen.getByText(/From \$188\/year · \$752 forever/i)).toBeInTheDocument();
    expect(nextBtn).toBeEnabled();
  });

  it("runs a debounced availability check when pausing on a valid name", async () => {
    jest.useFakeTimers();
    (ipcRenderer.invoke as jest.Mock).mockResolvedValue(availableAlice);

    render(<ZnsRegisterModal onClose={jest.fn()} renameWallet={jest.fn()} />, {
      contextOverrides: {
        currentWallet: mainWallet,
        addressesUnified: [ua1],
        info: mainInfo,
        zecPrice: 40,
        mixnetView: READY_MIXNET,
      },
    });

    fireEvent.change(screen.getByRole("textbox", { name: /Desired Zcash Name/i }), {
      target: { value: "alice" },
    });
    expect(ipcRenderer.invoke).not.toHaveBeenCalled();

    await act(async () => {
      jest.advanceTimersByTime(500);
    });

    await waitFor(() =>
      expect(ipcRenderer.invoke).toHaveBeenCalledWith("zns:check-availability", "alice", "main", { fresh: false }),
    );
    expect(await screen.findByText(/alice\.zcash is available/i)).toBeInTheDocument();
  });

  it("shows taken state with current owner preview and keeps Next disabled", async () => {
    (ipcRenderer.invoke as jest.Mock).mockResolvedValue(takenBob);

    render(<ZnsRegisterModal onClose={jest.fn()} renameWallet={jest.fn()} />, {
      contextOverrides: {
        currentWallet: mainWallet,
        addressesUnified: [ua1],
        info: mainInfo,
        zecPrice: 40,
        mixnetView: READY_MIXNET,
      },
    });

    fireEvent.change(screen.getByRole("textbox", { name: /Desired Zcash Name/i }), {
      target: { value: "bob.zcash" },
    });
    fireEvent.click(screen.getByRole("button", { name: /Check availability/i }));

    expect(await screen.findByText(/bob\.zcash is already registered/i)).toBeInTheDocument();
    expect(screen.getByText(/Expires 2028-06-15/i)).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /Copy current owner address/i })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /Next: Choose Term/i })).toBeDisabled();
  });

  it("handles fail-closed mixnet-not-ready state without retry loops and supports manual retry", async () => {
    jest.useFakeTimers();
    (ipcRenderer.invoke as jest.Mock)
      .mockResolvedValueOnce({
        ok: false,
        reason: "mixnet-not-ready",
        transport: "nym",
        detail: "Nym mixnet is still bootstrapping.",
      })
      .mockResolvedValueOnce(availableAlice);

    render(<ZnsRegisterModal onClose={jest.fn()} renameWallet={jest.fn()} />, {
      contextOverrides: {
        currentWallet: mainWallet,
        addressesUnified: [ua1],
        info: mainInfo,
        zecPrice: 40,
        mixnetView: {
          statusKey: "mixnet.status.bootstrapping",
          narration: "Connecting",
          sendBlocked: true,
          recovery: "wait",
        },
      },
    });

    fireEvent.change(screen.getByRole("textbox", { name: /Desired Zcash Name/i }), {
      target: { value: "alice" },
    });
    fireEvent.click(screen.getByRole("button", { name: /Check availability/i }));

    expect(await screen.findByText(/Waiting for Nym Mixnet/i)).toBeInTheDocument();
    expect(screen.getByText(/Nym mixnet is still bootstrapping\./i)).toBeInTheDocument();

    // Ensure debounce does not auto-loop after an error response
    await act(async () => {
      jest.advanceTimersByTime(1500);
    });
    expect(ipcRenderer.invoke).toHaveBeenCalledTimes(1);

    fireEvent.click(screen.getByRole("button", { name: /Retry/i }));
    expect(await screen.findByText(/alice\.zcash is available/i)).toBeInTheDocument();
    expect(ipcRenderer.invoke).toHaveBeenCalledTimes(2);
  });

  it("blocks registration cleanly on unsupported regtest networks", () => {
    render(<ZnsRegisterModal onClose={jest.fn()} renameWallet={jest.fn()} />, {
      contextOverrides: {
        currentWallet: regtestWallet,
        addressesUnified: [ua1],
        mixnetView: OFF_MIXNET,
      },
    });

    expect(screen.getByText(/ZNS is unavailable on this network/i)).toBeInTheDocument();
    expect(screen.getByRole("textbox", { name: /Desired Zcash Name/i })).toBeDisabled();
    expect(screen.getByRole("button", { name: /Check availability/i })).toBeDisabled();
  });

  it("completes the full 4-step flow, renames wallet when opted in, and navigates to /send with prefillSend", async () => {
    const onClose = jest.fn();
    const renameWallet = jest.fn().mockResolvedValue(undefined);
    const builtForever: ZnsBuildClaimResult = {
      ok: true,
      memo: `ZNS:claim:forever:alice:${MAINNET_UA_2}`,
      treasuryAddress: MAINNET_TREASURY,
      normalizedName: "alice",
      termField: "forever",
      network: "mainnet",
      annualUsd: 188,
      foreverUsd: 752,
      termUsd: 752,
      estimatedZats: 1880000000,
      estimatedZec: "18.8",
      zip321Uri: `zcash:${MAINNET_TREASURY}?amount=18.8`,
    };

    (ipcRenderer.invoke as jest.Mock).mockImplementation(async (channel: string) => {
      if (channel === "zns:check-availability") return availableAlice;
      if (channel === "zns:build-claim") return builtForever;
      return {};
    });

    render(<ZnsRegisterModal onClose={onClose} renameWallet={renameWallet} />, {
      contextOverrides: {
        currentWallet: mainWallet,
        addressesUnified: [ua1, ua2],
        info: mainInfo,
        zecPrice: 40,
        mixnetView: READY_MIXNET,
      },
    });

    // Step 1: Search & availability
    fireEvent.change(screen.getByRole("textbox", { name: /Desired Zcash Name/i }), {
      target: { value: "alice.zcash" },
    });
    fireEvent.click(screen.getByRole("button", { name: /Check availability/i }));
    await screen.findByText(/alice\.zcash is available/i);
    fireEvent.click(screen.getByRole("button", { name: /Next: Choose Term/i }));

    // Step 2: Term & pricing
    expect(screen.getByText(/\$188 USD/)).toBeInTheDocument();
    expect(screen.getByText(/\$376 USD/)).toBeInTheDocument();
    expect(screen.getByText(/\$940 USD/)).toBeInTheDocument();
    expect(screen.getByText(/\$752 USD/)).toBeInTheDocument();
    expect(screen.getByText(/≈ 4\.7 ZEC/)).toBeInTheDocument();
    expect(screen.getByText(/≈ 18\.8 ZEC/)).toBeInTheDocument();
    expect(screen.getByText(/ZNS Mint calculates the authoritative ZEC amount on-chain/i)).toBeInTheDocument();

    const foreverRadio = screen.getByRole("radio", { name: /Forever/i });
    fireEvent.click(foreverRadio);
    expect(foreverRadio).toHaveAttribute("aria-checked", "true");
    fireEvent.click(screen.getByRole("button", { name: /Next: Target Address/i }));

    // Step 3: Target UA & wallet rename toggle
    const uaSelect = screen.getByRole("combobox", { name: /Target Unified Address/i });
    expect(uaSelect).toHaveValue(MAINNET_UA_1);
    fireEvent.change(uaSelect, { target: { value: MAINNET_UA_2 } });

    const renameCheckbox = screen.getByRole("checkbox", { name: /Set alice\.zcash as this wallet's name/i });
    expect(renameCheckbox).not.toBeChecked();
    fireEvent.click(renameCheckbox);
    expect(renameCheckbox).toBeChecked();

    fireEvent.click(screen.getByRole("button", { name: /Review Claim/i }));

    await waitFor(() =>
      expect(ipcRenderer.invoke).toHaveBeenCalledWith("zns:build-claim", {
        name: "alice",
        ua: MAINNET_UA_2,
        term: "forever",
        chain: "main",
        zecPriceUsd: 40,
      }),
    );

    // Step 4: Review canonical memo & continue to real Send screen
    expect(await screen.findByText(`ZNS:claim:forever:alice:${MAINNET_UA_2}`)).toBeInTheDocument();
    expect(screen.getByText(/Will rename to alice\.zcash/i)).toBeInTheDocument();
    expect(screen.getByText(/This send will travel over the Nym mixnet\./i)).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: /Continue to Send/i }));

    await waitFor(() => expect(renameWallet).toHaveBeenCalledWith(1, "alice.zcash"));
    expect(onClose).toHaveBeenCalledTimes(1);
    expect(mockNavigate).toHaveBeenCalledWith("/send", {
      state: {
        prefillSend: {
          to: MAINNET_TREASURY,
          amount: "18.8",
          memo: `ZNS:claim:forever:alice:${MAINNET_UA_2}`,
          label: "ZNS Mint (alice.zcash)",
          message: "Register alice.zcash (forever) via ZNS Mint",
          kind: "zns-claim",
          znsName: "alice.zcash",
        },
      },
    });
  });

  it("does not rename the wallet when the toggle is left unchecked", async () => {
    const onClose = jest.fn();
    const renameWallet = jest.fn().mockResolvedValue(undefined);
    (ipcRenderer.invoke as jest.Mock).mockImplementation(async (channel: string) => {
      if (channel === "zns:check-availability") return availableAlice;
      if (channel === "zns:build-claim") return builtClaim1y;
      return {};
    });

    render(<ZnsRegisterModal onClose={onClose} renameWallet={renameWallet} />, {
      contextOverrides: {
        currentWallet: mainWallet,
        addressesUnified: [ua1],
        info: mainInfo,
        zecPrice: 40,
        mixnetView: READY_MIXNET,
      },
    });

    fireEvent.change(screen.getByRole("textbox", { name: /Desired Zcash Name/i }), { target: { value: "alice" } });
    fireEvent.click(screen.getByRole("button", { name: /Check availability/i }));
    await screen.findByText(/alice\.zcash is available/i);
    fireEvent.click(screen.getByRole("button", { name: /Next: Choose Term/i }));
    fireEvent.click(screen.getByRole("button", { name: /Next: Target Address/i }));
    fireEvent.click(screen.getByRole("button", { name: /Review Claim/i }));
    await screen.findByText(`ZNS:claim:1y:alice:${MAINNET_UA_1}`);

    fireEvent.click(screen.getByRole("button", { name: /Continue to Send/i }));

    await waitFor(() => expect(mockNavigate).toHaveBeenCalledTimes(1));
    expect(renameWallet).not.toHaveBeenCalled();
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it("indicates Testnet (TAZ) clearly and handles unavailable live ZEC price", async () => {
    (ipcRenderer.invoke as jest.Mock).mockResolvedValue({
      ok: true,
      name: "satoshi",
      available: true,
      annualUsd: 48,
      foreverUsd: 192,
      treasuryAddress: TESTNET_TREASURY,
      network: "testnet",
      transport: "clearnet",
      checkedAt: 1700000000000,
    } satisfies ZnsAvailabilityResult);

    render(<ZnsRegisterModal onClose={jest.fn()} renameWallet={jest.fn()} />, {
      contextOverrides: {
        currentWallet: testWallet,
        addressesUnified: [testUa],
        info: testInfo,
        zecPrice: 0,
        mixnetView: OFF_MIXNET,
      },
    });

    expect(screen.getByText("Testnet")).toBeInTheDocument();
    expect(screen.getByText("Clearnet")).toBeInTheDocument();

    fireEvent.change(screen.getByRole("textbox", { name: /Desired Zcash Name/i }), { target: { value: "satoshi" } });
    fireEvent.click(screen.getByRole("button", { name: /Check availability/i }));
    expect(await screen.findByText(/Checked via Clearnet/i)).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: /Next: Choose Term/i }));
    expect(screen.getByText(/Testnet \(TAZ\) registration applies only to the Zcash Testnet ZNS registry/i)).toBeInTheDocument();
    expect(screen.getAllByText(/Live TAZ estimate unavailable/i).length).toBe(4);
  });

  it("validates protected-name access codes and surfaces build-claim failures", async () => {
    (ipcRenderer.invoke as jest.Mock).mockImplementation(async (channel: string) => {
      if (channel === "zns:check-availability") return availableAlice;
      if (channel === "zns:build-claim") {
        return { ok: false, reason: "invalid-access-code", detail: "Access code rejected." };
      }
      return {};
    });

    render(<ZnsRegisterModal onClose={jest.fn()} renameWallet={jest.fn()} />, {
      contextOverrides: {
        currentWallet: mainWallet,
        addressesUnified: [ua1],
        info: mainInfo,
        zecPrice: 40,
        mixnetView: READY_MIXNET,
      },
    });

    fireEvent.change(screen.getByRole("textbox", { name: /Desired Zcash Name/i }), { target: { value: "alice" } });
    fireEvent.click(screen.getByRole("button", { name: /Check availability/i }));
    await screen.findByText(/alice\.zcash is available/i);
    fireEvent.click(screen.getByRole("button", { name: /Next: Choose Term/i }));
    fireEvent.click(screen.getByRole("button", { name: /Next: Target Address/i }));

    fireEvent.click(screen.getByRole("button", { name: /6-digit access code/i }));
    const codeField = screen.getByRole("textbox", { name: /Protected name access code/i });
    const reviewBtn = screen.getByRole("button", { name: /Review Claim/i });

    fireEvent.change(codeField, { target: { value: "123" } });
    expect(screen.getByText(/Access code must be exactly 6 digits/i)).toBeInTheDocument();
    expect(reviewBtn).toBeDisabled();

    fireEvent.change(codeField, { target: { value: "654321" } });
    expect(reviewBtn).toBeEnabled();
    fireEvent.click(reviewBtn);

    await waitFor(() =>
      expect(ipcRenderer.invoke).toHaveBeenCalledWith("zns:build-claim", {
        name: "alice",
        ua: MAINNET_UA_1,
        term: { years: 1 },
        chain: "main",
        accessCode: "654321",
        zecPriceUsd: 40,
      }),
    );
    expect(await screen.findByText(/Access code rejected\./i)).toBeInTheDocument();
  });

  it("disables Continue to Send on view-only wallets while still allowing memo inspection", async () => {
    (ipcRenderer.invoke as jest.Mock).mockImplementation(async (channel: string) => {
      if (channel === "zns:check-availability") return availableAlice;
      if (channel === "zns:build-claim") return builtClaim1y;
      return {};
    });

    render(<ZnsRegisterModal onClose={jest.fn()} renameWallet={jest.fn()} />, {
      contextOverrides: {
        currentWallet: mainWallet,
        addressesUnified: [ua1],
        info: mainInfo,
        zecPrice: 40,
        mixnetView: READY_MIXNET,
        readOnly: true,
      },
    });

    fireEvent.change(screen.getByRole("textbox", { name: /Desired Zcash Name/i }), { target: { value: "alice" } });
    fireEvent.click(screen.getByRole("button", { name: /Check availability/i }));
    await screen.findByText(/alice\.zcash is available/i);
    fireEvent.click(screen.getByRole("button", { name: /Next: Choose Term/i }));
    fireEvent.click(screen.getByRole("button", { name: /Next: Target Address/i }));
    fireEvent.click(screen.getByRole("button", { name: /Review Claim/i }));

    expect(await screen.findByText(`ZNS:claim:1y:alice:${MAINNET_UA_1}`)).toBeInTheDocument();
    expect(screen.getByText(/View-only wallets cannot send funds/i)).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /Continue to Send/i })).toBeDisabled();
  });
});
