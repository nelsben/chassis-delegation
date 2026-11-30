# Findings: replaying the adaptive pick rule over this repo's ledger

Run on 2026-11-29 (local; 2026-11-30T04:09Z) against this repo's ledger: `.delegation/ledger.jsonl` in the folder above the `.git` that `git rev-parse --path-format=absolute --git-common-dir` prints. Code read: `hooks/lib/adaptive.ts`, `hooks/lib/choice.ts`, `hooks/lib/classof.ts`, `hooks/lib/explore.ts`, `tests/node/adaptive-replay.mjs`, `tests/node/adaptivesim.mjs`, `tests/node/adaptive.node.mjs`, `docs/configuration.md`.

Headline: the replay says `none` for every class, but the cause is not only thin data. `eligible` (`hooks/lib/adaptive.ts:83`) reads the tier on the card's first row, and a tier-down exploratory card runs on tier `economy`, so 44 of the 45 exploratory cards in the ledger are dropped before any test runs (Q1, Q3). With them counted back in, still no pair qualifies, and for two of the three classes with data the rate test cannot be passed under the current exploration cap (Q3).

How to read the commands. Every inline command below is run from the worktree root as `node --no-warnings --import ./tests/node/register.mjs --input-type=module -e '<program>' <ledger>`, read-only, and starts with this prelude (a command may drop the lines it does not use):

~~~js
import fs from "node:fs";
const {cardOutcomes}=await import("./hooks/lib/choice.ts");
const {classOfFiles}=await import("./hooks/lib/classof.ts");
const {wilsonLower,MIN_CARDS,RATE_TOLERANCE}=await import("./hooks/lib/adaptive.ts");
const {readVerdict}=await import("./hooks/lib/attempts.ts");
const {parseCard}=await import("./hooks/lib/dispatch.ts");
const rows=fs.readFileSync(process.argv[1],"utf8").split("\n").filter(Boolean).map(x=>{try{return JSON.parse(x)}catch{return null}}).filter(Boolean);
const files={};for(const n of fs.readdirSync("docs/cards"))if(n.endsWith(".md"))files[n]=fs.readFileSync("docs/cards/"+n,"utf8");
const all=cardOutcomes(rows,undefined,classOfFiles(files));
const elig=c=>{const r=c.first;if(r.tier!==undefined&&r.tier!=="standard"&&r.tier!=="frontier")return false;if(r.effortSource==="card")return false;if((typeof r.tierReason==="string"&&r.tierReason!=="")||(typeof r.effortReason==="string"&&r.effortReason!==""))return false;return true};
const pop=c=>c.explored||elig(c);
const fa=c=>readVerdict(c.first.verdict)==="consistent";
const statsOf=cards=>{const counted=cards.filter(c=>c.counted);if(!counted.length)return;const confirmed=counted.filter(c=>c.confirmed).length;const priced=counted.filter(c=>c.usd!==undefined);const wins=priced.filter(c=>c.confirmed).length;let u,se;if(priced.length>=2&&wins>0){const mean=priced.reduce((s,c)=>s+c.usd,0)/wins;const ss=priced.reduce((s,c)=>s+(c.usd-mean*(c.confirmed?1:0))**2,0);u=mean;se=Math.sqrt(ss/(priced.length-1)/priced.length)/(wins/priced.length)}return{n:counted.length,confirmed,rate:confirmed/counted.length,lb:wilsonLower(confirmed,counted.length),u,se,recentFailed:counted.slice(-10).some(c=>!c.confirmed)}};
~~~

`elig` is `eligible` from `hooks/lib/adaptive.ts:83-89` and `statsOf` repeats `hooks/lib/adaptive.ts:55-79` (the arithmetic is the same; the replay itself is unchanged). `pop` is the corrected population this document introduces in Q1: an explored card is in the population because the draw made it eligible, whatever tier it then ran on. `fa` is the first-attempt result: the card's first attempt-1 row was confirmed, which `statsOf` does not see because a card that a rescue attempt confirms counts as confirmed (`hooks/lib/choice.ts:114-116`).

## Q1

What the replay prints, word for word. The first line's ledger path is replaced by `<ledger>` here.

~~~
ledger <ledger>: 1761 rows, 434 cards with a pair, 45 exploratory, 8 classes
bug/mid: 5 cards (0 exploratory; a pair needs 20) -> none
bug/narrow: 2 cards (0 exploratory; a pair needs 20) -> none
docs/narrow: 11 cards (0 exploratory; a pair needs 20) -> none
feature/mid: 97 cards (16 exploratory; a pair needs 20) -> none
feature/narrow: 228 cards (21 exploratory; a pair needs 20) -> none
feature/wide: 67 cards (7 exploratory; a pair needs 20) -> none
spike/narrow: 7 cards (0 exploratory; a pair needs 20) -> none
test/narrow: 6 cards (0 exploratory; a pair needs 20) -> none
~~~

Command: `node --no-warnings --import ./tests/node/register.mjs tests/node/adaptive-replay.mjs <ledger>` (`tests/node/adaptive-replay.mjs:1-37`), run on 2026-11-29. The ledger's first `at` is 1791089385890 (2026-10-04T04:49:45Z) and its last `at` is 1796011782855 (2026-11-30T04:09:42Z); the command was `node -e` over the parsed rows taking the minimum and maximum `at`. The first exploratory card started on 2026-11-03 (below); this repo sets `explore` to 0.3 (`.chassis-delegation.json:54`).

Cards with a pair that carry no class: 11 of 434 (the 8 classes cover 423). Why: each has no live class on its ledger row and no card file in this worktree's `docs/cards`, so `classOf` (`hooks/lib/classof.ts:19-23`) has nothing to read. Seven rows carry no class at all; four carry the retired class name `feature/large`, which `liveClass` rejects (`hooks/lib/explore.ts:49`, names ending `/small` or `/large`). All 11 have a card file in the main checkout's `docs/cards` that is untracked, so it is not in this worktree. Run with that folder as the second argument, the replay prints the same lines except `feature/wide: 78 cards (8 exploratory; ...)`, so all 11 are `feature/wide` cards. The Q2 to Q6 figures use the worktree's card folder as the brief says; where the 11 would change a figure for `feature/wide` it is noted.

Why every line says `none`, beyond thin data: of 45 exploratory cards, 44 ran on tier `economy` (the tier-down step, `hooks/lib/explore.ts:132`) and one ran `sonnet/low` on tier `standard`. `eligible` returns false for any first row whose `tier` is neither standard nor frontier (`hooks/lib/adaptive.ts:85`), and the row of a tier-down exploratory card says `economy`. The replay's population therefore holds 1 of 45 exploratory cards. Command:

~~~js
// after the prelude
const ex=all.filter(c=>c.explored);
console.log(ex.length, ex.filter(pop).length, ex.filter(elig).length, ex.filter(c=>c.first.tier==="economy").length);
~~~

printed `45 45 1 44`. The simulation that tests the rule never exercises this: its explored rows are effort-down on a frontier class (`tests/node/adaptivesim.mjs:19`) and the hand-built ledger gives the explored rows tier `standard` (`tests/node/adaptive.node.mjs:180-183`), while the real tier-down rows are `economy`.

⚠ Conflict: `docs/configuration.md:57` says the evidence is the class's attempt-1 cards that were eligible to explore, so the explored cards belong in it, while `hooks/lib/adaptive.ts:85` filters on the tier the explored card ran on, which excludes the tier-down ones.

Exploration timeline: 45 exploratory cards, first started 2026-11-03T17:12Z, last 2026-11-30T01:09Z; 27 of the 45 had a confirmed first attempt and all 45 were confirmed by a later attempt (command below, Q3 block).

## Q2

Command (prelude, then):

~~~js
const f=(x,d=2)=>x===undefined?"-":x.toFixed(d);
for(const [label,keep] of [["SHIPPED (eligible)",elig],["CORRECTED (pop)",pop]]){
 console.log("### "+label);
 for(const cls of [...new Set(all.map(c=>c.cls).filter(Boolean))].sort()){
  const el=all.filter(c=>c.cls===cls&&keep(c));
  const own=new Map();for(const c of el)if(!c.explored){const k=c.alias+"/"+c.effort;own.set(k,(own.get(k)||0)+1)}
  const def=[...own.entries()].sort((a,b)=>b[1]-a[1]||a[0].localeCompare(b[0]))[0]?.[0];
  const by=new Map();for(const c of el){const k=c.alias+"/"+c.effort+" ("+c.first.tier+")|"+(c.explored?"candidate":(c.alias+"/"+c.effort===def?"default":"other, not explored"));by.set(k,[...(by.get(k)||[]),c])}
  console.log(cls,all.filter(c=>c.cls===cls).length,"cards,",el.length,"in the population, default",def);
  for(const [k,cs] of [...by.entries()].sort()){const s=statsOf(cs);console.log(k,cs.length,s?.n,s?.confirmed,f(s?.rate),f(s?.lb),f(s?.u),f(s?.se),cs.filter(c=>c.explored).length,s?.recentFailed,cs.filter(fa).length+"/"+cs.length)}
 }
}
~~~

Columns: pair (the tier on the card's first row), role, cards, counted, confirmed, rate (confirmed over counted, the `history` rate), 90% Wilson lower bound, usd per confirmed card (sum of usd over counted cards with usd, over confirmed cards; usd is the card's spawn, resume and review rows, as `cardOutcomes` sums it, `hooks/lib/choice.ts:117`), its standard error, exploratory cards, whether any of the last 10 counted cards failed, and first attempts confirmed over cards. Default = the pair most non-exploratory population cards ran, the rule's own choice (`hooks/lib/adaptive.ts:119-121`); every class's default is `sonnet/medium`. The tables are the CORRECTED population. Under the SHIPPED population the rows are the same except that every `haiku/medium` candidate row below is absent (the one `sonnet/low` card stays) and the class sizes in the population are feature/mid 74, feature/narrow 109, feature/wide 59 (instead of 89, 130, 66).

Classes with no explored pair (the kinds `docs`, `release` and `spike` never explore, `hooks/lib/explore.ts:117`; `bug` and `test` have too few cards to have drawn one):

| class | pair | role | cards | counted | confirmed | rate | lower | usd/confirmed | se | explored | failed in last 10 | first attempt |
|---|---|---|---|---|---|---|---|---|---|---|---|---|
| bug/mid | sonnet/medium (standard) | default | 5 | 5 | 5 | 1.00 | 0.65 | 0.50 | 0.10 | 0 | no | 5/5 |
| bug/narrow | sonnet/medium (standard) | default | 2 | 2 | 2 | 1.00 | 0.43 | 0.67 | 0.32 | 0 | no | 2/2 |
| docs/narrow | sonnet/medium (standard) | default | 9 | 9 | 9 | 1.00 | 0.77 | 0.72 | 0.13 | 0 | no | 8/9 |
| docs/narrow | opus/high (frontier) | other, not explored | 1 | 1 | 1 | 1.00 | 0.27 | - | - | 0 | no | 1/1 |
| spike/narrow | sonnet/medium (standard) | default | 5 | 5 | 5 | 1.00 | 0.65 | 1.51 | 0.40 | 0 | no | 2/5 |
| test/narrow | sonnet/medium (standard) | default | 4 | 4 | 4 | 1.00 | 0.60 | 0.38 | 0.12 | 0 | no | 4/4 |

Classes with explored pairs:

feature/mid (97 cards, 89 in the population; default `sonnet/medium`):

| pair (tier) | role | cards | counted | confirmed | rate | lower | usd/confirmed | se | explored | failed in last 10 | first attempt |
|---|---|---|---|---|---|---|---|---|---|---|---|
| sonnet/medium (standard) | default | 71 | 71 | 71 | 1.00 | 0.96 | 0.70 | 0.05 | 0 | no | 57/71 |
| haiku/medium (economy) | candidate | 15 | 15 | 15 | 1.00 | 0.85 | 0.10 | 0.01 | 15 | no | 8/15 |
| sonnet/low (standard) | candidate | 1 | 1 | 1 | 1.00 | 0.27 | - | - | 1 | no | 0/1 |
| opus/high (frontier) | other, not explored | 2 | 2 | 2 | 1.00 | 0.43 | 4.36 | 0.26 | 0 | no | 2/2 |

feature/narrow (228 cards, 130 in the population; default `sonnet/medium`):

| pair (tier) | role | cards | counted | confirmed | rate | lower | usd/confirmed | se | explored | failed in last 10 | first attempt |
|---|---|---|---|---|---|---|---|---|---|---|---|
| sonnet/medium (standard) | default | 109 | 109 | 109 | 1.00 | 0.98 | 0.51 | 0.03 | 0 | no | 101/109 |
| haiku/medium (economy) | candidate | 21 | 21 | 21 | 1.00 | 0.89 | 0.09 | 0.01 | 21 | no | 13/21 |

feature/wide (67 cards, 66 in the population; default `sonnet/medium`):

| pair (tier) | role | cards | counted | confirmed | rate | lower | usd/confirmed | se | explored | failed in last 10 | first attempt |
|---|---|---|---|---|---|---|---|---|---|---|---|
| sonnet/medium (standard) | default | 53 | 53 | 48 | 0.91 | 0.82 | 1.49 | 0.17 | 0 | no | 36/53 |
| haiku/medium (economy) | candidate | 7 | 7 | 7 | 1.00 | 0.72 | 0.12 | 0.02 | 7 | no | 5/7 |
| opus/high (frontier) | other, not explored | 6 | 6 | 5 | 0.83 | 0.50 | 7.88 | 1.10 | 0 | yes | 4/6 |

With the main checkout's card folder, `feature/wide` has 78 cards: default `sonnet/medium` 61 counted, 56 confirmed (0.92, lower 0.84), first attempt 44/62; `haiku/medium` 8 counted, 8 confirmed (lower 0.75), first attempt 6/8 (command: the same program with that folder in place of `docs/cards`).

The rate hides first-attempt failures. Every explored card ended confirmed (a failed exploratory first attempt does not escalate; attempt 2 runs at the card's own tier and rescues it, `docs/configuration.md:55`), so the rule's rate for every candidate is 1.00, while the first-attempt result of the 45 exploratory cards is 27 of 45 (0.60) against 230 of 277 (0.83) for the default-drawn eligible cards. The 18 failed exploratory first attempts were 10 scope refutes, 1 files refute and 7 no-reports (command: `all.filter(c=>c.explored&&!fa(c))`, grouped by `first.verdict` and `first.firstFailed`; the default-drawn count is `all.filter(c=>!c.explored&&elig(c))`, 277 cards of which 47, or 17%, failed a first attempt). The rescue's cost is in the usd column (the ledger counts an explored card and a default card alike, `hooks/lib/choice.ts:100-112`), so the cost is counted; the lost first attempt and the extra round trip are not.

⚠ Unverified: the usd of the `haiku/medium` cards. Their mean spawn usd since 2026-11-03 is $0.058 against $0.751 for `sonnet` spawns (104 and 107 spawn rows with usd and tokens; command: `rows.filter(r=>r.kind==="spawn"&&r.alias===a&&r.at>=Date.parse("2026-11-03")&&r.usd!==undefined&&r.tokens)`, mean of `usd` and of `tokens`), a ratio of about 13, while the mean `tokens` field is 24 500 against 18 900 per spawn. I could not tell from the code read what `tokens` covers or how `usd` is priced, so I cannot say a 13x gap is real; every cost figure below uses the ledger's `usd` as given.

## Q3

Command (prelude, then), per class in `feature/mid`, `feature/narrow`, `feature/wide`, with `el=all.filter(c=>c.cls===cls&&pop(c))`, default cards `el.filter(c=>!c.explored&&c.alias==="sonnet"&&c.effort==="medium")`, candidate cards `el.filter(c=>c.explored&&c.alias==="haiku"&&c.effort==="medium")`:

~~~js
const d=statsOf(dc), s=statsOf(cc), need=d.rate-RATE_TOLERANCE;
console.log(Math.max(0,MIN_CARDS-s.n), s.lb-need, s.recentFailed, d.u-s.u, (d.u-s.u)/s.se);
let m=0;while(wilsonLower(s.confirmed+m,s.n+m)<need&&m<500)m++;          // all-pass cards still needed for the lower-bound test
let mm=0;while(wilsonLower(s.confirmed+mm-1,s.n+mm)<need&&mm<500)mm++;  // the same with one future failure
console.log(m, mm, wilsonLower(30,30));
~~~

The four tests are `hooks/lib/adaptive.ts:139-142`: n at least `MIN_CARDS` (20), lower bound at least the default's point rate less `RATE_TOLERANCE` (0.05), no failure in the last `RECENT` (10) counted cards, cost gap over one standard error.

| class | candidate | n >= 20 | lower bound against bar | last 10 | cost gap | result |
|---|---|---|---|---|---|---|
| feature/mid | haiku/medium | fails: 15, short by 5 | fails: 0.847 against 0.950 (default rate 1.00), short by 0.103 | passes | passes: $0.60 under, 64 se | fails 2 of 4 |
| feature/narrow | haiku/medium | passes: 21 | fails: 0.886 against 0.950 (default rate 1.00), short by 0.064 | passes | passes: $0.43 under, 29 se | fails 1 of 4 |
| feature/wide | haiku/medium | fails: 7, short by 13 | fails: 0.721 against 0.856 (default rate 0.906), short by 0.134 | passes | passes: $1.37 under, 85 se | fails 2 of 4 |
| feature/mid | sonnet/low | fails: 1, short by 19 | not run (n = 1) | passes | no usd on the card | fails |

No explored pair passes all four tests, so there is no card on which a pair first qualified, and no later default-run cards to cost. The part of the question about a passing pair therefore has no data to answer it; for the pairs that fail, the cards needed and the weeks follow.

Cards needed. The lower-bound test with all-passing future cards:
- feature/mid: 37 more (n = 52 in all) to reach the 0.950 bar, because a 1.00 default needs `n/(n+z²) >= 0.95`, i.e. n >= 52.
- feature/narrow: 31 more (n = 52).
- feature/wide: 10 more (n = 17); the 20-card minimum binds first, 13 more. With one future failure the lower bound needs 22 more.

The exploration cap makes the first two unreachable. Once a class has 30 counted explored cards on the tier-down pair, every further draw goes to the effort-down pair (`hooks/lib/explore.ts:71` and `:139`, `done < TIER_TARGET_CARDS ? tier : effort`). The `haiku/medium` pair can therefore not exceed 30 cards, and 30 passing cards give a lower bound of 0.917 (`wilsonLower(30,30)`), under the 0.950 bar of any class whose default rate is 1.00. `feature/mid` and `feature/narrow` both have a default rate of 1.00 (71 of 71, 109 of 109 counted cards confirmed), so on the data as it stands `haiku/medium` cannot qualify in either class however long the repo explores. It could qualify only if the default's point rate fell to 0.967 or below (0.917 + 0.05), or if the cap or the test changed. `feature/wide` is the one class where the arithmetic can close: 13 more passing `haiku/medium` cards give n = 20 and lower bound 0.881 against a bar of 0.856.

Weeks. Last four full weeks in the ledger (2026-11-02 to 2026-11-29 inclusive, UTC; see Q5): eligible-to-explore cards per week (Q5 definition) were 43 / 4 = 10.75 for mid, 55 / 4 = 13.75 for narrow, 21 / 4 = 5.25 for wide; at the configured `explore` 0.3 that is 3.2, 4.1 and 1.6 candidate-pair draws a week (the observed explored share of eligible cards was 0.37, 0.36 and 0.29, 43 of 126 overall in the four weeks, so 0.3 is a fair figure).
- feature/wide: 13 cards / 1.6 a week = about 8 weeks (to about 2027-01-24 from today), or 22 / 1.6 = about 14 weeks if one more of its candidate cards fails.
- feature/mid: the cap is reached after 15 more cards, about 5 weeks, and the pair stays short of the bar. If the cap were lifted: 37 / 3.2 = about 12 weeks.
- feature/narrow: the cap is reached after 9 more, about 2 weeks; if the cap were lifted: 31 / 4.1 = about 8 weeks.
- With the main checkout's card folder `feature/wide` has `haiku/medium` n = 8 and the default rate 0.918 (bar 0.868), so 12 more cards, about 7.5 weeks; the conclusion is the same.

What the 77 default-run cards of the four weeks would have cost on `haiku/medium`: at the candidate's usd per confirmed card, the 27 mid, 35 narrow and 15 wide default-drawn cards would have cost $2.7, $3.1 and $1.8 (a count times the pair's usd per confirmed card), and the first-attempt gap predicts extra failed first attempts of 27 x (0.803 - 0.533) = 7.3, 35 x (0.927 - 0.619) = 10.8 and 15 x (0.679 - 0.714) = -0.5, about 17.6 in four weeks (4.4 a week), the figures being these classes' first-attempt rates from Q2 (arithmetic on the Q2 table, not a separate command). That is an illustration of what a pass would mean, not a result: no pair passed.

## Q4

Does a gap of two standard errors change Q3? No pair drops out, because none passes today and the cost test is not what stops them. The cost gaps are 64 standard errors (mid), 29 (narrow) and 85 (wide); against the default's usd since 2026-11-03 only, the gaps are 71, 31 and 56 (same command with `dc.filter(c=>c.first.at>=Date.parse("2026-11-03"))`). A bar of two standard errors, or twenty, passes all three. The cost test is `hooks/lib/adaptive.ts:142` (`d.usdPerConfirmed - s.usdPerConfirmed > s.usdSe`); the binding tests are the lower bound and the card count (Q3). A candidate's own standard error is also tiny because its costs are small and close together (0.01 to 0.02 on a mean near 0.10), which is why the cost test cannot be what decides.

## Q5

Window: the last four full weeks of the ledger, 2026-11-02T00:00Z up to 2026-11-30T00:00Z (the ledger ends 2026-11-30T04:09Z, on the first day of a fifth week, so that week is left out). A card belongs to the week its first attempt-1 row started. Worker usd is `cardOutcomes`' card usd (spawn, resume and review rows with a usd that is not approximate, one row per kind, subtask and attempt, `hooks/lib/choice.ts:117`); the 60 review rows sum to $3.28 against $511.74 of spawn usd, so review is about 0.6% of it. Eligible to explore: in the population (`pop`) and a kind other than docs, release or spike (`hooks/lib/explore.ts:117`). Command (prelude, then):

~~~js
const canExplore=c=>pop(c)&&!["docs","release","spike"].includes((c.cls||"feature/x").split("/")[0]);
const W0=Date.parse("2026-11-02T00:00:00Z"),W1=Date.parse("2026-11-30T00:00:00Z");
const win=all.filter(c=>c.first.at>=W0&&c.first.at<W1), sum=a=>a.reduce((s,c)=>s+(c.usd||0),0);
console.log(win.length, sum(win), win.filter(canExplore).length, sum(win.filter(canExplore)));
~~~

Results: 187 cards with $93.98 of worker usd ($23.50 a week); 126 cards eligible to explore with $70.21. The share of the first in the second is 74.7%. The 126 are 43 `feature/mid`, 55 `feature/narrow`, 21 `feature/wide`, 3 `bug/mid` ($1.00) and 4 cards whose class is the retired `feature/large`, counted as feature ($8.37); the rest of the 187 are 4 `docs/narrow` and 6 `spike/narrow` cards, which never explore. Cross-check: summing every spawn, resume and review row with a usd in the window, without deduplication and without the verdict filter, gives $102.04 over 273 rows, 8.6% more than the card figure. Week by week (cards, usd, eligible, eligible explored): 2026-11-02 63, $27.62, 40, 12; 2026-11-09 52, $24.16, 39, 13; 2026-11-16 29, $12.26, 20, 7; 2026-11-23 43, $29.94, 27, 11.

Most that could have been saved: as the rule ships, nothing, because no pair qualifies (Q3). If every class took its cheapest pair, ignoring the failed lower-bound test, the three `feature` classes would all move to `haiku/medium`, the cheapest pair in each (usd per confirmed card $0.10, $0.09 and $0.12, against $0.70, $0.51 and $1.49). The hypothetical is the window's confirmed cards in the class times that pair's usd per confirmed card, against what those cards actually cost (command: per class, `E=win.filter(c=>c.cls===cls&&canExplore(c))`, saving `sum(E) - E.filter(c=>c.counted&&c.confirmed).length * u`, with `u` the `haiku/medium` usd per confirmed card from Q2):

| class | eligible cards | actual usd | all on haiku/medium | difference |
|---|---|---|---|---|
| feature/mid | 43 | $22.77 | $4.34 | $18.43 |
| feature/narrow | 55 | $20.17 | $4.84 | $15.34 |
| feature/wide | 21 | $17.89 | $2.45 | $15.43 |
| total | 119 | $60.83 | $11.63 | $49.20 |

That is the ceiling: $49.20 over four weeks, $12.30 a week, 52.4% of all worker usd ($23.50 a week). It is an upper bound, not a forecast: it assumes the usd of Q2 holds for every card (Unverified, see Q2) and takes no credit for the extra failed first attempts (about 4.4 a week on this window, Q3) beyond the rescue cost already inside the usd figure. Exploration at `explore` 0.3 already takes part of it: the 41 `haiku/medium` exploratory cards of the window cost $3.93 against about $29.7 at the default's usd per confirmed card, a difference of about $25.8 over the four weeks (about $6.45 a week, 27% of worker usd), so the headroom the apply mode could add over the current exploration is below the $12.30 ceiling and well under it in the classes where the explored share is already a third. These figures are the worker's only; the ledger rows read here carry no brain or advisor usd, so a share of total spend cannot be given.

## Q6

Classes with 20 or more cards: `feature/mid` (97), `feature/narrow` (228), `feature/wide` (67). Command (prelude, then): each card's `scope:` entries from `parseCard(...).scope.length` of its file in `docs/cards` (the same file lookup as `classOfFiles`, `hooks/lib/classof.ts:19-23`); a card with no file is left out (none was left out: every card of the three classes has a file in the worktree; the 11 cards without a file belong to no class in this worktree and so to none of the three); halves at the median of the entries, low = entries at or below the median, high = above it:

~~~js
const entries=t=>{const n=Object.keys(files).filter(x=>x.startsWith(t+"-")).sort()[0];if(!n)return undefined;const c=parseCard(files[n]);return "error" in c?undefined:c.scope.length};
const q=(a,p)=>{const s=[...a].sort((x,y)=>x-y);return s[Math.min(s.length-1,Math.floor(p*s.length))]};
const summ=cs=>{const k=cs.filter(c=>c.counted);const conf=k.filter(c=>c.confirmed).length;return [k.length,k.filter(fa).length,conf,k.reduce((s,c)=>s+(c.usd||0),0)/Math.max(1,conf)]};
// per class: pool = default pair only (sonnet/medium, eligible, not explored); also the pool of every card in the class.
// w=pool.filter(c=>entries(c.task)!==undefined); med=q(w.map(c=>entries(c.task)),0.5);
// lo=w.filter(c=>entries(c.task)<=med); hi=w.filter(c=>entries(c.task)>med); usd spread: q(w.map(c=>c.usd),0.1/0.5/0.9)
~~~

The main pool is the default pair's own cards, so the halves are not confounded with the pair. Spread of card usd inside the class on that pool (10th / 50th / 90th percentile; the 90th over the 10th), and the halves:

| class | pool | scope entries (min / median / max) | card usd p10 / p50 / p90 | low half: n, first attempt, usd per confirmed | high half: n, first attempt, usd per confirmed |
|---|---|---|---|---|---|
| feature/mid | default pair, 71 | 5 / 8 / 18 | $0.36 / $0.58 / $1.20 (3.3x) | 38, 0.82, $0.72 | 33, 0.79, $0.68 |
| feature/narrow | default pair, 109 | 2 / 5 / 16 | $0.25 / $0.47 / $0.77 (3.1x) | 56, 0.91, $0.51 | 53, 0.94, $0.52 |
| feature/wide | default pair, 53 | 1 / 9 / 18 | $0.63 / $1.02 / $2.08 (3.3x) | 29, 0.66, $1.33 | 24, 0.71, $1.64 |

Against the difference the pairs make in the same class (Q2, first attempt and usd per confirmed card): mid `sonnet/medium` 0.80 and $0.70 against `haiku/medium` 0.53 and $0.10; narrow 0.93 and $0.51 against 0.62 and $0.09; wide 0.68 and $1.49 against 0.71 and $0.12. The halves differ by at most 3 points of first attempt and 6% of usd in mid and narrow, and by 5 points and 23% in wide; the pairs differ by 27 to 31 points of first attempt and 5 to 12 times in usd in mid and narrow, and 12 times in usd in wide. So the scope-entry count does not split any of the three classes by more than the pairs do, and none is too coarse on that measure. On the pool of every card in the class, mixing every pair (including cards the brain put on the economy tier by hand), the halves differ more but for the pair mix, not the scope: mid 0.73 and $0.75 against 0.76 and $0.53 (64 and 33 cards); narrow 0.95 and $0.20 against 0.87 and $0.40 (152 and 76 cards, a factor of 2 in usd, against a factor of 5.7 between the pairs); wide 0.63 and $1.88 against 0.76 and $1.77 (38 and 29 cards). The spread of 3x between a class's 10th and 90th percentile card is real, but the scope-entry count explains little of it.

⚠ Unverified: other things a class could hide (the module a card touches, how many files change, whether the card is a first of its kind) were not tested; only the scope-entry count the card names was.

## Q7

Is the apply card worth building now? Not as designed. Three findings decide it.

1. As built, the rule cannot see the evidence. `eligible` (`hooks/lib/adaptive.ts:85`) drops 44 of the 45 exploratory cards (Q1), so no pair could ever be suggested for the tier-down pair, and the replay's `none` says nothing about whether the pair is good. A would-have-applied log built on `suggest` would log nothing for those cards for the same reason.
2. With that corrected, no explored pair qualifies (Q3), and for `feature/mid` and `feature/narrow` it cannot under the current design: a default rate of 1.00 needs 52 all-passing cards in the pair and the exploration stops giving the pair cards at 30. `feature/wide`, the class where the saving per card is largest ($1.49 against $0.12 per confirmed card) is the only class that could qualify, in about 8 weeks, from 7 candidate cards today (13 more needed).
3. The ceiling is not small ($12.30 a week of $23.50, Q5) but it rests on a usd figure for `haiku/medium` I could not verify (Q2), on a lower bound that today sees none of the 40% first-attempt failures (18 of 45 exploratory first attempts failed against 17% for the default, Q2), and the failures are mostly scope refutes and no-reports, which are harness-detectable reporting and brief defects as much as quality ones. A mode that moves every first attempt of a class to the cheaper pair would raise the number of rescues without the rule seeing it.

Verdict: adapt

Build apply only after these changes, and with this bar:
- Fix `eligible` so an exploratory card is in the population whatever tier it ran on (`pop` above), with a test that uses real tier-down rows (tier `economy`, `explore: true`, `exploreFrom: sonnet/medium`).
- Settle the rate test against the exploration cap. Either let the pair that is being tested keep receiving draws until it qualifies or fails (a cap above 52 cards if the default's rate stays at 1.00), or change the test to compare the pair's lower bound with the default's lower bound, or add a non-inferiority margin that a 30-card all-pass pair can meet. The cost test needs no change: it is not binding at one standard error or at two (Q4).
- Put the first-attempt result and the rescue count beside the card rate in the suggestion line and in the would-have-applied log, so an apply decision sees the 17% against 40% failure gap that the card rate hides.
- Confirm the `haiku` usd (Q2), and the effect of 4 to 5 more failed first attempts a week on the brain's round trips.
- The bar for building: at least one class where a candidate pair has 20 or more counted cards, passes all four tests on the corrected population and the corrected rate test, and whose first-attempt failures do not exceed the default's by more than the margin the owner picks (the data say 0.31 today in narrow and 0.27 in mid, and none in wide).
- Run the replay again on or after 2027-01-25, eight weeks from today, when `feature/wide` should hold about 20 `haiku/medium` cards at `explore` 0.3 (Q3), and on the then-current ledger and card folder (with the 11 untracked card files of `feature/wide` added to the tracked cards, so the class counts do not depend on which checkout is used).

Keep `explore` at 0.3 and the word `apply` reserved until then: exploration is the only source of the evidence (it already takes about $6.45 of the weekly spend off, Q5), and `apply` is refused today with a line saying it is not shipped, which stays true.

## Decisions this implies

- Cut a bug card first: `eligible` in `hooks/lib/adaptive.ts` counts a tier-down exploratory card by the economy tier it ran on; count it by the draw, and add a test with real tier-down rows (the simulation and the hand-built ledger use only effort-down and tier `standard` rows).
- Cut a design card, owner's call, for the rate test against the exploration cap: let the tested pair keep receiving draws past 30 cards, or compare lower bounds, or add a margin; the cost test stays as it is.
- Cut a card to put first-attempt failures and rescues beside the card rate in the suggestion line and in the already-carded would-have-applied log.
- Cut a small spike or check on how `usd` is priced for `haiku` spawns, before any cost figure is trusted for a decision.
- Fold the 11 untracked card files of `feature/wide` into the tracked cards so the replay's class counts do not depend on the checkout it runs in.
- Hold the already-carded apply-mode card and the cost-test card; do not drop them. Re-run this replay on or after 2027-01-25.
- Drop nothing: keep `explore` at 0.3 and `adaptive: apply` reserved.
