import { posix } from "node:path";

/**
 * Single source of truth for the canonical-doc mirror: which repo docs
 * are mirrored into src/content/canonical/, and the transform applied on
 * the way in. sync-canonical-docs.mjs writes with it; verify-generated.mjs
 * checks with it — keep them in lockstep by keeping the logic here.
 */
export const canonicalDocuments = [
  { source: "docs/lsp.md", mirror: "src/content/canonical/lsp.md" },
  { source: "docs/macros.md", mirror: "src/content/canonical/macros.md" },
];

/**
 * Repo files that have a page on the site, keyed by repo path (optionally
 * with a #fragment, matched before the bare path). Relative links to any
 * other repo file point at GitHub instead, so a mirrored doc never links
 * to a path the site does not serve.
 */
const sitePages = {
  "README.md#keybindings": "/docs/keybindings",
  "docs/lsp.md": "/docs/lsp",
  "docs/macros.md": "/docs/macros",
  "docs/plugins.md": "/docs/plugins",
};

const repoBlobUrl = "https://github.com/HelgeSverre/fedit/blob/main/";

function siteLink(target, source) {
  if (/^([a-z][a-z0-9+.-]*:|#|\/)/i.test(target)) return target;
  const [file, fragment] = target.split("#", 2);
  const repoPath = posix.normalize(posix.join(posix.dirname(source), file));
  const withFragment = fragment ? `${repoPath}#${fragment}` : repoPath;
  return sitePages[withFragment] ?? sitePages[repoPath] ?? repoBlobUrl + withFragment;
}

/**
 * Repo docs title themselves "fedit <topic>" for standalone reading; on
 * the site the prefix is redundant and wraps the h1. Strip it from the
 * title only. Relative Markdown links resolve against the repo, not the
 * site, so rewrite them to the matching site page or GitHub file.
 */
export function toCanonical(markdown, source) {
  return markdown
    .replace(/^# fedit (.)/m, (_, first) => `# ${first.toUpperCase()}`)
    .replace(/\]\(([^)\s]+)\)/g, (_, target) => `](${siteLink(target, source)})`);
}
