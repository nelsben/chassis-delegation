# MOD-602 findings: which code paths are redundant or unused, and what removing each would free

How this was counted. Bytes are UTF-8 bytes of the source lines a declaration spans, counted by a throwaway script (a leading comment block plus the declaration, to the line before the next top-level statement; `hooks/register.ts` declarations by indent and bracket closers). A span can be off by a few lines where a declaration holds a column-0 template string; the totals are counts, not estimates, and the ceiling reading is `wc -c hooks/register.ts` = 716,083 against 720,000 (`hooks/register.ts:1`, the file as it stands at commit c02881f). The ledger is the one repo ledger file (2,337 rows, `at` from 1791089385890 to 1796823670841). It covers this repo only: a count of zero is evidence that this repo never used a path, not that no one does. Ledger text is not quoted; only counts and kinds are.

The `register.ts` ceiling matters; `hooks/lib/` bytes do not count toward it. So the useful result is how many bytes a removal frees in `hooks/register.ts`, and that number is small for what is dead (Q1, Q2) and large only for features a user can see (Q3, Q4, Q8).

Open cards on this ground, not proposed again here: the engine floor in the manifest with removal of older-engine paths behind it (held by the owner), and dropping a repeated hand-back delivery (parked behind a probe). Q5 and Q4 touch the first.

## Q1

Search run: for each `hooks/lib/*.ts` and `.tsx` file, every top-level declaration (`export function|const|let|type|interface|class|enum`) was listed. Every `import`/`export ... from` statement under `hooks/` and `tests/` was parsed (multi-line braces, `as` renames, `import * as ns` with `ns.name`, comments inside the braces dropped) and resolved to the lib file it names. An export is "imported by no other hooks file" when no file under `hooks/` other than its own imports it. A name used in its own file by spread (`...name`) or a plain call counts as an own-file reference. Dynamic `import()` and `$[name]` lookups: none exist for lib names (`grep -n "import \* as\|import(" hooks/register.ts hooks/lib/*.ts` prints nothing for the lib files), so no name is reached through a string.

Result: 560 exported names are imported by no other hooks file (210,713 bytes). They fall in two groups.

(a) 37 names have no reference even inside their own file after the definition: nothing in `hooks/` reads them. Together 13,435 bytes, all in `hooks/lib/`, none in `hooks/register.ts`. Sorted largest first:

| Name | File:lines | Bytes | Kind | Test imports it |
|---|---|---|---|---|
| `bandLines` | `hooks/lib/dashboard.ts:61-94` | 1906 | function | yes (2) |
| `applyMetric` | `hooks/lib/metrics.ts:100-129` | 1495 | function | yes (2) |
| `heldRun` | `hooks/lib/adaptive.ts:202-223` | 1445 | function | yes (2) |
| `decisionText` | `hooks/lib/dashboard.ts:37-47` | 661 | function | yes (2) |
| `isFalseRefute` | `hooks/lib/metrics.ts:131-140` | 617 | function | yes (2) |
| `classOfFiles` | `hooks/lib/classof.ts:13-23` | 607 | function | yes (2) |
| `STATUS_TOOL` | `hooks/lib/dashboard.ts:293-304` | 606 | const | yes (1) |
| `statusToolText` | `hooks/lib/dashboard.ts:312-320` | 564 | function | yes (1) |
| `manifestDefaults` | `hooks/lib/configcmd.ts:29-40` | 517 | function | yes (1) |
| `resourceOverlapRefusal` | `hooks/lib/dispatch.ts:414-416` | 446 | const | yes (1) |
| `resourceOverlapWarning` | `hooks/lib/dispatch.ts:418-420` | 323 | const | yes (1) |
| `noteSession` | `hooks/lib/metrics.ts:147-151` | 322 | function | yes (1) |
| `alreadyQueuedPart` | `hooks/lib/scheduler.ts:103-104` | 275 | const | yes (2) |
| `adaptiveMode` | `hooks/lib/adaptive.ts:20-21` | 268 | const | yes (2) |
| `sharedResource` | `hooks/lib/brief.ts:453-454` | 254 | const | yes (1) |
| `scopeInsideForbid` | `hooks/lib/brief.ts:420-422` | 238 | const | yes (1) |
| `checkGateCommand` | `hooks/lib/allow.ts:390-394` | 234 | function | yes (1) |
| `lastSessions` | `hooks/lib/metrics.ts:155-157` | 232 | const | yes (1) |
| `noRepoVerdictText` | `hooks/lib/norepo.ts:570-572` | 228 | const | yes (2) |
| `isRepoField` | `hooks/lib/configeff.ts:17-18` | 225 | const | no |
| `owedFrom` | `hooks/lib/compaction.ts:53-55` | 214 | function | no |
| `isWorkPresentDeny` | `hooks/lib/verify.ts:229-230` | 189 | const | yes (1) |
| `dequeue` | `hooks/lib/scheduler.ts:129-132` | 182 | function | yes (1) |
| `parseMaxWorkers` | `hooks/lib/scheduler.ts:21-21` | 149 | const | yes (1) |
| `DISPATCH_TOOL_NAME` | `hooks/lib/dispatch.ts:795-796` | 134 | const | yes (1) |
| `VERDICT_TOOL_NAME` | `hooks/lib/verdicttool.ts:22-23` | 132 | const | yes (4) |
| `STATUS_TOOL_NAME` | `hooks/lib/dashboard.ts:306-307` | 130 | const | yes (1) |
| `STORE_CAP_BYTES` | `hooks/lib/retention.ts:8-9` | 122 | const | no |
| `CONFIG_PREFIX` | `hooks/lib/configcmd.ts:13-14` | 119 | const | no |
| `CLEAR_COLUMNS` | `hooks/lib/dashboard.ts:54-55` | 96 | const | no |
| `totalTokens` | `hooks/lib/cost.ts:141-141` | 92 | const | no |
| `SURFACE` | `hooks/lib/live.ts:133-133` | 85 | const | no |
| `maxTier` | `hooks/lib/tier.ts:99-99` | 80 | const | no |
| `DELEGATE_MODES` | `hooks/lib/brain.ts:205-205` | 79 | const | no |
| `RULES_WORDS` | `hooks/lib/rules.ts:5-5` | 65 | const | no |
| `CARD_TOOL_NAME` | `hooks/lib/card.ts:143-143` | 62 | const | no |
| `fillFiles` | `hooks/lib/gates.ts:116-116` | 42 | const | yes (1) |

Checks for names built or reached another way: each of the 37 was searched as a whole word in `hooks/` outside its definition line and as a quoted string in `hooks/` and `docs/` (`grep -rwn NAME hooks`, `grep -rn "'NAME\|\"NAME" hooks docs`): no hit except `DISPATCH_TOOL_NAME`, which is named in a comment at `hooks/register.ts:12271` ("written out so the validator reads it"), and `totalTokens`, a property read of the same word at `hooks/register.ts:11868` (a different thing). The tool names these constants hold are written as literals at `hooks/register.ts:12273` and following.

(b) 523 names (197,278 bytes) are exported but used inside their own file; a test or nothing else imports them. 395 of them (105,062 bytes) have no test importer either, so the `export` keyword is the only thing the name does outside the file. Dropping the `export` frees 7 bytes each, not their bodies, so these are not removal candidates. 177 are types or interfaces (45,765 bytes), erased at build time. The 30 largest:

| Name | File:lines | Bytes | Own-file refs | Test imports it |
|---|---|---|---|---|
| `cardFromFields` | `hooks/lib/card.ts:219-371` | 11256 | 3 | yes (4) |
| `outsideClaim` | `hooks/lib/norepo.ts:315-383` | 5465 | 1 | yes (3) |
| `worktreeRows` | `hooks/lib/live.ts:213-292` | 4337 | 1 | yes (2) |
| `redClaim` | `hooks/lib/verify-native.ts:630-671` | 3194 | 2 | yes (1) |
| `CONFIG_TEMPLATE` | `hooks/lib/init.ts:107-138` | 3084 | 1 | yes (2) |
| `inEffect` | `hooks/lib/configcmd.ts:170-220` | 2352 | 1 | yes (1) |
| `NativeInput` | `hooks/lib/verify-native.ts:75-112` | 2298 | 1 | yes (2) |
| `valueFor` | `hooks/lib/configcmd.ts:391-426` | 2289 | 2 | no |
| `REMINDERS` | `hooks/lib/reminders.ts:16-29` | 2280 | 2 | no |
| `parseFields` | `hooks/lib/brief.ts:76-130` | 2141 | 2 | no |
| `filesClaim` | `hooks/lib/verify-native.ts:392-422` | 1865 | 3 | yes (1) |
| `NativeIo` | `hooks/lib/verify-native.ts:50-73` | 1741 | 2 | yes (2) |
| `ledgerRowKey` | `hooks/lib/attempts.ts:414-436` | 1737 | 2 | yes (1) |
| `timeoutRerun` | `hooks/lib/verify-native.ts:741-763` | 1649 | 1 | yes (1) |
| `shownValue` | `hooks/lib/configcmd.ts:124-164` | 1635 | 4 | yes (1) |
| `subtractDelta` | `hooks/lib/verify-native.ts:493-530` | 1535 | 1 | yes (2) |
| `gateFailures` | `hooks/lib/verify-native.ts:688-730` | 1512 | 3 | yes (1) |
| `mergeRejudged` | `hooks/lib/cleanstop.ts:210-231` | 1417 | 2 | no |
| `artefactsClaim` | `hooks/lib/norepo.ts:447-468` | 1399 | 1 | yes (1) |
| `parseFrontmatter` | `hooks/lib/dispatch.ts:131-160` | 1377 | 1 | no |
| `configShow` | `hooks/lib/configcmd.ts:265-284` | 1325 | 1 | yes (1) |
| `CardCtx` | `hooks/lib/card.ts:24-44` | 1263 | 2 | yes (4) |
| `walkAncestors` | `hooks/lib/mergecmd.ts:701-714` | 1227 | 2 | no |
| `renderSections` | `hooks/lib/dispatch.ts:372-388` | 1190 | 1 | yes (2) |
| `malformedReportDetail` | `hooks/lib/verify-native.ts:121-137` | 1156 | 1 | no |
| `detectGateIn` | `hooks/lib/targets.ts:18-45` | 1128 | 1 | no |
| `globToRegExp` | `hooks/lib/norepo.ts:49-79` | 1112 | 1 | no |
| `amendClauses` | `hooks/lib/quiet.ts:67-89` | 1094 | 1 | yes (1) |
| `parseTyped` | `hooks/lib/configcmd.ts:327-346` | 1079 | 3 | no |
| `ReviewVars` | `hooks/lib/review.ts:292-318` | 1019 | 1 | no |

Whole files: every one of the 99 files in `hooks/lib/` is imported by `hooks/register.ts` or another lib file (`for f in hooks/lib/*; grep -lE "from '\./(lib/)?<base>(\.js)?'" ...` printed no unimported file), so no whole lib file is dead.

## Q2

Search run over `hooks/register.ts` (the declaration regex and reference counting described at the top): every `function`, `const`/`let`/`var`, `type` and `interface` declaration at any indent (3,283 declarations, 617 at top level, 694,157 bytes at top level) was listed; references were counted as whole-word matches in the file after stripping `//` and block comments, minus the definition itself, and again on the raw text. Names declared more than once in different scopes (362 names, mostly locals such as `res`) were checked separately: none has a total count that equals its declaration count.

Result: one definition has no reference besides itself, raw or code:

| Name | File:lines | Bytes | References |
|---|---|---|---|
| `issueIsOpen` | `hooks/register.ts:5921-5923` (comment at 5920) | 280 | 0 |

Its only call into `viewIssue` (`hooks/register.ts:5922`; `viewIssue` is defined at 5897) leaves `viewIssue` still used at 5526, 6009, 6024. No test names it (`grep -rn issueIsOpen tests hooks` prints only the definition).

Hook handlers: all 37 handlers are inline `on('<event>', ...)` arguments inside `register` (`hooks/register.ts:11554`, handlers from 11581 to 12484), so none is a named declaration that could lack a reference; each is registered once per event/filter and none is empty. No handler is a candidate on this evidence.

The next smallest group, definitions referenced exactly once (the call site is their only use), is a size list rather than a dead list; the largest are `finalizeOnce` (`hooks/register.ts:7728-8130`, 27,827 bytes), `mergePrepare` (4139-4443, 19,745), `runCardBody` (10292-10453, 9,972), `planWith` (5948-6115, 9,910) and `mergeFinish` (4445-4531, 8,393). They are listed because a move-out (not a removal) of any of them into `hooks/lib/` frees `register.ts` bytes without a user-visible change, and that is a refactor, outside this card's removals, so it appears only in Q8's closing line.

## Q3

Method. The option list is `hooks/lib/configtable.ts:20-67` (48 rows; `docs/configuration.md` documents the same set). For each option the script counted lines in `hooks/register.ts` naming it, mapped each line to its enclosing top-level function and summed those functions' bytes (an upper bound: a function that merely reads the option counts whole; the code that runs only when the option is set is the smaller part of it), and listed the lib files, outside the config plumbing files (`configtable`, `configeff`, `repoconfig`, `configcmd`, `init`, `setup`, `update`, `regtypes`, `regconst`), that name it. "Unreached by default" is read from the default column of the table. Ledger columns are counts of rows carrying a field that the option shapes; the ledger records no row for most options, which is stated, not guessed. Sorted by the bytes column, largest first.

| Option | Default | reg.ts lines naming it | Bytes of top-level register.ts functions naming it (upper bound) | Lib files naming it (outside the config plumbing) | Gated code unreached by default? | Ledger use in this repo |
|---|---|---|---|---|---|---|
| `review` | 'on' | 135 | 214156 | 23 (advisor.ts, attempts.ts, choice.ts, cleanstop.ts, ...) | no: runs by default | 190 review rows |
| `cardDir` | '' | 62 | 165563 | 4 (allow.ts, brain.ts, dispatch.ts, targets.ts) | yes: default leaves it off/empty | not recorded |
| `baseRef` | '' | 46 | 154603 | 7 (allow.ts, dispatch.ts, mergecmd.ts, review.ts, ...) | yes: default leaves it off/empty | not recorded |
| `tierMap` | '' | 14 | 129508 | 2 (review.ts, tier.ts) | yes: default leaves it off/empty | 1413 rows carry tier |
| `wakeOnVerdict` | false | 6 | 100878 | 0 | yes: default leaves it off/empty | not recorded |
| `gateMap` | '' | 28 | 98330 | 9 (allow.ts, card.ts, gaterun.ts, gates.ts, ...) | yes: default leaves it off/empty | 181 rows carry gates; 728 carry reportGate |
| `explore` | 0.2 | 20 | 92502 | 10 (adaptive.ts, attempts.ts, card.ts, choice.ts, ...) | no: runs by default | 128 rows carry explore |
| `effortByTier` | '' | 8 | 65799 | 1 (tier.ts) | yes: default leaves it off/empty | 605 rows carry effort |
| `mergeCheckMap` | '' | 5 | 64722 | 2 (card.ts, targets.ts) | yes: default leaves it off/empty | not recorded |
| `domains` | '' | 13 | 63804 | 5 (allow.ts, card.ts, dispatch.ts, targets.ts, ...) | yes: default leaves it off/empty | not recorded |
| `briefDir` | '' | 14 | 63755 | 1 (dispatch.ts) | yes: default leaves it off/empty | not recorded |
| `delegateOnly` | 'warn' | 9 | 62497 | 2 (brain.ts, compaction.ts) | no: runs by default | not recorded |
| `gitGuard` | true | 4 | 61504 | 0 | no: runs by default | not recorded |
| `guardBranches` | 'main,master' | 4 | 61504 | 0 | no: runs by default | not recorded |
| `gateTimeoutMinutes` | 30 | 7 | 61403 | 2 (gaterun.ts, verify-native.ts) | no: runs by default | not recorded |
| `allowFable` | false | 6 | 60483 | 2 (review.ts, tier.ts) | yes: default leaves it off/empty | not recorded |
| `dashboardBand` | false | 2 | 58523 | 0 | yes: default leaves it off/empty | not recorded |
| `spendByTier` | '' | 4 | 55388 | 3 (card.ts, cost.ts, targets.ts) | yes: default leaves it off/empty | 472 rows carry spend |
| `worktreeRoot` | '' | 8 | 54639 | 4 (allow.ts, dispatch.ts, live.ts, paths.ts) | yes: default leaves it off/empty | not recorded |
| `ignore` | '' | 9 | 53938 | 5 (allow.ts, brief.ts, dispatch.ts, norepo.ts, ...) | yes: default leaves it off/empty | not recorded |
| `agentTypes` | '' | 5 | 49957 | 0 | yes: default leaves it off/empty | 472 rows carry subagentType |
| `workerSpawn` | 'mod' | 6 | 44614 | 3 (attempts.ts, reviewspawn.ts, scheduler.ts) | no: runs by default | 124 spawn rows startedBy mod; no spawn row says brain |
| `statusMap` | '' | 4 | 42928 | 1 (statusmap.ts) | yes: default leaves it off/empty | not recorded |
| `briefLocal` | '' | 3 | 42351 | 5 (allow.ts, brieflocal.ts, card.ts, dispatch.ts, ...) | yes: default leaves it off/empty | not recorded |
| `briefExtra` | '' | 2 | 42117 | 2 (dispatch.ts, targets.ts) | yes: default leaves it off/empty | not recorded |
| `redact` | '' | 19 | 40931 | 3 (cleanstop.ts, findings.ts, redact.ts) | yes: default leaves it off/empty | not recorded |
| `reviewSpawn` | 'brain' | 9 | 37965 | 2 (reviewspawn.ts, targets.ts) | no: runs by default | this repo sets mod; 124 spawn rows startedBy mod (both spawn options) |
| `project` | '' | 24 | 32498 | 5 (allow.ts, cleanstop.ts, ghguard.ts, land.ts, ...) | yes: default leaves it off/empty | not recorded |
| `adaptive` | 'suggest' | 7 | 22185 | 3 (adaptive.ts, attempts.ts, storeloss.ts) | no: runs by default | 71 rows carry wouldApply (all none) |
| `maxEffort` | 'high' | 9 | 17732 | 3 (choice.ts, explore.ts, tier.ts) | no: runs by default | 605 rows carry effort (cap not recorded) |
| `ledgerFile` | true | 6 | 14535 | 0 | no: runs by default | not recorded |
| `classifierSecondOpinion` | true | 2 | 13821 | 0 | no: runs by default | 269 rows carry classifierTier |
| `maxWorkers` | 0 | 8 | 11932 | 1 (scheduler.ts) | yes: default leaves it off/empty | not recorded (this repo sets 5) |
| `maxWorkersByTier` | '' | 7 | 11932 | 1 (scheduler.ts) | yes: default leaves it off/empty | not recorded |
| `lessonProposals` | 'off' | 4 | 11099 | 2 (lessons.ts, review.ts) | yes: default leaves it off/empty | 0 lesson rows |
| `scopeAmends` | 'apply' | 4 | 10270 | 3 (brief.ts, dispatch.ts, verify.ts) | no: runs by default | not recorded |
| `readyFallbackMinutes` | 10 | 5 | 9361 | 2 (attempts.ts, scheduler.ts) | no: runs by default | not recorded |
| `autoDebrief` | true | 4 | 8943 | 0 | no: runs by default | not recorded |
| `applyAmends` | true | 3 | 8100 | 2 (quiet.ts, verify.ts) | no: runs by default | not recorded |
| `postFindings` | 'ask' | 5 | 8023 | 1 (findings.ts) | no: runs by default | not recorded |
| `debriefAgent` | 'general-purpose' | 2 | 7619 | 0 | no: runs by default | not recorded |
| `verdictVerbosity` | 'line' | 3 | 5991 | 0 | no: runs by default | not recorded |
| `debriefMode` | 'notes' | 2 | 5607 | 0 | no: runs by default | not recorded |
| `debriefMinNewLines` | 25 | 2 | 5607 | 0 | no: runs by default | not recorded |
| `debriefMinEvents` | 5 | 2 | 5607 | 0 | no: runs by default | not recorded |
| `waitStallMin` | 20 | 2 | 5248 | 1 (waitstate.ts) | no: runs by default | not recorded |
| `debriefIdleMinutes` | 20 | 2 | 4148 | 0 | no: runs by default | not recorded |
| `debriefCooldownHours` | 6 | 1 | 3849 | 0 | no: runs by default | not recorded |

Two readings from the table. The options whose default leaves their code unreached and whose code is dedicated (not a flag on a shared function) are `lessonProposals` (off; `hooks/register.ts:5150-5174` `runLesson` 1,943 bytes, `lessonAskFor` 5205-5213 906, the `lesson` ledger writes at 5195 and 5221-5241 inside `finalizeReview` and `hooks/lib/lessons.ts`, 10,674 bytes; 0 `lesson` rows in the ledger), `dashboardBand` (off; the band is drawn at `hooks/register.ts:12372-12388`, `hooks/lib/band.tsx` 3,495 bytes), `wakeOnVerdict` (off; `wakeBrain` 2864-2874, 1,081 bytes, not recorded in the ledger), `adaptive` set to `off`/`suggest` (suggest by default, so reached), and `reviewSpawn: mod`/`workerSpawn: brain` (the non-default side of each, see Q4). The rest of the table is code every session reaches.

Subcommands of `/delegation` (the dispatcher is `hooks/register.ts:12276-12346`), each with the handler's bytes in `register.ts`, the lib file it leans on, and whether the default reaches it. Sorted by handler bytes, largest first. "Ledger" is the count of rows the command writes; where a command writes no ledger row, it says not recorded.

| Subcommand | Handler (`hooks/register.ts:`) | Handler bytes | Lib | Reached by default? | Ledger |
|---|---|---|---|---|---|
| `tree reconcile` | `reconcileWith` 5699-5880 | 13,504 | `reconcile.ts` 20,218 | only when run | not recorded |
| `tree import` | `treeImportWith` 6123-6256 | 7,181 | `landtree.ts` 12,535 | only when run | not recorded |
| `land` | `runLand`/`landWith` 5472-5581 | 7,026 (+498) | `land.ts` 25,364, `landsweep.ts` 5,664 | only when run (also nudged: 55 `landNudge` reminder rows) | not recorded |
| `setup` | `runSetup` 10131-10199 | 3,299 | `setup.ts` 21,084 | only when run | not recorded |
| `statusReport` (empty arg, `status`) | 10485-10520 | 2,981 | `status.ts` | yes (the empty arg) | not recorded |
| `debrief` (+ `ingest`, `apply`, `post`) | 4942-4963, 4969-4996, 5408-5438, 5003-5011; `postCore` 5018-5143 | 1,510 + 2,198 + 2,542 + 646 (+7,871 for `postCore`) | `debriefcheck.ts` 14,319, `debriefdir.ts` 2,149, `redact.ts` 6,097, `findings.ts` 5,044 | `debrief` command only when run; `autoDebrief` (default on) reaches `maybeDebrief` 4801-4838 | not recorded |
| `work` (+ `refresh`, `text`) | `workData` 5621-5684; branch at 12299-12323 | 4,340 (+1,158 branch) | `work.ts` 34,055, `workpane.tsx` 44,034 | only when run | not recorded |
| `update` | `runUpdate` 10736-10818 | 3,910 | `update.ts` 12,175 | only when run | not recorded |
| `config` | `runConfig` 10675-10733 | 2,778 | `configcmd.ts` 26,321 | only when run | not recorded |
| `waiting` (+ `--pass`) | `waitingAnswer` 3332-3337, `waitingPass` 3352-3392 | 536 + 2,144 | `waiting.ts` 7,688, `waitpass.ts` 6,385 | only when run | not recorded |
| `lesson` | `runLesson` 5150-5174 | 1,943 | `lessons.ts` 10,674 | only when run | 0 `lesson` rows |
| `tree <n>` | `treeWith` 5584-5615 | 1,990 | `tree.ts` 7,453 | only when run | not recorded |
| `accept` | `acceptTask` 3823-3841 | 1,533 | `attempts.ts` | only when run | 359 `accept` rows (344 `how` merged, 15 accepted) |
| `dashboard` | branch 12324-12343 | 936 | `dashboard.ts` 14,401, `live.ts` 28,340, `pane.tsx` 11,609 | only when run | not recorded |
| `setaside` | `setAsideTask` 3811-3816 | 507 | `attempts.ts` | only when run | 0 rows with a set-aside `how` |
| `merge` | `runMerge` 4001-4009 (`mergePrepare` 4139-4443, `mergeFinish` 4445-4531 are shared with the tool) | 343 | `mergecmd.ts` 46,826 | only when run | 470 `merged` rows (43 route tool, 17 patch, 10 card) |
| `init` | stub 12278 | 156 | none | only when run | not recorded |
| `/dispatch` | `runDispatch` 9272-9278 (`dispatchBody` shared) | 1,848 | `dispatch.ts` 53,625 | only when run | 656 `spawn` rows (472 more have event spawn and no kind) |

Registered tools (nine, `hooks/register.ts:12179-12219`; the registration blocks together are 3,588 bytes, the `tool.call` doors 12273 and 12347-12357 together 1,455 bytes): `dispatch` (shares `runDispatch`), `verdict` (`runVerdictSafe` 8596-8615, 1,065 bytes; verdict rows: 942 rows carry a verdict), `card` (`runCard` 10287-10291, 370 bytes), `setup` (`runSetup`), `merge` (`runMerge`; 43 merged rows by route tool), `land` (`landWith` 7,026), `land_plan` (`planWith` 5948-6115, 9,910 bytes), `tree_import` (`treeImportWith` 7,181), `tree` (`treeWith` 1,990 plus `reconcileWith` 13,504 when `reconcile` is true, `hooks/register.ts:12359-12367`). Each tool except `land_plan`, `tree_import` and `card` has a command twin that calls the same function ("two doors, one function", `hooks/register.ts:12269`), so the second door's own cost is its `on(...)` line plus its registration (about 180 to 450 bytes each). Whether `land`, `land_plan`, `tree_import`, `tree` and `card` were used: the ledger holds no row for them, so this repo's ledger neither shows nor rules out use (⚠ Unverified: any use count for these five, because they leave no ledger row).

## Q4

Jobs the mod does two ways. Each row: the two paths, which is the default, which is documented, what the lesser path costs in `hooks/register.ts` and `hooks/lib/` bytes, what a user of it would lose. Sorted by the lesser path's bytes, largest first.

| Job | Default path | Lesser path | Lesser path bytes | User of the lesser path loses |
|---|---|---|---|---|
| Starting a worker | the mod starts it (`workerSpawn: mod`, `hooks/lib/configtable.ts:38`; `workerByMod` `hooks/register.ts:7597-7599`, `armModStart` 2521-2531, `spawnSelf` 11473-11500) | the brain makes the Agent call from dispatch's answer (`workerSpawn: brain`; `spawnBlock` `hooks/lib/dispatch.ts:767`; the `agent.spawn` hook `decideSpawn` `hooks/register.ts:10989-11235`, 14,353 bytes, which serves both) | not separable: `decideSpawn` serves both; `spawnBlock` and `spawnCall` in `dispatch.ts:749-767` are about 1,100 bytes | the brain's own view of the worker's prompt; on engines below 2.1.332 the brain path is the only path (`hooks/lib/reviewspawn.ts:7`, `hooks/lib/scheduler.ts:201-210`); held with the engine floor |
| Starting a reviewer | brain (`reviewSpawn: brain`, `hooks/lib/configtable.ts:36`; this repo sets mod, `.chassis-delegation.json` in the main checkout) | mod (`reviewByMod` `hooks/register.ts:7593-7595`, `mirrorVerifyReview` 7550-7560, `hooks/lib/reviewspawn.ts` 8,340 bytes) | 1,333 + 260 in `register.ts` (+ shared `finalizeReview` 6,344); 8,340 in lib | with mod: nothing lost on 2.1.332 or later; the brain default is the lesser-used path in this repo (all 124 rows with `startedBy` say mod) |
| Closing a passed card | retire by itself when its sha is an ancestor of the target or its patch id is (`docs/guide.md:66`; 344 of 359 `accept` rows say merged) | `/delegation accept` (15 rows say accepted) and `/delegation setaside` (0 rows) by hand (`docs/guide.md:67-69`; `acceptTask` `hooks/register.ts:3823-3841`, `setAsideTask` 3811-3816) | 1,533 + 507 | closing a card whose work is not on the target: accept records it by hand; nothing else does |
| Viewing live work | the pane (`/delegation dashboard`, `/delegation work`) | the same view as text: `dashboardText` in `hooks/lib/live.ts`, `workText` in `hooks/lib/work.ts`; branches at `hooks/register.ts:12299-12343` | text branches about 600 of the 2,094 bytes in those two branches (⚠ Unverified: the exact text-only share, because the pane open and text return are in the same branch) | a screen that places no mod panes (an older VS Code extension, `hooks/register.ts:12335`) would have no view; the text form is the fallback |
| Two panes, overlapping content | Work pane (`hooks/lib/workpane.tsx`, 44,034 bytes, `hooks/lib/work.ts` 34,055) | Delegation pane (`hooks/lib/pane.tsx` 11,609, `dashboard.ts` 14,401, `live.ts` 28,340, `band.tsx` 3,495) | pane and band: 5,281 bytes of `ui.render` handlers (`hooks/register.ts:12370-12459`) plus `liveModel` 3,574 and the dashboard branch 936; `dashboardBand` is off by default (`hooks/lib/configtable.ts:67`) | the band above the prompt and a live per-worker spend tree; both documented in `docs/guide.md` (the Dashboard section). Which content overlaps (the open-item and worker lists) is read from the two models, not proven line by line (⚠ Unverified: the overlap, because no spec states it) |
| Debrief | `/delegation debrief` and the auto debrief with `debriefMode: notes` (`hooks/register.ts:4805`, `notesPrompt`) | `debriefMode: transcript`, a helper agent writes it (`startDebrief` 4893-4936, 3,770 bytes; `debriefAgent` option) | 3,770 + the `transcript` branch of `maybeDebrief` | the transcript-written debrief; ⚠ Unverified: any use, because the ledger holds no debrief row |
| Reading a retired verdict word | `consistent` | the retired word `verified` read as `consistent` (`hooks/lib/attempts.ts:10-20`) | 984 bytes in lib; 26 lines name them (`grep -n "readVerdict\|readRecord\|readLine\|isRetiredVerdict" hooks`): 6 in `hooks/lib/attempts.ts` (definitions included) and 20 outside it (`register.ts` 10, `mergecmd.ts` 4, `verify.ts` 2, `choice.ts` 2, `metrics.ts` 2) | a store or ledger row from before the rename: 51 ledger rows still say the retired word, so removal would misread them |
| A removed tool | `setup` with `scaffold` | `/delegation init` stub text (`hooks/register.ts:12278`, 156 bytes) pointing at the new command | 156 | the pointer message only (`docs/upgrading.md:28` already says the tool is removed) |

A built-in fallback beside a platform feature: the repo's own notes (`docs/internals.md`, `docs/upgrading.md`) list the platform's `claude plugin validate` type-check from 2.1.323 (`docs/upgrading.md:92`); the mod keeps its own gate map beside it by design. No other fallback beside a platform feature was found in the code read. ⚠ Unverified: that the platform's own debrief or merge features cover `debrief` or `merge`, because no document in the repo says so.

## Q5

Code that exists for an older engine, found by `grep -n "engineVersion\|olderNote\|2\.1\.3[0-9][0-9]\|older engine\|before 2\." hooks/register.ts hooks/lib/*.ts` and `grep -n "typeof \$\.\|is not a function\|may be absent"` (nothing for the last two). The single version check in the mod is the 2.1.332 line, the engine from which the mod's own hooks reach an agent the mod starts. Sorted by bytes, largest first.

| Code | `path:line` | Fallback bytes | Lowest engine that makes it dead | Where it says so |
|---|---|---|---|---|
| The brain-side worker path and its `unhooked` ready-fallback state (the fallback starts nothing below 2.1.332) | `hooks/register.ts:2631-2632`, `fallbackCheck` 2642-2671 (1,920 bytes), `selfSpawnReady` 11512-11530 (1,813 bytes), `hooks/lib/scheduler.ts:201-210` (`fallbackKindOn`, the `unhooked` text) | about 1,920 + 1,813 shared with the 2.1.332 path, of which the older-engine branches are small; `unhooked` text and `fallbackKindOn` about 600 bytes in lib | 2.1.332 | `hooks/lib/scheduler.ts:201`, `hooks/register.ts:11462-11467`, `CHANGELOG.md:125-126` |
| `engineVersionOnce`, `engineAtLeast`, `olderEngineNote`, `workerByModOn`, `reviewByModOn`, `REVIEW_SPAWN_MIN` | `hooks/register.ts:7567-7578` (427 bytes), `7593-7599` (497 bytes), `8038-8040`, `hooks/lib/reviewspawn.ts:7-29` | 427 + 497 + about 400 in `register.ts`; about 700 in lib | 2.1.332 | `hooks/lib/reviewspawn.ts:7`, `docs/configuration.md:75-80` |
| `hostPlatformOnce` (reads `$.session.info()` inside a `try` that falls back to undefined) | `hooks/register.ts:7580-7591` | 518 | not an engine floor (it reads a platform field; the `try` covers a missing field). ⚠ Unverified: the lowest engine that has the field, because no doc states it | `hooks/register.ts:7584` |
| The text answer for a screen that places no mod panes | `hooks/register.ts:12316-12322`, `12335-12343` | about 900 | an editor that always places panes; no doc names a version (⚠ Unverified: any floor) | `hooks/register.ts:12335` |
| `RETIRED_VERDICT` normaliser | `hooks/lib/attempts.ts:10-20` | 984 (lib) | not an engine; data from before 0.9.0 (`tests/consistent.test.ts:3-4` says "until 0.9.0"; version now 0.9.86, `.claude-plugin/plugin.json:3`) | `tests/consistent.test.ts:3` |
| `RETIRED_REPO_KEYS` skipper | `hooks/lib/repoconfig.ts:162,437` | 434 (lib) | not an engine; keys written by old scaffolds (`hooks/lib/repoconfig.ts:152-157`) | same |

The owner's held card is the manifest engine floor and the removal of the older-engine paths behind it; the first two rows are that card's content. This spike adds no proposal on them beyond the byte counts. The manifest itself holds no engine field (`grep -n "engines\|minVersion" .claude-plugin/plugin.json` prints nothing), so no floor exists in code today.

## Q6

Row kinds, verdict words and `next` words the code can write, against their counts in this repo's ledger (2,337 rows). Counts are of rows; this repo only.

Kinds the code writes (`appendLedger` calls at `hooks/register.ts:1557, 1624, 1634, 1659, 2839, 3032, 3301, 3742, 3763, 3890, 4621, 5195, 5221-5241, 7421, 7723, 8126, 8229, 8354, 9304, 11195`; `hooks/lib/advisor.ts:123`, `hooks/lib/reminders.ts:55,164`; `AttemptKind` `hooks/lib/attempts.ts:45`): `spawn` 656 (a further 472 rows carry no kind and have event `spawn`), `merged` 470, `accept` 359, `review` 190, `resume` 81, `reminder` 59, `amend` 23, `verify` 16, `advisor-cue` 7, `pause` 5, `lesson` 0. Zero: `lesson`, written only at `hooks/register.ts:5195` (the `/delegation lesson` approve/reject) and 5221-5241 (the reviewer's lesson block, behind `lessonProposals`, default off). Bytes written only for it: `runLesson` 1,943 + `lessonAskFor` 906 in `register.ts` plus the lesson ledger lines; `hooks/lib/lessons.ts` 10,674 in lib.

Verdict words (`AttemptVerdict`, `hooks/lib/attempts.ts:38`): `consistent` 592, `refuted` 77, `verified` 51 (the retired word, still in old rows), `unverified` 9, `no-report` 23, `reviewed` 190; `pending` 0, `refused` 0, `work-present` 0, `over-spend` 0. Code that writes only the zero ones: `over-spend` (`hooks/register.ts:3019-3032`, the cost watcher), `work-present` (`hooks/register.ts:6912-6928`, a respawn that finds finished work), `refused` (`hooks/register.ts:7235`, `8252`, a brief the verifier refuses), `pending` (`hooks/register.ts:7529`, a record that is not yet judged; it is written to the store, and a ledger row is written only when judged, so zero is expected, not a sign of dead code). These are guards (the cost cap, the brief check): not candidates, see Not candidates.

`next` words (`AdviceKind`, `hooks/lib/verify.ts:53`), by first word: `accept` 606, `review` 181, `resume` 88, `approve` 26, `check` 17, `stop` 17 (the `exhausted` kind), `verify` 5, `respawn` 1, `gate` 1 (a timed-out gate under `check`); zero: `none` (an ad hoc spawn without a brief, `hooks/lib/verify.ts:139`) and `fix` (`fix-brief`, `hooks/lib/verify.ts:141`, a refused brief). `event` words on rows: `spawn` 472, `raised` 30, `outcome` 29 (reminders). Ledger fields never present: `kind: lesson`, `how` of a set-aside, `local: true`.

⚠ Unverified: that `refused` and `pending` never reach the ledger in other repos; the ledger of this one repo cannot say.

## Q7

Test files naming the 37 dead exports of Q1(a) (`grep -w` over `tests/`), with their size in test blocks. A test is not a use. Files that cover only dead names are marked whole; the rest cover them in part.

| Test file | Test blocks | Dead names it names | Covers only dead code? |
|---|---|---|---|
| `tests/allow.test.ts` | 86 | `checkGateCommand`, `fillFiles` | no (part) |
| `tests/brief.test.ts` | 65 | `scopeInsideForbid` | no (part) |
| `tests/norepo.test.ts` | 71 | `noRepoVerdictText` | no (part) |
| `tests/verify.test.ts` | 48 | `isWorkPresentDeny` | no (part) |
| `tests/resources.test.ts` | 43 | `resourceOverlapRefusal`, `resourceOverlapWarning`, `alreadyQueuedPart`, `sharedResource` | likely mostly (its subject is the resource-overlap warnings); ⚠ Unverified: whole, because the file also names live names |
| `tests/dashboard.test.ts` | 41 | `bandLines`, `decisionText`, `STATUS_TOOL`, `statusToolText`, `STATUS_TOOL_NAME` | no (part: it also tests `blocksFor`, `sparkCells`) |
| `tests/node/adaptive.node.mjs` | 42 | `heldRun`, `adaptiveMode` | no (part) |
| `tests/scheduler.test.ts` | 39 | `alreadyQueuedPart`, `dequeue`, `parseMaxWorkers` | no (part) |
| `tests/verdicttool.test.ts` | 27 | `VERDICT_TOOL_NAME` | no (part) |
| `tests/gatespawn.test.ts` | 20 | `VERDICT_TOOL_NAME` | no (part) |
| `tests/consistent.test.ts` | 13 (2 describe) | `applyMetric`, `decisionText`, `isFalseRefute`, `noRepoVerdictText` | mostly (a test of the retired word and these four) |
| `tests/metrics.test.ts` | 11 (4 describe) | `applyMetric`, `isFalseRefute`, `noteSession`, `lastSessions` | mostly (⚠ Unverified: whole, since `fillMetrics` is live) |
| `tests/glyph.test.ts` | 8 | `bandLines` | no (part) |
| `tests/resumeverify.test.ts` | 6 | `VERDICT_TOOL_NAME` | no (part) |
| `tests/node/classof.node.mjs` | 5 | `classOfFiles` | yes: whole file, if `classof.ts`'s other exports are tested elsewhere (⚠ Unverified: the other exports) |
| `tests/dispatchtool.test.ts` | 4 | `DISPATCH_TOOL_NAME` | no (part) |
| `tests/rebase.test.ts` | 3 | `VERDICT_TOOL_NAME` | no (part) |
| `tests/configcmd.test.ts` | 50 | `manifestDefaults` | no (part) |
| `tests/node/adaptive-replay.mjs` | helper, 0 test blocks | `heldRun`, `classOfFiles` | it imports two dead names; the replay script is not a test run |
| `tests/harness.ts` | helper | `totalTokens` (a property read, not the lib export) | no |

The dead names are defined at `hooks/lib/dashboard.ts:61-94` (`bandLines`), `hooks/lib/metrics.ts:100-129` (`applyMetric`), `hooks/lib/adaptive.ts:202-223` (`heldRun`) and `hooks/lib/classof.ts:13-23` (`classOfFiles`), the four largest in the table of Q1. For the other candidates in Q3 and Q4 the tests that go with them are the ones for the feature: `lessonProposals` and `/delegation lesson`: `tests/lessonproposals.test.ts` and `tests/node/lessons.node.mjs`; found by `grep -rl` over `tests/` for the feature words: `tests/lessonproposals.test.ts`, `tests/node/lessons.node.mjs`, `tests/hooks3-debrief.test.ts`, `tests/options.test.ts`; the retired verdict word: `tests/consistent.test.ts`.

## Q8

Verdict: adapt

The honest finding: what is dead is small in `hooks/register.ts` (280 bytes, Q2) and 13,435 bytes in lib (Q1); what is large in `register.ts` is live code a user can reach. The ceiling is 3,917 bytes away (720,000 - 716,083). Removing dead exports frees none of that headroom; only removing or moving features does. Removal cards, in the order to run them, each a line: what goes, bytes freed in `hooks/register.ts`, risk, whether the owner's yes is needed (it removes something a user can see). A card removing a user-visible option, command or tool needs an upgrading note (a breaking change).

1. Delete the 37 dead lib exports of Q1(a) and `issueIsOpen`: 280 bytes in `register.ts` (13,435 in lib), low risk, no owner yes. Tests that go: the dead-name blocks in the 18 test files and 2 helpers of Q7 (a pure deletion of those blocks).
2. Delete the `/delegation init` stub: 156 bytes, low, no owner yes needed beyond the note already in `docs/upgrading.md:28`; it removes a message a person who still types `init` sees, so an upgrading line would follow (⚠ Unverified: that no skill still calls it). Lib bytes: 0 (the stub is inline). Tests that go: the stub's test at `tests/hooks2-init.test.ts:157` (it asserts the stub text); that test is deleted with the stub, so the card stays low risk and the 436-byte total below stands.
3. Read-as-consistent normaliser for the retired verdict word: 0 bytes in `register.ts` (984 in lib; 20 call lines outside `attempts.ts`, Q4; tests that go with it: `tests/consistent.test.ts`); low risk; do not remove while the ledger and store still hold the retired word (51 ledger rows today): a data-migration card first. Needs the owner's yes. Not freed here.
4. `lessonProposals` and `/delegation lesson`: about 3,900 bytes in `register.ts` (`runLesson` 1,943, `lessonAskFor` 906, the lesson writes in `finalizeReview` about 1,000: ⚠ Unverified: the exact split inside `finalizeReview`); medium risk (the option shipped on 2026-12-08, PR #896); the owner's yes needed; removes an option, a subcommand and a ledger kind: upgrading note. 0 ledger rows use it. Lib bytes: `hooks/lib/lessons.ts` 10,674 (plus the lesson block parts of `hooks/lib/review.ts`, not separated). Tests that go: `tests/lessonproposals.test.ts`, `tests/node/lessons.node.mjs`, and the lesson blocks of `tests/hooks3-debrief.test.ts` and `tests/options.test.ts`.
5. Dashboard band and `dashboardBand` (off by default): about 5,281 + 936 = 6,217 bytes in `register.ts` if the band and pane both go; medium to high risk; owner's yes needed; removes an option, a command and a pane. Holds only if the Work pane covers the same content (⚠ Unverified: overlap, Q4). Lib bytes: `hooks/lib/band.tsx` 3,495 for the band alone; with the pane, `hooks/lib/pane.tsx` 11,609 and the dedicated part of `hooks/lib/dashboard.ts` 14,401 (`live.ts` 28,340 is shared with the Work view). Tests that go: `tests/landnudge-band.test.ts` and the band blocks of `tests/dashboard.test.ts`, `tests/glyph.test.ts`, `tests/reminders.test.ts`, `tests/options.test.ts`, `tests/configcmd.test.ts`.
6. Brain-side worker and reviewer start (`workerSpawn: brain`, `reviewSpawn: brain`) and the 2.1.332 checks: about 1,900 bytes of version code in `register.ts` (Q5 rows 1-2) plus shared `decideSpawn`; high risk, blocked by the owner's held engine-floor card; owner's yes needed; not a new card, a pointer to the held one. Lib bytes: `hooks/lib/reviewspawn.ts` 8,340 and the `unhooked` parts of `hooks/lib/scheduler.ts` 19,595 (about 600 of it). Tests that go: `tests/workerspawn.test.ts`, `tests/node/reviewspawn.node.mjs`, `tests/node/spawn.node.mjs`, and the spawn-mode blocks of `tests/latereview.test.ts`, `tests/reviewgone.test.ts`, `tests/hooks3-workers.test.ts`, `tests/scheduler.test.ts`, `tests/options.test.ts`.
7. `debriefMode: transcript`: about 3,770 bytes (`startDebrief`) plus the `maybeDebrief` branch; medium risk; owner's yes needed; removes an option value; 0 debrief rows in the ledger, so use is not measurable here. Lib bytes: none dedicated to the transcript path found (`hooks/lib/debriefcheck.ts` 14,319 and `hooks/lib/debriefdir.ts` 2,149 serve both modes). Tests that go: the `transcript` blocks of `tests/hooks3-debrief.test.ts`, `tests/background.test.ts`, `tests/notes.test.ts` and `tests/options.test.ts`.

Total bytes the low-risk cards free in `hooks/register.ts`: 436 (card 1: 280, card 2: 156). That is 11% of the 3,917-byte headroom. Because that is small, the recommendation that frees room without removing anything a user sees is a move-out card: take the largest once-called functions of Q2's closing list (`finalizeOnce` 27,827 bytes, `mergePrepare` 19,745, `runCardBody` 9,972, `planWith` 9,910) into `hooks/lib/` behind a thin `$` seam; that is a refactor card, not a removal, and not scoped here.

## Not candidates

- The command allowlist (`hooks/lib/allow.ts`, `hooks/lib/gitguard.ts`, `hooks/lib/ghguard.ts`): a guard; never fired is not a reason.
- Scope and forbid checks (`hooks/lib/brief.ts`, `hooks/lib/verify-native.ts` scope claims): guards.
- The verifier (`hooks/lib/verify.ts`, `hooks/lib/verify-native.ts`) and its refusals (`refused` verdict, `hooks/register.ts:7235`): the verifier is a guard; `refused` has 0 ledger rows but is a refusal.
- The delegate-only rule (`delegateOnly`, `brainGuard` `hooks/register.ts:2007-2046`, `reviewerGuard` 2054-2078): a guard.
- The review (`review`, `hooks/lib/review.ts`) and its refusals: a guard.
- `over-spend` (`hooks/register.ts:3019-3032`): a cost guard; 0 ledger rows.
- `work-present` (`hooks/register.ts:6912-6928`): finished-work recovery; 0 ledger rows.
- Exports used only in their own file (Q1(b), 523 names): dropping `export` frees 7 bytes each.
- The 37 `on(...)` handlers: none is unreferenced or empty (Q2).
- The `gitGuard` and `guardBranches` options: guards for the brain.
- The store self-prune and `storeloss.ts` (`hooks/lib/retention.ts`, `hooks/lib/storeloss.ts`): protect records the host may refuse.
- The nine tools' registration blocks: needed for each tool that stays.
- `RETIRED_REPO_KEYS` (434 bytes): keeps old scaffolds quiet; low value, not worth a card.

## Decisions this implies

- Approve card 1 (delete the 37 dead lib exports and `issueIsOpen`): no owner yes needed; frees 280 bytes in `register.ts` and 13,435 in lib.
- Decide whether a move-out of the large once-called `register.ts` functions (`finalizeOnce`, `mergePrepare`, `runCardBody`, `planWith`) is wanted instead of feature removals, because the low-risk removals free only 436 bytes against a 3,917-byte headroom.
- Say whether `lessonProposals` (and `/delegation lesson`), `dashboardBand` and its pane, and `debriefMode: transcript` may be removed; each is a user-visible option or command and needs the owner's yes and an upgrading note.
- Keep the 2.1.332 checks and the brain-side spawn paths until the held engine-floor card runs; this spike adds no new card on them.
- Do not remove the retired-verdict normaliser until the 51 ledger rows and any stored records using the word are migrated.
