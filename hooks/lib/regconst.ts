import { scopedId } from './taskkeys'

export const PLUGIN = 'chassis-delegation'
/** The attempts for a task whose card or brief names no valid budget. */
export const DEFAULT_BUDGET = 2
/** MOD-354: the pane `/delegation work` opens. */
export const WORK_PANE = 'delegation-work'

/**
 * MOD-117 (#185, #184): every key below that takes a card id takes the card's repo too, `<id>@<repo>` (MOD-97's form for
 * a card of another local repo, now for the session's own cards as well): card ids restart in each repo and the store
 * is one per machine. The bare id is a session with no root. `taskRepo` and `mergePrep` are the session root's.
 */
export const K = {
  /** A task's attempt records in its card's repo. */
  tasks: (task: string, repo = '') => `delegation.tasks.${scopedId(task, repo)}`,
  adhoc: 'delegation.adhoc',
  /** MOD-47: the brain's record for the conversation that started at `since`. */
  brain: (since: number) => `delegation.brain.${since}`,
  spawn: (key: string) => `delegation.spawn.${key}`,
  /** MOD-224: the last review block seen for a task that did not match the review its verdict waits on. */
  reviewSeen: (task: string) => `delegation.reviewSeen.${task}`,
  agent: (agentId: string) => `delegation.agent.${agentId}`,
  name: (name: string) => `delegation.agentName.${name}`,
  alias: (alias: string) => `delegation.alias.${alias}`,
  /** GH-114: the classifier's tier for a card, from its dry run. */
  classifier: (task: string, repo = '') => `delegation.classifier.${scopedId(task, repo)}`,
  /** MOD-12: where /dispatch prepared a brief's worker (its worktree, or the root for repo=here); the brain's Agent call names no folder. */
  handoff: (briefPath: string) => `delegation.handoff.${briefPath}`,
  agentTypes: 'delegation.agentTypes',
  replay: (briefPath: string) => `delegation.replay.${briefPath}`,
  /** MOD-316: the sha of the base a brief's worktree was cut from, read at dispatch; the spawn hook puts it on the attempt record. */
  baseSha: (briefPath: string) => `delegation.baseSha.${briefPath}`,
  /** A worker's own spend this attempt, from its turn usage (GH-106). */
  cost: (agentId: string) => `delegation.cost.${agentId}`,
  /** MOD-217: the paths a worker's own tool calls wrote (absolute, capped), read at its verdict to charge scope only for what it wrote. */
  writes: (agentId: string) => `delegation.writes.${agentId}`,
  /** MOD-305: paths that changed under a watched outside root during a worker's command that never named that root; listed in the verdict, never charged to the worker. */
  foreign: (agentId: string) => `delegation.foreign.${agentId}`,
  /** MOD-261: paths that changed while this worker and a sibling both ran a command in one checkout; owner unknown, listed in the verdict. */
  both: (agentId: string) => `delegation.both.${agentId}`,
  /** MOD-13: the card's own `effort:`, written at /dispatch; it wins over effortByTier. */
  effort: (task: string, repo = '') => `delegation.effort.${scopedId(task, repo)}`,
  /** MOD-270: the card's `tier_reason:` and `effort_reason:`, written at /dispatch beside the effort; cleared when the card has none. */
  tierReason: (task: string, repo = '') => `delegation.tierReason.${scopedId(task, repo)}`,
  effortReason: (task: string, repo = '') => `delegation.effortReason.${scopedId(task, repo)}`,
  /** MOD-274: the card's class and whether its choice was hand-set, written at /dispatch; a card with none never explores. */
  cardClass: (task: string, repo = '') => `delegation.cardClass.${scopedId(task, repo)}`,
  /** Set once an attempt's verdict row is posted to the conversation. */
  posted: (attemptKey: string) => `delegation.posted.${attemptKey}`,
  /** MOD-64: the text appended for an attempt's verdict (the row and any ready: lines), which the verdict tool returns. */
  postedRow: (attemptKey: string) => `delegation.postedRow.${attemptKey}`,
  /** This session's verdict lines, for the compaction block and the system prompt section (2E). */
  recent: (sessionId: string) => `delegation.recent.${sessionId}`,
  /** MOD-53: set once the fresh-session row is posted in a session. */
  freshSession: (sessionId: string) => `delegation.freshSession.${sessionId}`,
  /** MOD-137: when the last review-note prompt row was added or a note ingested, and the ingested findings file. */
  notes: (sessionId: string) => `delegation.notes.${sessionId}`,
  /** The background debrief of a session (2C). */
  debrief: (sessionId: string) => `delegation.debrief.${sessionId}`,
  /** MOD-31: the post-findings question a debrief left waiting for the person (count, repo). */
  postAsk: (sessionId: string) => `delegation.postAsk.${sessionId}`,
  /** The friction the mod saw in a session (5E): corrections, denials, refutes. */
  friction: (sessionId: string) => `delegation.friction.${sessionId}`,
  /** MOD-20: whose engine-suite gate (`claude plugin test`) is running; verifiers take turns on it. */
  engineGate: 'delegation.engineGate',
  /** MOD-22: the listing of a research card's absolute scope and forbid roots, taken at /dispatch. */
  outside: (task: string, repo = '') => `delegation.outside.${scopedId(task, repo)}`,
  /** MOD-44: the other local repo a task is for (its absolute path), so the id alone finds its card, brief and tree; MOD-117: in the session root's key space. */
  taskRepo: (task: string, root = '') => `delegation.taskRepo.${scopedId(task, root)}`,
  /** MOD-75: the tasks `/delegation merge --finish` merged in a session (task, sha, version), for the `merged:` lines. */
  merged: (sessionId: string) => `delegation.merged.${sessionId}`,
  /** MOD-75: what `/delegation merge <ID>` prepared (the head it pushed, the version it bumps), read again by --finish. */
  mergePrep: (task: string, root = '') => `delegation.mergePrep.${scopedId(task, root)}`,
}

export const MIN_MS = 60 * 1000
export const HOUR_MS = 60 * MIN_MS
/** The advice kinds that leave something for the brain (or the person) to do. */
export const OWED_KINDS = ['resume', 'respawn', 'verify', 'exhausted', 'check', 'fix-brief', 'review']

export const PATH_PROP = { type: 'string', description: 'Optional: the absolute path of another local git checkout (the folder holding .git; ~ expanded) to check and scaffold instead of this session\'s repo; writes nothing here.' } as const
