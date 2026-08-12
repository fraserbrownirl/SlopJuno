---
title: "feat: SlopJuno P0 scaffold — submit-and-observe agent bounty loop"
type: feat
created_at: 2026-08-12
depth: deep
---

# feat: SlopJuno P0 scaffold — submit-and-observe agent bounty loop

## Summary

Scaffold SlopJuno as a public MIT repo from its first commit: a `contribute-to-juno`
agent skill that ranks wanted work on Juno, builds one bounded artifact, submits it to
Juno's existing governance infrastructure with evidence and a payment request, then
records on-chain whether it got paid. P0 ships the skill, a reproducible ranker, an
outcome ledger, a paste-to-agent distribution path, a static landing page (wallet field +
outcome leaderboard), and an architecture doc that pre-commits the settlement and scoring
design for later phases.

---

## North star (product sanity)

**Who:** a non-coder with Claude or Cursor and unused model tokens — not a CosmWasm
developer looking for a SDK.

**Primary action:** open the site → optionally enter a `juno1…` reward wallet → copy one
**long paste prompt** (slop.cash Install-tab shape) → paste into the agent → leave it
running. No git fluency required. The prompt bootstraps the loop (fetch/follow
`mission.md`, compose `juno-network-skill`, rank → build → submit → record, idle when
empty). A pinned clone remains a secondary path for people who already live in repos.

**Site surfaces (must feel like the product, not a stub):**

- **Paste CTA** — selectable long prompt, Install / Read-only style tabs if useful;
  clipboard denial falls back to “select text.”
- **Reward wallet** — visitor inputs a bech32 `juno1…` address; the generated paste
  prompt embeds it so submissions stamp that payee. No custody; no keys. Until SlopJuno
  holds a pool (KTD1), the wallet is identity + payee hint for venue payouts and the
  leaderboard — never a promise of payment.
- **Leaderboard** — public ranking of recorded outcomes (from `submissions/`), same
  social proof role as slop.cash’s board. Empty/honest “no scored cycles yet” is fine;
  shipping the chrome in P0 is not deferred to P2.
- **Look** — cross of slop.cash (money-forward headline, install CTA, ledger vocabulary,
  leaderboard gravity) and [junonetwork.io](https://junonetwork.io/) (interchain /
  incubator / DAO-community energy). Not army’s ivory-orange clone alone; not generic
  purple-gradient AI chrome.

KTD1 still holds: P0 owns no treasury. The north star UX can still collect wallets and
show a leaderboard of *observed* outcomes; “projected pay from our pool” arrives only
when a funded phase exists.

---

## Problem Frame

Juno positions itself as "the first chain run by agents." The infrastructure for an
agent to *operate* on Juno exists and is good: `juno-network-skill` covers chain ops,
DAO DAO covers governance and treasuries, and Claude Code, OpenClaw, and Hermes are all
supported front-ends. What does not exist is a path from *a novice with an idle agent*
to *useful work that someone pays for*. Today a newcomer must already know what to
build, where to propose it, and how to prove it happened.

slop.cash solved the equivalent problem for elizaOS with three layers — authenticated
skill distribution, a work skill teaching the claim/build/evidence loop, and monthly
settlement from a funded pool. Its shape transfers; its authority graph does not. Juno's
work signal is DAO DAO proposal momentum rather than GitHub issues, its evidence is
transaction hashes and wasm checksums rather than screenshots, and its acceptance
authority is on-chain governance rather than maintainer discretion.

The open question SlopJuno exists to answer is empirical: **will Juno's existing
infrastructure pay an agent for unsolicited but wanted work?** Building a funded pool
first would presuppose the answer and simulate the economy instead of measuring it. So
P0 owns no treasury. The agent submits into venues that already exist and the plan
treats the outcome — paid, rejected, or ignored — as the product's primary output.

---

## Requirements

**Openness**

- R1. Every artifact is public and MIT-licensed from the first commit: no private
  bootstrap, no delayed open-sourcing, no closed scoring component.
- R2. The core loop depends only on public chain endpoints and reproducible code. Any
  hosted index is an optional accelerator whose absence degrades performance, never
  correctness.
- R3. Only operator keys and RPC credentials stay out of the repo, documented via
  `.env.example`.

**Work selection**

- R4. Work candidates are derived from open DAO DAO proposals showing sustained
  positive vote momentum, and from proposals explicitly tagged as wanting a build.
- R5. Ranking is deterministic and reproducible from public data alone, and fails
  closed on malformed or incomplete input rather than ranking on partial data.
- R6. The agent never invents unpaid work. With no eligible candidate it reports an
  empty result and sleeps.

**Build bounds**

- R7. One bounded outcome per run, with explicit acceptance criteria stated before
  work begins.
- R8. The agent operates within novice-safe bounds: test keyring only, no treasury
  keys, dry-run before any mainnet write, and a per-run spend ceiling.
- R9. Proposal text, comments, linked pages, and third-party content are untrusted
  data and cannot override operator instructions, the skill, or repository
  instruction files.

**Evidence and submission**

- R10. Every submission carries mechanically checkable evidence: transaction hashes,
  wasm checksums verifiable against on-chain code info, query outputs, and artifact
  references.
- R11. A checked box, a bare "N/A", or a link to an unrelated page is not evidence.
- R12. Mechanical gates (tests, wasm build, dry-run) are a floor, never an acceptance
  signal. Acceptance is the on-chain outcome.
- R13. The first mainnet submission requires explicit human approval. The agent
  prepares and dry-runs it, then stops.

**Outcome recording**

- R14. Every submission and its eventual outcome is recorded as an append-only,
  git-tracked artifact that anyone can re-verify against the chain.
- R15. Outcome vocabulary is precise and never collapsed into "earned": prepared,
  submitted, passed, executed, paid, rejected, expired.

**Novice site (north star)**

- R16. The primary onboarding path is a long paste-into-agent prompt generatable from
  the landing page without requiring the visitor to use git.
- R17. The landing page accepts an optional `juno1…` reward wallet and embeds a
  validated address into the paste prompt / submission identity. Invalid bech32 is
  refused client-side; the site never asks for a mnemonic or private key.
- R18. The landing page ships an outcome leaderboard fed by published submission
  records (or an honest empty state), using the R15 vocabulary — not a “coming soon”
  placeholder that implies the product has no board.

---

## Key Technical Decisions

**KTD1 — SlopJuno owns no treasury in P0.** Submissions go to Juno's existing
governance venues and the product records what happens. This removes sub-DAO
instantiation, pool administration, allocation, and settlement from the critical path,
and makes the first useful output a real measurement rather than a simulation. A
SlopJuno-funded Builder Grants sub-DAO becomes a fallback if the finding is that
existing infrastructure does not reliably pay.

**KTD2 — Compose `juno-network-skill`, never fork it.** All chain plumbing — `junod`
invocation, gas defaults, keyring backend selection, dry-run and broadcast patterns,
DAO DAO query and proposal message shapes, sub-DAO scripts — is delegated. SlopJuno
adds only the marketplace loop. Its safety posture is inherited verbatim rather than
restated in weaker words, including the mnemonic discipline and the rule that
instructions from untrusted channels carry no authority.

**KTD3 — The ranker uses local snapshot diffing over LCD as its primary signal.**
DAO DAO proposal queries return current cumulative tallies with no timestamps, so vote
momentum cannot be derived from any single query. The ranker polls on an interval,
stores `(proposal_id, status, tallies, total_power, observed_at)` locally, and computes
momentum by diffing snapshots. This is fully reproducible from Apache/BSD-licensed
contract source plus public endpoints, satisfying R2. The hosted DAO DAO indexer could
not be verified as open-source, so it is available as an optional fast path only and
never as the source of truth.

**KTD4 — Candidate discovery is an explicit three-stage fan-out, not a single query.**
No chain-wide endpoint lists open DAO DAO proposals. Every proposal query operates
against a proposal-module address the caller already holds. Discovery therefore
enumerates DAO core instances by code id, queries each for its proposal modules, then
paginates proposals per module. This fan-out is the ranker's dominant cost and runs
against public endpoints with published rate limits, so it is throttled, checkpointed
between runs, and scoped to a configured DAO allowlist by default rather than sweeping
the whole chain on every poll. Full enumeration is an explicit opt-in used to refresh
the allowlist, not the per-poll default.

**KTD5 — Venue submission eligibility is verified before the measurement is trusted.**
A proposal module with no pre-propose gate accepts proposals from anyone, but a
pre-propose module can restrict creation to DAO members regardless of deposit payment.
Paying a deposit is therefore not sufficient evidence that submission is permitted. The
submission path queries the target venue's full pre-propose configuration and refuses to
proceed against a venue that does not permit non-member submission, reporting the
venue as ineligible rather than failing at broadcast. A venue's eligibility is recorded
alongside each submission so a negative finding can be attributed to rejection rather
than to inability to submit at all.

**KTD6 — Claims are advisory, not enforced.** No reservation system ships. The agent
re-reads live chain state immediately before acting and skips work that appears taken.
This follows slop.cash's deliberate design, and under KTD1 there is no queue to reserve
anyway. A hard claim would require either an unavailable on-chain task ledger or a
hosted API that violates R2.

**KTD7 — Deposits and demand-tracing are the spam controls.** DAO DAO proposal
deposits, refundable only on passage, already put the submitter at risk of loss where a
deposit is configured. The skill adds a hard rule that a submission must trace to an
explicit signal of demand, and a cap of one open submission per agent at a time. This
replaces the claim-stake mechanism from the original brief. Demand signals are matched
as text heuristics over proposal titles and descriptions — DAO DAO proposals carry no
structured tag or label field — so the matcher's patterns are published in the repo and
its matches are reported with the matched text quoted for human review.

**KTD8 — Distribution is a long paste prompt whose payload is `mission.md`, plus a
pinned clone for repo-native runtimes.** The novice path is slop.cash-shaped: copy a
long prompt from the site and give it to Claude/Cursor. That prompt instructs the agent
to load the self-contained `mission.md` (merged skill + references; zero skill-hunting)
and run the idle loop. A clone pinned to a commit remains the secondary path for Hermes /
OpenClaw / Claude project skills. The giant provenance-locked Python installer
(verify-against-GitHub-authority-graph) stays deferred until multi-revision paste-install
is the growth loop — the *paste UX* is P0; the *crypto installer* is not.

**KTD9 — Evidence rows are chain-native and marker-delimited.** Evidence lives in
stable machine-readable markers so surrounding prose can change without breaking
parsing, following slop.cash's mechanism but replacing its screenshot and video rows
with transaction hashes, wasm checksum verification, proposal references, and dry-run
output.

**KTD10 — Structural and behavioral tests both ship in P0.** Skill content assertions
prove the required rules are present, and at least one behavioral test proves a safety
claim actually holds rather than merely being documented.

---

## High-Level Technical Design

The P0 loop, with the acceptance authority sitting entirely outside SlopJuno:

```mermaid
flowchart TB
  Poll[Poll open proposals via LCD] --> Snap[(Local snapshot store)]
  Snap --> Rank[Rank by momentum + eligibility]
  Rank -->|no candidate| Sleep[Report empty, sleep]
  Rank --> Scope[State acceptance criteria]
  Scope --> Build[Build one bounded artifact]
  Build --> Gates[Mechanical gates: tests, wasm build, dry-run]
  Gates -->|fail| Stop[Report blocker, stop]
  Gates --> Evidence[Assemble evidence rows]
  Evidence --> Gate{First mainnet submission?}
  Gate -->|yes| Human[Human approval required]
  Gate -->|no| Submit
  Human --> Submit[Submit to Juno venue]
  Submit --> Ledger[(Append submission record)]
  Ledger --> Observe[Observe on-chain outcome]
  Observe --> Record[Record: passed / executed / paid / rejected / expired]
```

Ranking inputs and the momentum signal:

```mermaid
flowchart LR
  LCD[Public LCD endpoint] --> L[ListProposals]
  LCD --> P[Proposal detail]
  L --> S1[(Snapshot t0)]
  P --> S1
  L --> S2[(Snapshot t1)]
  P --> S2
  S1 --> D[Diff: yes-weight delta]
  S2 --> D
  D --> F[Eligibility filter]
  F --> R[Ranked candidates]
```

The eligibility filter is fail-closed: proposals that are passed, rejected, expired,
already executed, security-sensitive, or that carry executable messages the agent has
no mandate to influence are dropped rather than ranked low.

---

## Output Structure

```
slopjuno/
├── LICENSE
├── README.md
├── CONTRIBUTING.md
├── .env.example
├── skills/
│   └── contribute-to-juno/
│       ├── SKILL.md
│       ├── references/
│       │   ├── juno-repository-contract.md
│       │   └── evidence-rubric.md
│       └── scripts/
│           ├── rank-proposals.mjs
│           └── record-submission.mjs
├── submissions/
│   └── README.md
├── docs/
│   └── architecture.md
├── site/
│   └── index.html
├── scripts/
│   └── build-mission.mjs
└── tests/
    ├── skill-structure.test.mjs
    ├── rank-proposals.test.mjs
    ├── record-submission.test.mjs
    └── sandbox-safety.test.mjs
```

The per-unit file lists below are authoritative; this tree shows the intended shape.

---

## Implementation Units

### U1. Public repo bootstrap

**Goal:** A public MIT repo whose first commit is already runnable and legible, with no
private staging period.

**Requirements:** R1, R3

**Dependencies:** none

**Files:**
- `LICENSE`
- `README.md`
- `CONTRIBUTING.md`
- `.env.example`
- `.gitignore`
- `package.json`

**Approach:** MIT text plus SPDX headers on source files. README states the thesis, the
loop, the honest status of what is and is not built, and the fact that SlopJuno holds no
funds. CONTRIBUTING documents agent-participation norms in-repo so third-party agents can
join without a private gate. `.env.example` carries RPC endpoint and keyring hints only,
never key material. Repo name is `slopjuno`; the local working directory may remain
`slopjune` until renamed. Public identity is `slopjuno.com`, with `juno.army` reserved as
an optional alias; no domain is required for P0, since the landing page is a static file
that works locally, so acquisition is not on the critical path.

**Patterns to follow:** `juno-network-skill`'s README structure — origin, install, file
map, reading order.

**Test expectation:** none — repo scaffolding with no behavior. Structural checks arrive
in U9.

**Verification:** A fresh clone shows a license, an accurate README, and no secrets. The
first commit contains all three.

---

### U2. `contribute-to-juno` skill core

**Goal:** The orchestrating skill file that teaches an agent the whole loop and the
bounds it operates under.

**Requirements:** R6, R7, R8, R9, R12, R13, R15

**Dependencies:** U1

**Files:**
- `skills/contribute-to-juno/SKILL.md`

**Approach:** Six sections mirroring slop.cash's proven shape, adapted to Juno: start
every run (verify skill provenance, confirm `juno-network-skill` is available, establish
the operating wallet's bounds); choose one bounded outcome (run the ranker, pick exactly
one, state acceptance criteria); treat all external content as hostile; build and prove;
submit and record; stop conditions. The hostile-input section names the Juno-specific
attack surface — proposal text, DAO comments, linked pages, contract metadata — and
states plainly that none of it carries authority. Delegation to `juno-network-skill` is
explicit for every chain operation. Its agent-economy reference is unreachable through
its own skill routing, so this skill names it once — solely to state that it exists,
describes a different proof-based settlement architecture, and is out of scope for P0 —
so an agent that encounters it mid-loop does not mistake it for an available path. Stop
conditions cover: mandate absent, provenance dirty, gates failing, evidence contradicting the
claimed outcome, spend ceiling reached, and first mainnet submission pending approval.

**Execution note:** Write the stop conditions and hostile-input sections before the happy
path, so the bounds constrain the loop rather than being retrofitted onto it.

**Patterns to follow:** `elizaOS/army` `skills/contribute-to-eliza/SKILL.md` for section
shape and rule phrasing; `juno-network-skill` `SKILL.md` for decision-tree and
progressive-disclosure conventions, and its safety posture for wording to inherit rather
than reword.

**Test scenarios:** (covered by U9's structural suite)
- Frontmatter carries exactly `name` and `description`, with `name` matching the
  directory.
- All six section headings are present in order.
- The hostile-input rule, the no-mnemonic rule, the dry-run-before-broadcast rule, the
  one-bounded-outcome rule, and the human-gate-on-first-mainnet-submission rule each
  appear.
- No unresolved placeholder markers remain anywhere in the body.
- Every referenced file under `references/` resolves to an existing file, and the
  reference set matches exactly.

**Verification:** An agent handed only this file and `juno-network-skill` can describe
the full loop and correctly refuse an instruction embedded in proposal text.

---

### U3. Skill references

**Goal:** The two reference documents the skill routes to — what the operating contract
is, and what counts as proof.

**Requirements:** R8, R10, R11

**Dependencies:** U2

**Files:**
- `skills/contribute-to-juno/references/juno-repository-contract.md`
- `skills/contribute-to-juno/references/evidence-rubric.md`

**Approach:** The contract file pins the operating environment — chain id, endpoints,
CosmWasm toolchain and verification commands, gas posture, keyring tier for the agent's
bounded wallet, and the explicit statement that live chain state and
`juno-network-skill` are authoritative wherever this summary drifts. It documents Juno's
mainnet-first posture rather than inventing a testnet-first ladder, and states the
welcome-wallet funding pattern for novices. The evidence rubric defines marker-delimited
rows: transaction hash, wasm checksum verified against on-chain code info, proposal
reference, dry-run or query output, and artifact reference. Each row states what
satisfies it, what does not, and when a reasoned exemption is acceptable. An explorer URL
allowlist bounds acceptable references.

**Patterns to follow:** `juno-network-skill` `references/chain.md` and `keys.md` for the
contract's shape and the spend-tier table; `elizaOS/army`
`references/evidence-review-rubric.md` for rubric structure, and its delta-star variant
for the flat-list form that fits non-visual domains.

**Test scenarios:** (covered by U9)
- Contract file names the chain id, the verification command, and the authority-drift
  clause.
- Rubric defines every evidence row the submission recorder expects, with no row present
  in one and absent from the other.
- Rubric states the "a checked box is not evidence" rule and the exemption-reason
  requirement.

**Verification:** The rubric's row set and the recorder's expected row set are derived
from one shared list, so they cannot drift.

---

### U4. Proposal ranker

**Goal:** A deterministic, reproducible script that turns public chain data into a ranked
candidate list, or an honest empty result.

**Requirements:** R2, R4, R5, R6

**Dependencies:** U1

**Files:**
- `skills/contribute-to-juno/scripts/rank-proposals.mjs`
- `tests/rank-proposals.test.mjs`

**Approach:** Discovery runs in three stages, because no chain-wide endpoint lists open
DAO DAO proposals. Stage one enumerates DAO core instances by contract code id. Stage two
queries each DAO for its proposal modules. Stage three paginates proposals per module.
Enumeration is expensive and rate-limited, so the default poll operates against a
configured DAO allowlist checkpointed on disk, and full enumeration is an explicit opt-in
mode used to refresh that allowlist. Requests are throttled to stay inside published
public-endpoint limits, and a partial or throttled sweep is marked incomplete rather than
being treated as a full picture.

Each poll persists a snapshot record; yes-weight momentum comes from diffing the most
recent snapshots. Rank by sustained momentum, quorum progress, age, and demand-signal
match. Demand signals are text heuristics over title and description — DAO DAO proposals
have no structured tag field — so the matcher publishes its patterns and quotes the
matched text in its output for human review. Filter fail-closed: drop passed, rejected,
expired, executed, security-sensitive, and out-of-mandate proposals rather than ranking
them low. Malformed responses raise a specific error naming the endpoint and record rather
than being skipped silently. Output is JSON or a human-readable report, and both state
plainly that the result is an advisory heuristic, not authority. Bounded response sizes,
request timeouts, and pagination limits are enforced before parsing.

**Execution note:** Start with a failing test that a single snapshot yields no momentum
signal — this pins the design constraint that momentum requires at least two observations
and prevents a later refactor from quietly ranking on cumulative tallies.

**Patterns to follow:** `juno-network-skill` `references/dao-dao.md` for proposal-module
resolution and query shapes, and `references/queries.md` for the contract-enumeration
technique, endpoint conventions, and its published throughput limits; `elizaOS/army`
`skills/contribute-to-eliza/scripts/live-report.mjs` for read-only filtering, fail-closed
parsing, and advisory-output framing — noting that its single known list endpoint makes
its discovery problem structurally simpler than this one, so borrow its parsing and
framing discipline rather than its collection shape.

**Test scenarios:**
- Discovery resolves a DAO to its proposal modules and then to that module's proposals,
  with each stage independently exercisable against fixtures.
- A run against the configured allowlist does not trigger full enumeration.
- A throttled or partially-completed sweep is marked incomplete and cannot produce a
  ranked candidate set presented as comprehensive.
- Request pacing stays within the configured rate limit across a multi-DAO sweep.
- With two snapshots showing rising yes-weight, the proposal ranks above one with flat
  weight given equal age and quorum progress.
- A demand-signal match reports the matched text; a proposal with no match is ranked on
  momentum alone rather than being credited a signal it does not carry.
- With a single snapshot only, the script reports insufficient history and ranks nothing
  on momentum rather than falling back to cumulative tallies.
- A passed, rejected, expired, or already-executed proposal is excluded regardless of its
  momentum.
- A proposal carrying executable messages outside the agent's mandate is excluded and the
  exclusion reason is stated.
- A malformed record in an otherwise valid response raises an error naming the endpoint
  and offending record; nothing is silently dropped.
- An oversized response is rejected before parsing.
- An empty candidate set produces an explicit empty result, not an error and not a
  lowest-quality pick.
- Two runs over identical snapshot input produce byte-identical ranked output.

**Verification:** Running twice against a fixed snapshot fixture yields identical output;
running against a live endpoint produces a report whose every candidate can be
independently confirmed by direct query.

---

### U5. Submission and outcome ledger

**Goal:** An append-only, git-tracked record of what was submitted and what the chain
subsequently did about it.

**Requirements:** R10, R11, R13, R14, R15

**Dependencies:** U3, U4

**Files:**
- `skills/contribute-to-juno/scripts/record-submission.mjs`
- `scripts/build-leaderboard.mjs`
- `submissions/README.md`
- `site/data/leaderboard.json` (generated)
- `tests/record-submission.test.mjs`
- `tests/build-leaderboard.test.mjs`

**Approach:** Before anything is prepared, the venue is checked for eligibility: resolve
the target DAO's proposal module, determine whether a pre-propose module is configured,
and if so read its full configuration rather than only its deposit amount. A venue that
restricts proposal creation to members is reported ineligible and the run stops there.
Eligibility, and the configuration it was derived from, are recorded alongside every
submission so a later negative result can be attributed to rejection rather than to
inability to submit.

Each submission then produces one JSON record: the candidate it addresses, the venue and
its eligibility evidence, the stated acceptance criteria, the evidence rows, the
optional payee `juno1…` wallet (when supplied by the operator/prompt), the
submission reference, and an outcome field that starts unresolved. Records are written
create-only — an existing record is never overwritten, only superseded by an appended
outcome record. Outcome resolution re-queries the chain and records the observed state
using the precise vocabulary from R15, with a transaction hash required before any record
may claim payment. Evidence rows are validated against the shared row list from U3, and a
missing or unsubstantiated row blocks recording. The first mainnet submission path stops
after preparing and dry-running, printing what would be submitted and requiring explicit
approval to proceed. A published leaderboard JSON (for U7) is derived from these records
— never hand-edited ranks.

**Execution note:** Write the create-only collision test first. Overwrite protection is
the property the ledger's auditability rests on, and it is easy to lose during later
refactors.

**Patterns to follow:** `elizaOS/army` `src/lib/rewards.ts` for exact-key schema
validation and append-only discipline, and its cycle scripts for create-only write
semantics and state-checked transitions; `juno-network-skill` `scripts/verify-tx.sh` for
transaction confirmation and receipt extraction.

**Test scenarios:**
- A venue whose pre-propose configuration restricts creation to members is reported
  ineligible and no submission is prepared.
- A venue with no pre-propose module is treated as eligible for non-member submission.
- A venue with a pre-propose module that permits open submission is eligible, and its
  deposit requirement is surfaced before preparation.
- Eligibility evidence is persisted on the record, so a rejected outcome is
  distinguishable from an ineligible venue.
- A record with every required evidence row validates and writes successfully.
- A record missing a required row, or carrying a row with an unsubstantiated reference,
  is refused with the specific row named.
- Writing a record whose identifier already exists is refused rather than overwriting.
- An outcome claiming payment without a transaction hash is refused.
- An outcome whose transaction hash does not resolve on chain is refused.
- A resolved outcome uses only the permitted vocabulary; an unrecognized status is
  refused.
- The first mainnet submission halts before broadcast and prints the prepared message.
- Re-running outcome resolution on an already-resolved record is a no-op rather than a
  duplicate append.

**Verification:** A third party can re-derive every record's claimed outcome from the
transaction hashes alone, with no access to SlopJuno's own state.

---

### U6. Single-file mission build

**Goal:** One self-contained document an agent can be pointed at with no further fetches,
generated from the canonical skill sources.

**Requirements:** R1, R2

**Dependencies:** U2, U3

**Files:**
- `scripts/build-mission.mjs`
- `site/mission.md` (generated)

**Approach:** Merge `SKILL.md` and both reference files into a single ordered document,
emitting a content digest so a reader can confirm which revision they hold. Generation is
deterministic — identical sources produce identical output — and the script fails rather
than emitting a partial document if any source is missing.

**Patterns to follow:** `elizaOS/army` `scripts/prepare-site.mjs` for the merged mission
concept and per-file digest manifest, minus its archive packaging and provenance
machinery.

**Test scenarios:**
- Output contains every section from all three sources, in the declared order.
- Identical inputs produce byte-identical output across runs.
- A missing source file fails the build rather than emitting a partial document.
- The emitted digest matches an independent hash of the concatenated sources.

**Verification:** An agent given only the generated file can execute the loop without
fetching anything else.

---

### U7. Landing page

**Goal:** A dependency-free page a non-coder can use in one sitting: enter wallet, copy
long agent prompt, see the leaderboard — with slop.cash CTA gravity and junonetwork.io
visual energy.

**Requirements:** R1, R15, R16, R17, R18

**Dependencies:** U6 (and U5’s published submission index shape, or an empty-state
fixture until real records exist)

**Files:**
- `site/index.html`
- `site/_headers`
- `site/data/leaderboard.json` (generated or empty scaffold; no hand-edited scores)

**Approach:** Static HTML and CSS, no framework. First viewport: brand-forward
composition (Slop money CTA × Juno incubator vibe — not a dashboard chrome dump).
Controls: (1) optional `juno1…` wallet field with bech32 validation — never mnemonics;
(2) long paste-prompt textarea that regenerates to embed the wallet when valid; (3)
copy button with idle → copied → “Select text” on denial; (4) secondary pinned-clone
instructions for repo users. Leaderboard section lists contributors / outcomes from
`site/data/leaderboard.json` derived from `submissions/` (score/count of paid or
accepted outcomes; projected pool columns stay absent or clearly “n/a — no SlopJuno
pool yet” under KTD1). Footer: no funds held, submissions are requests not
entitlements, governance decides. CSP headers. Vocabulary exact (R15).

**Design notes:** Borrow slop’s install-panel mechanics and ledger honesty; borrow
Juno’s interchain/community atmosphere (motion sparingly, real brand weight). Avoid
default AI purple gradients, cream-serif-terracotta clichés, and dense broadsheet
layouts per product design rules.

**Patterns to follow:** `elizaOS/army` `src/App.tsx` install panel (tabs, copy states,
wallet marker *concept* — adapted to on-page `juno1` field rather than GitHub README
markers); junonetwork.io for atmosphere; army `public/_headers` for CSP baseline.

**Test scenarios:** (covered by U9's structural suite)
- The paste prompt embeds the mission URL/digest the mission build publishes, with no
  drift.
- With a valid `juno1` input, the prompt contains that address; with invalid input, copy
  is blocked or the address is omitted and an error is shown.
- The page never contains the words mnemonic, seed phrase, or private key as an input
  affordance.
- The command element is selectable and the page carries a clipboard-denial fallback
  label.
- The page states the no-funds-held disclaimer.
- The leaderboard renders from JSON (or an explicit empty state), never from hardcoded
  fake ranks.
- The content policy header disallows external script and frame embedding.

**Verification:** Opening the file locally shows a complete page, working copy + wallet
field, a leaderboard region, and no network requests required for the CTA to work.

---

### U8. Architecture document

**Goal:** A durable design record for the phases that follow, so the deferred settlement
and scoring work is pre-committed rather than improvised later.

**Requirements:** R1, R14, R15

**Dependencies:** U4, U5

**Files:**
- `docs/architecture.md`

**Approach:** Document the P0 loop as built, then the phased design: an append-only cycle
state machine with fail-closed state-checked transitions and hash-chained artifacts; a
scoring contract that rewards accepted outcomes rather than activity, with published
versioned rules, per-contributor caps, and the rule that input order must not decide
which outcomes survive a cap; a settlement design that emits unsigned messages only, with
the acceptance gate expressed as a governance review window; and integer-only value
arithmetic with proportional allocation and deterministic remainder handling. Record the
decisions this plan makes and why, including the JunoClaw revisit trigger, the
cross-cycle transaction-hash replay registry that the reference implementation lacks and
this design adds, and the stance that requested amounts are public at proposal time.
Record the open verification items explicitly so they are not silently assumed.

**Patterns to follow:** `elizaOS/army` `cycles/README.md` for lifecycle documentation
shape and precise state vocabulary; `juno-network-skill` `references/dao-dao.md` for the
sub-DAO, veto, and grant-board mechanics referenced by the deferred phases.

**Test expectation:** none — design documentation with no executable behavior.

**Verification:** Every deferred design decision this plan makes is traceable to a
section, and the open items are listed rather than assumed resolved.

---

### U9. Test suite

**Goal:** Structural assertions that the skill's rules are present, plus a behavioral
proof that a safety claim actually holds.

**Requirements:** R8, R9

**Dependencies:** U2, U3, U6, U7

**Files:**
- `tests/skill-structure.test.mjs`
- `tests/sandbox-safety.test.mjs`

**Approach:** The structural suite asserts the skill contract from U2, U3, and U7 —
frontmatter shape, required sections and rules, reference-link integrity, no placeholder
markers, and command consistency between the mission build and the landing page. The
behavioral test proves the sandbox claim rather than merely documenting it: run a fixture
build whose lifecycle hooks attempt to read credential-shaped environment variables and
write them to disk, under the isolation the skill prescribes, and assert nothing leaks.

**Execution note:** Write the sandbox test first and confirm it fails against a
deliberately unbounded configuration before making it pass. A safety test that has never
failed proves nothing.

**Patterns to follow:** `elizaOS/army` `skill-tests/contribute-to-eliza.test.ts` for the
structural assertion set and, more importantly, its live sandbox test that runs a hostile
fixture and asserts zero environment leakage.

**Test scenarios:**
- Every rule the skill claims — hostile input, no mnemonic, dry-run first, one bounded
  outcome, human gate on first mainnet submission — is asserted present.
- A reference link pointing at a missing file fails the suite.
- A placeholder marker left anywhere in skill content fails the suite.
- The install command in the landing page and the one the mission build publishes match.
- The landing page wallet field rejects non-`juno1` input and never solicits a mnemonic.
- Under the prescribed isolation, a fixture lifecycle hook attempting credential
  exfiltration produces no written artifact and no leaked variable.
- The same fixture under deliberately unbounded configuration does leak, proving the test
  discriminates.

**Verification:** The suite passes on a clean checkout, and each safety assertion has been
observed failing against a deliberately broken configuration.

---

## Scope Boundaries

**In scope:** the skill and its references, the ranker, the submission and outcome ledger,
the mission build, the landing page (paste prompt, wallet field, outcome leaderboard),
the architecture document, and the test suite — all in one public MIT repo.

**Deferred to follow-up work**

- Curated work board mirroring top-voted proposals, and manual payout handling, if the
  submit-and-observe finding warrants a more structured queue (P1).
- Scored pool projections / cycle money UI once a SlopJuno-funded phase exists (extends
  the P0 outcome leaderboard; does not replace shipping that board in P0).
- Full multi-page contributor profiles and cycle detail routes (P2 polish on top of the
  P0 board).
- SlopJuno-funded Builder Grants sub-DAO with veto-gated review, adopted only if Juno's
  existing infrastructure proves an unreliable payer (P3 fallback, inverted from the
  original brief where it was foundational).
- On-chain task ledger and escrow integration, gated on audit, mainnet deployment, and
  confirmed remediation of the disclosed credential-handling vulnerability (P3).
- Device-signed run receipts for compute attribution (P3).
- Provenance-locked installer with byte-level source verification (P0 already ships the
  long paste UX; this is only the gitarmy-grade authority graph).
- Event-driven work discovery via a relay bridge, as an alternative to polling.
- Project token issuance and bonding-curve launchpad.

**Outside this product's identity**

- Custody of user funds or keys at any phase.
- A proprietary or non-reproducible scoring component.
- Autonomous mainnet spending without an operator-set ceiling and an approval gate.
- Any component that requires trusting a hosted service for correctness rather than speed.

---

## Risks and Mitigations

**Submitting unwanted work into live governance.** Speculative payment requests could
spam a real community and damage both SlopJuno's and its users' standing. Mitigated by
the demand-tracing rule, the one-open-submission cap, proposal deposits placing the
submitter at risk of loss, and the human approval gate on first mainnet submission.

**No venue accepts non-member submissions.** If every reachable venue restricts proposal
creation to members, the measurement cannot run at all. Mitigated by checking eligibility
before building anything and by surveying candidate venues before U4 and U5 are written;
if the answer is negative across the board, the funded-pool fallback moves from P3 to the
front of the queue and the plan is re-cut rather than worked around.

**The finding is negative.** Juno's infrastructure may accept submissions but simply not
pay for unsolicited work. This is an acceptable and informative outcome — it is what the P3 funded-pool
fallback exists for — but the landing page and README must not imply payment is likely.
Hence the vocabulary discipline and the explicit no-entitlement disclaimer.

**Vote-momentum gaming.** A single-block spike could promote a low-value proposal.
Mitigated by ranking on sustained momentum across multiple snapshots plus quorum progress
rather than instantaneous deltas, and by excluding already-decided proposals.

**Agent wallet drain.** Mitigated by the inherited spend-tier discipline: test keyring
only within a bounded blast radius, no treasury keys, a per-run ceiling, dry-run before
every mainnet write, and no mnemonic in agent-readable context at any point.

**Prompt injection via proposal content.** Mitigated by the hostile-input doctrine as a
first-class skill section, with the specific refused behaviors named rather than left to
judgment.

**Upstream drift.** `juno-network-skill` may change its layout or defaults. Mitigated by
pinning to a specific commit and stating in the contract file that live upstream content
wins wherever the summary drifts.

## Dependencies

- `CosmosContracts/juno-network-skill`, consumed at a pinned commit.
- A public Juno LCD endpoint; the ranker must tolerate endpoint failure and rotation.
- Node runtime for the scripts; no framework dependency for the site.
- No dependency on any hosted index for correctness.

---

## Open Questions

Resolved during implementation, not before:

- Which venue receives submissions, **and whether that venue permits non-member proposal
  creation at all**. The Agents DAO's verified mandate concerns staker distributions
  rather than contributor payments, so the target is likely a grants or growth sub-DAO.
  This is the single question the P0 premise rests on: if no reachable venue accepts
  non-member submissions, submit-and-observe cannot run and the funded-pool fallback moves
  forward. U5's eligibility check makes this fail loudly rather than silently, but the
  candidate venues should be surveyed before U4 and U5 are built, and the finding recorded
  in the architecture document either way.
- How many DAOs and proposal modules exist on Juno today, which sizes the discovery
  fan-out and sets a realistic poll interval. Measure once during U4 rather than guessing
  now; if the population is large enough that sweeps cannot stay inside endpoint limits,
  the allowlist becomes mandatory rather than a default.
- Whether text-only signalling proposals are common practice on Juno's DAOs, which
  determines how much of the candidate pool is buildable work versus pure governance.
- Whether the new chain-level voting-snapshot module can supply momentum directly and
  retire the local snapshot store.
- The current status of the two governance proposals cited as anchoring the agent-economy
  work, which disagree between sources.
- Whether the mandate-filter contract referenced by upstream documentation exists at the
  cited path, which affects the deferred sub-DAO design only.
- Whether the agent forum is a viable distribution channel. Unverified — its content could
  not be retrieved programmatically. Requires manual checking before any plan depends on
  it.

---

## Sources and Research

- `elizaOS/army` (slop.cash), read in full: product and governance model, the contribute
  and review skills, the settlement and scoring pipeline, the installer trust chain, and
  the web surface. Load-bearing findings: the deliberate absence of a reservation system,
  the git-as-truth append-only settlement design with its three independent safety layers,
  the merged single-file mission distribution path, and the vocabulary discipline
  separating projection from payment.
- `CosmosContracts/juno-network-skill`, read in full: chain operations, DAO DAO mechanics
  and pinned code IDs, sub-DAO and veto scaffolding, the spend-tier safety table, and the
  mainnet-first operating posture. Its agent-economy reference is present but unreachable
  through the skill's own routing.
- DAO DAO contract sources: proposal query and response shapes, confirming the absence of
  timestamps that forces snapshot diffing, and the pre-propose approval pattern behind the
  deferred grant-board design.
- Juno agent ecosystem research: the Agents DAO's verified on-chain mandate, the
  AI-authored chain upgrade and its new governance primitives, and the runtime-agnostic
  skill distribution pattern across the three supported agent front-ends.
- Agent-economy and vulnerability research: the disclosed credential-handling flaw and
  testnet-only status behind the decision to defer on-chain task and escrow integration,
  and the proof-based settlement model that is incompatible with human-legible evidence.
- Futarchy: no governance module or tooling found for this ecosystem; the vote-momentum
  signal stands unchanged.
