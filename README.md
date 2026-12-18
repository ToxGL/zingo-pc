# Zeno — Zingo PC × Zcash Name Service (ZNS) over Nym Mixnet

> **Zcash Build Weekend Submission — Primary Challenge:** *Integrating Zcash Names into Zingo* (*Zingo × Zcash Name Service Challenge*)
>
> *Looking for the original upstream Zingo PC documentation? See [`docs/UPSTREAM_README.md`](./docs/UPSTREAM_README.md).*

---

## 1. Project & Team

- **Project Name:** Zingo PC × ZNS over Nym (*Private Zcash Names, Verified Profiles, In-App Minting & Name-Holder Petitions*)
- **Primary Challenge:** Integrating Zcash Names into Zingo (Zingo × Zcash Name Service Challenge)
- **Team:** **Emir (`@ToxGL`)** — Solo Developer (`https://github.com/ToxGL`) *(personal phone number and private email intentionally omitted)*
- **License:** [MIT License](./LICENSE) (matching upstream `zingolabs/zingolib`, `zingolabs/zingo-pc`, and `zcashname-sdk`)
- **Supported Networks:** Zcash **Mainnet** and **Testnet (TAZ)**

---

## 2. Problem & Solution

### Who It Is For
Shielded Zcash users who want human-readable names, confident recipient verification, frictionless in-app name registration, and verifiable community coordination — **without leaking their IP address or social graph to clearnet name resolvers and profile directories**.

### The Problem
Zcash delivers strong on-chain financial privacy through Orchard and Sapling shielded pools, yet day-to-day wallet UX still exposes network metadata or creates friction at the edges:
1. **Clearnet Metadata Leakage on ZNS Lookups:** ZNS JSON-RPC queries require HTTPS `POST` requests, whereas `zingolib`'s in-process Nym transport (`zl-netutils`) previously supported only HTTPS `GET`. Name lookups either bypassed the mixnet or could not route over Nym at all.
2. **Opaque Payment History:** Transaction history displays raw Unified Addresses (`u1...` / `utest1...`) unless manually saved in a local address book, making recurring shielded payments hard to read and search.
3. **Impersonation & Address Spoofing Risk:** Paying a ZNS handle or `/username` without verifying recipient identity and cross-checking directory vs. on-chain ZNS bindings exposes users to typosquatting or compromised directory profiles.
4. **External Registration Friction:** Claiming a `.zcash` name previously required leaving the wallet, manually formatting shielded claim memos, and copying ZNS Mint treasury addresses by hand.
5. **No Verifiable ZNS Community Coordination:** Name holders lacked a wallet-native way to create and sign verifiable petitions anchored to real shielded Zcash transactions without resorting to fake or mocked off-chain signatures.

### What Works End-to-End (All 5 Challenge Integrations)

| # | Challenge Feature | End-to-End Capability Delivered |
|---|---|---|
| **1** | **Nym Mixnet HTTPS POST in ZingoLib + Native Bridge** | Generalized `zl-netutils` (`NetworkAccess`) into one shared `build_https_request` + `fetch` path supporting HTTPS `GET` and `POST` over fresh Nym mixnet exits (`nym-sdk = 4.0.0`, 1 MiB request cap, 4 MiB streaming response cap), exposed lock-free via `LightClient::network_access()` / `nym_http_{get,post}` and Zingo PC's Neon native addon (`mixnet_http_get` / `mixnet_http_post`). Strictly **fail-closed** (`SenderExposed`) when mixnet is unavailable. |
| **2** | **Payment History Reverse Lookup over Nym** | Automatically resolves unique counterparty and `Reply to:` Unified Addresses in Zingo PC's History view and Transfer Drawer to ZNS names (`alice.zcash`, `+N` indicator for multi-name UAs) via batched, cached Nym-routed reverse lookups (`zns:reverse-lookup-batch`), with history search matching bare/`.zcash`/`.zec` forms and transparent privacy-route badges (`ZNS via Nym` / `ZNS via Clearnet` / `ZNS: Waiting for Nym` + Retry). |
| **3** | **Zcash.me Profile Verification & Mismatch Guardrail** | Fetches `https://zcash.me/api/lookup/{username}` over Nym `GET` (`zcashme:lookup`) for `.zcash`/`.zec` aliases, `/username` slash handles, and `@username` handles. Shows a compact live preview in `ToAddrBox`/`NameResult` and a rich **Recipient Identity & Verification Card** in `SendConfirmModal` (verified badge, `ZNS Active`, bio, location, sanitized HTTPS-only social links via `shell.openExternal`, CSP-safe avatar proxy failing closed to initials in Mixnet Mode, privacy route indicator). Detects **ZNS vs. Zcash.me address mismatch** and enforces a prominent red `role="alert"` warning + mandatory confirmation checkbox (reset on reopen) before enabling Confirm. |
| **4** | **In-App ZNS Registration & Wallet Naming** | Built-in 4-step `ZnsRegisterModal` accessible from `WalletSwitcher` (non-intrusive `"Claim a .zcash name"` prompt for unnamed wallets and subtle `ZNS` badge on `.zcash`/`.zec` wallets). Checks live availability over Nym (`zns:check-availability`), shows `1y`/`2y`/`5y`/`forever` USD tiers + live ZEC/TAZ estimates (Mainnet & Testnet), binds to a chosen wallet UA, supports optional 6-digit access code and `"Set <name>.zcash as this wallet's name"` wallet rename, constructs the canonical `ZNS:claim:[<accessCode>:]<term>:<name>:<ua>` memo with `bech32m` chain validation (`zns:build-claim`), and hands off to Zingo's real shielded `/send` confirmation flow. |
| **5** | **Verifiable ZNS Name-Holder Petitions** | Dedicated `/petitions` view in Zingo PC backed by an atomic local store (`userData/zns-petitions.json`). Generates deterministic 16-hex SHA-256 petition IDs (verified bit-identical across Electron main and renderer `@noble/hashes/sha2.js`), verifies via Nym-routed `zns:resolve` (`{ fresh: true }`) + local wallet `check_my_address`/UA check that the signer controls the claimed ZNS name's UA, enforces canonical duplicate-name blocking (`Alice.ZEC` = `alice.zcash` = `alice`), signs via **real on-chain shielded memo transactions** (`ZNS:petition:sign:<petitionId>:<normalizedZnsName>`) handed off to `/send` (or auto-matched from wallet `valueTransfers`), supports live `"Re-verify all via Nym"` (forcing `mismatch` if `petitionId` was tampered on disk), and exports/imports tamper-checked `zns-petition-proof/v1` JSON bundles. |

### Verified UI Walkthrough (Production Electron + SES + LavaMoat Build)

All 9 screenshots below are genuine 1279×792 full-window captures of the compiled production **Zeno** (`zingo-pc` fork) Electron app (`build/` + `build/preload.js`, SES 2.3.0 & LavaMoat Compartments active) featuring our **Liquid Glass × Swiss Private-Vault** design system (3-tier refractive frosted surfaces, smoked-obsidian cryptographic islands, and borderless Swiss horological telemetry with zero pastel status pills), bespoke zero-overlap **`LiquidMenuBar`** application menu bar, interactive cursor-reactive **`MixnetField`** silk-caustic & hexagonal optical refraction canvas, custom ceramic origami Z-shield app icon, and offline CSP-safe **`Google Sans Flex`** & **`Google Sans Code`** variable fonts (zero external font CDN requests):

#### 0. Zeno Liquid Glass Workspace, Optical `MixnetField` & Zero-Overlap Application Menu Bar
![Zeno Dashboard — Liquid Glass Private Vault and Smoked Obsidian Nym Island](./docs/screenshots/screenshot-dashboard.png)
*Zeno desktop workspace powered by ZingoLib: pearl-alabaster caustic backdrop with cursor-reactive hexagonal `MixnetField` optical refraction, floating Liquid Glass sidebar, frosted Hero Balance Vault with borderless Swiss telemetry (`Total balance · ● Synced`), hairline sync progress bar, warm-champagne seed backup strip, and smoked-obsidian `Mixnet ready` privacy engine island.*

![Zeno Custom Liquid Glass Application Menu Bar — Zero-Overlap Hover Switching](./docs/screenshots/screenshot-menubar-hover.png)
*Bespoke `36px` `LiquidMenuBar` replacing the native OS menu bar on Linux/Windows via allowlisted IPC (`menu:get-model`, `menu:invoke`, `menu:updated`): strict single-open state guarantees clicking `Wallet` and sweeping onto `Settings` immediately dismisses `Wallet` and opens only the frosted `Settings` dropdown with zero menu overlap.*

#### Integration #2 — Payment History Reverse Lookup over Nym
![Payment History ZNS Reverse Lookup via Nym](./docs/screenshots/screenshot-history-zns.png)
*Counterparty UAs automatically resolve to ZNS names (`yoshi.zcash`, `alice.zcash +1`, `bob.zcash`) with borderless inline Nym telemetry, floating Liquid Glass filter toolbar, crisp unclipped table rows beside the unblurred Liquid Glass `TransferDrawer`, and searchable ZNS names.*

#### Integration #3 — Zcash.me Profile Verification & Address-Mismatch Guardrail
![SendConfirmModal Verified Zcash.me Profile Card](./docs/screenshots/screenshot-send-zcashme-verified.png)
*Liquid Glass Recipient Identity & Verification Card in `SendConfirmModal`: borderless `Verified on Zcash.me · ZNS Active` telemetry, frosted `6px` HTTPS-sanitized social facets, privacy-preserving initials fallback in Mixnet Mode, smoked-obsidian primary CTA, and `Fetched via Nym Mixnet` indicator.*

![SendConfirmModal Liquid Crimson Address Mismatch Guardrail](./docs/screenshots/screenshot-send-zcashme-mismatch.png)
*Liquid Crimson frosted Address Mismatch Warning card comparing the on-chain ZNS address vs. the `zcash.me` directory address, disabling Confirm until the user checks the explicit acknowledgment box — fitting cleanly inside a 792px viewport with zero scrollbar clipping.*

#### Integration #4 — In-App ZNS Registration & Wallet Naming
![ZnsRegisterModal Step 1 Availability over Nym](./docs/screenshots/screenshot-zns-register-step1.png)
*`WalletSwitcher` ZNS entry point and `ZnsRegisterModal` Step 1 hairline progress rail + frosted crystal Zcash Name Identity Pass (`satoshi2026.zcash`, borderless `Available · Checked via Nym Mixnet` telemetry, exact USD pricing tiers, smoked-obsidian CTA).*

![ZnsRegisterModal Step 4 Claim Review & Send Handoff](./docs/screenshots/screenshot-zns-register-review.png)
*Step 4 review showing the canonical `ZNS:claim:1y:...` memo in a smoked-obsidian `Google Sans Code` island, ZNS Mint Treasury address, `tabular-nums` ZEC estimate, optional wallet rename toggle, and `Back` / `Continue to Send` footer fitting cleanly inside 792px.*

#### Integration #5 — Verifiable ZNS Name-Holder Petitions
![ZNS Name-Holder Petitions Overview & Ownership Check](./docs/screenshots/screenshot-zns-petitions.png)
*Dedicated `/petitions` Liquid Glass split view with single-line 16-char SHA-256 Petition ID (`c2d55376b62f6730`), clean vertical selection indicator, `+ New Petition` CTA, Nym-routed ZNS ownership check, and explicit Trust Model panel.*

![ZNS Petitions Verifiable Signature Ledger](./docs/screenshots/screenshot-zns-petitions-ledger.png)
*Verified Ownership panel (`Sign with Shielded Tx` CTA), smoked-obsidian `ZNS:petition:sign:...` memo strip, and hairline-divided Verifiable Signature Ledger with normalized duplicate prevention, live Nym re-verification, and tamper-checked JSON proof export/import.*

---

## 3. Zcash Integration & Privacy Architecture

### Why Zcash & Nym Matter Together
On-chain shielded transactions (Orchard/Sapling) hide sender, receiver, amount, and encrypted memo contents on the Zcash blockchain — **but standard clearnet HTTPS requests to name resolvers or profile APIs still expose the user's IP address, timing, and queried counterparties**. Routing both ZNS JSON-RPC `POST` calls and Zcash.me `GET` lookups through ZingoLib's in-process **Nym mixnet client (`nym-sdk = 4.0.0`)** with a fresh exit node per request closes the network-layer metadata gap while preserving native Zcash shielded cryptography for payments, name claims, and petition commitments.

### Architecture Overview

```mermaid
flowchart TD
    subgraph Renderer["Zingo PC Renderer (React 18 + SES 2.3.0 + LavaMoat)"]
        H["History & Reverse Lookup"]
        S["Send Flow & SendConfirmModal"]
        R["WalletSwitcher & ZnsRegisterModal"]
        P["Petitions View (/petitions)"]
    end

    subgraph ElectronMain["Electron Main Process & Preload IPC (guardIpcHandle + ALLOWED_INVOKE)"]
        IPC["Preload ContextBridge (electron-api)"]
        ZNS["znsNymTransport.js\n(TTL cache, dedupe, failover, fail-closed)"]
        ZME["zcashMeClient.js\n(TTL cache, HTTPS sanitizer, SSRF-hardened avatar)"]
        PET["znsPetitionsStore.js\n(atomic userData store, SHA-256 IDs, dedupe)"]
    end

    subgraph RustStack["Native Rust Stack (Neon -> zingolib -> zl-netutils)"]
        NEON["zingo-pc/native (Neon Bridge)\nmixnet_http_get / mixnet_http_post\n(zero lock held across await)"]
        LC["zingolib LightClient\nnetwork_access() + Orchard/Sapling Shielded Tx"]
        NET["zl-netutils NetworkAccess\nUnified HTTPS GET/POST over Nym\n(1 MiB req / 4 MiB resp / Fail-closed SenderExposed)"]
    end

    subgraph Networks["External Networks & Protocols"]
        NYM["Nym Mixnet (nym-sdk = 4.0.0)\nFresh exit per request + rustls/aws-lc-rs"]
        ZNSRPC["ZNS JSON-RPC Resolvers\n(Mainnet & Testnet endpoints)"]
        ZMEAPI["Zcash.me Wallet API\n(https://zcash.me/api/lookup/{user})"]
        ZCASH["Zcash Network (Mainnet / Testnet TAZ)\nLightwalletd + ZNS Mint Treasury"]
    end

    H & S & R & P --> IPC
    IPC --> ZNS & ZME & PET
    ZNS & ZME -->|"Mixnet ON (Fail-Closed, 0 clearnet calls)"| NEON
    ZNS & ZME -.->|"Only if user explicitly turns Mixnet OFF\n(Tagged transport: clearnet)"| ZNSRPC & ZMEAPI
    NEON --> LC --> NET --> NYM
    NYM -->|"HTTPS POST (JSON-RPC)"| ZNSRPC
    NYM -->|"HTTPS GET"| ZMEAPI
    S -->|"Real Shielded Tx (Payments / Claims / Petitions)"| LC --> ZCASH
```

### Tools, Libraries & Protocols
- **`zingolib` + `zl-netutils`** (Rust, MIT): Zcash shielded wallet engine and network uplink layer with in-process **`nym-sdk = 4.0.0`** (`nym-ordered-buffer`, `nym-http-api-client`, `nym-validator-client`, `rustls` with `aws-lc-rs` TLS verification).
- **`zingo-pc`** (Electron + React 18 + TypeScript + Neon Rust native addon, MIT): Hardened desktop wallet running under **SES (`ses 2.3.0`)** lockdown and **LavaMoat** webpack compartments, localized in **English & Russian** (304 new i18n keys with verified placeholder parity).
- **ZNS v0.19 Protocol (`zns-resolver` / `zcashname-sdk`, MIT)**: Because upstream `zingo-pc` pins `zcashname-sdk@0.12.0` (predating `ZNS_NETWORKS` / `buildClaimMemo` / pricing tiers), `public/znsNymTransport.js` implements exact v0.19 JSON-RPC (`resolve_name`, `reverse_lookup`, `status`), `ZNS_NETWORKS` treasury addresses & failover URLs, USD pricing tiers, and `bech32m` chain-validated canonical `ZNS:claim:[<accessCode>:]<term>:<name>:<ua>` memos matching `zcashme/zns-resolver` (`b5a1ccb`).
- **ZNS JSON-RPC Endpoints**: Mainnet (`https://main.zcashnames.com` with `https://light.zcash.me/zns-mainnet` failover) and Testnet (`https://light.zcash.me/zns-testnet`).
- **Zcash.me Wallet API**: Read-only HTTPS `GET` profile lookups (`https://zcash.me/api/lookup/{username}`).
- **Zcash Shielded Memos**: 512-byte encrypted Orchard/Sapling memos carrying canonical ZNS claim instructions (`ZNS:claim:[<accessCode>:]<term>:<name>:<ua>`) and verifiable petition commitments (`ZNS:petition:sign:<petitionId>:<normalizedZnsName>`).

### Explicit Trust & Privacy Boundaries

#### 1. What Zcash Guarantees
- **Financial & Memo Confidentiality:** Shielded transactions hide sender, recipient, value, and encrypted memo payloads (claim instructions and petition commitments) from public blockchain observers.
- **On-Chain Integrity:** Once confirmed on Mainnet or Testnet, shielded transactions and their decrypted memos (for holders of the viewing key, such as the ZNS Mint or petition recipient) are tamper-evident and anchored to a specific block height and `txid`.
- **On-Chain ZNS Bindings:** ZNS name registrations and updates are derived deterministically from on-chain Zcash transactions rather than arbitrary mutable database edits.

#### 2. What Nym Mixnet Guarantees
- **Network-Layer Unlinkability:** Each `NetworkAccess::get` and `NetworkAccess::post` dials through a **fresh Nym exit node** inside `zl-netutils`, preventing the ZNS resolver or `zcash.me` from observing the user's real IP address or correlating separate queries by source IP.
- **End-to-End TLS Confidentiality:** HTTPS (`rustls` + `aws-lc-rs`) runs end-to-end inside the Nym stream; exit nodes see the destination host/port (`SNI`) and ciphertext size only — never HTTP paths, JSON-RPC bodies, queried usernames, or response data.
- **Fail-Closed Guarantee:** Calling `NetworkAccess::get` / `post` when the mixnet is off, offline, or compiled without `--features nym` returns `HttpError::SenderExposed` — it **never** silently dials clearnet.

#### 3. What the Application Enforces
- **Strict Fail-Closed IPC Routing (Verified 0 Clearnet Calls):** While Zingo PC's Mixnet Mode is ON (`mixnet.intent === "on"`), `znsNymTransport.js` and `zcashMeClient.js` route exclusively through `native.mixnet_http_post` / `native.mixnet_http_get`. If Nym is still starting or unreachable, the app returns `mixnet-not-ready` / `mixnet-error` rather than falling back to clearnet. Clearnet HTTPS is permitted **only** when the user explicitly turns Mixnet Mode OFF, caches are isolated by transport, and every UI surface transparently labels `Nym` vs. `Clearnet`.
- **Lock-Free Native Concurrency & Narrow IPC Surface:** `zingolib` exposes `LightClient::network_access(&self)` (`Arc` clone) so `zingo-pc/native` drops the `LIGHTCLIENT` read guard in microseconds before awaiting Nym HTTP I/O, preventing wallet sync stalls. Furthermore, `mixnet_http_get` and `mixnet_http_post` remain strictly inside the Electron main process (never exposed as raw arbitrary-URL IPC channels in `public/preload.js`).
- **Recipient Identity Mismatch Guardrail:** If a ZNS alias resolves to address `A` while `zcash.me` lists address `B` (`A !== B`), `SendConfirmModal` blocks immediate confirmation with a prominent red `role="alert"` warning distinguishing both addresses and requiring explicit checkbox acknowledgment (reset on reopen).
- **CSP, Avatar, SSRF & Link XSS Protection:** Zingo PC's strict Content Security Policy (`img-src 'self' data:`, `connect-src 'self'`) is preserved intact without widening — the renderer never performs direct clearnet fetches for remote `zcash.me` avatars. In Mixnet Mode, `zcashme:avatar` fails closed (`null`) rather than leaking the user's IP to image hosts, rendering a clean initials fallback; in explicit Clearnet mode, avatars are streamed with a hard byte cap (`<= 256 KiB`), non-SVG MIME enforcement, `redirect: "error"`, SSRF host blocking (rejecting `localhost`, `*.local`, `*.internal`, IPv4/IPv6/numeric literals), and a bounded allowlist (`MAX_ALLOWED_AVATARS = 256`). Profile strings strip control characters globally and render as plain React text (zero `dangerouslySetInnerHTML`), and `shell:openExternal` enforces `sanitizeHttpsUrl` (rejecting `http:`, `javascript:`, `data:`, `file:`, credentials, and control chars) at the IPC boundary.
- **Petition Ownership, Deduplication & Tamper Rejection:** Signing requires (a) live Nym-routed `zns:resolve` (`{ fresh: true }`) matching a Unified Address actually controlled by the local wallet (`native.check_my_address` + `addressesUnified`), (b) canonical name normalization blocking duplicate signers (`Alice.ZEC` == `alice.zcash` == `alice`), and (c) handoff to Zingo's real shielded Send confirmation modal (zero mocked sends). `znsPetitionsStore.verify` checks the deterministic SHA-256 `petitionId` first and forces `status: "mismatch"` (`verifiedCount = 0`) if a petition file was tampered on disk.
- **Hardened Renderer Execution & Offline Typography:** SES `2.3.0` lockdown + LavaMoat webpack compartments protect the renderer process without any policy relaxation. All UI fonts (`Google Sans Flex` & `Google Sans Code`, 4 local `.woff2` variable fonts, 268 KB total) are bundled locally under `src/assets/fonts/` and emitted to `build/static/media/*.woff2` — strictly obeying `default-src 'self'; font-src 'self'` with **0 external font CDN URLs** and **0 CSP relaxations**.

#### 4. What Depends on Third Parties
- **`zcash.me` Directory Server:** Provides off-chain profile metadata (display name, bio, social handles, `addressVerified` flag). Compromise of `zcash.me` could serve wrong profile metadata, which is why Zingo cross-checks `profile.address` against the on-chain ZNS-resolved address and warns loudly on any mismatch.
- **ZNS Resolver Endpoints (`https://main.zcashnames.com`, `https://light.zcash.me/zns-mainnet`, `https://light.zcash.me/zns-testnet`):** Serve indexed ZNS state over JSON-RPC. Automatic failover mitigates single-endpoint downtime, though full trustlessness requires client-side proof verification or self-hosting `zns-resolver`.
- **ZNS Mint Treasury:** Monitors incoming shielded claim memos and mints on-chain registrations according to current ZNS pricing rules.
- **Nym Network Infrastructure:** Mixnet gateways and public exit nodes are operated by third-party validators/node operators; network availability depends on healthy Nym exits.

#### 5. What Remains Private & Who Can See What

| Observer / Party | Can See | Cannot See |
|---|---|---|
| **Local ISP / Wi-Fi / LAN** | Encrypted traffic to Nym entry gateway (when Mixnet ON) | Destination (`zcashnames.com` / `zcash.me`), queried ZNS names, payment counterparties, Zcash amounts or memos |
| **Nym Exit Node** | Destination TLS host/port (`main.zcashnames.com:443`, `zcash.me:443`) & ciphertext size | User's real IP address, queried username/address, HTTP headers, JSON-RPC payload, response body |
| **ZNS Resolver Operator** | Queried ZNS name or UA in JSON-RPC request (arriving from rotating Nym exit IPs) | User's real IP address, wallet balance, private keys, linkability between distinct exit-routed queries |
| **Zcash.me API Operator** | Queried username (`/api/lookup/{username}`) from a Nym exit IP | User's real IP address, whether the user actually sends a payment, payment amount |
| **Public Zcash Blockchain Observer** | Shielded transaction commitment & nullifier on Mainnet/Testnet | Sender UA, recipient UA, ZEC amount, encrypted ZNS claim memo or petition commitment memo |
| **Payment / Petition Recipient (with Viewing Key)** | Incoming shielded amount & decrypted memo (e.g. `ZNS:claim:...` or `ZNS:petition:sign:...`) | User's other wallet transactions, user's IP address |

---

## 4. Installation & Running

### Prerequisites
- **OS:** Linux (or Windows with WSL2 Ubuntu) / macOS
- **Rust:** Stable toolchain (`zingolib` pins `1.99.0` via `rust-toolchain.toml`, with `clippy` and `rustfmt`)
- **Node.js:** `>= 18.0.0` (tested on `v22.24.0`, recommended `v22.x`)
- **Yarn:** `1.22.x`
- **Build tools:** `cmake`, C/C++ toolchain (`build-essential`, `pkg-config`, `libsecret-1-dev` on Linux)

### Step 1 — Clone & Verify `zingolib` (Optional Standalone Verification)

`zingo-pc/native/Cargo.toml` already pins `zingolib`, `pepper-sync`, and `zl-netutils` directly to our published public GitHub commit (`https://github.com/ToxGL/zingolib`, rev `1d7196e91db228b631f440a175dc6c873b3c9021`), so Cargo fetches it automatically. To inspect or test `zingolib` standalone:

```bash
git clone https://github.com/ToxGL/zingolib.git
cd zingolib
git checkout feat/nym-http-post

cargo fmt --all -- --check
cargo clippy -p zl-netutils --no-default-features --all-targets -- -D warnings
cargo clippy -p zingolib --no-default-features --lib -- -D warnings
cargo clippy -p zl-netutils -p zingolib --features nym --all-targets -- -D warnings
cargo clippy -p zingolib --features nym,perspective --lib -- -D warnings
cargo test -p zl-netutils --features nym --lib
```

### Step 2 — Clone, Build & Run `zingo-pc`

```bash
git clone https://github.com/ToxGL/zingo-pc.git
cd zingo-pc
git checkout feat/zns-nym-integration

# Install JS dependencies with LavaMoat allow-scripts
yarn setup

# Build the Rust Neon native addon (src/native.node) from pinned ToxGL/zingolib
yarn neon

# Build the production frontend bundle (SES 2.3.0 + LavaMoat Compartments)
yarn script:build

# Build once & launch Zeno (production bundle; on Linux/WSL2 root pass --no-sandbox)
yarn start:prod
# Fast relaunch of an already-built bundle inside WSL2/WSLg (PowerShell):
# wsl -d zcash-build -- bash -lc 'cd /root/work/zingo-pc; python3 -m http.server 3000 --directory build --bind 127.0.0.1 >/dev/null 2>&1 & PID=$!; sleep 1; ELECTRON_DISABLE_SANDBOX=1 ./node_modules/.bin/electron --no-sandbox .; kill $PID 2>/dev/null'
# or: yarn start
```

> **Configuration & Secrets Note:** Zero API keys, private keys, or seed phrases are required or committed in either repository. Never commit wallet files (`zingo-wallet.dat`) or seed phrases.

---

## 5. Testing & Verification

### 5.1 Rust Unit, Lock-Discipline & Live Nym POST Tests (`zingolib` & `zingo-pc/native`)

```bash
# 1. zingolib formatting, strict clippy, unit tests & live Nym mainnet POST test
cd /path/to/zingolib
cargo fmt --all -- --check
cargo clippy -p zl-netutils --no-default-features --all-targets -- -D warnings
cargo clippy -p zingolib --no-default-features --lib -- -D warnings
cargo clippy -p zl-netutils -p zingolib --features nym --all-targets -- -D warnings
cargo clippy -p zingolib --features nym,perspective --lib -- -D warnings
cargo test -p zl-netutils --no-default-features --lib uplink::tests
cargo test -p zl-netutils --features nym --lib
cargo test -p zingolib --no-default-features --lib nym_http_contract
cargo test -p zingolib --features nym --lib nym_http_contract

# 2. Zingo PC Neon native bridge clippy, lock-discipline tests & release build
cd /path/to/zingo-pc
cargo clippy --manifest-path native/Cargo.toml --all-targets
cargo test --manifest-path native/Cargo.toml --lib
yarn neon
```

**Independently Verified Rust Results:**
- `cargo fmt --all -- --check`: **PASS**
- `cargo clippy ... -D warnings` (all 4 `zingolib`/`zl-netutils` feature combinations): **0 warnings**
- `zl-netutils` (`--no-default-features --lib uplink::tests`): **14 passed, 0 failed** (HTTPS-only `NotHttps`, `ZeroDeadline`, 1 MiB request cap, Content-Type validation, `SenderExposed` fail-closed)
- `zl-netutils` (`--features nym --lib`): **60 passed, 0 failed, 2 ignored** — includes live Nym mainnet POST test **`uplink::tests::live_nym_post_queries_zns_resolver_status`** (`POST https://main.zcashnames.com` JSON-RPC `status` over a fresh Nym exit -> HTTP 200 JSON)
- `zingolib` (`nym_http_contract`, both `--no-default-features` and `--features nym`): **1 passed, 0 failed each**
- `zingo-pc/native` (`cargo test --manifest-path native/Cargo.toml --lib`): **36 passed, 0 failed** (includes 8 new lock-discipline & fail-closed tests proving `mixnet_http_get`/`mixnet_http_post` execute lock-free under held `LIGHTCLIENT.read()` and `LIGHTCLIENT.write()` guards)
- `yarn neon`: Clean release build of `src/native.node` from pinned `ToxGL/zingolib@1d7196e91db228b631f440a175dc6c873b3c9021` (0 Rust warnings) + Node.js addon smoke checks (**19/19 author checks + 23/23 independent verifier assertions passed**)

### 5.2 Zingo PC Frontend, IPC, i18n & SES/LavaMoat Test Suite

```bash
cd /path/to/zingo-pc

# Electron main-process lint, TypeScript & ESLint checks
yarn lint:main
npx tsc --noEmit

# Full Jest suite (all 184 suites / 2,268 tests)
CI=true node scripts/test.js --watchAll=false

# Production SES 2.3.0 / LavaMoat build check
yarn script:build
```

**Independently Verified JS/TS Results:**
- **Full Jest suite:** **184/184 suites passed, 2,268/2,268 tests passed** (flag-free `CI=true node scripts/test.js --watchAll=false --maxWorkers=50%`, including IPC security/transport 44/44, ZNS & Payment History reverse lookup 179/179, Zcash.me & Send flow 210/210, ZNS Registration & WalletSwitcher 37/37, Petitions 25/25, `LiquidMenuBar.test.tsx` zero-overlap & keyboard/modality focus tests, Sidebar & I18n regression tests, `src/theme/tokens.test.ts` verifying 1:1 `tokens.css` <-> `DESIGN.md` parity, and `src/utils/uris.test.js` loading final `src/native.node`)
- **`yarn lint:main`:** **0 errors**
- **`NODE_ENV=production npx eslint --max-warnings=0 . --ext .js,.jsx,.ts,.tsx`:** **0 errors, 0 warnings**
- **`npx tsc --noEmit`:** **0 errors**
- **i18n parity:** **304/304** new English & Russian keys verified (0 missing, 0 placeholder mismatches)
- **Production build (`yarn script:build`) & CSP verification:** Compiled cleanly with SES 2.3.0 + LavaMoat Compartments active; all 4 offline `.woff2` variable fonts bundled locally under `build/static/media/` (**0 external font CDN URLs**, **0 CSP changes**); `cmp src/native.node build/native.node` verified byte-for-byte identical; untouched `build/electron.js` boot smoke test under `xvfb-run` verified `hasMainBundle: true, hasSes: true, hasRendererError: false` with `Google Sans Flex` and `Google Sans Code` loaded in `document.fonts`.

### 5.3 Reproducible Live Nym Mixnet End-to-End Verification Script

Run the standalone, zero-secrets live Nym Mixnet E2E verification script (runs under SES `lockdown({ overrideTaming: "severe" })`, creates an ephemeral `os.tmpdir()` testnet wallet cleaned up in `finally`, and installs a throwing clearnet `fetch` spy asserting **0 clearnet calls** throughout):

```bash
cd /path/to/zingo-pc
node scripts/verify-nym-zns-e2e.js
```

**Verified Live Nym E2E Checks (`node scripts/verify-nym-zns-e2e.js` — 6/6 checks passed, exit code 0):**
1. **Pre-init fail-closed check** -> `mixnet-not-ready` (**0 clearnet calls**)
2. **Ephemeral testnet wallet init & Nym bootstrap** -> `https://testnet.zec.rocks:443`, in-process Nym client transitions to `ready`
3. **Live Nym `POST` Mainnet status & Testnet availability** -> `verifyRegistry("main")` against `https://main.zcashnames.com` (`transport: "nym"`) + `checkAvailability("zingonymverify987654", "test")` (`available: true`, `$18/yr`, `transport: "nym"`)
4. **Live Nym `POST` forward & reverse ZNS lookup** -> `resolveName("almatymeetup", "test")` against `https://light.zcash.me/zns-testnet` + `reverseLookup(addr, "test")` returning `["almatymeetup", "almatyvoter"]` (`transport: "nym"`)
5. **Live Nym `GET` Zcash.me lookup & avatar fail-closed** -> `zcashMe.lookup("yoshi")` against `https://zcash.me/api/lookup/yoshi` (`addressVerified: true`, HTTPS links only, `transport: "nym"`) + `fetchAvatar` returns `null` fail-closed (**0 clearnet calls**)
6. **Post-`set_mixnet(false)` fail-closed check** -> while Mixnet intent remains ON, lookup refuses with `mixnet-not-ready` (**0 clearnet calls**)

---

## 6. Limitations & Honest Engineering Notes

1. **No Native Arbitrary-Message Signing for Zcash Unified Addresses:**
   Zcash does **not** currently provide a standardized off-chain arbitrary-message signing primitive for Unified Addresses (Orchard/Sapling spend keys cannot natively sign arbitrary payloads in `zingolib`). Rather than faking cryptographic signatures or misrepresenting weak off-chain checks, our **Petitions** feature uses **real on-chain shielded Zcash memo commitments** (`ZNS:petition:sign:<petitionId>:<normalizedZnsName>`) paired with live Nym-routed ZNS ownership verification and local wallet `check_my_address`/UA verification. Any verifier with the petition address's viewing key (or the exported `zns-petition-proof/v1` JSON bundle + live Nym ZNS resolution) can independently audit every signer honestly within this exact trust model.
2. **Nym Mixnet Latency & Cold-Start Bootstrap:**
   Bootstrapping an in-process Nym client and dialing a fresh exit per request adds noticeable latency compared to clearnet HTTPS (typically a few seconds on cold start). We mitigate UX friction with 5-minute TTL caching, in-flight request deduplication, bounded batch reverse lookups, and honest `Waiting for Nym` indicators while remaining strictly fail-closed.
3. **Avatar Fetching in Mixnet Mode:**
   Because `mixnet_http_get` returns UTF-8 text and Zingo PC strictly forbids direct clearnet image fetches from the renderer (`img-src 'self' data:`), `zcashme:avatar` intentionally fails closed (`null`) when Mixnet Mode is ON and displays clean initials instead of leaking the user's IP to third-party image CDNs.
4. **Directory Trust & Resolver Indexing:**
   `zcash.me` is an off-chain directory; Zingo never trusts it blindly for routing and enforces an explicit confirmation checkbox whenever its address disagrees with ZNS. Future work can add client-side ZNS Merkle proof verification against verified lightclient block headers.
5. **Local Petition Ledger & ZNS Mint Quote Timing:**
   Petitions persist locally in Electron `userData/zns-petitions.json` and travel via verifiable JSON proof export/import (a shared decentralized petition relay is left for future work). In-app ZNS registration computes live ZEC estimates from Zingo's ZEC/USD feed, while the ZNS Mint treasury calculates the authoritative ZEC price upon confirmation.

---

## 7. Existing Work & AI Assistance Disclosure

> Provided transparently in full compliance with **Hackathon Guide Section 11** and **`zingolib/AI_POLICY.md`**.

### Upstream Projects & Licenses

| Upstream Component | Repository / Source | Base Branch / Version | Base Commit | License |
|---|---|---|---|---|
| **ZingoLib** | `https://github.com/zingolabs/zingolib` | `dev` | `7d2ac47ccacf572a1d542bc2eb00afdc5c3ca3ca` | MIT |
| **Zingo PC** | `https://github.com/zingolabs/zingo-pc` | `feat/nym-4-in-process` (`v3.1.1`) | `aa1fa3ad3fae6a49f9e067193b63dcdf65a5908a` | MIT |
| **ZNS Protocol / SDK** | `zcashname-sdk` / `github.com/zcashme/zns-resolver` | `0.12.0` installed / `0.19.0` protocol ref | `b5a1ccb78eafe4c3b360f98611906d128496bc08` *(ref)* | MIT |
| **Nym SDK** | `nym-sdk` (`nymtech/nym`) | `=4.0.0` (via upstream `zl-netutils`) | crates.io `4.0.0` | Apache-2.0 |
| **Offline Variable Fonts** | `Google Sans Flex` & `Google Sans Code` | Bundled local `.woff2` (`src/assets/fonts/`) | Static `.woff2` (268 KB) | SIL OFL 1.1 |

### Exact New Contributions Created for This Hackathon

#### 1. `zingolib` (`feat/nym-http-post`, commit `1d7196e91db228b631f440a175dc6c873b3c9021` — 9 files, +774/-28 lines)
- `crates/netutils/src/{lib.rs,uplink.rs,uplink/access.rs,uplink/tests.rs}` & `CHANGELOG.md`: Unified `build_https_request` + `fetch` helper for HTTPS `GET`/`POST`, `HTTP_REQUEST_BODY_LIMIT` (1 MiB), `HTTP_RESPONSE_BODY_LIMIT` (4 MiB streaming), typed `HttpError` (backwards-compatible `HttpGetError` alias), fresh Nym exit per call, fail-closed `SenderExposed`, unit tests + live Nym mainnet POST test (`live_nym_post_queries_zns_resolver_status`).
- `crates/zingolib/src/{lightclient.rs,lightclient/error.rs,netutils.rs}` & `CHANGELOG.md`: Lock-safe `LightClient::network_access()`, `nym_http_get()`, `nym_http_post()`, `LightClientError::HttpError`, re-exports.

#### 2. `zingo-pc` (`feat/zns-nym-integration`)
- **Native Bridge (`native/` & `src/native.node.d.ts`):** `native/Cargo.toml` (pinned to `ToxGL/zingolib@1d7196e91db228b631f440a175dc6c873b3c9021`), `native/Cargo.lock`, `native/src/lib.rs`, `native/src/lock_discipline_tests.rs`, `src/native.node.d.ts`.
- **Electron Main, Preload IPC & Live E2E Script (`public/`, `scripts/`, `src/electron-api.d.ts`):** Added `public/znsNymTransport.js`, `public/zcashMeClient.js`, `public/znsPetitionsStore.js`, `scripts/verify-nym-zns-e2e.js`, and tests `src/utils/{znsNymTransport,zcashMeClient,znsPetitionsStore}.test.js`; updated `public/electron.js`, `public/preload.js`, `src/electron-api.d.ts`.
- **Payment History Reverse Lookup (`src/utils/` & `src/components/history/`):** Added `src/utils/znsReverse.{ts,test.ts}`, `src/components/history/znsRouteMeta.ts`; updated `src/utils/zns.{ts,test.ts}`, `historySearchText.{ts,test.ts}`, `TransferRow.{tsx,test.tsx}`, `TransferTable.module.css`, `TransferDrawer.{tsx,test.tsx}`, `History.{tsx,module.css,test.tsx}`.
- **Zcash.me Profile Verification & Send Flow (`src/utils/` & `src/components/send/`):** Added `src/utils/zcashMe.{ts,test.ts}`; updated `NameResult.tsx`, `ToAddrBox.{tsx,test.tsx}`, `SendConfirmModal.{tsx,module.css,test.tsx}`, `Send.{tsx,module.css,test.tsx}`, `src/components/send/index.ts`.
- **In-App ZNS Registration & Wallet Naming (`src/components/znsRegister/` & `src/components/walletBar/`):** Added `ZnsRegisterModal.{tsx,module.css,test.tsx}`, `index.ts`; updated `WalletSwitcher.{tsx,module.css,test.tsx}`, `RenameWalletModal.tsx`.
- **Verifiable ZNS Name-Holder Petitions (`src/components/petitions/`):** Added `petitionLogic.ts`, `Petitions.{tsx,module.css,test.tsx}`, `index.ts`.
- **App Integration, Zeno Liquid Glass Design System, Zero-Overlap `LiquidMenuBar`, `MixnetField`, App Icon, i18n & Documentation:** Updated `DESIGN.md`, `src/theme/tokens.css`, `src/theme/tokens.test.ts`, `src/index.{css,tsx}`, `src/App.css`, `public/index.html`, `public/{electron,preload}.js`, `src/electron-api.d.ts`, `src/components/ui/{Badge.tsx,Progress.tsx,Surfaces.test.tsx,Button.module.css,Field.module.css,Overlay.module.css,Snackbar.module.css,Surface.module.css}`, `src/components/{dashboard,receive,settings,sideBar,walletBar}/*`, `src/constants/routes.json`, `src/root/Routes.{tsx,module.css}`, `src/i18n/{translations/en.json,translations/ru.json,I18nProvider.test.tsx}`, `package.json`, `.gitattributes`, `README.md`; added `src/theme/liquid-glass.css` (3-tier Liquid Glass utilities + borderless Swiss telemetry), `src/components/menuBar/LiquidMenuBar.{tsx,module.css,test.tsx}` (custom zero-overlap application menu bar), `src/components/ui/MixnetField.{tsx,module.css}` (cursor-reactive silk-caustic & hexagonal optical refraction canvas), `src/assets/img/zeno-icon.png` (and updated `src/assets/img/logobig.png` & `resources/icon.png`), `src/theme/fonts.css`, `src/assets/fonts/{GoogleSansFlex,GoogleSansCode}-{latin,latin-ext}.woff2`, `docs/UPSTREAM_README.md`, and 9 verified screenshots in `docs/screenshots/`.

### AI Assistance Disclosure (Per `zingolib/AI_POLICY.md`)
- **AI Tools Used:** **Antigravity (Google DeepMind, Gemini 4 Neon)** assisted with architecture design, Rust/TypeScript implementation, unit/integration/security test authoring, code review checks, and documentation drafting.
- **Human-in-the-Loop Ownership:** Emir (`@ToxGL`) directed all requirements, reviewed the architecture, privacy boundaries, diffs, tests, and verified builds, and takes full responsibility for understanding and maintaining all submitted code.
- **Transparent Media & Asset Disclosure:** The `ToxGL/zingolib` Rust repository contains **zero AI-generated media** (strictly complying with `zingolib/AI_POLICY.md`). In the `ToxGL/zingo-pc` hackathon fork, the custom Zeno ceramic origami Z-shield desktop app icon (`src/assets/img/zeno-icon.png`, `src/assets/img/logobig.png`, `resources/icon.png`) was designed using **Nano Banana (Google DeepMind image generation)** and cropped/masked locally. All 9 screenshots in `docs/screenshots/` are genuine live captures of the compiled production Electron application, and the demo video is a genuine screen capture of the working application (any AI-assisted voiceover, if used, is disclosed separately in the submission post; Zcash Build Weekend rules allow AI tools with disclosure).

---

## 8. Submitted Version & Demo

- **ZingoLib Fork Repository:** [https://github.com/ToxGL/zingolib](https://github.com/ToxGL/zingolib)
  - **Branch:** `feat/nym-http-post`
  - **Verified Commit SHA:** [`1d7196e91db228b631f440a175dc6c873b3c9021`](https://github.com/ToxGL/zingolib/commit/1d7196e91db228b631f440a175dc6c873b3c9021)
- **Zingo PC Fork Repository:** [https://github.com/ToxGL/zingo-pc](https://github.com/ToxGL/zingo-pc)
  - **Branch (Default):** `feat/zns-nym-integration`
  - **Submitted Tree:** [`feat/zns-nym-integration`](https://github.com/ToxGL/zingo-pc/tree/feat/zns-nym-integration)
- **3-Minute Demo Video:** Submitted via the hackathon portal *(genuine live screen capture + human narration; zero AI-generated media)*
