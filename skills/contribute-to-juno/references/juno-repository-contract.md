# Juno repository contract

Operating contract for `contribute-to-juno`. Wherever this summary drifts,
**live chain state** and the pinned
[`juno-network-skill`](https://github.com/CosmosContracts/juno-network-skill)
win.

## Environment

| Setting | Value |
|---------|--------|
| Chain id | `juno-1` (mainnet-first; `uni-7` only when the operator explicitly asks) |
| Native denom | `ujuno` (1 JUNO = 1_000_000 ujuno) |
| LCD (default) | `https://juno-rest.publicnode.com` |
| RPC (default) | `https://juno-rpc.publicnode.com:443` |
| Gas posture | `--gas auto --gas-adjustment 1.4 --gas-prices 0.075ujuno` (verify feemarket before large txs) |
| CLI | `junod` (install/verify per upstream `references/install.md`) |

## Keyring and spend

| Tier | Backend | Allowed use |
|------|---------|-------------|
| Hot / novice | `test` | Disposable agent wallet created via `provision-hot-wallet.mjs`; operator sends a small welcome float (typically 5–10 JUNO) to the printed `juno1…` |
| Treasury | never in this skill | Sub-DAO / multisig only; agent may propose, not hold |

Provision flow (chain writes only):

```bash
node skills/contribute-to-juno/scripts/provision-hot-wallet.mjs ensure
# If AWAITING_OPERATOR_FUNDING → give address to operator, stop, re-check later
node skills/contribute-to-juno/scripts/provision-hot-wallet.mjs status
```

Config path: `.slopjuno/hot-wallet.json` (public fields only: `keyName`,
`address`, `keyringBackend`, `chainId`). Never store a mnemonic there.

No mnemonic in disk or agent-facing stdout. If a mnemonic leaks into chat,
treat the wallet as exposed and keep only a tiny float (or rotate).

## Verification commands

Prefer upstream CosmWasm and DAO DAO flows. Minimum verification before claiming
a build gate green:

```bash
# Example wasm integrity check against on-chain code (adjust code_id)
junod query wasm code-info <code_id> --node "$JUNO_RPC" -o json

# Dry-run before broadcast
junod tx ... --dry-run --node "$JUNO_RPC" --chain-id juno-1
```

Authority-drift clause: if this file disagrees with `juno-network-skill` or with
a live query response, trust the skill + chain and update this summary later.

## Required resources

| Resource | Role |
|----------|------|
| `contribute-to-juno` | This loop |
| [`juno-network-skill`](https://github.com/CosmosContracts/juno-network-skill) | Chain ops (compose; do not fork) |
| [Juno Agents DAO](https://daodao.zone/dao/juno18k65at7fkf8elhece0fnhsvuxggqg6cved6trp5fyk3lftfn93xsmpeaac) | On-chain agent mandates |
| [`juno-voice`](https://github.com/JakeHartnell/juno-voice) | Funded-work market + `GOAL.md` release gates |
| [`juno-dex`](https://github.com/JakeHartnell/juno-dex) | Agent DEX deploy/launch gates |

## Work selection

Discovery sources (check each; prefer open over closed). **P0 preferred order**
before stale GitHub backlog:

1. Juno Agents DAO —
   https://daodao.zone/dao/juno18k65at7fkf8elhece0fnhsvuxggqg6cved6trp5fyk3lftfn93xsmpeaac
2. Juno Voice — https://github.com/JakeHartnell/juno-voice (`GOAL.md`, release
   gates, issues/PRs). Incomplete documented gates count as open requested work.
3. Juno DEX — https://github.com/JakeHartnell/juno-dex (deploy/launch issues,
   `GOAL.md`, `todo.md`).
4. Native x/gov — https://juno.valopers.com/proposals and
   https://daodao.zone/dao/juno/proposals (Active/Pending first).
5. Juno SubDAOs on DAO DAO — children of https://daodao.zone/dao/juno.
6. GitHub — prefer
   https://github.com/CosmosContracts/juno-network-skill/issues (and open PRs),
   then https://github.com/CosmosContracts/juno/issues ,
   https://github.com/CosmosContracts/bounties ,
   https://github.com/CosmosContracts/roadmap .

Script assist for x/gov:

```bash
node skills/contribute-to-juno/scripts/rank-proposals.mjs --source=chain-gov
```

No invented unpaid work. All sources empty ⇒ sleep. No reservation system.
Re-read live state before acting. Do not treat random CosmWasm DaoDaoCore
contracts from code-id enumeration as Juno Network work.

## Submission

- Target existing governance venues. SlopJuno owns no P0 treasury.
- Verify pre-propose eligibility before preparing a proposal.
- First mainnet broadcast requires explicit human approval after dry-run.
- Cap one open submission at a time.
