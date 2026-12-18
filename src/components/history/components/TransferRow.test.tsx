import React from "react";
import { fireEvent, screen } from "@testing-library/react";
import { render } from "../../../test-utils";
import TransferRow, { type TransferItem } from "./TransferRow";
import { ValueTransferClass, ValueTransferKindEnum, ValueTransferStatusEnum } from "../../appstate";
import type { ZnsReverseEntry } from "../../../utils/znsReverse";

jest.mock("../../../electronBridge");

const makeVt = (overrides: Partial<ValueTransferClass> = {}): ValueTransferClass =>
  Object.assign(
    new ValueTransferClass(
      ValueTransferKindEnum.sent,
      10,
      0,
      ValueTransferStatusEnum.confirmed,
      "abcdef1234567890abcdef1234567890",
      1_700_000_000,
      1.25,
      "u1somerecipient000000000000000000",
    ),
    overrides,
  );

const znsEntry = (name: string): ZnsReverseEntry => ({
  name,
  address: "u1somerecipient000000000000000000",
  txid: "aa".repeat(32),
  height: 2_500_000,
  lastAction: "claim",
  expiresAt: "2027-01-01T00:00:00Z",
});

const renderRow = (
  vt: ValueTransferClass,
  props: Partial<React.ComponentProps<typeof TransferRow>> = {},
  opts?: Parameters<typeof render>[1],
) => {
  const item: TransferItem = { key: "k", vt };
  return render(
    <table>
      <tbody>
        <TransferRow item={item} {...props} />
      </tbody>
    </table>,
    opts,
  );
};

const zecInfo = { currencyName: "ZEC" } as any;
const usd = { currency: "USD", price: 30 } as any;

describe("TransferRow", () => {
  it("shows the shortened address, or the contact's name", () => {
    const { unmount } = renderRow(makeVt());
    expect(screen.getByText("u1somere…00000000")).toBeInTheDocument();
    unmount();
    renderRow(makeVt(), { contact: "Alice" });
    expect(screen.getByText("Alice")).toBeInTheDocument();
  });

  it("falls back to the shortened txid without an address", () => {
    renderRow(makeVt({ address: undefined }));
    expect(screen.getByText("abcdef12…34567890")).toBeInTheDocument();
  });

  it("opens the detail from anywhere on the row, and from its title", () => {
    const onOpen = jest.fn();
    renderRow(makeVt(), { onOpen });
    fireEvent.click(screen.getByText("u1somere…00000000"));
    fireEvent.click(screen.getByRole("button", { name: "Sent" }));
    expect(onOpen).toHaveBeenCalledTimes(2);
  });

  it.each([
    [ValueTransferStatusEnum.failed, "● Failed"],
    [ValueTransferStatusEnum.mempool, "● In mempool"],
    [ValueTransferStatusEnum.calculated, "● Calculated"],
    [ValueTransferStatusEnum.transmitted, "● Transmitted"],
    [ValueTransferStatusEnum.confirmed, "● Confirmed"],
  ])("says the status %s", (status, text) => {
    renderRow(makeVt({ status }));
    expect(screen.getByText(text)).toBeInTheDocument();
  });

  it("marks a transfer carrying a memo", () => {
    renderRow(makeVt({ memos: ["hi"] }));
    expect(screen.getByText(/· Memo/)).toBeInTheDocument();
  });

  it("shows the USD value at the time of the transfer, never the current price", () => {
    const { unmount } = renderRow(makeVt({ zec_price: 40 }), {}, { contextOverrides: { info: zecInfo, fiat: usd } });
    expect(screen.getByText("USD 50.00")).toBeInTheDocument();
    unmount();
    renderRow(makeVt({ zec_price: 0 }), {}, { contextOverrides: { info: zecInfo, fiat: usd } });
    expect(screen.getByText("USD --")).toBeInTheDocument();
  });

  it("Tests that a sent row with 0 ZEC reads Memo sent with its amount, unsigned", () => {
    renderRow(makeVt({ amount: 0, memos: ["=:ETH.ETH:0xabc"] }), {}, { contextOverrides: { info: zecInfo } });
    expect(screen.getByText("Memo sent")).toBeInTheDocument();
    expect(screen.getByText("0 ZEC")).toBeInTheDocument();
  });
});

describe("TransferRow — ZNS reverse lookup", () => {
  it("shows the resolved ZNS name and Nym badge when no local contact overrides it", () => {
    renderRow(makeVt(), {
      znsNames: [znsEntry("alice")],
      znsTransport: "nym",
    });

    expect(screen.getByText("alice.zcash")).toBeInTheDocument();
    const badge = screen.getByText("Nym");
    expect(badge).toHaveAttribute("title", "Resolved privately via Nym Mixnet");
  });

  it("shows a +N pill with tooltip when multiple ZNS names point to the same UA", () => {
    renderRow(makeVt({ type: ValueTransferKindEnum.received }), {
      znsNames: [znsEntry("alice"), znsEntry("alicedev"), znsEntry("treasury")],
      znsTransport: "nym",
    });

    expect(screen.getByText("alice.zcash")).toBeInTheDocument();
    const extra = screen.getByText("+2");
    expect(extra).toHaveAttribute("title", "2 more Zcash Names point to this address: alicedev.zcash, treasury.zcash");
  });

  it("keeps the local contact label on the row when one exists", () => {
    renderRow(makeVt(), {
      contact: "Saved Alice",
      znsNames: [znsEntry("alice")],
      znsTransport: "nym",
    });

    expect(screen.getByText("Saved Alice")).toBeInTheDocument();
    expect(screen.queryByText("alice.zcash")).not.toBeInTheDocument();
  });

  it("shows Clearnet badge and honest tooltip when Mixnet Mode is off (including cached clearnet)", () => {
    const { unmount } = renderRow(makeVt(), {
      znsNames: [znsEntry("alice")],
      znsTransport: "clearnet",
    });
    expect(screen.getByText("Clearnet")).toHaveAttribute("title", "Mixnet Mode is off — resolved over Clearnet");
    unmount();

    renderRow(makeVt(), {
      znsNames: [znsEntry("alice")],
      znsTransport: "cache",
      znsOriginTransport: "clearnet",
    });
    expect(screen.getByText("Clearnet")).toHaveAttribute(
      "title",
      "Served from local cache (originally resolved over Clearnet while Mixnet Mode was off)",
    );
  });
});

describe("TransferRow — a swap", () => {
  const swapVt = (provider?: string) =>
    makeVt({
      type: ValueTransferKindEnum.swap,
      swapProvider: provider,
      swapStatus: "COMPLETED",
      swapAssetTicker: "BTC",
      address: "bc1qdest",
    });

  it("shows the logo and the name of the provider that ran it", () => {
    renderRow(swapVt("NEAR"));
    expect(screen.getByTestId("provider-icon")).toBeInTheDocument();
    expect(screen.getByText("NEAR")).toBeInTheDocument();
    expect(screen.getByText("Swapped")).toBeInTheDocument();
  });

  it("shows no logo for a provider without one", () => {
    renderRow(swapVt(undefined));
    expect(screen.queryByTestId("provider-icon")).not.toBeInTheDocument();
  });

  it("shows no logo on a row that is not a swap", () => {
    renderRow(makeVt());
    expect(screen.queryByTestId("provider-icon")).not.toBeInTheDocument();
  });

  it("counts in the asset it traded", () => {
    renderRow(swapVt("NEAR"));
    expect(screen.getByText("1.25 BTC")).toBeInTheDocument();
  });
});
