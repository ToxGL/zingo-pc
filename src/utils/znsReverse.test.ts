import React from "react";
import { act, render, screen, waitFor } from "@testing-library/react";
import { ServerChainNameEnum } from "../components/appstate";
import {
  _clearZnsReverseCacheForTests,
  dedupeEligibleAddresses,
  formatZnsDisplayName,
  getZnsReverseSummary,
  isZnsEligibleAddress,
  reverseLookupZnsAddress,
  reverseLookupZnsBatch,
  useZnsReverseLookup,
  type ZnsReverseEntry,
} from "./znsReverse";

jest.mock("../electronBridge");
// eslint-disable-next-line @typescript-eslint/no-require-imports
const { ipcRenderer } = require("../electronBridge");

const entry = (name: string, address = "u1alice"): ZnsReverseEntry => ({
  name,
  address,
  txid: "aa".repeat(32),
  height: 2_500_000,
  lastAction: "claim",
  expiresAt: "2027-01-01T00:00:00Z",
});

function HookHarness({
  addresses,
  chain,
  refreshKey,
}: {
  addresses: Array<string | undefined>;
  chain: ServerChainNameEnum | "";
  refreshKey?: string;
}) {
  const state = useZnsReverseLookup(addresses, chain, { refreshKey });
  const rows = [...state.byAddress.entries()].map(([addr, list]) => `${addr}:${list.map((e) => e.name).join(",")}`);
  return React.createElement(
    "div",
    null,
    React.createElement("div", { "data-testid": "loading" }, String(state.loading)),
    React.createElement("div", { "data-testid": "transport" }, state.transport ?? "none"),
    React.createElement("div", { "data-testid": "origin" }, state.originTransport ?? "none"),
    React.createElement("div", { "data-testid": "error" }, state.error ?? "none"),
    React.createElement("div", { "data-testid": "entries" }, rows.join("|")),
    React.createElement("button", { type: "button", onClick: () => state.refresh(false) }, "retry"),
    React.createElement("button", { type: "button", onClick: () => state.refresh(true) }, "force"),
  );
}

describe("znsReverse utility", () => {
  beforeEach(() => {
    _clearZnsReverseCacheForTests();
    ipcRenderer.invoke.mockReset();
  });

  describe("address & formatting helpers", () => {
    it("filters only chain-matching Unified Addresses", () => {
      expect(isZnsEligibleAddress("u1aliceaddr", ServerChainNameEnum.mainChainName)).toBe(true);
      expect(isZnsEligibleAddress("utest1aliceaddr", ServerChainNameEnum.mainChainName)).toBe(false);
      expect(isZnsEligibleAddress("utest1aliceaddr", ServerChainNameEnum.testChainName)).toBe(true);
      expect(isZnsEligibleAddress("t1transparent", ServerChainNameEnum.mainChainName)).toBe(false);
      expect(isZnsEligibleAddress("zs1sapling", ServerChainNameEnum.mainChainName)).toBe(false);
      expect(isZnsEligibleAddress("u1aliceaddr", ServerChainNameEnum.regtestChainName)).toBe(false);
      expect(isZnsEligibleAddress("u1aliceaddr", "")).toBe(false);
    });

    it("deduplicates eligible addresses while preserving newest-first order", () => {
      expect(
        dedupeEligibleAddresses(
          ["u1first", "t1skip", "u1second", "u1first", undefined, "zs1skip", "u1third"],
          ServerChainNameEnum.mainChainName,
        ),
      ).toEqual(["u1first", "u1second", "u1third"]);
    });

    it("formats bare names as .zcash and summarizes multiple names cleanly", () => {
      expect(formatZnsDisplayName("Alice")).toBe("alice.zcash");
      expect(formatZnsDisplayName("bob.zec")).toBe("bob.zec");
      expect(getZnsReverseSummary([])).toBeNull();
      expect(getZnsReverseSummary([entry("alice"), entry("ALICE.zcash"), entry("alicedev")])).toEqual({
        primary: "alice.zcash",
        all: ["alice.zcash", "alicedev.zcash"],
        extraCount: 1,
      });
    });
  });

  describe("reverseLookupZnsBatch", () => {
    it("batches unique UAs via IPC, caches results (including empty), and tags Nym transport", async () => {
      ipcRenderer.invoke.mockResolvedValueOnce({
        ok: true,
        results: {
          u1alice: [entry("alice", "u1alice")],
          u1nobody: [],
        },
        transport: "nym",
        cachedCount: 0,
        fetchedCount: 2,
        resolvedAt: 1_700_000_000_000,
      });

      const first = await reverseLookupZnsBatch(
        ["u1alice", "t1skip", "u1nobody", "u1alice"],
        ServerChainNameEnum.mainChainName,
      );
      expect(ipcRenderer.invoke).toHaveBeenCalledTimes(1);
      expect(ipcRenderer.invoke).toHaveBeenCalledWith(
        "zns:reverse-lookup-batch",
        ["u1alice", "u1nobody"],
        ServerChainNameEnum.mainChainName,
      );
      expect(first).toMatchObject({
        ok: true,
        transport: "nym",
        originTransport: "nym",
        fetchedCount: 2,
      });

      // Second call hits renderer cache — zero IPC calls, preserves originTransport.
      const second = await reverseLookupZnsBatch(["u1alice", "u1nobody"], ServerChainNameEnum.mainChainName);
      expect(ipcRenderer.invoke).toHaveBeenCalledTimes(1);
      expect(second).toMatchObject({
        ok: true,
        transport: "cache",
        originTransport: "nym",
        cachedCount: 2,
        fetchedCount: 0,
      });
    });

    it("deduplicates concurrent overlapping in-flight requests", async () => {
      let resolveFirst!: (val: unknown) => void;
      ipcRenderer.invoke
        .mockImplementationOnce(
          () =>
            new Promise((resolve) => {
              resolveFirst = resolve;
            }),
        )
        .mockResolvedValueOnce({
          ok: true,
          results: { u1carol: [entry("carol", "u1carol")] },
          transport: "nym",
          cachedCount: 0,
          fetchedCount: 1,
          resolvedAt: 1002,
        });

      const p1 = reverseLookupZnsBatch(["u1alice", "u1bob"], ServerChainNameEnum.mainChainName);
      const p2 = reverseLookupZnsBatch(["u1bob", "u1carol"], ServerChainNameEnum.mainChainName);

      // Second call should only ask IPC for u1carol, waiting on u1bob from p1.
      expect(ipcRenderer.invoke).toHaveBeenCalledTimes(2);
      expect(ipcRenderer.invoke).toHaveBeenNthCalledWith(
        2,
        "zns:reverse-lookup-batch",
        ["u1carol"],
        ServerChainNameEnum.mainChainName,
      );

      resolveFirst({
        ok: true,
        results: { u1alice: [entry("alice", "u1alice")], u1bob: [entry("bob", "u1bob")] },
        transport: "nym",
        cachedCount: 0,
        fetchedCount: 2,
        resolvedAt: 1001,
      });

      const [r1, r2] = await Promise.all([p1, p2]);
      expect(r1.ok && r1.results.u1bob[0].name).toBe("bob");
      expect(r2.ok && r2.results.u1bob[0].name).toBe("bob");
      expect(r2.ok && r2.results.u1carol[0].name).toBe("carol");
    });

    it("maps mixnet-not-ready to mixnet-wait and does NOT cache it", async () => {
      ipcRenderer.invoke
        .mockResolvedValueOnce({
          ok: false,
          reason: "mixnet-not-ready",
          transport: "nym",
          detail: "bootstrapping",
        })
        .mockResolvedValueOnce({
          ok: true,
          results: { u1alice: [entry("alice", "u1alice")] },
          transport: "nym",
          cachedCount: 0,
          fetchedCount: 1,
          resolvedAt: 2000,
        });

      const first = await reverseLookupZnsBatch(["u1alice"], ServerChainNameEnum.mainChainName);
      expect(first).toEqual({
        ok: false,
        reason: "mixnet-not-ready",
        transport: "mixnet-wait",
        detail: "bootstrapping",
      });

      const second = await reverseLookupZnsBatch(["u1alice"], ServerChainNameEnum.mainChainName);
      expect(second.ok).toBe(true);
      expect(ipcRenderer.invoke).toHaveBeenCalledTimes(2);
    });

    it("does NOT cache per-address errors returned inside a partial batch", async () => {
      ipcRenderer.invoke
        .mockResolvedValueOnce({
          ok: true,
          results: { u1alice: [entry("alice", "u1alice")] },
          errors: { u1flaky: "timeout" },
          transport: "nym",
          cachedCount: 0,
          fetchedCount: 2,
          resolvedAt: 1000,
        })
        .mockResolvedValueOnce({
          ok: true,
          results: { u1flaky: [entry("flaky", "u1flaky")] },
          transport: "nym",
          cachedCount: 0,
          fetchedCount: 1,
          resolvedAt: 2000,
        });

      await reverseLookupZnsBatch(["u1alice", "u1flaky"], ServerChainNameEnum.mainChainName);
      const retry = await reverseLookupZnsBatch(["u1alice", "u1flaky"], ServerChainNameEnum.mainChainName);

      expect(ipcRenderer.invoke).toHaveBeenCalledTimes(2);
      expect(ipcRenderer.invoke).toHaveBeenNthCalledWith(
        2,
        "zns:reverse-lookup-batch",
        ["u1flaky"],
        ServerChainNameEnum.mainChainName,
      );
      expect(retry.ok && retry.results.u1flaky[0].name).toBe("flaky");
    });

    it("tracks clearnet transport transparently when Mixnet Mode is off", async () => {
      ipcRenderer.invoke.mockResolvedValueOnce({
        ok: true,
        results: { u1alice: [entry("alice", "u1alice")] },
        transport: "clearnet",
        cachedCount: 0,
        fetchedCount: 1,
        resolvedAt: 3000,
      });

      const res = await reverseLookupZnsBatch(["u1alice"], ServerChainNameEnum.mainChainName);
      expect(res).toMatchObject({
        ok: true,
        transport: "clearnet",
        originTransport: "clearnet",
      });

      const cached = await reverseLookupZnsBatch(["u1alice"], ServerChainNameEnum.mainChainName);
      expect(cached).toMatchObject({
        ok: true,
        transport: "cache",
        originTransport: "clearnet",
      });
    });

    it("skips IPC when chain is unsupported or no eligible UAs exist", async () => {
      const regtest = await reverseLookupZnsBatch(["u1alice"], ServerChainNameEnum.regtestChainName);
      expect(regtest).toEqual({ ok: false, reason: "unsupported-chain" });

      const onlyT = await reverseLookupZnsBatch(["t1abc", "zs1xyz"], ServerChainNameEnum.mainChainName);
      expect(onlyT.ok).toBe(true);
      expect(ipcRenderer.invoke).not.toHaveBeenCalled();
    });

    it("handles IPC rejections gracefully without caching", async () => {
      ipcRenderer.invoke.mockRejectedValueOnce(new Error("ipc closed"));
      const res = await reverseLookupZnsBatch(["u1alice"], ServerChainNameEnum.mainChainName);
      expect(res).toEqual({ ok: false, reason: "network" });
    });

    it("separates cache entries by chain (mainnet vs testnet)", async () => {
      ipcRenderer.invoke
        .mockResolvedValueOnce({
          ok: true,
          results: { u1alice: [entry("mainalice", "u1alice")] },
          transport: "nym",
          cachedCount: 0,
          fetchedCount: 1,
          resolvedAt: 1000,
        })
        .mockResolvedValueOnce({
          ok: true,
          results: { utest1alice: [entry("testalice", "utest1alice")] },
          transport: "nym",
          cachedCount: 0,
          fetchedCount: 1,
          resolvedAt: 1001,
        });

      const main = await reverseLookupZnsBatch(["u1alice"], ServerChainNameEnum.mainChainName);
      const test = await reverseLookupZnsBatch(["utest1alice"], ServerChainNameEnum.testChainName);
      expect(main.ok && main.results.u1alice[0].name).toBe("mainalice");
      expect(test.ok && test.results.utest1alice[0].name).toBe("testalice");
      expect(ipcRenderer.invoke).toHaveBeenCalledTimes(2);
    });
  });

  describe("reverseLookupZnsAddress", () => {
    it("resolves a single UA and shares cache with batch calls", async () => {
      ipcRenderer.invoke.mockResolvedValueOnce({
        ok: true,
        address: "u1alice",
        names: [entry("alice", "u1alice")],
        total: 1,
        transport: "nym",
        cached: false,
        resolvedAt: 4000,
      });

      const single = await reverseLookupZnsAddress("u1alice", ServerChainNameEnum.mainChainName);
      expect(single).toMatchObject({
        ok: true,
        address: "u1alice",
        transport: "nym",
        cached: false,
      });

      const batch = await reverseLookupZnsBatch(["u1alice"], ServerChainNameEnum.mainChainName);
      expect(batch).toMatchObject({
        ok: true,
        transport: "cache",
        originTransport: "nym",
      });
      expect(ipcRenderer.invoke).toHaveBeenCalledTimes(1);
    });
  });

  describe("useZnsReverseLookup hook", () => {
    it("resolves addresses without blocking render and updates state with transport", async () => {
      ipcRenderer.invoke.mockResolvedValueOnce({
        ok: true,
        results: { u1alice: [entry("alice", "u1alice"), entry("alicedev", "u1alice")] },
        transport: "nym",
        cachedCount: 0,
        fetchedCount: 1,
        resolvedAt: 5000,
      });

      render(React.createElement(HookHarness, { addresses: ["u1alice"], chain: ServerChainNameEnum.mainChainName }));

      await waitFor(() => expect(screen.getByTestId("loading")).toHaveTextContent("false"));
      expect(screen.getByTestId("transport")).toHaveTextContent("nym");
      expect(screen.getByTestId("entries")).toHaveTextContent("u1alice:alice,alicedev");
    });

    it("surfaces mixnet-wait and auto-retries when mixnet transitions to ready", async () => {
      ipcRenderer.invoke
        .mockResolvedValueOnce({
          ok: false,
          reason: "mixnet-not-ready",
          transport: "nym",
        })
        .mockResolvedValueOnce({
          ok: true,
          results: { u1alice: [entry("alice", "u1alice")] },
          transport: "nym",
          cachedCount: 0,
          fetchedCount: 1,
          resolvedAt: 6000,
        });

      const { rerender } = render(
        React.createElement(HookHarness, {
          addresses: ["u1alice"],
          chain: ServerChainNameEnum.mainChainName,
          refreshKey: "mixnet.status.bootstrapping",
        }),
      );

      await waitFor(() => expect(screen.getByTestId("transport")).toHaveTextContent("mixnet-wait"));
      expect(screen.getByTestId("error")).toHaveTextContent("mixnet-not-ready");

      rerender(
        React.createElement(HookHarness, {
          addresses: ["u1alice"],
          chain: ServerChainNameEnum.mainChainName,
          refreshKey: "mixnet.status.ready",
        }),
      );

      await waitFor(() => expect(screen.getByTestId("transport")).toHaveTextContent("nym"));
      expect(screen.getByTestId("entries")).toHaveTextContent("u1alice:alice");
      expect(screen.getByTestId("error")).toHaveTextContent("none");
    });

    it("does not invoke IPC when chain is empty or unsupported", () => {
      render(React.createElement(HookHarness, { addresses: ["u1alice"], chain: "" }));
      expect(screen.getByTestId("loading")).toHaveTextContent("false");
      expect(screen.getByTestId("transport")).toHaveTextContent("none");
      expect(ipcRenderer.invoke).not.toHaveBeenCalled();
    });

    it("supports manual force refresh bypassing cache", async () => {
      ipcRenderer.invoke
        .mockResolvedValueOnce({
          ok: true,
          results: { u1alice: [entry("oldname", "u1alice")] },
          transport: "nym",
          cachedCount: 0,
          fetchedCount: 1,
          resolvedAt: 7000,
        })
        .mockResolvedValueOnce({
          ok: true,
          results: { u1alice: [entry("newname", "u1alice")] },
          transport: "nym",
          cachedCount: 0,
          fetchedCount: 1,
          resolvedAt: 8000,
        });

      render(React.createElement(HookHarness, { addresses: ["u1alice"], chain: ServerChainNameEnum.mainChainName }));
      await waitFor(() => expect(screen.getByTestId("entries")).toHaveTextContent("u1alice:oldname"));

      act(() => {
        screen.getByRole("button", { name: "force" }).click();
      });

      await waitFor(() => expect(screen.getByTestId("entries")).toHaveTextContent("u1alice:newname"));
      expect(ipcRenderer.invoke).toHaveBeenCalledTimes(2);
    });

    it("chunks large histories (> 25 unique UAs) progressively", async () => {
      const addrs = Array.from({ length: 30 }, (_, i) => `u1addr${i}xxxx`);
      ipcRenderer.invoke
        .mockResolvedValueOnce({
          ok: true,
          results: { [addrs[0]]: [entry("first", addrs[0])] },
          transport: "nym",
          cachedCount: 0,
          fetchedCount: 25,
          resolvedAt: 9000,
        })
        .mockResolvedValueOnce({
          ok: true,
          results: { [addrs[29]]: [entry("last", addrs[29])] },
          transport: "nym",
          cachedCount: 0,
          fetchedCount: 5,
          resolvedAt: 9001,
        });

      render(React.createElement(HookHarness, { addresses: addrs, chain: ServerChainNameEnum.mainChainName }));

      await waitFor(() => expect(screen.getByTestId("loading")).toHaveTextContent("false"));
      expect(ipcRenderer.invoke).toHaveBeenCalledTimes(2);
      expect(screen.getByTestId("entries")).toHaveTextContent(`${addrs[0]}:first|${addrs[29]}:last`);
    });
  });
});
