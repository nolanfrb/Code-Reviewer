import { readFileSync } from 'node:fs';

const AsyncFunction = Object.getPrototypeOf(async () => {}).constructor;
const META_EXPORT = 'export const meta';
const META_PATTERN = /export const meta = (\{[\s\S]*?\n\});/;
const RUNTIME_GLOBALS = ['agent', 'parallel', 'pipeline', 'phase', 'log', 'args'];

function settleAll(thunks) {
  return Promise.all(
    thunks.map((thunk) =>
      Promise.resolve()
        .then(thunk)
        .catch(() => null),
    ),
  );
}

async function runStages(items, stages) {
  return settleAll(
    items.map((item, index) => async () => {
      let value = item;
      for (const stage of stages) value = await stage(value, item, index);
      return value;
    }),
  );
}

/** Reads the `meta` literal of a workflow script. */
export function readWorkflowMeta(file) {
  const literal = readFileSync(file, 'utf8').match(META_PATTERN)[1];
  return new Function(`return ${literal};`)();
}

/** Runs a workflow script with a stand-in for the agents: `respond(label, prompt, options)` gives each agent's answer. */
export async function runWorkflow(file, { args, respond }) {
  const source = readFileSync(file, 'utf8').replace(META_EXPORT, 'const meta');
  const calls = [];
  const logs = [];
  const phases = [];
  const agent = async (prompt, options = {}) => {
    calls.push({ label: options.label, prompt, options });
    return respond(options.label, prompt, options);
  };
  const body = new AsyncFunction(...RUNTIME_GLOBALS, source);
  const result = await body(
    agent,
    settleAll,
    (items, ...stages) => runStages(items, stages),
    (title) => phases.push(title),
    (message) => logs.push(message),
    args,
  );
  return { result, calls, logs, phases };
}
