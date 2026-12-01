import { existsSync } from 'node:fs';
import { loadConfig } from './config.mjs';
import { branchNameOfBase, commitOf, git, hasCleanTrackedTree, repositoryRoot, resolveBase } from './git.mjs';
import { gitActions, pullRequestSources, pushedSources } from './shell.mjs';
import {
  BLOCKING_VERDICT,
  markAsked,
  readReview,
  reviewStateDirectory,
  sessionRepositories,
  trackSessionRepository,
  wasAsked,
} from './state.mjs';

const WORKFLOW_NAME = 'code-reviewer:review';
const REVIEW_WORKFLOW_NAMES = new Set([WORKFLOW_NAME, 'review']);
const CURRENT_BRANCH = 'HEAD';
const LOCAL_BRANCH_PREFIX = /^refs\/heads\//;
const SHORT_SHA_LENGTH = 7;
const PERMISSION_DECISIONS = { block: 'deny', ask: 'ask' };
const CHAINED_PUBLISH_REASON =
  'Commit and publish in separate commands: the new commit needs its own review before it is pushed or proposed.';

function reviewContext(directory) {
  const repository = repositoryRoot(directory);
  if (repository === null) return null;
  const { config } = loadConfig(repository);
  const base = config.enabled ? resolveBase(repository, config.base) : null;
  const state = base === null ? null : reviewStateDirectory(repository);
  return state === null ? null : { repository, config, base, state };
}

function featureBranch(context, source) {
  const branch =
    source === CURRENT_BRANCH
      ? git(context.repository, 'rev-parse', '--abbrev-ref', 'HEAD')
      : source.replace(LOCAL_BRANCH_PREFIX, '');
  const isFeature =
    branch && branch !== CURRENT_BRANCH && branch !== branchNameOfBase(context.repository, context.base);
  return isFeature ? branch : null;
}

function featureHead(context, source) {
  const branch = featureBranch(context, source);
  const head = branch === null ? null : commitOf(context.repository, `refs/heads/${branch}`);
  if (head === null) return null;
  const ahead = git(context.repository, 'rev-list', '--count', `${context.base}..${head}`);
  return ahead !== null && ahead !== '0' ? { branch, head } : null;
}

function launchInstruction(repository) {
  return `run the "${WORKFLOW_NAME}" workflow on it (Workflow tool, name "${WORKFLOW_NAME}", args { "repo": "${repository}" })`;
}

function sourcesOf(action) {
  return action.kind === 'push' ? pushedSources(action.args) : pullRequestSources(action.args);
}

function unreviewedPublish(context, action) {
  for (const source of sourcesOf(action)) {
    const ref = featureHead(context, source);
    if (ref === null) continue;
    const review = readReview(context.state, ref.head);
    const where = `${ref.branch} at ${ref.head.slice(0, SHORT_SHA_LENGTH)} in ${context.repository}`;
    if (review === null) {
      return `No code review is recorded for ${where}. To review it, ${launchInstruction(context.repository)}, relay its report to the user, then retry.`;
    }
    if (review.verdict === BLOCKING_VERDICT) {
      return `The last review of ${where} is ${BLOCKING_VERDICT}. Fix its Critical findings, commit, and run the review again before publishing.`;
    }
  }
  return null;
}

function chainedPublish(context, action) {
  const publishesFeature = sourcesOf(action).some((source) => featureBranch(context, source) !== null);
  return publishesFeature ? CHAINED_PUBLISH_REASON : null;
}

function publishRefusal(action, followsCommit) {
  const context = reviewContext(action.directory);
  if (context === null || !(context.config.gate in PERMISSION_DECISIONS)) return null;
  const reason = followsCommit ? chainedPublish(context, action) : unreviewedPublish(context, action);
  if (reason === null) return null;
  return {
    hookSpecificOutput: {
      hookEventName: 'PreToolUse',
      permissionDecision: PERMISSION_DECISIONS[context.config.gate],
      permissionDecisionReason: reason,
    },
  };
}

function gatePublish(input) {
  if (!input.cwd) return null;
  const actions = gitActions(input.tool_input?.command ?? '', input.cwd);
  const firstPublish = actions.findIndex((action) => action.kind !== 'commit');
  if (firstPublish === -1) return null;
  const followsCommit = actions.slice(0, firstPublish).some((action) => action.kind === 'commit');
  for (const action of actions.slice(firstPublish)) {
    const refusal = action.kind === 'commit' ? null : publishRefusal(action, followsCommit);
    if (refusal !== null) return refusal;
  }
  return null;
}

function trackCommits(input, now) {
  if (!input.session_id || !input.cwd) return null;
  for (const action of gitActions(input.tool_input?.command ?? '', input.cwd)) {
    const repository = action.kind === 'commit' ? repositoryRoot(action.directory) : null;
    if (repository !== null) trackSessionRepository(input.session_id, repository, now);
  }
  return null;
}

function pendingReview(repository) {
  const context = existsSync(repository) ? reviewContext(repository) : null;
  if (context === null || context.config.auto === 'off' || !hasCleanTrackedTree(repository)) return [];
  const ref = featureHead(context, CURRENT_BRANCH);
  if (ref === null || readReview(context.state, ref.head) !== null || wasAsked(context.state, ref.head)) return [];
  return [{ ...context, ...ref }];
}

function reviewIsRunning(backgroundTasks) {
  return (backgroundTasks ?? []).some((task) => task.type === 'workflow' && REVIEW_WORKFLOW_NAMES.has(task.name));
}

function reminderFor(pending) {
  const where = `${pending.branch} (${pending.head.slice(0, SHORT_SHA_LENGTH)}) in ${pending.repository}`;
  const launch = launchInstruction(pending.repository);
  const whenFinished =
    pending.config.auto === 'ask'
      ? `ask the user whether to review it now; on a yes, ${launch}.`
      : `${launch} and relay its report before ending the turn: the user enabled the code-reviewer plugin so that every finished feature is reviewed.`;
  return `Committed work on ${where} has no code review for its current HEAD. If the feature is finished, ${whenFinished} If it is still in progress, say so in one line and end the turn.`;
}

function remindAtEndOfTurn(input) {
  if (input.stop_hook_active || !input.session_id || reviewIsRunning(input.background_tasks)) return null;
  const pending = sessionRepositories(input.session_id).flatMap(pendingReview);
  if (pending.length === 0) return null;
  for (const { state, head } of pending) markAsked(state, head);
  const closing =
    'This reminder is not repeated for the same HEAD; pushing the branch or opening its pull request stays gated until a review is recorded.';
  return {
    hookSpecificOutput: {
      hookEventName: 'Stop',
      additionalContext: [...pending.map(reminderFor), closing].join(' '),
    },
  };
}

const HANDLERS = {
  gate: gatePublish,
  track: trackCommits,
  remind: remindAtEndOfTurn,
};

/** Names of the hook modes this plugin answers. */
export const HOOK_MODES = Object.keys(HANDLERS);

/** Answers one Claude Code hook event: returns the JSON to print for it, or null when there is nothing to say. */
export function handleHook(mode, input, now) {
  const handler = HANDLERS[mode];
  if (handler === undefined) throw new Error(`Unknown hook mode "${mode}". Expected one of: ${HOOK_MODES.join(', ')}.`);
  return handler(input, now);
}
