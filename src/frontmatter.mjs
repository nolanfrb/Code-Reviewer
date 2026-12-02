const FRONTMATTER_PATTERN = /^---\r?\n([\s\S]*?)\r?\n---\r?\n?/;
const LIST_ITEM_PATTERN = /^\s+-\s+(.*)$/;
const FIELD_PATTERN = /^([A-Za-z][\w-]*):\s*(.*)$/;

function parseScalar(raw) {
  const text = raw.trim();
  const quoted = (text.startsWith('"') && text.endsWith('"')) || (text.startsWith("'") && text.endsWith("'"));
  if (quoted && text.length >= 2) return text.slice(1, -1);
  if (text === 'true') return true;
  if (text === 'false') return false;
  return text;
}

function parseInlineList(raw) {
  const inner = raw.slice(1, -1).trim();
  return inner === '' ? [] : inner.split(',').map(parseScalar);
}

function parseValue(raw) {
  const text = raw.trim();
  return text.startsWith('[') && text.endsWith(']') ? parseInlineList(text) : parseScalar(text);
}

/** Splits a Markdown document into its frontmatter fields and its body. */
export function parseFrontmatter(text) {
  const match = text.match(FRONTMATTER_PATTERN);
  if (!match) return { fields: {}, body: text };
  const fields = {};
  let openList = null;
  for (const line of match[1].split(/\r?\n/)) {
    const item = line.match(LIST_ITEM_PATTERN);
    if (item && openList) {
      fields[openList].push(parseScalar(item[1]));
      continue;
    }
    const field = line.match(FIELD_PATTERN);
    if (!field) continue;
    const [, key, value] = field;
    openList = value === '' ? key : null;
    fields[key] = value === '' ? [] : parseValue(value);
  }
  return { fields, body: text.slice(match[0].length) };
}
