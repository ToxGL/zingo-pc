<div align="center">

<img src="docs/readme/icons/shield.svg" height="40" alt="Zeno Shield" />&nbsp;<img src="docs/readme/icons/nym.svg" height="40" alt="Nym Mixnet" />&nbsp;<img src="docs/readme/icons/zns.svg" height="40" alt="Zcash Name Service" />&nbsp;<img src="docs/readme/icons/verify.svg" height="40" alt="Zcash.me Verification" />&nbsp;<img src="docs/readme/icons/claim.svg" height="40" alt="In-App Claim" />&nbsp;<img src="docs/readme/icons/petitions.svg" height="40" alt="Verifiable Petitions" />&nbsp;<img src="docs/readme/icons/glass.svg" height="40" alt="Liquid Glass" />&nbsp;<img src="docs/readme/icons/lock.svg" height="40" alt="Fail-Closed" />

<br/><br/>

<img src="docs/readme/banner.svg" width="100%" alt="Zeno — Private Zcash Names over Nym Mixnet" />

<a href="#-features"><img src="https://readme-typing-svg.demolab.com?font=Inter&weight=600&size=21&duration=3200&pause=1100&color=3B49DF&center=true&vCenter=true&width=720&lines=Fail-closed+HTTPS+POST+over+Nym+4.0+inside+ZingoLib.;Human-readable+.zcash+history+with+zero+IP+leaks.;Zcash.me+verification+%2B+hard+address-mismatch+guardrail.;In-app+ZNS+minting+%26+shielded+name-holder+petitions." alt="Fail-closed HTTPS POST over Nym 4.0 inside ZingoLib." /></a>

![Zcash](https://img.shields.io/badge/Zcash-Mainnet_%2F_Testnet-0E121B?style=for-the-badge)
![Nym Mixnet](https://img.shields.io/badge/Nym_Mixnet-4.0.0_Fail--Closed-0D7A56?style=for-the-badge)
![Rust](https://img.shields.io/badge/ZingoLib-Rust_POST-3B49DF?style=for-the-badge&logo=rust&logoColor=white)
![Electron](https://img.shields.io/badge/Electron-SES_%2B_LavaMoat-334155?style=for-the-badge&logo=electron&logoColor=white)
![Tests](https://img.shields.io/badge/Tests-2%2C268_Passing-0D7A56?style=for-the-badge)
![License](https://img.shields.io/badge/License-MIT-475569?style=for-the-badge)

**[Launch Film](#-launch-film)** &nbsp;•&nbsp; **[Features](#-features)** &nbsp;•&nbsp; **[Quick Setup](#-quick-setup)** &nbsp;•&nbsp; **[Screenshots](#-screenshots)** &nbsp;•&nbsp; **[How It Works](#-how-it-works)** &nbsp;•&nbsp; **[Privacy & Trust](#-privacy--trust-boundaries)** &nbsp;•&nbsp; **[Verification](#-verification)** &nbsp;•&nbsp; **[FAQ](#-faq)**

<br/>

<img src="docs/screenshots/screenshot-dashboard.png" width="100%" alt="Zeno — Liquid Glass shielded Zcash wallet dashboard with folded-glass optical backdrop and smoked-obsidian Nym engine" />
<sub><i>Zeno desktop wallet (Zingo PC fork powered by ZingoLib): Liquid Glass private vault, folded-glass silk caustics, borderless Swiss telemetry, and smoked-obsidian Nym 4.0 mixnet dock</i></sub>

</div>

<br/>

## <img src="docs/readme/icons/shield.svg" width="28" align="top" alt="" /> What Is Zeno

**Zeno** is a **Zcash Build Weekend** submission for the **Integrating Zcash Names into Zingo** (*Zingo × Zcash Name Service*) challenge and **Category VI: Developer Tools & Infrastructure** — built by **Emir (`@ToxGL`)** under the [MIT License](./LICENSE) across both Zcash **Mainnet** and **Testnet (TAZ)**.

Zcash shielded pools (Orchard & Sapling) protect transaction amounts, addresses, and memos on-chain, yet clearnet HTTPS queries to name resolvers and profile directories still leak your IP address and social graph. Zeno closes that gap end-to-end across **all 5/5 challenge integrations** by extending [`ToxGL/zingolib`](https://github.com/ToxGL/zingolib) (`feat/nym-http-post` @ [`1d7196e91db228b631f440a175dc6c873b3c9021`](https://github.com/ToxGL/zingolib/commit/1d7196e91db228b631f440a175dc6c873b3c9021), pinned directly in `native/Cargo.toml`) with fail-closed HTTPS `POST` over Nym `4.0.0`, and building private reverse lookup, Zcash.me identity verification, in-app ZNS registration, and verifiable name-holder petitions directly into a hardened, Liquid Glass desktop wallet.

> [!NOTE]
> **Primary submission repository:** `https://github.com/ToxGL/zingo-pc` (`feat/zns-nym-integration`), which automatically pulls our companion Rust fork [`ToxGL/zingolib`](https://github.com/ToxGL/zingolib) via `native/Cargo.toml`. Looking for original upstream docs? See [`docs/UPSTREAM_README.md`](./docs/UPSTREAM_README.md).

<br/>

## <img src="docs/readme/icons/play.svg" width="28" align="top" alt="" /> Launch Film

<div align="center">

<a href="https://github.com/ToxGL/zingo-pc/releases/download/v1.0.0-hackathon/Zeno_Hackathon_Demo_v2.mp4"><img src="docs/readme/demo-poster.png" width="100%" alt="Zeno Launch Film (1:17, 1080p60) — Click to watch or download full MP4" /></a>

<br/>

**[▶ Watch / Download 1080p60 Master (42.5 MB)](https://github.com/ToxGL/zingo-pc/releases/download/v1.0.0-hackathon/Zeno_Hackathon_Demo_v2.mp4)** &nbsp;•&nbsp; **[Lightweight 1080p Copy (8.9 MB)](https://github.com/ToxGL/zingo-pc/releases/download/v1.0.0-hackathon/Zeno_Hackathon_Demo_v2_github.mp4)** &nbsp;•&nbsp; **[Release `v1.0.0-hackathon`](https://github.com/ToxGL/zingo-pc/releases/tag/v1.0.0-hackathon)**

<sub>`0:00` Intro &nbsp;·&nbsp; `0:20` Shielded Vault &nbsp;·&nbsp; `0:28` Nym 4.0 POST &amp; Fail-Closed E2E &nbsp;·&nbsp; `0:44` `.zcash` History &nbsp;·&nbsp; `0:50` Zcash.me &amp; Mismatch Lock &nbsp;·&nbsp; `0:58` In-App Claim &nbsp;·&nbsp; `1:02` Shielded Petitions &nbsp;·&nbsp; `1:08` Verified Metrics</sub>

</div>

<br/>

## <img src="docs/readme/icons/glass.svg" width="28" align="top" alt="" /> Features

<table>
<tr>
<td width="50%" valign="top">

<img src="docs/readme/icons/nym.svg" width="22" align="top" alt="" /> **1. Nym Mixnet HTTPS POST in ZingoLib & Lock-Free Bridge**<br/>
<sub>Unified <code>zl-netutils</code> (<code>NetworkAccess</code>) into one shared HTTPS <code>GET</code>/<code>POST</code> pipeline over fresh Nym 4.0.0 exits (1 MiB request cap, 4 MiB streaming cap, strict fail-closed <code>SenderExposed</code>). Exposed lock-free via <code>LightClient::network_access()</code> and Neon (<code>mixnet_http_get</code> / <code>mixnet_http_post</code>) without ever holding wallet locks across network awaits.</sub>

<br/>

<img src="docs/readme/icons/zns.svg" width="22" align="top" alt="" /> **2. Payment History Reverse Lookup over Nym**<br/>
<sub>Automatically resolves counterparty &amp; <code>Reply to:</code> Unified Addresses in History and <code>TransferDrawer</code> to <code>.zcash</code> names (with <code>+N</code> multi-name facets) via batched, cached Nym JSON-RPC <code>POST</code> lookups. History search matches bare, <code>.zcash</code>, and <code>.zec</code> handles directly with explicit <code>Nym</code> vs. <code>Clearnet</code> route telemetry.</sub>

<br/>

<img src="docs/readme/icons/verify.svg" width="22" align="top" alt="" /> **3. Zcash.me Verification & Address-Mismatch Guardrail**<br/>
<sub>Queries <code>https://zcash.me/api/lookup/{username}</code> over Nym <code>GET</code> for <code>.zcash</code>, <code>/username</code>, and <code>@username</code> recipients. Displays a full Recipient Identity Card in <code>SendConfirmModal</code> (verified status, bio, HTTPS-sanitized social links, fail-closed initials in Mixnet Mode) and locks Confirm behind a crimson alert + mandatory checkbox whenever ZNS and Zcash.me addresses disagree.</sub>

<br/>

<img src="docs/readme/icons/claim.svg" width="22" align="top" alt="" /> **4. In-App ZNS Registration & Wallet Naming**<br/>
<sub>4-step <code>ZnsRegisterModal</code> right from the Wallet Switcher: live availability over Nym, <code>1y</code> / <code>2y</code> / <code>5y</code> / <code>forever</code> USD tiers + live ZEC/TAZ estimates, Unified Address selector, optional <code>&lt;name&gt;.zcash</code> wallet rename, and canonical <code>bech32m</code>-validated <code>ZNS:claim:...</code> memo handoff straight into Zeno's real shielded <code>/send</code> flow.</sub>

</td>
<td width="50%" valign="top">

<img src="docs/readme/icons/petitions.svg" width="22" align="top" alt="" /> **5. Verifiable ZNS Name-Holder Petitions**<br/>
<sub>Dedicated <code>/petitions</code> workspace backed by an atomic local store and deterministic 16-hex SHA-256 IDs. Verifies live over Nym + local <code>check_my_address</code> that this wallet controls the signer's ZNS UA, blocks canonical duplicates (<code>Alice.ZEC</code> = <code>alice.zcash</code>), signs via real on-chain shielded memo transactions (<code>ZNS:petition:sign:&lt;id&gt;:&lt;name&gt;</code>), and supports live Nym re-verification + tamper-checked JSON proof export/import.</sub>

<br/>

<img src="docs/readme/icons/glass.svg" width="22" align="top" alt="" /> **Liquid Glass × Swiss Private-Vault Design System**<br/>
<sub>3-tier optical Liquid Glass over a sculpted folded-glass liquid-silk canvas (<code>MixnetField</code>) with anti-banding micro-grain, smoked-obsidian cryptographic islands, zero rounded-full pastel pills, and offline bundled <code>Google Sans Flex</code> &amp; <code>Google Sans Code</code> variable fonts (<code>DESIGN.md</code> ↔ <code>tokens.css</code> 1:1 tested).</sub>

<br/>

<img src="docs/readme/icons/menu.svg" width="22" align="top" alt="" /> **Zero-Overlap LiquidMenuBar & EN/RU Localization**<br/>
<sub>Custom 36px frosted application menu bar replacing the buggy native GTK bar on Linux/Windows via allowlisted IPC (<code>menu:get-model</code> / <code>menu:invoke</code>), featuring exclusive single-open hover switching, full APG roving-tabindex keyboard support, and 304/304 verified English &amp; Russian i18n keys.</sub>

<br/>

<img src="docs/readme/icons/bolt.svg" width="22" align="top" alt="" /> **Hardened Security & Zero-Idle-CPU Rendering**<br/>
<sub>SES 2.3.0 lockdown + LavaMoat compartments, strict <code>'self'</code> CSP (0 external font/image URLs), SSRF-hardened avatar proxy, demand-driven canvas RAF (0% CPU when idle, offscreen-cached caustics, 15 top-level blur layers instead of nested blur stacks), and CSS reflow containment.</sub>

</td>
</tr>
</table>

<br/>

## <img src="docs/readme/icons/terminal.svg" width="28" align="top" alt="" /> Quick Setup

> [!TIP]
> Requires **Linux / WSL2 Ubuntu** or **macOS**, **Rust** (`1.99.0` pinned in `zingolib` via `rust-toolchain.toml`), **Node.js `>= 18`** (tested on `v22.24.0`), **Yarn `1.22.x`**, and `cmake` / `libsecret-1-dev` (Linux). **Zero API keys or secrets are required.**

**1.** Clone and install dependencies (Cargo automatically fetches our pinned [`ToxGL/zingolib`](https://github.com/ToxGL/zingolib) commit `1d7196e91db228b631f440a175dc6c873b3c9021`):

```bash
git clone https://github.com/ToxGL/zingo-pc.git
cd zingo-pc
git checkout feat/zns-nym-integration
yarn setup
```

**2.** Compile the Rust Neon native addon and hardened production bundle (SES 2.3.0 + LavaMoat):

```bash
yarn neon
yarn script:build
```

**3.** Launch **Zeno** or run the standalone **live Nym Mixnet E2E** verification:

```bash
# Launch desktop app (production bundle)
yarn start:prod

# Or run the reproducible live Nym Mixnet E2E check (no GUI needed, 0 clearnet calls)
node scripts/verify-nym-zns-e2e.js
```

<details>
<summary><b>Fast WSL2/WSLg Launch, Standalone ZingoLib Verification & Full Test Commands</b></summary>

<br/>

Fast relaunch of an already-built bundle inside WSL2/WSLg from Windows PowerShell (`--no-sandbox` for root WSL2):

```powershell
wsl -d zcash-build -- bash -lc 'cd /root/work/zingo-pc; python3 -m http.server 3000 --directory build --bind 127.0.0.1 >/dev/null 2>&1 & PID=$!; sleep 1; ELECTRON_DISABLE_SANDBOX=1 ./node_modules/.bin/electron --no-sandbox .; kill $PID 2>/dev/null'
```

Full frontend, IPC, TypeScript, lint, and native bridge verification:

```bash
# Lint & typecheck (0 errors, 0 warnings)
yarn lint:main
npx tsc --noEmit
NODE_ENV=production npx eslint --max-warnings=0 . --ext .js,.jsx,.ts,.tsx

# Full flag-free Jest suite (184 suites, 2,268 tests)
CI=true node scripts/test.js --watchAll=false

# Native Rust Neon bridge lock-discipline & fail-closed tests (36 tests)
cargo clippy --manifest-path native/Cargo.toml --all-targets
cargo test --manifest-path native/Cargo.toml --lib
```

Standalone [`ToxGL/zingolib`](https://github.com/ToxGL/zingolib) Rust verification (including live Nym mainnet `POST` to `https://main.zcashnames.com`):

```bash
git clone https://github.com/ToxGL/zingolib.git
cd zingolib
git checkout feat/nym-http-post

cargo fmt --all -- --check
cargo clippy -p zl-netutils --no-default-features --all-targets -- -D warnings
cargo clippy -p zingolib --no-default-features --lib -- -D warnings
cargo clippy -p zl-netutils -p zingolib --features nym --all-targets -- -D warnings
cargo clippy -p zingolib --features nym,perspective --lib -- -D warnings
cargo test -p zl-netutils --no-default-features --lib uplink::tests
cargo test -p zl-netutils --features nym --lib
cargo test -p zingolib --features nym --lib nym_http_contract
```

</details>

<br/>

## <img src="docs/readme/icons/gallery.svg" width="28" align="top" alt="" /> Screenshots

<div align="center">

<table>
<tr>
<td width="50%"><img src="docs/screenshots/screenshot-menubar-hover.png" alt="Zero-overlap LiquidMenuBar hovering from Wallet to Settings" /><p align="center"><sub><b>Custom <code>LiquidMenuBar</code> · Zero-Overlap Hover Switching</b></sub></p></td>
<td width="50%"><img src="docs/screenshots/screenshot-history-zns.png" alt="History ZNS reverse lookup over Nym beside TransferDrawer" /><p align="center"><sub><b>History Reverse Lookup via Nym + Unblurred Drawer</b></sub></p></td>
</tr>
<tr>
<td width="50%"><img src="docs/screenshots/screenshot-send-zcashme-verified.png" alt="SendConfirmModal verified Zcash.me profile card" /><p align="center"><sub><b>Send Verification · Verified Zcash.me Profile Card</b></sub></p></td>
<td width="50%"><img src="docs/screenshots/screenshot-send-zcashme-mismatch.png" alt="SendConfirmModal Liquid Crimson Address Mismatch Guardrail" /><p align="center"><sub><b>Address-Mismatch Guardrail · Locked Confirm Until Checked</b></sub></p></td>
</tr>
<tr>
<td width="50%"><img src="docs/screenshots/screenshot-zns-register-step1.png" alt="ZnsRegisterModal Step 1 live Nym availability check" /><p align="center"><sub><b>In-App ZNS Registration · Live Nym Availability</b></sub></p></td>
<td width="50%"><img src="docs/screenshots/screenshot-zns-register-review.png" alt="ZnsRegisterModal Step 4 smoked-obsidian claim memo review" /><p align="center"><sub><b>Canonical <code>ZNS:claim</code> Memo · Real Shielded Send Handoff</b></sub></p></td>
</tr>
<tr>
<td width="50%"><img src="docs/screenshots/screenshot-zns-petitions.png" alt="ZNS Petitions split workspace and single-line SHA-256 Petition ID" /><p align="center"><sub><b>Name-Holder Petitions · Deterministic SHA-256 ID</b></sub></p></td>
<td width="50%"><img src="docs/screenshots/screenshot-zns-petitions-ledger.png" alt="ZNS Petitions sticky list, verified ownership, and signature ledger" /><p align="center"><sub><b>Sticky Petition List · Ownership Check &amp; Signature Ledger</b></sub></p></td>
</tr>
</table>

<sub><i>All 9 full-window 1279×792 captures come directly from the compiled production Electron app (SES 2.3.0 + LavaMoat active, offline Google Sans Flex &amp; Code fonts).</i></sub>

</div>

<br/>

## <img src="docs/readme/icons/compass.svg" width="28" align="top" alt="" /> How It Works

<div align="center">

<table>
<tr>
<td align="center" width="25%"><img src="docs/readme/icons/nym.svg" width="46" alt="" /><br/><b>1. Route via Nym</b><br/><sub>Fresh Nym 4.0 exit per HTTPS <code>POST</code> / <code>GET</code> — fail-closed <code>SenderExposed</code></sub></td>
<td align="center" width="25%"><img src="docs/readme/icons/verify.svg" width="46" alt="" /><br/><b>2. Cross-Check Identity</b><br/><sub>Compare on-chain ZNS binding against <code>zcash.me</code> directory profile</sub></td>
<td align="center" width="25%"><img src="docs/readme/icons/claim.svg" width="46" alt="" /><br/><b>3. Build Canonical Memo</b><br/><sub>Format <code>ZNS:claim:...</code> or <code>ZNS:petition:sign:...</code> with ownership check</sub></td>
<td align="center" width="25%"><img src="docs/readme/icons/shield.svg" width="46" alt="" /><br/><b>4. Settle Shielded</b><br/><sub>Sign real Orchard/Sapling transaction in Zeno's native <code>/send</code> modal</sub></td>
</tr>
</table>

</div>

<details>
<summary><b>Full End-to-End Architecture Diagram (Renderer → Electron IPC → Neon → ZingoLib → Nym → Zcash)</b></summary>

<br/>

```mermaid
flowchart TD
    subgraph Renderer["Zeno Renderer (React 18 + SES 2.3.0 + LavaMoat)"]
        H["History & Reverse Lookup"]
        S["Send Flow & SendConfirmModal"]
        R["WalletSwitcher & ZnsRegisterModal"]
        P["Petitions View (/petitions)"]
    end

    subgraph ElectronMain["Electron Main Process & Preload IPC (guardIpcHandle + ALLOWED_INVOKE)"]
        IPC["Preload ContextBridge (electron-api)"]
        ZNS["znsNymTransport.js
(TTL cache, dedupe, failover, fail-closed)"]
        ZME["zcashMeClient.js
(TTL cache, HTTPS sanitizer, SSRF-hardened avatar)"]
        PET["znsPetitionsStore.js
(atomic userData store, SHA-256 IDs, dedupe)"]
    end

    subgraph RustStack["Native Rust Stack (Neon -> zingolib -> zl-netutils)"]
        NEON["zingo-pc/native (Neon Bridge)
mixnet_http_get / mixnet_http_post
(zero lock held across await)"]
        LC["zingolib LightClient
network_access() + Orchard/Sapling Shielded Tx"]
        NET["zl-netutils NetworkAccess
Unified HTTPS GET/POST over Nym
(1 MiB req / 4 MiB resp / Fail-closed SenderExposed)"]
    end

    subgraph Networks["External Networks & Protocols"]
        NYM["Nym Mixnet (nym-sdk = 4.0.0)
Fresh exit per request + rustls/aws-lc-rs"]
        ZNSRPC["ZNS JSON-RPC Resolvers
(Mainnet & Testnet endpoints)"]
        ZMEAPI["Zcash.me Wallet API
(https://zcash.me/api/lookup/{user})"]
        ZCASH["Zcash Network (Mainnet / Testnet TAZ)
Lightwalletd + ZNS Mint Treasury"]
    end

    H & S & R & P --> IPC
    IPC --> ZNS & ZME & PET
    ZNS & ZME -->|"Mixnet ON (Fail-Closed, 0 clearnet calls)"| NEON
    ZNS & ZME -.->|"Only if user explicitly turns Mixnet OFF
(Tagged transport: clearnet)"| ZNSRPC & ZMEAPI
    NEON --> LC --> NET --> NYM
    NYM -->|"HTTPS POST (JSON-RPC)"| ZNSRPC
    NYM -->|"HTTPS GET"| ZMEAPI
    S -->|"Real Shielded Tx (Payments / Claims / Petitions)"| LC --> ZCASH
```

</details>

<br/>

## <img src="docs/readme/icons/lock.svg" width="28" align="top" alt="" /> Privacy & Trust Boundaries

| Observer / Party | Can See | Cannot See |
|---|---|---|
| **Local ISP / Wi-Fi / LAN** | Encrypted traffic to Nym entry gateway (when Mixnet ON) | Destination (`zcashnames.com` / `zcash.me`), queried ZNS names, counterparties, ZEC amounts or memos |
| **Nym Exit Node** | Destination TLS host/port (`main.zcashnames.com:443`, `zcash.me:443`) & ciphertext size | User's real IP address, queried username/address, HTTP headers, JSON-RPC body, response payload |
| **ZNS Resolver Operator** | Queried ZNS name or UA in JSON-RPC request (from rotating Nym exit IPs) | User's real IP address, wallet balance, private keys, correlation across separate queries |
| **Zcash.me API Operator** | Queried username (`/api/lookup/{username}`) from a Nym exit IP | User's real IP address, whether a payment is sent, payment amount |
| **Public Zcash Observer** | Shielded transaction commitment & nullifier on Mainnet/Testnet | Sender UA, recipient UA, ZEC amount, encrypted `ZNS:claim` or `ZNS:petition:sign` memo |
| **Recipient (Viewing Key)** | Incoming shielded amount & decrypted memo | User's other wallet transactions, user's IP address |

<details>
<summary><b>Detailed Security Guarantees, Third-Party Dependencies & Honest Limitations</b></summary>

<br/>

- **What Zcash Guarantees:** Orchard/Sapling shielded pools conceal sender, recipient, value, and 512-byte encrypted memo payloads on-chain while anchoring confirmed claims and petition commitments to immutable block heights and `txid`s.
- **What Nym Mixnet Guarantees:** Each `NetworkAccess::get` / `post` call dials a **fresh Nym exit node** with end-to-end `rustls` (`aws-lc-rs`) TLS inside the tunnel, failing closed with `HttpError::SenderExposed` whenever mixnet is off or unavailable.
- **What Zeno Enforces:**
  - **Zero clearnet leaks while Mixnet Mode is ON:** Returns `mixnet-not-ready` / `mixnet-error` rather than falling back to clearnet; transport-isolated caches; clearnet allowed only when the user explicitly toggles Mixnet OFF.
  - **Narrow IPC & lock-free concurrency:** `mixnet_http_get`/`post` stay inside the Electron main process (never exposed as arbitrary-URL renderer channels), and `zingo-pc/native` drops `LIGHTCLIENT` read guards before network `.await`.
  - **Recipient safety & strict CSP:** `SendConfirmModal` blocks confirmation on ZNS ≠ Zcash.me mismatch until acknowledged; `zcashme:avatar` fails closed (`null` → initials) in Mixnet Mode and enforces a 256 KiB cap, non-SVG MIME check, `redirect: "error"`, and SSRF IP/localhost blocks in Clearnet Mode; `shell:openExternal` enforces strict `sanitizeHttpsUrl`; local bundled `.woff2` fonts preserve `default-src 'self'; font-src 'self'`.
  - **Petition integrity:** Live Nym `zns:resolve` (`{ fresh: true }`) + local `check_my_address` UA ownership verification, canonical duplicate blocking, real shielded `/send` handoff, and SHA-256 `petitionId` tamper detection forcing `mismatch` on disk tampering.
- **Third-Party Dependencies:** `zcash.me` (off-chain directory — never trusted blindly for payment routing), ZNS JSON-RPC resolvers (`https://main.zcashnames.com`, failover `https://light.zcash.me/zns-mainnet`, Testnet `https://light.zcash.me/zns-testnet`), ZNS Mint treasury, and public Nym gateways/exits.
- **Honest Engineering Limitations:**
  1. **No native arbitrary-message signing on Zcash UAs:** Rather than faking off-chain signatures, Petitions anchor signatures to real shielded memo transactions (`ZNS:petition:sign:<petitionId>:<normalizedZnsName>`) paired with live Nym ownership checks and auditable `zns-petition-proof/v1` JSON bundles.
  2. **Nym cold-start latency:** Mitigated via 5-minute TTL caching, in-flight deduplication, batched reverse lookups, and explicit `Waiting for Nym` UI states.
  3. **Local petition persistence:** Stored atomically in Electron `userData/zns-petitions.json` and exchanged via tamper-checked JSON export/import (decentralized relay is future work).
  4. **ZNS SDK protocol parity:** Upstream `zingo-pc` pins `zcashname-sdk@0.12.0`, so `public/znsNymTransport.js` implements exact v0.19 (`zcashme/zns-resolver@b5a1ccb`) JSON-RPC, failover endpoints, USD tiers, and `bech32m`-validated claim memos.

</details>

<br/>

## <img src="docs/readme/icons/bolt.svg" width="28" align="top" alt="" /> Verification

| Suite / Gate | Scope | Verified Result |
|---|---|---|
| **Live Nym Mixnet E2E** (`node scripts/verify-nym-zns-e2e.js`) | Real `src/native.node` under SES lockdown, Mainnet ZNS `POST`, Testnet ZNS forward + reverse `POST` (`almatymeetup` → `["almatymeetup","almatyvoter"]`), live `zcash.me` `GET` (`yoshi`), pre-init & post-disable fail-closed | **6 / 6 PASS** · **0 clearnet calls** |
| **ZingoLib Rust (`zl-netutils` & `zingolib`)** | `cargo fmt`, strict `clippy -D warnings` (all 4 feature combos), unit tests + live Nym mainnet `POST` (`live_nym_post_queries_zns_resolver_status`) | **60 / 60 PASS** · **0 warnings** |
| **Neon Native Bridge (`zingo-pc/native`)** | Lock-discipline tests under held `LIGHTCLIENT` read/write guards + release `yarn neon` + Node smoke tests | **36 / 36 PASS** · **0 warnings** |
| **Zeno Frontend & Electron IPC (Jest)** | Flag-free `CI=true node scripts/test.js --watchAll=false` (IPC, History ZNS, Zcash.me, ZNS Register, Petitions, `LiquidMenuBar`, `tokens.test.ts` ↔ `DESIGN.md`, EN/RU 304 keys) | **184 / 184 suites · 2,268 / 2,268 PASS** |
| **Production Build & Static Gates** | `tsc --noEmit`, `yarn lint:main`, `eslint --max-warnings=0`, `yarn script:build` (SES 2.3.0 + LavaMoat, `native.node` parity, 0 external CDN URLs, `xvfb-run` boot smoke) | **0 errors · 0 warnings** |

<br/>

## <img src="docs/readme/icons/question.svg" width="28" align="top" alt="" /> FAQ

<details>
<summary><b>Which repository should judges evaluate, and how does it link to ZingoLib?</b></summary>
<br/>
Evaluate <code>https://github.com/ToxGL/zingo-pc</code> (default branch <code>feat/zns-nym-integration</code>) as the primary umbrella project. Its <code>native/Cargo.toml</code> pins <code>zingolib</code>, <code>pepper-sync</code>, and <code>zl-netutils</code> directly to our public companion fork <code>https://github.com/ToxGL/zingolib</code> (branch <code>feat/nym-http-post</code>, commit <code>1d7196e91db228b631f440a175dc6c873b3c9021</code>) with zero local filesystem paths.
</details>

<details>
<summary><b>Can Zeno ever leak my IP address to ZNS or Zcash.me while Mixnet Mode is ON?</b></summary>
<br/>
No. Both the Rust transport (<code>zl-netutils</code> returning <code>HttpError::SenderExposed</code>) and Electron IPC (<code>znsNymTransport.js</code> / <code>zcashMeClient.js</code> returning <code>mixnet-not-ready</code>) fail closed whenever Mixnet Mode is enabled. Our reproducible <code>node scripts/verify-nym-zns-e2e.js</code> script installs a throwing global <code>fetch</code> spy and verifies <b>0 clearnet calls</b> across all 6 live end-to-end scenarios.
</details>

<details>
<summary><b>Why do ZNS Petitions use shielded Zcash memo transactions instead of off-chain wallet signatures?</b></summary>
<br/>
Zcash Unified Addresses (Orchard/Sapling) do not yet have a standardized arbitrary-message signing primitive in <code>zingolib</code>. Rather than inventing weak or mocked signatures, Zeno checks live over Nym that the signer's <code>.zcash</code> name resolves to a UA controlled by the local wallet (<code>check_my_address</code>), blocks canonical duplicates, and commits each signature via a real shielded memo transaction (<code>ZNS:petition:sign:&lt;petitionId&gt;:&lt;name&gt;</code>) handed straight to <code>/send</code>.
</details>

<details>
<summary><b>How are Liquid Glass visuals kept fast and responsive in Electron?</b></summary>
<br/>
The folded-glass silk backdrop and anti-banding micro-grain are baked once per resize onto an offscreen canvas (capped at <code>1.25×</code> DPR), and the pointer-reactive sheen automatically stops <code>requestAnimationFrame</code> once idle for <b>0% idle CPU</b>. Redundant nested <code>backdrop-filter</code> passes were stripped down to 15 top-level floating glass surfaces with calibrated <code>14px–24px</code> blur radii and <code>contain: layout style</code> reflow isolation.
</details>

<details>
<summary><b>Upstream Attribution, Exact Contributions &amp; AI Assistance Disclosure</b></summary>
<br/>
<table>
<tr><th>Upstream Component</th><th>Repository</th><th>Base</th><th>License</th></tr>
<tr><td><b>ZingoLib</b></td><td><code>zingolabs/zingolib</code></td><td><code>dev</code> (<code>7d2ac47c</code>)</td><td>MIT</td></tr>
<tr><td><b>Zingo PC</b></td><td><code>zingolabs/zingo-pc</code></td><td><code>feat/nym-4-in-process</code> (<code>aa1fa3ad</code>)</td><td>MIT</td></tr>
<tr><td><b>ZNS Protocol / SDK</b></td><td><code>zcashme/zns-resolver</code></td><td><code>0.12.0</code> pkg / <code>0.19.0</code> ref (<code>b5a1ccb7</code>)</td><td>MIT</td></tr>
<tr><td><b>Nym SDK</b></td><td><code>nymtech/nym</code></td><td><code>4.0.0</code></td><td>Apache-2.0</td></tr>
<tr><td><b>Offline Variable Fonts</b></td><td><code>Google Sans Flex</code> &amp; <code>Code</code></td><td>Bundled local <code>.woff2</code> (268 KB)</td><td>SIL OFL 1.1</td></tr>
</table>
<br/>
<ul>
<li><b><code>ToxGL/zingolib</code> (<code>feat/nym-http-post</code> @ <code>1d7196e91db228b631f440a175dc6c873b3c9021</code>):</b> Unified HTTPS <code>GET</code>/<code>POST</code> over Nym in <code>crates/netutils</code> + lock-safe <code>LightClient::network_access()</code> / <code>nym_http_{get,post}</code> in <code>crates/zingolib</code> (+774/-28 lines, 9 files).</li>
<li><b><code>ToxGL/zingo-pc</code> (<code>feat/zns-nym-integration</code>):</b> Lock-free Neon bindings (<code>native/src/lib.rs</code>, <code>lock_discipline_tests.rs</code>), fail-closed Electron IPC (<code>public/{znsNymTransport,zcashMeClient,znsPetitionsStore}.js</code>), live Nym E2E harness (<code>scripts/verify-nym-zns-e2e.js</code>), History reverse lookup, Zcash.me verification &amp; mismatch guardrail, 4-step ZNS registration &amp; wallet naming, Verifiable Petitions, custom zero-overlap <code>LiquidMenuBar</code>, 3-tier Liquid Glass design system + <code>MixnetField</code>, offline fonts, and 304 EN/RU i18n keys.</li>
<li><b>AI Assistance Disclosure:</b> Models in <b>Antigravity</b> assisted with architecture, Rust/TypeScript implementation, UI design, tests, and documentation. Emir (<code>@ToxGL</code>) directed requirements, reviewed all work, verified builds, and maintains the submitted repositories.</li>
<li><b>Demo Video:</b> <a href="https://github.com/ToxGL/zingo-pc/releases/download/v1.0.0-hackathon/Zeno_Hackathon_Demo_v2.mp4">Launch Film v2 (1:17, 1080p60 MP4)</a> hosted in <a href="https://github.com/ToxGL/zingo-pc/releases/tag/v1.0.0-hackathon"><code>v1.0.0-hackathon</code></a>, submitted in <a href="https://t.me/zcashkz/595"><code>t.me/zcashkz/595</code></a>, and linked on <code>buildz.cash/submit</code>.</li>
</ul>
</details>

<br/>

<div align="center">

<table>
<tr>
<td><img src="docs/readme/icons/shield.svg" width="34" alt="" /></td>
<td><img src="docs/readme/icons/nym.svg" width="34" alt="" /></td>
<td><img src="docs/readme/icons/zns.svg" width="34" alt="" /></td>
<td><img src="docs/readme/icons/verify.svg" width="34" alt="" /></td>
<td><img src="docs/readme/icons/claim.svg" width="34" alt="" /></td>
<td><img src="docs/readme/icons/petitions.svg" width="34" alt="" /></td>
<td><img src="docs/readme/icons/glass.svg" width="34" alt="" /></td>
<td><img src="docs/readme/icons/lock.svg" width="34" alt="" /></td>
</tr>
</table>

<i>“Shielded value deserves shielded metadata.”</i><br/>
<sub>Built for the <b>Zcash Build Weekend</b> — Integrating Zcash Names into Zingo Challenge &amp; Category VI: Developer Tools &amp; Infrastructure</sub>

</div>

<br/>

---

<div align="center">

<img src="docs/readme/icons/shield.svg" height="38" alt="Zeno" />

<sub>Built for calm private finance, fail-closed Nym routing, and zero compromise.</sub><br/>
<sub><i>Rust · ZingoLib · Nym 4.0.0 · Electron · React 18 · SES / LavaMoat · Liquid Glass &nbsp;·&nbsp; <a href="DESIGN.md">design system</a> &nbsp;·&nbsp; <a href="https://github.com/ToxGL/zingolib">zingolib fork</a></i></sub>

<br/><br/>

<img src="docs/readme/zeno-flow.svg" width="100%" alt="Zeno end-to-end privacy flow: Zeno Desktop to Neon Bridge and ZingoLib to Nym Mixnet 4.0.0 to Zcash, ZNS, and Zcash.me" />

</div>
