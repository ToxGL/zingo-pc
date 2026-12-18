import React from "react";
import ReactModal from "react-modal";
import { fireEvent, screen, waitFor, within } from "@testing-library/react";
import { Route, Routes, useLocation } from "react-router-dom";
import { render } from "../../test-utils";
import { clipboard, ipcRenderer, native } from "../../electronBridge";
import {
  AppState,
  CreationTypeEnum,
  PerformanceLevelEnum,
  ServerChainNameEnum,
  ServerSelectionEnum,
  UnifiedAddressClass,
  ValueTransferClass,
  ValueTransferKindEnum,
  ValueTransferStatusEnum,
} from "../appstate";
import { UNKNOWN_MIXNET_VIEW } from "../../rpc/components/mixnetPresenter";
import Petitions from "./Petitions";
import {
  PETITION_PROOF_SCHEMA,
  PETITION_SIGN_AMOUNT_ZEC,
  ZnsPetition,
  buildPetitionPrefillSend,
  buildPetitionSignMemo,
  buildTxMemosMap,
  computePetitionId,
  findDuplicateSignature,
  findMatchingPetitionTransfers,
  normalizeZnsName,
  parsePetitionImportJson,
  parsePetitionSignMemo,
  serializePetitionProof,
  verifyLocalWalletOwnership,
  verifyPetitionIdIntegrity,
} from "./petitionLogic";

jest.mock("../../electronBridge");

const WALLET_UA_1 = "u1walletowner00000000000000000000000000000001";
const WALLET_UA_2 = "u1walletowner00000000000000000000000000000002";
const OTHER_UA = "u1otherperson00000000000000000000000000000009";
const TESTNET_UA = "utest1petition000000000000000000000000000001";
const TXID_ALICE = "a".repeat(64);
const TXID_CAROL = "c".repeat(64);
const CREATED_AT = "2026-12-18T12:00:00.000Z";

function makePetition(overrides: Partial<ZnsPetition> = {}): ZnsPetition {
  const title = overrides.title ?? "Support ZNS Shielded Governance";
  const statement = overrides.statement ?? "We support verifiable ZNS name-holder petitions over Nym.";
  const petitionAddress = overrides.petitionAddress ?? WALLET_UA_1;
  const createdAt = overrides.createdAt ?? CREATED_AT;
  const petitionId = overrides.petitionId ?? computePetitionId(title, statement, petitionAddress, createdAt);
  return {
    petitionId,
    title,
    statement,
    creatorZnsName: overrides.creatorZnsName ?? "alice",
    petitionAddress,
    chain: overrides.chain ?? "main",
    createdAt,
    signatures: overrides.signatures ?? [],
  };
}

const READY_MIXNET_VIEW = {
  ...UNKNOWN_MIXNET_VIEW,
  statusKey: "mixnet.status.ready",
  sendBlocked: false,
  recovery: "none" as const,
};

const SendProbe: React.FC = () => {
  const location = useLocation();
  return <pre data-testid="send-probe">{JSON.stringify(location.state ?? null)}</pre>;
};

function renderPetitionsWithRoutes(contextOverrides: Partial<AppState> = {}) {
  return render(
    <Routes>
      <Route path="/petitions" element={<Petitions />} />
      <Route path="/send" element={<SendProbe />} />
    </Routes>,
    {
      initialRoute: "/petitions",
      contextOverrides: {
        addressesUnified: [new UnifiedAddressClass(0, 0, WALLET_UA_1, true, true, false)],
        currentWallet: {
          id: 1,
          fileName: "wallet.dat",
          alias: "Primary",
          chain_name: ServerChainNameEnum.mainChainName,
          creationType: CreationTypeEnum.Seed,
          uri: "https://zec.rocks:443",
          selection: ServerSelectionEnum.auto,
          performanceLevel: PerformanceLevelEnum.High,
        },
        mixnetView: READY_MIXNET_VIEW,
        valueTransfers: [],
        readOnly: false,
        ...contextOverrides,
      },
    },
  );
}

beforeAll(() => {
  const root = document.createElement("div");
  root.id = "root";
  document.body.appendChild(root);
  ReactModal.setAppElement("#root");
});

beforeEach(() => {
  jest.clearAllMocks();
  (native.check_my_address as jest.Mock).mockReset();
  (ipcRenderer.invoke as jest.Mock).mockReset();
});

describe("petitionLogic pure helpers", () => {
  it("normalizes ZNS names across case, .zcash, .zec, and bare variants", () => {
    expect(normalizeZnsName("Alice.ZEC")).toBe("alice");
    expect(normalizeZnsName("alice.zcash")).toBe("alice");
    expect(normalizeZnsName("ALICE")).toBe("alice");
    expect(normalizeZnsName("  bob123.ZCASH  ")).toBe("bob123");
    expect(normalizeZnsName("alice.com")).toBeNull();
    expect(normalizeZnsName("alice@home")).toBeNull();
    expect(normalizeZnsName("")).toBeNull();
    expect(normalizeZnsName("a".repeat(63))).toBeNull();
  });

  it("computes deterministic 16-hex SHA-256 petitionId and detects tampering", () => {
    const p = makePetition();
    expect(p.petitionId).toMatch(/^[a-f0-9]{16}$/);
    expect(verifyPetitionIdIntegrity(p)).toBe(true);
    expect(verifyPetitionIdIntegrity({ ...p, statement: `${p.statement} tampered` })).toBe(false);
    expect(verifyPetitionIdIntegrity({ ...p, title: "Different title" })).toBe(false);
    expect(verifyPetitionIdIntegrity({ ...p, petitionAddress: OTHER_UA })).toBe(false);
  });

  it("builds and parses canonical shielded signature memos", () => {
    const p = makePetition();
    const memo = buildPetitionSignMemo(p.petitionId, "Alice.ZEC");
    expect(memo).toBe(`ZNS:petition:sign:${p.petitionId}:alice`);
    expect(parsePetitionSignMemo(memo!)).toEqual({
      petitionId: p.petitionId,
      znsName: "alice",
    });
    // Strips trailing null padding that Zcash 512-byte shielded memos can carry
    expect(parsePetitionSignMemo(`${memo}\0\0\0`)).toEqual({
      petitionId: p.petitionId,
      znsName: "alice",
    });
    expect(parsePetitionSignMemo("ZNS:petition:sign:short:alice")).toBeNull();
    expect(parsePetitionSignMemo("random memo")).toBeNull();
  });

  it("detects duplicate signatures across case and suffix variants", () => {
    const p = makePetition({
      signatures: [
        {
          znsName: "alice",
          address: WALLET_UA_1,
          memo: "ZNS:petition:sign:0123456789abcdef:alice",
          txid: TXID_ALICE,
          signedAt: CREATED_AT,
          status: "verified",
          lastVerifiedAt: CREATED_AT,
        },
      ],
    });
    expect(findDuplicateSignature(p, "Alice.ZEC")?.znsName).toBe("alice");
    expect(findDuplicateSignature(p, "ALICE.ZCASH")?.znsName).toBe("alice");
    expect(findDuplicateSignature(p, "alice")?.znsName).toBe("alice");
    expect(findDuplicateSignature(p, "bob.zcash")).toBeNull();
  });

  it("builds serializable prefillSend handoff state", () => {
    const p = makePetition();
    const prefill = buildPetitionPrefillSend(p, "Alice.ZEC", "/petitions");
    expect(prefill).toEqual({
      to: p.petitionAddress,
      amount: PETITION_SIGN_AMOUNT_ZEC,
      memo: `ZNS:petition:sign:${p.petitionId}:alice`,
      label: `Petition: ${p.title}`,
      message: `Sign petition "${p.title}" as alice.zcash`,
      kind: "zns-petition",
      petitionId: p.petitionId,
      znsName: "alice",
      returnTo: "/petitions",
    });
  });

  it("verifies local wallet ownership via check_my_address and falls back cleanly", async () => {
    const uas = [new UnifiedAddressClass(0, 0, WALLET_UA_1, true, true, false)];

    const ownedByNative = await verifyLocalWalletOwnership(WALLET_UA_2, uas, async () =>
      JSON.stringify({ is_wallet_address: true }),
    );
    expect(ownedByNative).toEqual({ owned: true, method: "check-my-address" });

    const rejectedByNative = await verifyLocalWalletOwnership(OTHER_UA, uas, async () =>
      JSON.stringify({ is_wallet_address: false }),
    );
    expect(rejectedByNative).toEqual({ owned: false, reason: "not-owned" });

    const fallbackOwned = await verifyLocalWalletOwnership(WALLET_UA_1, uas, undefined);
    expect(fallbackOwned).toEqual({ owned: true, method: "wallet-ua-list" });

    const failedCheck = await verifyLocalWalletOwnership(OTHER_UA, uas, async () => {
      throw new Error("lightclient busy");
    });
    expect(failedCheck).toEqual({ owned: false, reason: "check-failed", detail: "lightclient busy" });
  });

  it("matches confirmed wallet valueTransfers containing canonical signature memos", () => {
    const p = makePetition();
    const validMemo = buildPetitionSignMemo(p.petitionId, "carol")!;
    const confirmedVt = new ValueTransferClass(
      ValueTransferKindEnum.sent,
      6,
      2500000,
      ValueTransferStatusEnum.confirmed,
      TXID_CAROL,
      1734523200,
      0.0001,
      p.petitionAddress,
    );
    confirmedVt.memos = [validMemo];

    const failedVt = new ValueTransferClass(
      ValueTransferKindEnum.sent,
      0,
      0,
      ValueTransferStatusEnum.failed,
      "f".repeat(64),
      1734523300,
      0.0001,
      p.petitionAddress,
    );
    failedVt.memos = [validMemo];

    const matches = findMatchingPetitionTransfers(p, [failedVt, confirmedVt]);
    expect(matches).toHaveLength(1);
    expect(matches[0].txid).toBe(TXID_CAROL);
    expect(matches[0].znsName).toBe("carol");
    expect(buildTxMemosMap(p, [failedVt, confirmedVt])).toEqual({
      [TXID_CAROL]: validMemo,
    });
  });

  it("serializes and validates JSON proof bundles, rejecting tampered IDs and duplicate signers", () => {
    const p = makePetition({
      signatures: [
        {
          znsName: "alice",
          address: WALLET_UA_1,
          memo: buildPetitionSignMemo(makePetition().petitionId, "alice")!,
          txid: TXID_ALICE,
          signedAt: CREATED_AT,
          status: "verified",
          lastVerifiedAt: CREATED_AT,
        },
      ],
    });
    const json = serializePetitionProof(p, "2026-12-18T13:00:00.000Z");
    const parsedBundle = JSON.parse(json);
    expect(parsedBundle.schema).toBe(PETITION_PROOF_SCHEMA);

    const okResult = parsePetitionImportJson(json);
    expect(okResult).toMatchObject({
      ok: true,
      petition: expect.objectContaining({
        petitionId: p.petitionId,
        signatures: expect.arrayContaining([expect.objectContaining({ znsName: "alice" })]),
      }),
    });

    // Tampered statement with unchanged petitionId MUST fail SHA-256 check
    const tampered = JSON.stringify({
      ...parsedBundle,
      petition: { ...p, statement: "Altered statement" },
    });
    const tamperedResult = parsePetitionImportJson(tampered);
    expect(tamperedResult).toMatchObject({
      ok: false,
      reason: "invalid-petition-id",
    });

    // Duplicate normalized signers inside imported JSON MUST fail
    const dupBundle = JSON.stringify({
      ...parsedBundle,
      petition: {
        ...p,
        signatures: [
          p.signatures[0],
          { ...p.signatures[0], znsName: "Alice.ZEC", txid: TXID_CAROL },
        ],
      },
    });
    const dupResult = parsePetitionImportJson(dupBundle);
    expect(dupResult).toMatchObject({
      ok: false,
      reason: "duplicate-signatures",
    });

    // Testnet petition validates with utest1 address
    const testnetP = makePetition({ chain: "test", petitionAddress: TESTNET_UA });
    expect(parsePetitionImportJson(serializePetitionProof(testnetP)).ok).toBe(true);
  });
});

describe("Petitions screen UI flows", () => {
  it("creates a new petition via modal and displays SHA-256 integrity & trust model", async () => {
    const created = makePetition({
      title: "Adopt Shielded ZNS Petitions",
      statement: "Enable private name-holder signaling via shielded memos.",
      creatorZnsName: "alice",
      petitionAddress: WALLET_UA_1,
    });

    (ipcRenderer.invoke as jest.Mock).mockImplementation(async (channel: string) => {
      if (channel === "zns:petitions-list") return { ok: true, petitions: [] };
      if (channel === "zns:petitions-create") return { ok: true, petition: created };
      return { ok: false, reason: "not-found" };
    });

    renderPetitionsWithRoutes();

    expect(await screen.findByText("No petitions yet")).toBeInTheDocument();

    // Open New Petition modal (use top header button)
    fireEvent.click(screen.getAllByRole("button", { name: /New Petition/i })[0]);

    const dialog = await screen.findByRole("dialog", { name: /Create ZNS Petition/i });
    fireEvent.change(within(dialog).getByLabelText(/Petition Title/i), {
      target: { value: created.title },
    });
    fireEvent.change(within(dialog).getByLabelText(/Petition Statement/i), {
      target: { value: created.statement },
    });
    fireEvent.change(within(dialog).getByLabelText(/Creator ZNS Name/i), {
      target: { value: "Alice.ZEC" },
    });

    // Petition address should default to active wallet's first UA
    expect(within(dialog).getByLabelText(/Petition Shielded Unified Address/i)).toHaveValue(WALLET_UA_1);

    fireEvent.click(within(dialog).getByRole("button", { name: /Create Petition/i }));

    await waitFor(() =>
      expect(ipcRenderer.invoke).toHaveBeenCalledWith("zns:petitions-create", {
        title: created.title,
        statement: created.statement,
        creatorZnsName: "alice",
        petitionAddress: WALLET_UA_1,
        chain: "main",
      }),
    );

    expect(await screen.findByRole("heading", { name: created.title })).toBeInTheDocument();
    expect(screen.getByText("SHA-256 ID Valid")).toBeInTheDocument();
    expect(screen.getByText(/Trust Model & Cryptographic Honesty/i)).toBeInTheDocument();
    expect(screen.getByText(/does not yet support native arbitrary Unified Address message signing/i)).toBeInTheDocument();
  });

  it("blocks signing when ZNS resolves to a UA not controlled by the active wallet", async () => {
    const petition = makePetition();

    (ipcRenderer.invoke as jest.Mock).mockImplementation(async (channel: string) => {
      if (channel === "zns:petitions-list") return { ok: true, petitions: [petition] };
      if (channel === "zns:resolve") {
        return { ok: true, address: OTHER_UA, name: "bob", transport: "nym", resolvedAt: Date.now() };
      }
      return { ok: false, reason: "not-found" };
    });
    (native.check_my_address as jest.Mock).mockResolvedValue(JSON.stringify({ is_wallet_address: false }));

    renderPetitionsWithRoutes();
    await screen.findByRole("heading", { name: petition.title });

    fireEvent.change(screen.getByLabelText(/Your ZNS name/i), { target: { value: "bob.zcash" } });
    fireEvent.click(screen.getByRole("button", { name: /Verify Ownership/i }));

    expect(await screen.findByText(/Wallet Ownership Mismatch — Signing Blocked/i)).toBeInTheDocument();
    expect(native.check_my_address).toHaveBeenCalledWith(OTHER_UA);
    expect(screen.queryByRole("button", { name: /Sign with Shielded Tx/i })).not.toBeInTheDocument();
  });

  it("verifies ownership match and hands off exact prefillSend state to /send", async () => {
    const petition = makePetition();
    const expectedMemo = buildPetitionSignMemo(petition.petitionId, "alice")!;
    const updatedPetition: ZnsPetition = {
      ...petition,
      signatures: [
        {
          znsName: "alice",
          address: WALLET_UA_1,
          memo: expectedMemo,
          txid: null,
          signedAt: CREATED_AT,
          status: "pending-tx",
          lastVerifiedAt: CREATED_AT,
        },
      ],
    };

    (ipcRenderer.invoke as jest.Mock).mockImplementation(async (channel: string) => {
      if (channel === "zns:petitions-list") return { ok: true, petitions: [petition] };
      if (channel === "zns:resolve") {
        return { ok: true, address: WALLET_UA_1, name: "alice", transport: "nym", resolvedAt: Date.now() };
      }
      if (channel === "zns:petitions-record-signature") {
        return {
          ok: true,
          petition: updatedPetition,
          signature: updatedPetition.signatures[0],
          transport: "nym",
        };
      }
      if (channel === "zcashme:lookup") {
        return {
          ok: true,
          transport: "nym",
          fetchedAt: Date.now(),
          profile: {
            username: "alice",
            displayName: "Alice",
            address: WALLET_UA_1,
            addressVerified: true,
            znsActive: true,
            lastVerifiedAt: CREATED_AT,
            bio: null,
            location: null,
            profileImageUrl: "https://example.com/avatar.png",
            links: [],
          },
        };
      }
      return { ok: false, reason: "not-found" };
    });
    (native.check_my_address as jest.Mock).mockResolvedValue(JSON.stringify({ is_wallet_address: true }));

    renderPetitionsWithRoutes();
    await screen.findByRole("heading", { name: petition.title });

    fireEvent.change(screen.getByLabelText(/Your ZNS name/i), { target: { value: "Alice.ZEC" } });
    fireEvent.click(screen.getByRole("button", { name: /Verify Ownership/i }));

    expect(await screen.findByText(/Wallet Ownership Verified/i)).toBeInTheDocument();
    expect(screen.getByText(expectedMemo)).toBeInTheDocument();
    // Ensure external avatar URLs are never rendered as <img> (CSP & privacy safety)
    expect(screen.queryByRole("img")).not.toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: /Sign with Shielded Tx/i }));

    const sendProbe = await screen.findByTestId("send-probe");
    const navState = JSON.parse(sendProbe.textContent || "null");
    expect(navState).toEqual({
      prefillSend: {
        to: petition.petitionAddress,
        amount: PETITION_SIGN_AMOUNT_ZEC,
        memo: expectedMemo,
        label: `Petition: ${petition.title}`,
        message: `Sign petition "${petition.title}" as alice.zcash`,
        kind: "zns-petition",
        petitionId: petition.petitionId,
        znsName: "alice",
        returnTo: "/petitions",
      },
    });
  });

  it("blocks duplicate ZNS signatures across .zcash, .zec, and case variants without resolving again", async () => {
    const base = makePetition();
    const petition = makePetition({
      signatures: [
        {
          znsName: "alice",
          address: WALLET_UA_1,
          memo: buildPetitionSignMemo(base.petitionId, "alice")!,
          txid: TXID_ALICE,
          signedAt: CREATED_AT,
          status: "verified",
          lastVerifiedAt: CREATED_AT,
        },
      ],
    });

    (ipcRenderer.invoke as jest.Mock).mockImplementation(async (channel: string) => {
      if (channel === "zns:petitions-list") return { ok: true, petitions: [petition] };
      return { ok: false, reason: "not-found" };
    });

    renderPetitionsWithRoutes();
    await screen.findByRole("heading", { name: petition.title });

    for (const variant of ["ALICE.ZEC", "Alice.zcash", "alice"]) {
      fireEvent.change(screen.getByLabelText(/Your ZNS name/i), { target: { value: variant } });
      fireEvent.click(screen.getByRole("button", { name: /Verify Ownership/i }));
      expect(await screen.findByText(/Duplicate Signature Blocked/i)).toBeInTheDocument();
    }

    expect(ipcRenderer.invoke).not.toHaveBeenCalledWith("zns:resolve", expect.anything(), expect.anything(), expect.anything());
  });

  it("re-verifies all signatures via Nym, passes wallet txMemos, and transitions statuses", async () => {
    const base = makePetition();
    const aliceMemo = buildPetitionSignMemo(base.petitionId, "alice")!;
    const bobMemo = buildPetitionSignMemo(base.petitionId, "bob")!;
    const initialPetition = makePetition({
      signatures: [
        {
          znsName: "alice",
          address: WALLET_UA_1,
          memo: aliceMemo,
          txid: TXID_ALICE,
          signedAt: CREATED_AT,
          status: "unverified",
          lastVerifiedAt: null,
        },
        {
          znsName: "bob",
          address: OTHER_UA,
          memo: bobMemo,
          txid: TXID_CAROL,
          signedAt: CREATED_AT,
          status: "unverified",
          lastVerifiedAt: null,
        },
      ],
    });

    const verifiedPetition: ZnsPetition = {
      ...initialPetition,
      signatures: [
        { ...initialPetition.signatures[0], status: "verified", lastVerifiedAt: "2026-12-18T14:00:00.000Z" },
        {
          ...initialPetition.signatures[1],
          status: "mismatch",
          lastVerifiedAt: "2026-12-18T14:00:00.000Z",
          verificationDetail: "ZNS now points to a different Unified Address.",
        },
      ],
    };

    const walletVt = new ValueTransferClass(
      ValueTransferKindEnum.sent,
      10,
      2500010,
      ValueTransferStatusEnum.confirmed,
      TXID_ALICE,
      1734524000,
      0.0001,
      initialPetition.petitionAddress,
    );
    walletVt.memos = [aliceMemo];

    (ipcRenderer.invoke as jest.Mock).mockImplementation(async (channel: string, arg: any) => {
      if (channel === "zns:petitions-list") return { ok: true, petitions: [initialPetition] };
      if (channel === "zcashme:lookup" && arg === "alice") {
        return {
          ok: true,
          transport: "nym",
          fetchedAt: Date.now(),
          profile: {
            username: "alice",
            displayName: "Alice",
            address: WALLET_UA_1,
            addressVerified: true,
            znsActive: true,
            lastVerifiedAt: CREATED_AT,
            bio: null,
            location: null,
            profileImageUrl: null,
            links: [],
          },
        };
      }
      if (channel === "zns:petitions-verify") {
        return {
          ok: true,
          petition: verifiedPetition,
          petitionIdValid: true,
          verifiedCount: 1,
          pendingCount: 0,
          invalidCount: 1,
          transport: "nym",
          verifiedAt: "2026-12-18T14:00:00.000Z",
          results: [
            {
              znsName: "alice",
              address: WALLET_UA_1,
              resolvedAddress: WALLET_UA_1,
              txid: TXID_ALICE,
              memoValid: true,
              txMemoMatched: true,
              status: "verified",
            },
            {
              znsName: "bob",
              address: OTHER_UA,
              resolvedAddress: WALLET_UA_2,
              txid: TXID_CAROL,
              memoValid: true,
              txMemoMatched: null,
              status: "mismatch",
              detail: "ZNS now points to a different Unified Address.",
            },
          ],
        };
      }
      return { ok: false, reason: "not-found" };
    });

    renderPetitionsWithRoutes({ valueTransfers: [walletVt] });
    await screen.findByRole("heading", { name: initialPetition.title });

    // Zcash.me Verified badge appears for alice
    expect(await screen.findByText("Zcash.me Verified")).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: /Re-verify all via Nym/i }));

    await waitFor(() =>
      expect(ipcRenderer.invoke).toHaveBeenCalledWith("zns:petitions-verify", {
        petitionId: initialPetition.petitionId,
        txMemos: { [TXID_ALICE]: aliceMemo },
      }),
    );

    expect(await screen.findByText(/Verified via Nym Mixnet/i)).toBeInTheDocument();
    expect(screen.getByText("UA Mismatch")).toBeInTheDocument();
    expect(screen.getByText("Memo verified in wallet")).toBeInTheDocument();
    expect(screen.getByText("ZNS now points to a different Unified Address.")).toBeInTheDocument();
  });

  it("exports verifiable JSON proof and imports valid JSON while rejecting tampered proofs", async () => {
    const existing = makePetition();
    const imported = makePetition({
      title: "Community Privacy Charter",
      statement: "Every ZNS lookup must default to Nym mixnet.",
      creatorZnsName: "carol",
      petitionAddress: WALLET_UA_2,
      signatures: [
        {
          znsName: "carol",
          address: WALLET_UA_2,
          memo: buildPetitionSignMemo(
            computePetitionId(
              "Community Privacy Charter",
              "Every ZNS lookup must default to Nym mixnet.",
              WALLET_UA_2,
              CREATED_AT,
            ),
            "carol",
          )!,
          txid: TXID_CAROL,
          signedAt: CREATED_AT,
          status: "unverified",
          lastVerifiedAt: null,
        },
      ],
    });

    (ipcRenderer.invoke as jest.Mock).mockImplementation(async (channel: string) => {
      if (channel === "zns:petitions-list") return { ok: true, petitions: [existing] };
      if (channel === "zns:petitions-import") {
        return { ok: true, petition: imported, importedSignatures: imported.signatures.length };
      }
      return { ok: false, reason: "not-found" };
    });

    renderPetitionsWithRoutes();
    await screen.findByRole("heading", { name: existing.title });

    // Export flow
    fireEvent.click(screen.getByRole("button", { name: /Export Proof JSON/i }));
    const exportDialog = await screen.findByRole("dialog", { name: /Export Verifiable Petition Proof/i });
    fireEvent.click(within(exportDialog).getByRole("button", { name: /Copy JSON/i }));
    expect(clipboard.writeText).toHaveBeenCalledTimes(1);
    const copied = (clipboard.writeText as jest.Mock).mock.calls[0][0];
    expect(JSON.parse(copied).schema).toBe(PETITION_PROOF_SCHEMA);
    expect(JSON.parse(copied).petition.petitionId).toBe(existing.petitionId);
    fireEvent.click(within(exportDialog).getAllByRole("button", { name: /^Close$/i })[0]);

    // Import tampered JSON -> blocked locally before IPC
    fireEvent.click(screen.getByRole("button", { name: /Import JSON/i }));
    const importDialog = await screen.findByRole("dialog", { name: /Import Petition Proof JSON/i });
    const tamperedJson = JSON.stringify({
      schema: PETITION_PROOF_SCHEMA,
      petition: { ...imported, statement: "Tampered text!" },
    });
    fireEvent.change(within(importDialog).getByLabelText(/Petition Proof JSON/i), {
      target: { value: tamperedJson },
    });
    fireEvent.click(within(importDialog).getByRole("button", { name: /Import & Inspect/i }));

    expect(await within(importDialog).findByText(/Petition ID does not match SHA-256/i)).toBeInTheDocument();
    expect(ipcRenderer.invoke).not.toHaveBeenCalledWith("zns:petitions-import", expect.anything());

    // Import valid JSON -> calls IPC and selects imported petition
    const validJson = serializePetitionProof(imported);
    fireEvent.change(within(importDialog).getByLabelText(/Petition Proof JSON/i), {
      target: { value: validJson },
    });
    fireEvent.click(within(importDialog).getByRole("button", { name: /Import & Inspect/i }));

    await waitFor(() =>
      expect(ipcRenderer.invoke).toHaveBeenCalledWith("zns:petitions-import", { petition: imported }),
    );
    expect(await screen.findByRole("heading", { name: imported.title })).toBeInTheDocument();
  });

  it("fails closed when Nym Mixnet is not ready during ownership verification", async () => {
    const petition = makePetition();

    (ipcRenderer.invoke as jest.Mock).mockImplementation(async (channel: string) => {
      if (channel === "zns:petitions-list") return { ok: true, petitions: [petition] };
      if (channel === "zns:resolve") {
        return {
          ok: false,
          reason: "mixnet-not-ready",
          transport: "nym",
          detail: "Nym mixnet is still bootstrapping.",
        };
      }
      return { ok: false, reason: "not-found" };
    });

    renderPetitionsWithRoutes({
      mixnetView: {
        statusKey: "mixnet.status.bootstrapping",
        narration: "Connecting...",
        sendBlocked: true,
        recovery: "wait",
      },
    });
    await screen.findByRole("heading", { name: petition.title });

    fireEvent.change(screen.getByLabelText(/Your ZNS name/i), { target: { value: "alice.zcash" } });
    fireEvent.click(screen.getByRole("button", { name: /Verify Ownership/i }));

    expect(await screen.findByText(/Nym Mixnet Not Ready/i)).toBeInTheDocument();
    expect(screen.getByText(/Nym mixnet is still bootstrapping/i)).toBeInTheDocument();
  });

  it("detects real confirmed wallet transfers matching petition memo and attaches txid on click", async () => {
    const petition = makePetition();
    const carolMemo = buildPetitionSignMemo(petition.petitionId, "carol")!;
    const walletTransfer = new ValueTransferClass(
      ValueTransferKindEnum.received,
      12,
      2500020,
      ValueTransferStatusEnum.confirmed,
      TXID_CAROL,
      1734525000,
      0.0001,
      petition.petitionAddress,
    );
    walletTransfer.memos = [carolMemo];

    const updatedPetition: ZnsPetition = {
      ...petition,
      signatures: [
        {
          znsName: "carol",
          address: WALLET_UA_2,
          memo: carolMemo,
          txid: TXID_CAROL,
          signedAt: CREATED_AT,
          status: "verified",
          lastVerifiedAt: CREATED_AT,
        },
      ],
    };

    (ipcRenderer.invoke as jest.Mock).mockImplementation(async (channel: string) => {
      if (channel === "zns:petitions-list") return { ok: true, petitions: [petition] };
      if (channel === "zns:petitions-record-signature") {
        return {
          ok: true,
          petition: updatedPetition,
          signature: updatedPetition.signatures[0],
          transport: "nym",
        };
      }
      return { ok: false, reason: "not-found" };
    });

    renderPetitionsWithRoutes({ valueTransfers: [walletTransfer] });
    await screen.findByText(/Detected Shielded Signatures in Wallet History/i);

    fireEvent.click(screen.getByRole("button", { name: /Record & Verify via Nym/i }));

    await waitFor(() =>
      expect(ipcRenderer.invoke).toHaveBeenCalledWith("zns:petitions-record-signature", {
        petitionId: petition.petitionId,
        znsName: "carol",
        txid: TXID_CAROL,
        memo: carolMemo,
        address: undefined,
        attachTxid: false,
        verifyOwnershipViaNym: true,
      }),
    );

    expect(await screen.findByText("carol.zcash")).toBeInTheDocument();
  });

  it("disables Sign with Shielded Tx for view-only wallets while keeping verification available", async () => {
    const petition = makePetition();
    (ipcRenderer.invoke as jest.Mock).mockImplementation(async (channel: string) => {
      if (channel === "zns:petitions-list") return { ok: true, petitions: [petition] };
      if (channel === "zns:resolve") {
        return { ok: true, address: WALLET_UA_1, name: "alice", transport: "nym", resolvedAt: Date.now() };
      }
      return { ok: false, reason: "not-found" };
    });
    (native.check_my_address as jest.Mock).mockResolvedValue(JSON.stringify({ is_wallet_address: true }));

    renderPetitionsWithRoutes({ readOnly: true });
    await screen.findByRole("heading", { name: petition.title });

    expect(screen.getByText("View-only wallet")).toBeInTheDocument();
    fireEvent.change(screen.getByLabelText(/Your ZNS name/i), { target: { value: "alice.zcash" } });
    fireEvent.click(screen.getByRole("button", { name: /Verify Ownership/i }));

    const signBtn = await screen.findByRole("button", { name: /Sign with Shielded Tx/i });
    expect(signBtn).toBeDisabled();
  });

  it("attaches a confirmed txid inline to a pending-tx signature row", async () => {
    const base = makePetition();
    const aliceMemo = buildPetitionSignMemo(base.petitionId, "alice")!;
    const pendingPetition = makePetition({
      signatures: [
        {
          znsName: "alice",
          address: WALLET_UA_1,
          memo: aliceMemo,
          txid: null,
          signedAt: CREATED_AT,
          status: "pending-tx",
          lastVerifiedAt: CREATED_AT,
        },
      ],
    });
    const confirmedPetition: ZnsPetition = {
      ...pendingPetition,
      signatures: [
        {
          ...pendingPetition.signatures[0],
          txid: TXID_ALICE,
          status: "verified",
        },
      ],
    };

    (ipcRenderer.invoke as jest.Mock).mockImplementation(async (channel: string) => {
      if (channel === "zns:petitions-list") return { ok: true, petitions: [pendingPetition] };
      if (channel === "zns:petitions-record-signature") {
        return {
          ok: true,
          petition: confirmedPetition,
          signature: confirmedPetition.signatures[0],
          transport: "nym",
        };
      }
      return { ok: false, reason: "not-found" };
    });

    renderPetitionsWithRoutes();
    await screen.findByRole("heading", { name: pendingPetition.title });

    fireEvent.click(screen.getByRole("button", { name: /Attach txid/i }));
    fireEvent.change(screen.getByLabelText(/Confirmed txid for this signature/i), {
      target: { value: TXID_ALICE },
    });
    fireEvent.click(screen.getByRole("button", { name: /Save Txid/i }));

    await waitFor(() =>
      expect(ipcRenderer.invoke).toHaveBeenCalledWith("zns:petitions-record-signature", {
        petitionId: pendingPetition.petitionId,
        znsName: "alice",
        txid: TXID_ALICE,
        memo: aliceMemo,
        address: WALLET_UA_1,
        attachTxid: true,
        verifyOwnershipViaNym: true,
      }),
    );

    expect(await screen.findByText("Verified")).toBeInTheDocument();
  });
});
