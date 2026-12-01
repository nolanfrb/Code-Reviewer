const REGEX_SPECIAL_CHARACTERS = /[.+^${}()|[\]\\]/g;

function globToRegex(glob) {
  let source = '';
  for (let index = 0; index < glob.length; index++) {
    const char = glob[index];
    const isDoubleStar = char === '*' && glob[index + 1] === '*';
    const isDirectoryWildcard = isDoubleStar && glob[index + 2] === '/';
    if (isDirectoryWildcard) {
      source += '(?:.*/)?';
      index += 2;
    } else if (isDoubleStar) {
      source += '.*';
      index += 1;
    } else if (char === '*') {
      source += '[^/]*';
    } else if (char === '?') {
      source += '[^/]';
    } else {
      source += char.replace(REGEX_SPECIAL_CHARACTERS, '\\$&');
    }
  }
  return new RegExp(`^${source}$`);
}

function lastSegment(path) {
  return path.slice(path.lastIndexOf('/') + 1);
}

/** Tells whether a slash-separated path matches a glob; a glob without a slash is tested against the last segment. */
export function matchesGlob(path, glob) {
  const subject = glob.includes('/') ? path : lastSegment(path);
  return globToRegex(glob).test(subject);
}

/** Tells whether a path matches at least one glob of a list. */
export function matchesAnyGlob(path, globs) {
  return globs.some((glob) => matchesGlob(path, glob));
}
