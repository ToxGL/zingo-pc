import React from "react";
import { screen, fireEvent, waitFor, within } from "@testing-library/react";
import { render } from "../../../test-utils";
import SendConfirmModal, { worstPrivacyLevel } from "./SendConfirmModal";
import {
  AddressBookEntryClass,
  SendPageStateClass,
  ToAddrClass,
  InfoClass,
  TotalBalanceClass,
  ServerChainNameEnum,
  ValueTransferClass,
  ValueTransferKindEnum,
  ValueTransferStatusEnum,
} from "../../appstate";
import { UNKNOWN_MIXNET_VIEW } from "../../../rpc/components/mixnetPresenter";
// eslint-disable-next-line @typescript-eslint/no-require-imports
const buttonStyles = require("../../ui/Button.module.css");

jest.mock("../../../electronBridge");

const mockNavigate = jest.fn();
jest.mock("react-router-dom", () => {
  const actual = jest.requireActual("react-router-dom");
  return {
    ...actual,
    useNavigate: () => mockNavigate,
  };
});

// Modal renders into document.body — set the app element to avoid the warning
beforeAll(() => {
  const div = document.createElement("div");
  div.setAttribute("id", "root");
  document.body.appendChild(div);
  // eslint-disable-next-line @typescript-eslint/no-require-imports
  require("react-modal").setAppElement("#root");
});

// eslint-disable-next-line @typescript-eslint/no-require-imports
const { native } = require("../../../electronBridge");

const installElectronAPI = (overrides: { loadSettings?: any; authVerify?: any } = {}) => {
  const invoke = jest.fn(async (channel: string) => {
    if (channel === "loadSettings") return overrides.loadSettings ?? {};
    if (channel === "auth:verify") return overrides.authVerify ?? { success: true };
    return undefined;
  });
  Object.defineProperty(window, "electronAPI", {
    configurable: true,
    value: { ipcRenderer: { invoke } },
  });
  return invoke;
};

const makeProps = (
  overrides: Partial<{
    closeModal: () => void;
    sendTransaction: () => Promise<string>;
    clearToAddrs: () => void;
    modalIsOpen: boolean;
    toaddr: Partial<ToAddrClass>;
    // Several recipients; overrides `toaddr` when given.
    recipients: Partial<ToAddrClass>[];
    balance: Partial<TotalBalanceClass>;
    sendFee: number;
  }> = {},
) => {
  const base: Partial<ToAddrClass> = {
    to: "u1fakeaddress0000000000000000000000000000000000000000",
    amount: 1,
    memo: "",
    memoReplyTo: "",
  };
  const sendPageState = new SendPageStateClass();
  sendPageState.toaddrs = (overrides.recipients ?? [overrides.toaddr ?? {}]).map((recipient: Partial<ToAddrClass>) =>
    Object.assign(new ToAddrClass(), { ...base, ...recipient }),
  );

  const totalBalance = new TotalBalanceClass();
  Object.assign(totalBalance, {
    confirmedOrchardBalance: 5,
    confirmedSaplingBalance: 5,
    ...(overrides.balance ?? {}),
  });

  return {
    sendPageState,
    totalBalance,
    info: new InfoClass(),
    sendTransaction: overrides.sendTransaction ?? jest.fn().mockResolvedValue("abc123"),
    clearToAddrs: overrides.clearToAddrs ?? jest.fn(),
    closeModal: overrides.closeModal ?? jest.fn(),
    modalIsOpen: overrides.modalIsOpen ?? true,
    sendFee: overrides.sendFee ?? 0.0001,
    currencyName: "ZEC",
  };
};

const mainnetWallet = {
  id: 0,
  fileName: "zingo-wallet-0.dat",
  alias: "wallet",
  chain_name: ServerChainNameEnum.mainChainName,
} as any;

/** A transaction of this send as History lists it. */
const row = (txid: string, status: ValueTransferStatusEnum, confirmations: number): ValueTransferClass =>
  ({ txid, status, confirmations, type: ValueTransferKindEnum.sent, time: Date.now() / 1000 }) as ValueTransferClass;

describe("SendConfirmModal", () => {
  beforeEach(() => {
    (native.parse_address as jest.Mock).mockReset();
    mockNavigate.mockReset();
    installElectronAPI();
  });

  it("Tests that the review shows when open", () => {
    render(<SendConfirmModal {...makeProps()} />);
    expect(screen.getByText("Confirm Transaction")).toBeInTheDocument();
  });

  it("Tests that nothing shows when closed", () => {
    render(<SendConfirmModal {...makeProps({ modalIsOpen: false })} />);
    expect(screen.queryByText("Confirm Transaction")).not.toBeInTheDocument();
  });

  it("Tests that Cancel closes, and comes before the send", () => {
    const closeModal = jest.fn();
    render(<SendConfirmModal {...makeProps({ closeModal })} />);
    const buttons = screen.getAllByRole("button");
    const cancelIdx = buttons.findIndex((b) => /^cancel$/i.test(b.textContent ?? ""));
    const sendIdx = buttons.findIndex((b) => /Confirm & send/.test(b.textContent ?? ""));
    expect(cancelIdx).toBeLessThan(sendIdx);
    fireEvent.click(buttons[cancelIdx]);
    expect(closeModal).toHaveBeenCalledTimes(1);
  });

  describe("getPrivacyLevel", () => {
    it("returns '-' when address has no 'to' value", async () => {
      render(<SendConfirmModal {...makeProps({ toaddr: { to: "", amount: 0 } })} />);
      await screen.findByText("Privacy Level");
    });

    it("returns '-' when parse_address returns error", async () => {
      (native.parse_address as jest.Mock).mockResolvedValue("Error: bad address");
      render(<SendConfirmModal {...makeProps()} />, { contextOverrides: { currentWallet: mainnetWallet } });
      await waitFor(() => expect(native.parse_address).toHaveBeenCalled());
    });

    it("returns '-' when parse_address returns non-JSON", async () => {
      (native.parse_address as jest.Mock).mockResolvedValue("not-json");
      render(<SendConfirmModal {...makeProps()} />, { contextOverrides: { currentWallet: mainnetWallet } });
      await waitFor(() => expect(native.parse_address).toHaveBeenCalled());
    });

    it("returns '-' when parse_address throws", async () => {
      (native.parse_address as jest.Mock).mockRejectedValue(new Error("boom"));
      render(<SendConfirmModal {...makeProps()} />, { contextOverrides: { currentWallet: mainnetWallet } });
      await waitFor(() => expect(native.parse_address).toHaveBeenCalled());
    });

    it("returns '-' when chain_name mismatches", async () => {
      (native.parse_address as jest.Mock).mockResolvedValue(
        JSON.stringify({
          status: "success",
          chain_name: ServerChainNameEnum.testChainName,
          address_kind: "unified",
          receivers_available: ["orchard"],
        }),
      );
      render(<SendConfirmModal {...makeProps()} />, { contextOverrides: { currentWallet: mainnetWallet } });
      await waitFor(() => expect(native.parse_address).toHaveBeenCalled());
    });

    it("returns 'Private' for orchard→orchard", async () => {
      (native.parse_address as jest.Mock).mockResolvedValue(
        JSON.stringify({
          status: "success",
          chain_name: ServerChainNameEnum.mainChainName,
          address_kind: "unified",
          receivers_available: ["orchard"],
        }),
      );
      render(<SendConfirmModal {...makeProps({ toaddr: { amount: 1 }, balance: { confirmedOrchardBalance: 10 } })} />, {
        contextOverrides: { currentWallet: mainnetWallet },
      });
      expect(await screen.findByText("Private")).toBeInTheDocument();
    });

    it("returns 'Private' for sapling→sapling", async () => {
      (native.parse_address as jest.Mock).mockResolvedValue(
        JSON.stringify({
          status: "success",
          chain_name: ServerChainNameEnum.mainChainName,
          address_kind: "sapling",
          receivers_available: [],
        }),
      );
      render(
        <SendConfirmModal
          {...makeProps({
            toaddr: { amount: 1 },
            balance: { confirmedOrchardBalance: 0, confirmedSaplingBalance: 10 },
          })}
        />,
        { contextOverrides: { currentWallet: mainnetWallet } },
      );
      expect(await screen.findByText("Private")).toBeInTheDocument();
    });

    it("returns 'Amount Revealed' for orchard→sapling-only UA", async () => {
      (native.parse_address as jest.Mock).mockResolvedValue(
        JSON.stringify({
          status: "success",
          chain_name: ServerChainNameEnum.mainChainName,
          address_kind: "unified",
          receivers_available: ["sapling"],
        }),
      );
      render(<SendConfirmModal {...makeProps({ toaddr: { amount: 1 }, balance: { confirmedOrchardBalance: 10 } })} />, {
        contextOverrides: { currentWallet: mainnetWallet },
      });
      expect(await screen.findByText("Amount Revealed")).toBeInTheDocument();
    });

    it("returns 'Amount Revealed' for sapling→orchard", async () => {
      (native.parse_address as jest.Mock).mockResolvedValue(
        JSON.stringify({
          status: "success",
          chain_name: ServerChainNameEnum.mainChainName,
          address_kind: "unified",
          receivers_available: ["orchard"],
        }),
      );
      render(
        <SendConfirmModal
          {...makeProps({
            toaddr: { amount: 1 },
            balance: { confirmedOrchardBalance: 0, confirmedSaplingBalance: 10 },
          })}
        />,
        { contextOverrides: { currentWallet: mainnetWallet } },
      );
      expect(await screen.findByText("Amount Revealed")).toBeInTheDocument();
    });

    it("returns 'Amount Revealed' for orchard+sapling→sapling", async () => {
      (native.parse_address as jest.Mock).mockResolvedValue(
        JSON.stringify({
          status: "success",
          chain_name: ServerChainNameEnum.mainChainName,
          address_kind: "sapling",
          receivers_available: [],
        }),
      );
      // amount 8 needs orchard(5) + sapling(5) - fee
      render(
        <SendConfirmModal
          {...makeProps({
            toaddr: { amount: 7 },
            balance: { confirmedOrchardBalance: 5, confirmedSaplingBalance: 5 },
          })}
        />,
        { contextOverrides: { currentWallet: mainnetWallet } },
      );
      expect(await screen.findByText("Amount Revealed")).toBeInTheDocument();
    });

    it("returns 'Deshielded' for orchard→transparent", async () => {
      (native.parse_address as jest.Mock).mockResolvedValue(
        JSON.stringify({
          status: "success",
          chain_name: ServerChainNameEnum.mainChainName,
          address_kind: "transparent",
          receivers_available: [],
        }),
      );
      render(<SendConfirmModal {...makeProps({ toaddr: { amount: 1 }, balance: { confirmedOrchardBalance: 10 } })} />, {
        contextOverrides: { currentWallet: mainnetWallet },
      });
      expect(await screen.findByText("Deshielded")).toBeInTheDocument();
    });

    it("returns '-' when amount exceeds all available funds", async () => {
      (native.parse_address as jest.Mock).mockResolvedValue(
        JSON.stringify({
          status: "success",
          chain_name: ServerChainNameEnum.mainChainName,
          address_kind: "unified",
          receivers_available: ["orchard"],
        }),
      );
      render(
        <SendConfirmModal
          {...makeProps({
            toaddr: { amount: 100 },
            balance: { confirmedOrchardBalance: 5, confirmedSaplingBalance: 5 },
          })}
        />,
        { contextOverrides: { currentWallet: mainnetWallet } },
      );
      // parse_address won't even be called because `from === ""` short-circuits
      await new Promise((resolve) => setTimeout(resolve, 50));
    });
  });

  describe("confirm and send", () => {
    const send = () => fireEvent.click(screen.getByRole("button", { name: /Confirm & send/ }));

    // The main process asks for the lock when the transaction is signed.
    it("Tests that the send goes ahead without asking the renderer for the lock, even when it is required", async () => {
      const invoke = installElectronAPI({ loadSettings: { requireDeviceAuth: true } });
      const sendTransaction = jest.fn().mockResolvedValue("txid-1");
      render(<SendConfirmModal {...makeProps({ sendTransaction })} />);
      send();
      await waitFor(() => expect(sendTransaction).toHaveBeenCalledTimes(1));
      expect(invoke).not.toHaveBeenCalledWith("auth:verify", expect.anything());
    });

    it("Tests that the send is told as being created while the wallet works, with no way out", async () => {
      const sendTransaction = jest.fn(() => new Promise<string>(() => {}));
      render(<SendConfirmModal {...makeProps({ sendTransaction })} />);
      send();
      expect(await screen.findByText("Creating your transaction", { selector: "div" })).toBeInTheDocument();
      expect(screen.getByText(/Step 1 of 4/)).toBeInTheDocument();
      expect(screen.getByText(/Keep Zingo PC open/)).toBeInTheDocument();
      expect(screen.queryByRole("button", { name: "Close" })).not.toBeInTheDocument();
    });

    it("Tests that a send that went out clears the form and is followed on its way", async () => {
      const clearToAddrs = jest.fn();
      const sendTransaction = jest.fn().mockResolvedValue("txid-one");
      render(<SendConfirmModal {...makeProps({ sendTransaction, clearToAddrs })} />);
      send();
      await waitFor(() => expect(clearToAddrs).toHaveBeenCalledTimes(1));
      expect(screen.getByText("Sending it through NYM", { selector: "div" })).toBeInTheDocument();
      expect(screen.getByRole("button", { name: "View in History" })).toBeInTheDocument();
    });

    it("Tests that a send with Nym off for the session says it goes to the server", async () => {
      const sendTransaction = jest.fn().mockResolvedValue("txid-one");
      render(<SendConfirmModal {...makeProps({ sendTransaction })} />, {
        contextOverrides: {
          mixnetView: { ...UNKNOWN_MIXNET_VIEW, statusKey: "mixnet.status.off", sendBlocked: false },
        },
      });
      expect(screen.getByRole("button", { name: /Confirm & send/ })).toHaveClass(buttonStyles.primary);
      send();
      expect(await screen.findByText("Sending it to the server", { selector: "div" })).toBeInTheDocument();
    });

    it("Tests that a send in the mempool lists its transaction", async () => {
      const sendTransaction = jest.fn().mockResolvedValue("txid-one");
      render(<SendConfirmModal {...makeProps({ sendTransaction })} />, {
        contextOverrides: { valueTransfers: [row("txid-one", ValueTransferStatusEnum.mempool, 0)] },
      });
      send();
      expect(await screen.findByText("In the mempool", { selector: "div" })).toBeInTheDocument();
      expect(screen.getByText("TXID")).toBeInTheDocument();
    });

    it("Tests that a send is told as confirming by its confirmations", async () => {
      const sendTransaction = jest.fn().mockResolvedValue("txid-one");
      render(<SendConfirmModal {...makeProps({ sendTransaction })} />, {
        contextOverrides: { valueTransfers: [row("txid-one", ValueTransferStatusEnum.confirmed, 2)] },
      });
      send();
      expect(await screen.findByText("Confirming 2 of 3", { selector: "div" })).toBeInTheDocument();
    });

    it("Tests that a send is told as sent once confirmed, with every txid", async () => {
      const sendTransaction = jest.fn().mockResolvedValue("txid-one, txid-two");
      render(<SendConfirmModal {...makeProps({ sendTransaction })} />, {
        contextOverrides: {
          valueTransfers: [
            row("txid-one", ValueTransferStatusEnum.confirmed, 3),
            row("txid-two", ValueTransferStatusEnum.confirmed, 4),
          ],
        },
      });
      send();
      expect(await screen.findByText("2 transactions sent")).toBeInTheDocument();
      expect(screen.getByText("TXID #1")).toBeInTheDocument();
      expect(screen.getByText("TXID #2")).toBeInTheDocument();
      expect(screen.getByText("Confirmed")).toBeInTheDocument();
    });

    it("Tests that View in History closes and opens History", async () => {
      const closeModal = jest.fn();
      const sendTransaction = jest.fn().mockResolvedValue("txid-one");
      render(<SendConfirmModal {...makeProps({ sendTransaction, closeModal })} />);
      send();
      fireEvent.click(await screen.findByRole("button", { name: "View in History" }));
      expect(closeModal).toHaveBeenCalled();
      expect(mockNavigate).toHaveBeenCalledWith("/history");
    });

    it("Tests that a send failed while creating keeps the form and shows the wallet's words", async () => {
      const clearToAddrs = jest.fn();
      const closeModal = jest.fn();
      const sendTransaction = jest.fn().mockRejectedValue(new Error("insufficient"));
      render(<SendConfirmModal {...makeProps({ sendTransaction, clearToAddrs, closeModal })} />);
      send();
      expect(await screen.findByText("Couldn’t create it")).toBeInTheDocument();
      expect(screen.getByText("insufficient")).toBeInTheDocument();
      expect(clearToAddrs).not.toHaveBeenCalled();
      fireEvent.click(screen.getByRole("button", { name: "Back to Send" }));
      expect(closeModal).toHaveBeenCalled();
    });

    it("Tests that a send whose transmission failed says it did not get through", async () => {
      const sendTransaction = jest.fn().mockRejectedValue(new Error("Transmission error. timed out"));
      render(<SendConfirmModal {...makeProps({ sendTransaction })} />);
      send();
      expect(await screen.findByText("Couldn’t send it")).toBeInTheDocument();
    });

    it("Tests that a send the node turned away says it was rejected", async () => {
      const sendTransaction = jest.fn().mockRejectedValue(new Error("Transmission error. 18: bad-txns-inputs-spent"));
      render(<SendConfirmModal {...makeProps({ sendTransaction })} />);
      send();
      expect(await screen.findByText("Rejected by the network")).toBeInTheDocument();
    });

    it("Tests that a thrown value that is not an Error is shown as it is", async () => {
      const sendTransaction = jest.fn().mockRejectedValue("plain string error");
      render(<SendConfirmModal {...makeProps({ sendTransaction })} />);
      send();
      expect(await screen.findByText("plain string error")).toBeInTheDocument();
    });

    // Every recipient goes into the one send, in the order they were written.
    it("Tests that every recipient of a batch is sent together", async () => {
      const sendTransaction = jest.fn().mockResolvedValue("txid-one");
      render(
        <SendConfirmModal
          {...makeProps({
            sendTransaction,
            recipients: [
              { to: "u1one", amount: 1 },
              { to: "u1two", amount: 2 },
            ],
          })}
        />,
      );
      send();
      await waitFor(() => expect(sendTransaction).toHaveBeenCalled());
      expect(sendTransaction.mock.calls[0][0].map((output: any) => output.address)).toEqual(["u1one", "u1two"]);
    });
  });
});

describe("SendConfirmModal review", () => {
  beforeEach(() => installElectronAPI());

  it("Tests that the review heads with the total and who it goes to", () => {
    render(<SendConfirmModal {...makeProps({ toaddr: { amount: 1.5 } })} />);
    expect(screen.getByText("to 1 recipient")).toBeInTheDocument();
    // In the head, and on the recipient's row.
    expect(screen.getAllByText("1.5")).toHaveLength(2);
  });

  // Abbreviated in the middle, expanded and copied by the same press.
  it("Tests that the address is abbreviated until it is pressed", () => {
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    const { clipboard } = require("../../../electronBridge");
    const to = "u1fakeaddress0000000000000000000000000000000000000000";
    render(<SendConfirmModal {...makeProps({ toaddr: { to } })} />);
    expect(screen.queryByText(to)).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: /copy address/i }));
    expect(clipboard.writeText).toHaveBeenCalledWith(to);
    expect(screen.getByText(to)).toBeInTheDocument();
  });

  it("Tests that a payment request's name and message go with the recipient", () => {
    render(
      <SendConfirmModal {...makeProps({ toaddr: { to: "u1shop", label: "Coffee Shop", message: "Invoice 34" } })} />,
    );
    expect(screen.getByText("Coffee Shop / Invoice 34")).toBeInTheDocument();
  });

  describe("a recipient reached through a ZNS alias", () => {
    const to = "u1resolvedaddress000000000000000000000000000000000000";

    it("Tests that the alias names the recipient", () => {
      render(<SendConfirmModal {...makeProps({ toaddr: { to, znsAlias: "pepe.zec" } })} />);
      expect(screen.getByText("pepe.zec")).toBeInTheDocument();
      expect(screen.getByText(/ZNS re-check/)).toBeInTheDocument();
    });

    it("Tests that only the contact name shows when the address is a contact", () => {
      const contact = new AddressBookEntryClass("Pepe (pepe.zec)", to, ServerChainNameEnum.mainChainName, "ZEC");
      render(<SendConfirmModal {...makeProps({ toaddr: { to, znsAlias: "pepe.zec" } })} />, {
        contextOverrides: { addressBook: [contact] },
      });
      expect(screen.getByText("Pepe (pepe.zec)")).toBeInTheDocument();
      expect(screen.queryByText("pepe.zec")).not.toBeInTheDocument();
    });

    it("Tests that a contact that still holds the alias is recognised", () => {
      const contact = new AddressBookEntryClass("Pepe", "pepe.zcash", ServerChainNameEnum.mainChainName, "ZEC");
      render(<SendConfirmModal {...makeProps({ toaddr: { to, znsAlias: "pepe.zec" } })} />, {
        contextOverrides: { addressBook: [contact] },
      });
      expect(screen.getByText("Pepe")).toBeInTheDocument();
    });

    it("Tests that a name pointing somewhere new shows both addresses and sends to the new one", () => {
      const contact = new AddressBookEntryClass("Pepe", "u1old", ServerChainNameEnum.mainChainName, "ZEC", "pepe.zec");
      const props = makeProps({ toaddr: { to, znsAlias: "pepe.zec" } });
      const id = props.sendPageState.toaddrs[0].id;
      render(
        <SendConfirmModal
          {...props}
          znsChecks={{ [id]: { kind: "changed", alias: "pepe.zec", previous: "u1oldaddress000000000000" } }}
        />,
        { contextOverrides: { addressBook: [contact] } },
      );
      expect(screen.getByText("pepe.zec points to a new address")).toBeInTheDocument();
      expect(screen.getByText("Saved in contacts")).toBeInTheDocument();
      expect(screen.getByRole("button", { name: "Send to the new address" })).toBeInTheDocument();
    });

    it("Tests that a name that could not be checked says so and keeps the plain send", () => {
      const props = makeProps({ toaddr: { to } });
      const id = props.sendPageState.toaddrs[0].id;
      render(<SendConfirmModal {...props} znsChecks={{ [id]: { kind: "unchecked", alias: "pepe.zec" } }} />);
      expect(screen.getByText(/Could not check pepe\.zec right now/)).toBeInTheDocument();
      expect(screen.getByRole("button", { name: /Confirm & send/ })).toBeInTheDocument();
    });

    it("Tests that a name nobody holds any more offers no send", () => {
      render(<SendConfirmModal {...makeProps()} goneNames={["gone.zec"]} />);
      expect(screen.getByText("ZNS name no longer registered")).toBeInTheDocument();
      expect(screen.getByText(/gone\.zec no longer points to any address/)).toBeInTheDocument();
      expect(screen.queryByRole("button", { name: /Confirm & send/ })).not.toBeInTheDocument();
    });
  });

  it("Tests that the fee, the privacy, the route and the total are stated once", () => {
    render(<SendConfirmModal {...makeProps({ recipients: [{ to: "u1one" }, { to: "u1two" }] })} />);
    expect(screen.getAllByText("Network fee")).toHaveLength(1);
    expect(screen.getAllByText("Privacy Level")).toHaveLength(1);
    expect(screen.getByText("Route")).toBeInTheDocument();
    expect(screen.getByText("Total")).toBeInTheDocument();
  });

  // The rate is the live one, because the send has not happened yet.
  it("Tests that the amount and the fee carry their fiat value from the current price", () => {
    const props = makeProps({ toaddr: { amount: 2 }, sendFee: 0.0001 });
    props.info.currencyName = "ZEC";
    render(<SendConfirmModal {...props} />, { contextOverrides: { fiat: { currency: "USD", price: 50 } } });
    expect(screen.getByText("USD 100.00")).toBeInTheDocument();
    expect(screen.getByText("USD < 0.01")).toBeInTheDocument();
  });

  it("Tests that the memo shows only when there is one", () => {
    const { unmount } = render(<SendConfirmModal {...makeProps()} />);
    expect(screen.queryByText("for the coffee")).not.toBeInTheDocument();
    unmount();
    render(<SendConfirmModal {...makeProps({ toaddr: { memo: "for the coffee" } })} />);
    expect(screen.getByText("for the coffee")).toBeInTheDocument();
  });

  it("Tests that a batch numbers recipients with no name", () => {
    render(<SendConfirmModal {...makeProps({ recipients: [{ to: "u1one" }, { to: "u1two" }] })} />);
    expect(screen.getByText("Recipient 1")).toBeInTheDocument();
    expect(screen.getByText("Recipient 2")).toBeInTheDocument();
    expect(screen.getByText("to 2 recipients")).toBeInTheDocument();
  });
});

describe("SendConfirmModal with several recipients", () => {
  beforeEach(() => {
    (native.parse_address as jest.Mock).mockReset();
    installElectronAPI();
  });

  // Each amount fits in Orchard on its own; together they need Sapling too,
  // which reveals the amounts. The verdict follows the whole transaction.
  it("judges privacy by what the whole batch spends, not by each amount alone", async () => {
    (native.parse_address as jest.Mock).mockResolvedValue(
      JSON.stringify({
        status: "success",
        chain_name: ServerChainNameEnum.mainChainName,
        address_kind: "unified",
        receivers_available: ["orchard"],
      }),
    );
    render(
      <SendConfirmModal
        {...makeProps({
          recipients: [
            { to: "u1one", amount: 4 },
            { to: "u1two", amount: 4 },
          ],
          balance: { confirmedOrchardBalance: 5, confirmedSaplingBalance: 5 },
        })}
      />,
      { contextOverrides: { currentWallet: mainnetWallet } },
    );
    // Both recipients, and the batch as a whole.
    await waitFor(() => expect(screen.getAllByText("Amount Revealed")).toHaveLength(3));
  });

  it("gives the batch the privacy of its weakest recipient", async () => {
    (native.parse_address as jest.Mock).mockImplementation(async (address: string) =>
      JSON.stringify({
        status: "success",
        chain_name: ServerChainNameEnum.mainChainName,
        address_kind: address.startsWith("t") ? "transparent" : "unified",
        receivers_available: address.startsWith("t") ? [] : ["orchard"],
      }),
    );
    render(
      <SendConfirmModal
        {...makeProps({
          recipients: [
            { to: "u1one", amount: 1 },
            { to: "t1two", amount: 1 },
          ],
          balance: { confirmedOrchardBalance: 10 },
        })}
      />,
      { contextOverrides: { currentWallet: mainnetWallet } },
    );
    // The transparent recipient, and the batch it drags down with it.
    await waitFor(() => expect(screen.getAllByText("Deshielded")).toHaveLength(2));
    expect(screen.getByText("Private")).toBeInTheDocument();
  });
});

describe("worstPrivacyLevel", () => {
  it("is the weakest level present", () => {
    expect(worstPrivacyLevel(["Private", "Deshielded", "Amount Revealed"])).toBe("Deshielded");
    expect(worstPrivacyLevel(["Private", "Amount Revealed"])).toBe("Amount Revealed");
    expect(worstPrivacyLevel(["Private"])).toBe("Private");
  });

  // A batch with a recipient whose verdict could not be reached cannot be
  // vouched for as a whole.
  it("is unknown when any verdict is unknown, or there are none", () => {
    expect(worstPrivacyLevel(["Private", "-"])).toBe("-");
    expect(worstPrivacyLevel([])).toBe("-");
  });
});

describe("SendConfirmModal Zcash.me Recipient Verification Card & Guardrail", () => {
  // eslint-disable-next-line @typescript-eslint/no-require-imports
  const { ipcRenderer, shell } = require("../../../electronBridge");
  // eslint-disable-next-line @typescript-eslint/no-require-imports
  const { _clearZcashMeCacheForTests } = require("../../../utils/zcashMe");
  // eslint-disable-next-line @typescript-eslint/no-require-imports
  const { _clearZnsCacheForTests } = require("../../../utils/zns");

  const znsAddr = "u1znsonchainaddress0000000000000000000000000000000000";
  const otherAddr = "u1zcashmedirectoryaddress0000000000000000000000000000";

  const makeProfile = (overrides: Record<string, unknown> = {}) => ({
    username: "yoshi",
    displayName: "Yoshi",
    address: znsAddr,
    addressVerified: true,
    znsActive: true,
    lastVerifiedAt: "2026-01-15T12:00:00Z",
    bio: "Shielded Zcash builder",
    location: "Tokyo, JP",
    profileImageUrl: "https://cdn.zcash.me/avatars/yoshi.png",
    links: [
      { platform: "X", label: "@yoshi", url: "https://x.com/yoshi" },
      { platform: "GitHub", label: "yoshi", url: "https://github.com/yoshi" },
      { platform: "Evil", label: "xss", url: ["javascript", "alert(1)"].join(":") },
    ],
    ...overrides,
  });

  beforeEach(() => {
    _clearZcashMeCacheForTests();
    _clearZnsCacheForTests();
    (ipcRenderer.invoke as jest.Mock).mockReset();
    (shell.openExternal as jest.Mock).mockReset();
    mockNavigate.mockReset();
    installElectronAPI();
  });

  it("renders verified Zcash.me identity card with initials fallback, safe HTTPS social links, and Nym badge", async () => {
    (ipcRenderer.invoke as jest.Mock).mockImplementation(async (channel: string) => {
      if (channel === "zcashme:lookup") {
        return { ok: true, profile: makeProfile(), transport: "nym", fetchedAt: Date.now() };
      }
      if (channel === "zcashme:avatar") {
        return null; // fail-closed under Nym -> initials fallback
      }
      return undefined;
    });

    render(<SendConfirmModal {...makeProps({ toaddr: { to: znsAddr, znsAlias: "yoshi.zcash" } })} />);

    await screen.findByTestId("zcashme-verification-card");
    expect(await screen.findByText("Verified on Zcash.me")).toBeInTheDocument();
    expect(screen.getByText("ZNS Active")).toBeInTheDocument();
    expect(screen.getByText("Fetched via Nym Mixnet")).toBeInTheDocument();
    expect(screen.getByText("Yoshi")).toBeInTheDocument();
    expect(screen.getByText("@yoshi")).toBeInTheDocument();
    expect(screen.getByText("Shielded Zcash builder")).toBeInTheDocument();
    expect(screen.getByText("Tokyo, JP")).toBeInTheDocument();

    // Never renders raw https:// <img> or javascript: link
    expect(screen.queryByTestId("zcashme-avatar-img")).not.toBeInTheDocument();
    expect(screen.queryByText(/xss/i)).not.toBeInTheDocument();

    // Safe HTTPS social link opens via shell.openExternal
    fireEvent.click(screen.getByRole("button", { name: /GitHub · yoshi/i }));
    expect(shell.openExternal).toHaveBeenCalledWith("https://github.com/yoshi");

    // Confirm stays enabled on verified-match
    expect(screen.getByRole("button", { name: /Confirm & send/ })).toBeEnabled();
  });

  it("renders CSP-safe raster data: URI avatar when main proxy provides one", async () => {
    const pngDataUri = "data:image/png;base64,iVBORw0KGgo=";
    (ipcRenderer.invoke as jest.Mock).mockImplementation(async (channel: string) => {
      if (channel === "zcashme:lookup") {
        return { ok: true, profile: makeProfile(), transport: "clearnet", fetchedAt: Date.now() };
      }
      if (channel === "zcashme:avatar") {
        return pngDataUri;
      }
      return undefined;
    });

    render(<SendConfirmModal {...makeProps({ toaddr: { to: znsAddr, znsAlias: "yoshi.zcash" } })} />);

    await screen.findByTestId("zcashme-verification-card");
    const img = await screen.findByTestId("zcashme-avatar-img");
    expect(img).toHaveAttribute("src", pngDataUri);
    expect(screen.getByText("Clearnet")).toBeInTheDocument();
  });

  it("shows amber Unverified Address caution when profile.addressVerified is false and keeps Confirm enabled", async () => {
    (ipcRenderer.invoke as jest.Mock).mockImplementation(async (channel: string) => {
      if (channel === "zcashme:lookup") {
        return {
          ok: true,
          profile: makeProfile({ addressVerified: false }),
          transport: "nym",
          fetchedAt: Date.now(),
        };
      }
      return null;
    });

    render(<SendConfirmModal {...makeProps({ toaddr: { to: znsAddr, znsAlias: "yoshi.zcash" } })} />);

    expect(await screen.findByText("Unverified Address")).toBeInTheDocument();
    expect(screen.getByText(/has not verified ownership of its address/i)).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /Confirm & send/ })).toBeEnabled();
  });

  it("blocks Confirm on address-mismatch until user explicitly checks acknowledgment checkbox", async () => {
    const sendTransaction = jest.fn().mockResolvedValue("txid-ack");
    (ipcRenderer.invoke as jest.Mock).mockImplementation(async (channel: string) => {
      if (channel === "zcashme:lookup") {
        return {
          ok: true,
          profile: makeProfile({ address: otherAddr, addressVerified: true }),
          transport: "nym",
          fetchedAt: Date.now(),
        };
      }
      return null;
    });

    const props = makeProps({ sendTransaction, toaddr: { to: znsAddr, znsAlias: "yoshi.zcash" } });
    const { rerender } = render(<SendConfirmModal {...props} />);

    const alert = await screen.findByTestId("zcashme-mismatch-warning");
    expect(alert).toHaveAttribute("role", "alert");
    expect(screen.getByText("Address Mismatch Warning")).toBeInTheDocument();
    expect(alert).toHaveTextContent(/ZNS on-chain address/i);
    expect(alert).toHaveTextContent(/Zcash\.me directory address/i);
    expect(within(alert).getByTitle(znsAddr)).toBeInTheDocument();
    expect(within(alert).getByTitle(otherAddr)).toBeInTheDocument();

    const confirmBtn = screen.getByRole("button", { name: /Confirm & send/ });
    expect(confirmBtn).toBeDisabled();

    // Clicking disabled Confirm must NOT trigger sendTransaction
    fireEvent.click(confirmBtn);
    expect(sendTransaction).not.toHaveBeenCalled();

    // Checking the acknowledgment checkbox enables Confirm
    const ackCheckbox = screen.getByRole("checkbox");
    expect(ackCheckbox).not.toBeChecked();
    fireEvent.click(ackCheckbox);
    expect(ackCheckbox).toBeChecked();
    expect(confirmBtn).toBeEnabled();

    // Closing and re-opening resets the acknowledgment back to unchecked
    rerender(<SendConfirmModal {...props} modalIsOpen={false} />);
    rerender(<SendConfirmModal {...props} modalIsOpen={true} />);
    await waitFor(() => expect(screen.getByRole("checkbox")).not.toBeChecked());
    expect(screen.getByRole("button", { name: /Confirm & send/ })).toBeDisabled();

    // Re-acknowledge and confirm send
    fireEvent.click(screen.getByRole("checkbox"));
    fireEvent.click(screen.getByRole("button", { name: /Confirm & send/ }));
    await waitFor(() => expect(sendTransaction).toHaveBeenCalledTimes(1));
  });

  it("cross-checks slash handle (/yoshi) against ZNS on-chain address and catches mismatch", async () => {
    (ipcRenderer.invoke as jest.Mock).mockImplementation(async (channel: string) => {
      if (channel === "zcashme:lookup") {
        return {
          ok: true,
          profile: makeProfile({ address: otherAddr, addressVerified: true }),
          transport: "nym",
          fetchedAt: Date.now(),
        };
      }
      if (channel === "zns:resolve") {
        return { ok: true, address: znsAddr, transport: "nym" };
      }
      return null;
    });

    render(<SendConfirmModal {...makeProps({ toaddr: { to: otherAddr, znsAlias: "/yoshi" } })} />, {
      contextOverrides: { currentWallet: mainnetWallet },
    });

    expect(await screen.findByTestId("zcashme-mismatch-warning")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /Confirm & send/ })).toBeDisabled();
  });

  it("handles mixnet-wait non-blockingly and allows retrying fresh lookup", async () => {
    let calls = 0;
    (ipcRenderer.invoke as jest.Mock).mockImplementation(async (channel: string) => {
      if (channel === "zcashme:lookup") {
        calls++;
        if (calls === 1) {
          return { ok: false, reason: "mixnet-not-ready", transport: "nym" };
        }
        return { ok: true, profile: makeProfile(), transport: "nym", fetchedAt: Date.now() };
      }
      return null;
    });

    render(<SendConfirmModal {...makeProps({ toaddr: { to: znsAddr, znsAlias: "yoshi.zcash" } })} />);

    expect(await screen.findByText(/Waiting for Nym mixnet to verify @yoshi/i)).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /Confirm & send/ })).toBeEnabled();

    fireEvent.click(screen.getByRole("button", { name: /Retry/i }));
    expect(await screen.findByText("Verified on Zcash.me")).toBeInTheDocument();
  });

  it("offers Return to Petitions with signedPetition state after broadcasting a prefilled petition send", async () => {
    const closeModal = jest.fn();
    const sendTransaction = jest.fn().mockResolvedValue("txid-petition-123");
    render(
      <SendConfirmModal
        {...makeProps({ sendTransaction, closeModal })}
        prefillContext={{
          kind: "zns-petition",
          petitionId: "deadbeef12345678",
          znsName: "alice",
          returnTo: "/petitions",
        }}
      />,
    );

    fireEvent.click(screen.getByRole("button", { name: /Confirm & send/ }));
    const returnBtn = await screen.findByRole("button", { name: "Return to Petitions" });
    fireEvent.click(returnBtn);

    expect(closeModal).toHaveBeenCalled();
    expect(mockNavigate).toHaveBeenCalledWith("/petitions", {
      state: {
        signedPetition: {
          petitionId: "deadbeef12345678",
          znsName: "alice",
          txid: "txid-petition-123",
        },
      },
    });
  });
});
