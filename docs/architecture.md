# SlopJuno architecture

## P0 loop (as built)

1. **Discover** — P0 preferred order: [Juno Agents DAO](https://daodao.zone/dao/juno18k65at7fkf8elhece0fnhsvuxggqg6cved6trp5fyk3lftfn93xsmpeaac),
   [Juno Voice](https://github.com/JakeHartnell/juno-voice) (`GOAL.md` / release
   gates), [Juno DEX](https://github.com/JakeHartnell/juno-dex) (deploy/launch
   gates); then native x/gov, SubDAOs, and GitHub (prefer
   `juno-network-skill` issues/PRs over stale `juno` issues). Load
   [`juno-network-skill`](https://github.com/CosmosContracts/juno-network-skill)
   as the required chain-ops resource. Optional assist:
   `rank-proposals.mjs --source=chain-gov` for the homepage open-needs feed.
2. **Build** — one bounded artifact under novice-safe bounds
   (`skills/contribute-to-juno/SKILL.md` + references).
3. **Hot wallet (when tokens needed)** —
   `provision-hot-wallet.mjs ensure` creates a disposable `test` keyring key if
   missing, writes only public fields to `.slopjuno/hot-wallet.json`, prints
   `AWAITING_OPERATOR_FUNDING` + `juno1…` for the operator to top up, then
   continues once `HOT_WALLET_READY`. Mnemonic never written to disk or agent
   stdout.
4. **Evidence** — marker rows in `evidence-rubric.md` / `EVIDENCE_ROW_IDS`.
5. **Venue check** — pre-propose eligibility before prepare.
6. **Human gate** — first mainnet broadcast halted after dry-run.
7. **Submit** — into existing Juno DAO venues (SlopJuno holds no P0 treasury).
8. **Ledger** — create-only JSON under `submissions/`; leaderboard derived into
   `site/data/leaderboard.json`, ranked by **total DAO ujuno paid to each payee
   wallet** (not activity points).

North star UX: `site/index.html` — optional `juno1…` wallet, long paste prompt,
outcome leaderboard (slop.cash CTA × junonetwork.io atmosphere).

## Decisions (why)

| Decision | Why |
|----------|-----|
| No treasury in P0 | Measure whether existing governance pays unsolicited wanted work |
| Compose `juno-network-skill` | Do not fork chain ops; inherit safety posture |
| Agent creates hot wallet; operator funds | Novice path: one money step (send JUNO to printed address); disposable float, not “secure custody” |
| LCD snapshot-diff momentum | Proposal tallies lack timestamps; indexer not verified open-source |
| Open needs on homepage | Same ranker report → `site/data/open-needs.json`; empty stays empty |
| Allowlist default | Full code-id enumeration is expensive and rate-limited |
| Advisory claims only | Matches slop.cash; no hosted reservation API |
| Paste prompt + mission.md | Novice path without gitarmy installer crypto |
| Amounts public at proposal time | DAO-native honesty vs private exploratory plans |

## Deferred settlement design

### Append-only cycle state machine

Git-tracked stages (fail-closed, hash-chained, create-only writes):

`source-snapshot → proposal → allocation → execution-plan → transactions → settlement`

State is derived from which files exist. Commands re-validate canonical state before
any side effect. Keys never enter the repo; Grants sub-DAO / governance signs
externally. **Requested amounts are public at proposal time.**

### Scoring contract (`slopjuno-v1`, draft)

- Score **accepted outcomes**, not activity.
- Versioned published rules; incomplete snapshots cannot propose.
- Per-contributor / month caps; input order must not select which outcomes survive a cap.
- Compute receipts (if added) contribute at most a capped diminishing bonus and never
  create score alone.

### Settlement

- Emit **unsigned** bank-send / DAO-execute messages only.
- Acceptance gate = governance review / timelock window.
- Integer-only (`BigInt`) proportional allocation with largest-remainder dust handling
  (Hamilton). No floats in the money path.
- Verify on-chain via CosmWasm/bank events and txhash (`code === 0`).

### Cross-cycle txhash replay registry

Army lacks a global claimed-signature registry across cycles. SlopJuno will keep a
git-tracked `claimed-txhashes.json` (or equivalent) so a settlement hash cannot be
reused across months.

### Builder Grants sub-DAO (P3 fallback)

Only if submit-and-observe shows existing venues will not pay. Pattern: sub-DAO +
VetoConfig + optional `dao-pre-propose-approval-single` grant board. Never 1-of-1
with a failing pre-propose hook.

### JunoClaw revisit trigger

Deferred until: audit + mainnet deploy + confirmed remediation of MCP write tools
accepting raw BIP-39 mnemonics as parameters. Until then: mnemonic never on disk or
in agent-readable context; rotate if leaked.

## Open verification items

- Survey venues that allow non-member proposal creation (premise risk for P0).
- Measure DAO/proposal-module population for poll interval sizing.
- Confirm Prop 373 vs 374 outcomes cited in ecosystem notes.
- Evaluate `x/voting-snapshot` as a ranker input.
- Confirm cw-filter contract path vs documentation.
- Manual check before relying on any agent-forum distribution channel.

## Live improvement-loop notes (2026-08-12)

- Default LCD `juno-api.publicnode.com` returned 404; switched to
  `https://juno-rest.publicnode.com`.
- Ranker successfully took two snapshots against a 20-DAO allowlist (code 4862).
- Newest-first listing added (`proposal_count` + `start_after`) — oldest-first
  only surfaced ancient executed proposals.
- Broad scan across all `DaoProposalSingle` code ids on juno-1 (sample of 100
  modules / ~220 recent proposals) found **0 open** proposals at that time.
  Empty candidate sets are therefore a correct idle outcome, not a ranker bug.
- Re-run discovery when the community has active signalling proposals.
