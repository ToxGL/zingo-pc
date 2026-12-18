import * as NativeAPI from "./native.node";

// All native methods are exposed to the renderer via IPC, so sync methods become
// async. This mapped type wraps every sync return value in Promise<>.
type RendererNativeAPI = {
  [K in keyof typeof NativeAPI]: (typeof NativeAPI)[K] extends (...args: infer A) => infer R
    ? R extends Promise<any>
      ? (...args: A) => R
      : (...args: A) => Promise<R>
    : (typeof NativeAPI)[K];
};

export type PrivacyTransport = "nym" | "clearnet";

export type AppMenuItemType = "normal" | "separator" | "submenu" | "checkbox" | "radio";

export interface AppMenuItem {
  id: string;
  label: string;
  type: AppMenuItemType;
  accelerator?: string | null;
  enabled: boolean;
  checked?: boolean;
  submenu?: AppMenuItem[];
}

export interface AppMenuInvokeResult {
  ok: boolean;
  reason?: string;
}

export interface ZnsReverseEntry {
  name: string;
  address: string;
  txid: string;
  height: number;
  lastAction: string;
  expiresAt: string;
}

export type ZnsResolveIpcResult =
  | {
      ok: true;
      address: string;
      name: string;
      txid?: string;
      height?: number;
      expiresAt?: string;
      transport: PrivacyTransport;
      cached?: boolean;
      resolvedAt: number;
    }
  | {
      ok: false;
      reason: "invalid-name" | "unsupported-chain" | "not-found" | "mixnet-not-ready" | "mixnet-error" | "network";
      transport: PrivacyTransport;
      detail?: string;
    };

export type ZnsReverseLookupResult =
  | {
      ok: true;
      address: string;
      names: ZnsReverseEntry[];
      total: number;
      transport: PrivacyTransport;
      cached?: boolean;
      resolvedAt: number;
    }
  | {
      ok: false;
      reason: "invalid-address" | "unsupported-chain" | "mixnet-not-ready" | "mixnet-error" | "network";
      transport: PrivacyTransport;
      detail?: string;
    };

export type ZnsReverseLookupBatchResult =
  | {
      ok: true;
      results: Record<string, ZnsReverseEntry[]>;
      errors?: Record<string, string>;
      transport: PrivacyTransport;
      cachedCount: number;
      fetchedCount: number;
      resolvedAt: number;
    }
  | {
      ok: false;
      reason: "invalid-input" | "unsupported-chain" | "mixnet-not-ready" | "mixnet-error" | "network";
      transport: PrivacyTransport;
      detail?: string;
    };

export interface ZcashMeLink {
  platform: string;
  label: string;
  url: string;
}

export interface ZcashMeProfile {
  username: string;
  displayName: string | null;
  address: string | null;
  addressVerified: boolean;
  znsActive: boolean;
  lastVerifiedAt: string | null;
  bio: string | null;
  location: string | null;
  profileImageUrl: string | null;
  links: ZcashMeLink[];
}

export type ZcashMeLookupResult =
  | {
      ok: true;
      profile: ZcashMeProfile;
      transport: PrivacyTransport;
      cached?: boolean;
      fetchedAt: number;
    }
  | {
      ok: false;
      reason: "invalid-username" | "not-found" | "mixnet-not-ready" | "mixnet-error" | "network" | "parse-error";
      transport: PrivacyTransport;
      detail?: string;
    };

export type ZnsCheckAvailabilityResult =
  | {
      ok: true;
      name: string;
      available: boolean;
      currentOwner?: string;
      expiresAt?: string;
      annualUsd: number;
      foreverUsd: number;
      treasuryAddress: string;
      network: "mainnet" | "testnet";
      transport: PrivacyTransport;
      cached?: boolean;
      checkedAt: number;
    }
  | {
      ok: false;
      reason: "invalid-name" | "unsupported-chain" | "mixnet-not-ready" | "mixnet-error" | "network";
      transport: PrivacyTransport;
      detail?: string;
    };

export type ZnsClaimTerm = { years: number } | "forever";

export interface ZnsBuildClaimInput {
  name: string;
  ua: string;
  term: ZnsClaimTerm;
  chain: string;
  accessCode?: string;
  zecPriceUsd?: number;
}

export type ZnsBuildClaimResult =
  | {
      ok: true;
      memo: string;
      treasuryAddress: string;
      normalizedName: string;
      termField: string;
      network: "mainnet" | "testnet";
      annualUsd: number;
      foreverUsd: number;
      termUsd: number;
      estimatedZats?: number;
      estimatedZec?: string;
      zip321Uri: string;
    }
  | {
      ok: false;
      reason:
        | "invalid-name"
        | "invalid-address"
        | "chain-mismatch"
        | "invalid-term"
        | "invalid-access-code"
        | "unsupported-chain"
        | "memo-too-long";
      detail?: string;
    };

export type ZnsPetitionSignatureStatus = "verified" | "pending-tx" | "mismatch" | "revoked" | "unverified";

export interface ZnsPetitionSignature {
  znsName: string;
  address: string;
  memo: string;
  txid: string | null;
  signedAt: string;
  status: ZnsPetitionSignatureStatus;
  lastVerifiedAt: string | null;
  verificationDetail?: string;
}

export interface ZnsPetition {
  petitionId: string;
  title: string;
  statement: string;
  creatorZnsName: string;
  petitionAddress: string;
  chain: "main" | "test";
  createdAt: string;
  signatures: ZnsPetitionSignature[];
}

export type ZnsPetitionsListResult =
  | { ok: true; petitions: ZnsPetition[] }
  | { ok: false; reason: string; detail?: string };

export interface ZnsPetitionCreateInput {
  title: string;
  statement: string;
  creatorZnsName: string;
  petitionAddress: string;
  chain: string;
  createdAt?: string;
}

export type ZnsPetitionCreateResult =
  | { ok: true; petition: ZnsPetition }
  | {
      ok: false;
      reason:
        | "invalid-input"
        | "invalid-name"
        | "invalid-address"
        | "unsupported-chain"
        | "duplicate-petition"
        | "storage-error";
      detail?: string;
    };

export interface ZnsPetitionRecordSignatureInput {
  petitionId: string;
  znsName: string;
  txid?: string | null;
  memo?: string;
  address?: string;
  attachTxid?: boolean;
  verifyOwnershipViaNym?: boolean;
}

export type ZnsPetitionRecordSignatureResult =
  | {
      ok: true;
      petition: ZnsPetition;
      signature: ZnsPetitionSignature;
      transport?: PrivacyTransport;
    }
  | {
      ok: false;
      reason:
        | "petition-not-found"
        | "invalid-name"
        | "invalid-txid"
        | "invalid-memo"
        | "duplicate-signature"
        | "zns-not-found"
        | "ownership-mismatch"
        | "mixnet-not-ready"
        | "mixnet-error"
        | "network"
        | "storage-error";
      transport?: PrivacyTransport;
      detail?: string;
    };

export interface ZnsPetitionVerifySignatureResult {
  znsName: string;
  address: string;
  resolvedAddress: string | null;
  txid: string | null;
  memoValid: boolean;
  txMemoMatched: boolean | null;
  status: ZnsPetitionSignatureStatus;
  detail?: string;
}

export type ZnsPetitionVerifyResult =
  | {
      ok: true;
      petition: ZnsPetition;
      petitionIdValid: boolean;
      verifiedCount: number;
      pendingCount: number;
      invalidCount: number;
      results: ZnsPetitionVerifySignatureResult[];
      transport: PrivacyTransport;
      verifiedAt: string;
    }
  | {
      ok: false;
      reason: "petition-not-found" | "mixnet-not-ready" | "mixnet-error" | "network" | "storage-error";
      transport?: PrivacyTransport;
      detail?: string;
    };

export type ZnsPetitionImportResult =
  | { ok: true; petition: ZnsPetition; importedSignatures: number }
  | {
      ok: false;
      reason: "invalid-input" | "invalid-petition-id" | "invalid-address" | "unsupported-chain" | "storage-error";
      detail?: string;
    };

interface ElectronIpcRenderer {
  /**
   * Subscribe, and take back the only thing that can unsubscribe.
   *
   * There is no `off`. A renderer cannot name a listener the preload
   * would recognise — contextBridge proxies functions on the way across
   * — so a channel-and-callback removal silently removes nothing. The
   * returned disposer closes over the registration itself.
   */
  on: (channel: string, listener: (...args: any[]) => void) => () => void;
  invoke(channel: "zns:resolve", name: string, chain: string, opts?: { fresh?: boolean }): Promise<ZnsResolveIpcResult>;
  invoke(
    channel: "zns:reverse-lookup",
    address: string,
    chain: string,
    opts?: { fresh?: boolean; limit?: number; offset?: number },
  ): Promise<ZnsReverseLookupResult>;
  invoke(
    channel: "zns:reverse-lookup-batch",
    addresses: string[],
    chain: string,
    opts?: { fresh?: boolean; concurrency?: number },
  ): Promise<ZnsReverseLookupBatchResult>;
  invoke(
    channel: "zns:check-availability",
    name: string,
    chain: string,
    opts?: { fresh?: boolean },
  ): Promise<ZnsCheckAvailabilityResult>;
  invoke(channel: "zns:build-claim", input: ZnsBuildClaimInput): Promise<ZnsBuildClaimResult>;
  invoke(channel: "zcashme:lookup", username: string, opts?: { fresh?: boolean }): Promise<ZcashMeLookupResult>;
  invoke(channel: "zcashme:avatar", url: string): Promise<string | null>;
  invoke(channel: "zns:petitions-list", opts?: { chain?: string }): Promise<ZnsPetitionsListResult>;
  invoke(channel: "zns:petitions-create", input: ZnsPetitionCreateInput): Promise<ZnsPetitionCreateResult>;
  invoke(
    channel: "zns:petitions-record-signature",
    input: ZnsPetitionRecordSignatureInput,
  ): Promise<ZnsPetitionRecordSignatureResult>;
  invoke(
    channel: "zns:petitions-verify",
    input: { petitionId: string; txMemos?: Record<string, string> },
  ): Promise<ZnsPetitionVerifyResult>;
  invoke(channel: "zns:petitions-import", input: { petition: ZnsPetition }): Promise<ZnsPetitionImportResult>;
  invoke(channel: "menu:get-model"): Promise<AppMenuItem[]>;
  invoke(channel: "menu:invoke", id: string): Promise<AppMenuInvokeResult>;
  invoke(channel: string, ...args: any[]): Promise<any>;
  send: (channel: string, ...args: any[]) => void;
}

declare global {
  interface Window {
    electronAPI: {
      native: RendererNativeAPI;
      platform?: string;
      isSandboxed: boolean;
      isFlatpak: boolean;
      menu?: {
        getModel: () => Promise<AppMenuItem[]>;
        invoke: (id: string) => Promise<AppMenuInvokeResult>;
        onUpdate: (listener: (items: AppMenuItem[]) => void) => () => void;
      };
      clipboard: {
        writeText: (text: string) => void;
      };
      shell: {
        openExternal: (url: string) => void;
        openPaymentUri: (uri: string) => Promise<{ ok: true } | { ok: false; reason: "refused" | "no-handler" }>;
      };
      ipcRenderer: ElectronIpcRenderer;
      fs: {
        existsSync: (path: string) => Promise<boolean>;
        promises: {
          mkdir: (path: string, options?: any) => Promise<void>;
          writeFile: (path: string, data: string) => Promise<void>;
          readFile: (path: string) => Promise<string>;
        };
      };
    };
  }
}
