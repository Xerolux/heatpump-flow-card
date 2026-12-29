/* Guard automatic patch releases. No credentials enter fixtures or output.
 * The CLI used by Actions reads only Git and the current GitHub API state;
 * reserve-tag is the one explicitly authorized write step. */
import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import { appendFileSync, existsSync, readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { resolve } from "node:path";

export const REPOSITORY = "Xerolux/heatpump-flow-card";
export const MARKER = ".github/release-ready.json";
export const REQUIRED_CHECKS = {
  "validate.yml": "Validate",
  "security.yml": "Security",
  "docs.yml": "Documentation",
};
const SHA = /^[a-f0-9]{40}$/;
const STABLE = /^(0|[1-9][0-9]*)\.(0|[1-9][0-9]*)\.(0|[1-9][0-9]*)$/;
const RELEASE_VERSION = /^(0|[1-9][0-9]*)\.(0|[1-9][0-9]*)\.(0|[1-9][0-9]*)(?:-[0-9A-Za-z.-]+)?(?:\+[0-9A-Za-z.-]+)?$/;
const skip = (reason) => ({ eligible: false, reason });

/** A privileged workflow_run is never allowed to follow a PR, fork, schedule or old branch. */
export function trustedPush(event, repository, sha) {
  const run = event?.workflow_run;
  return (
    repository === REPOSITORY && event?.action === "completed" &&
    event?.repository?.full_name === repository &&
    run?.repository?.full_name === repository &&
    run?.head_repository?.full_name === repository &&
    run?.event === "push" && run?.head_branch === "main" &&
    run?.status === "completed" && run?.conclusion === "success" &&
    Object.values(REQUIRED_CHECKS).includes(run?.name) &&
    SHA.test(sha) && run?.head_sha === sha
  );
}

/** The entire marker must be an explicit, exact stable version. */
export function markerVersion(marker) {
  if (!marker || typeof marker !== "object" || Array.isArray(marker) ||
      Object.keys(marker).length !== 1 || typeof marker.version !== "string" ||
      !STABLE.test(marker.version)) return null;
  return marker.version;
}

function stableTag(tag) {
  return typeof tag === "string" && tag.startsWith("v") && STABLE.test(tag.slice(1));
}
// Even an unprefixed tag or a build-metadata variant of this numeric patch
// signals a version already being managed. Promotion of a prerelease is manual.
function sameNumericPatch(name, version) {
  if (typeof name !== "string") return false;
  const value = name.replace(/^v/, "");
  return value === version || value.startsWith(`${version}-`) || value.startsWith(`${version}+`);
}
function versionParts(tag) {
  return tag.slice(1).split(".").map(BigInt);
}
function compareTags(a, b) {
  const aa = versionParts(a), bb = versionParts(b);
  for (let i = 0; i < 3; i++) {
    if (aa[i] !== bb[i]) return aa[i] > bb[i] ? 1 : -1;
  }
  return 0;
}

/** A new automatic release is exactly one patch after the newest published stable tag. */
export function nextPatchEligibility(version, tags, releases, latest) {
  if (!STABLE.test(version)) return skip("not a stable release version");
  if (!Array.isArray(tags) || !Array.isArray(releases)) throw new Error("invalid GitHub tag/release response");
  if (tags.some((tag) => sameNumericPatch(tag, version)) ||
      releases.some((release) => sameNumericPatch(release.tag_name, version))) {
    return skip("tag or release for this numeric patch already exists (including drafts or prereleases); review manually");
  }
  const stableTags = tags.filter(stableTag).sort(compareTags);
  const stableReleases = releases.filter((r) => r.draft === false && r.prerelease === false && stableTag(r.tag_name))
    .map((r) => r.tag_name).sort(compareTags);
  const previous = stableTags.at(-1);
  if (!previous || previous !== stableReleases.at(-1) || previous !== latest?.tag_name ||
      latest?.draft !== false || latest?.prerelease !== false) {
    return skip("latest stable tag and published release disagree; review manually");
  }
  const [major, minor, patch] = versionParts(previous);
  if (version !== `${major}.${minor}.${patch + 1n}`) return skip("not the next stable patch");
  return { eligible: true, reason: "next stable patch", version, previous };
}

/** Only the latest run from each exact push is accepted, never an old green run or check name alone. */
export function checksEligibility(runsByFile, repository, sha) {
  for (const [file, name] of Object.entries(REQUIRED_CHECKS)) {
    const runs = runsByFile[file]?.workflow_runs;
    if (!Array.isArray(runs)) throw new Error(`invalid ${file} workflow response`);
    const newest = runs.slice().sort((a, b) => b.run_number - a.run_number || b.run_attempt - a.run_attempt)[0];
    if (!newest || newest.name !== name || newest.repository?.full_name !== repository ||
        newest.head_repository?.full_name !== repository || newest.event !== "push" ||
        newest.head_branch !== "main" || newest.head_sha !== sha ||
        newest.status !== "completed" || newest.conclusion !== "success") {
      return skip(`${name} has not passed on this exact main push`);
    }
  }
  return { eligible: true, reason: "all exact checks green" };
}

const run = (command, args) => execFileSync(command, args, { encoding: "utf8", maxBuffer: 8 * 1024 * 1024 }).trim();
const git = (...args) => run("git", args);
const gh = (...args) => JSON.parse(run("gh", ["api", ...args]));
const readJson = (file) => JSON.parse(readFileSync(file, "utf8"));
const currentMain = (repository) => gh(`repos/${repository}/git/ref/heads/main`).object.sha;
const listPages = (endpoint) => gh("--paginate", "--slurp", endpoint).flat();

/** Run from checkout of the exact source SHA. The injected I/O is only for local tests. */
export function authorize({ event, repository, sha, markerChanged, marker, versions, snapshot, getMain, isAncestor }) {
  if (!trustedPush(event, repository, sha)) return skip("not the trusted workflow_run push");
  if (!markerChanged) return skip("this commit did not explicitly change the release marker");
  const version = markerVersion(marker);
  if (!version) return skip("release marker is not an exact stable version");
  if (versions.length !== 4 || versions.some((value) => value !== version)) {
    return skip("card, package, lockfile and marker versions disagree");
  }
  if (getMain() !== sha) return skip("source commit is no longer main");
  const { tags, releases, latest, runsByFile } = snapshot();
  const patch = nextPatchEligibility(version, tags, releases, latest);
  if (!patch.eligible) return patch;
  if (!isAncestor(patch.previous, sha)) return skip("previous stable tag is not an ancestor of the candidate");
  const checks = checksEligibility(runsByFile, repository, sha);
  if (!checks.eligible) return checks;
  if (getMain() !== sha) return skip("main changed while checking release eligibility");
  return { eligible: true, reason: "explicit next stable patch; all checks passed on exact main SHA", version, sha };
}

function inspect() {
  const event = readJson(process.env.GITHUB_EVENT_PATH);
  const repository = process.env.GITHUB_REPOSITORY;
  const sha = git("rev-parse", "HEAD");
  // Avoid running git/API checks for an unrelated event or absent marker.
  if (process.env.GITHUB_SHA !== sha || !trustedPush(event, repository, sha)) return skip("not the trusted default-branch workflow_run SHA");
  const markerChanged = git("diff", "--name-only", "--no-renames", "HEAD^1", "HEAD", "--", MARKER) === MARKER;
  if (!markerChanged || !existsSync(MARKER)) return skip("no explicit release marker change on this commit");
  let marker;
  try { marker = readJson(MARKER); } catch { return skip("release marker is invalid JSON"); }
  const version = markerVersion(marker);
  if (!version) return skip("release marker is not an exact stable version");
  const card = readFileSync("dist/heatpump-flow-card.js", "utf8").match(/CARD_VERSION = "([^"]+)"/)?.[1];
  const lock = readJson("package-lock.json");
  const versions = [card, readJson("package.json").version, lock.version, lock.packages?.[""]?.version];
  // Extract exactly the section the existing publisher would use. An empty or
  // missing changelog is a malformed candidate, not an automatic release.
  try { run(process.execPath, ["tools/release-notes.mjs", version]); }
  catch { return skip("missing or empty changelog section for prepared version"); }
  return authorize({ event, repository, sha, markerChanged, marker, versions,
    getMain: () => currentMain(repository),
    isAncestor: (tag, candidate) => {
      const previous = getRemoteTag(repository, tag);
      if (!previous || previous === candidate) return false;
      try {
        git("merge-base", "--is-ancestor", previous, candidate);
        return true;
      } catch (error) {
        if (error.status === 1) return false;
        throw error;
      }
    },
    snapshot: () => {
      const checkedRuns = Object.fromEntries(Object.keys(REQUIRED_CHECKS).map((file) => [file,
        gh(`repos/${repository}/actions/workflows/${file}/runs?branch=main&event=push&head_sha=${sha}&per_page=100`)]));
      return { tags: listPages(`repos/${repository}/tags?per_page=100`).map((tag) => tag.name),
        releases: listPages(`repos/${repository}/releases?per_page=100`),
        latest: gh(`repos/${repository}/releases/latest`), runsByFile: checkedRuns };
    },
  });
}

/** The matching-refs API can return other tags with the same prefix; select the
 * exact ref and peel annotated tags to their immutable commit. It also works
 * in private forks, unlike unauthenticated git ls-remote. */
export function resolveTagCommit(refs, tag, readTag) {
  if (!Array.isArray(refs)) throw new Error("invalid matching-refs response");
  const exact = refs.filter((ref) => ref.ref === `refs/tags/${tag}`);
  if (exact.length === 0) return null;
  if (exact.length !== 1) throw new Error("ambiguous matching tag refs");
  let object = exact[0].object;
  const seen = new Set();
  while (object?.type === "tag") {
    if (!SHA.test(object.sha) || seen.has(object.sha) || seen.size >= 8) throw new Error("invalid annotated tag chain");
    seen.add(object.sha);
    object = readTag(object.sha).object;
  }
  if (object?.type !== "commit" || !SHA.test(object.sha)) throw new Error("tag does not resolve to a commit");
  return object.sha;
}

function getRemoteTag(repository, tag) {
  return resolveTagCommit(gh(`repos/${repository}/git/matching-refs/tags/${encodeURIComponent(tag)}`), tag,
    (sha) => gh(`repos/${repository}/git/tags/${sha}`));
}

/** Reserve a new tag atomically; an existing manual tag must already be the checkout commit. */
export function reserveTag({ version, sha, automatic, expectedSha, getExisting, create, reauthorize, noRelease, getMain }) {
  if (!RELEASE_VERSION.test(version) || !SHA.test(sha)) throw new Error("invalid release version or commit SHA");
  const tag = `v${version}`;
  if (automatic) {
    const guard = reauthorize();
    if (!guard.eligible || guard.version !== version || guard.sha !== sha || expectedSha !== sha) {
      throw new Error(`automatic release no longer authorized: ${guard.reason}`);
    }
  }
  const existing = getExisting(tag);
  if (existing) {
    if (automatic) throw new Error("automatic release tag already exists; no mutation");
    if (existing !== sha) throw new Error("existing tag points at a different commit; no mutation");
  } else {
    if (automatic && getMain() !== sha) throw new Error("main advanced before reserving the tag");
    // POST /git/refs fails if a ref already exists. Never force or update it.
    create(tag, sha);
  }
  if (getExisting(tag) !== sha) throw new Error("could not verify the reserved tag at the checkout SHA");
  if (automatic && (!noRelease(tag) || getMain() !== sha)) {
    throw new Error("release appeared or main advanced after tag reservation; stop without publishing");
  }
  return sha;
}

/** Confirm public release metadata and the asset bytes, not just a green job. */
export function verifyReleaseAsset(release, version, bytes) {
  const expectedDigest = `sha256:${createHash("sha256").update(bytes).digest("hex")}`;
  if (release?.tag_name !== `v${version}` || release?.draft !== false ||
      release?.prerelease !== version.includes("-")) throw new Error("release is not published with the requested type");
  const assets = release.assets?.filter((asset) => asset.name === "heatpump-flow-card.js");
  if (assets?.length !== 1 || assets[0]?.state !== "uploaded" || assets[0]?.size !== bytes.length ||
      assets[0]?.digest !== expectedDigest) throw new Error("published release asset does not match the checkout bundle");
}

function writeOutputs(values) {
  if (!process.env.GITHUB_OUTPUT) throw new Error("GITHUB_OUTPUT is unavailable");
  for (const [key, value] of Object.entries(values)) appendFileSync(process.env.GITHUB_OUTPUT, `${key}=${value}\n`);
}

function main() {
  const [mode, version] = process.argv.slice(2);
  if (mode === "authorize") {
    const result = inspect();
    console.log(result.reason);
    writeOutputs({ eligible: result.eligible, ...(result.eligible ? { version: result.version, sha: result.sha } : {}) });
  } else if (mode === "reserve-tag" || mode === "verify-release") {
    const repository = process.env.GITHUB_REPOSITORY;
    const sha = git("rev-parse", "HEAD");
    if (!/^[A-Za-z0-9_.-]+\/[A-Za-z0-9_.-]+$/.test(repository || "")) throw new Error("invalid repository");
    if (process.env.GITHUB_EVENT_NAME === "workflow_run" && repository !== REPOSITORY) throw new Error("automatic releases are restricted to the canonical repository");
    if (typeof version !== "string" || !RELEASE_VERSION.test(version)) throw new Error("invalid version");
    if (mode === "verify-release") {
      if (getRemoteTag(repository, `v${version}`) !== sha) throw new Error("released tag differs from the checkout SHA");
      const release = gh(`repos/${repository}/releases/tags/${encodeURIComponent(`v${version}`)}`);
      verifyReleaseAsset(release, version, readFileSync("dist/heatpump-flow-card.js"));
      if (!version.includes("-") && gh(`repos/${repository}/releases/latest`).tag_name !== `v${version}`) {
        throw new Error("stable release is not marked latest");
      }
      return;
    }
    const automatic = process.env.GITHUB_EVENT_NAME === "workflow_run";
    const fresh = automatic ? inspect() : undefined;
    if (automatic && !fresh.eligible) {
      // A companion workflow may have authorized this same candidate before
      // another publisher completed. An expected stale/duplicate gate is a
      // successful no-op, not an attempt to update the existing release.
      console.log(fresh.reason);
      writeOutputs({ publish: false });
      return;
    }
    const reserved = reserveTag({ version, sha, automatic, expectedSha: process.env.EXPECTED_SHA,
      getExisting: (tag) => getRemoteTag(repository, tag), reauthorize: () => fresh,
      create: (tag, commit) => {
        const result = gh(`repos/${repository}/git/refs`, "--method", "POST", "-f", `ref=refs/tags/${tag}`, "-f", `sha=${commit}`);
        if (result?.ref !== `refs/tags/${tag}` || result?.object?.sha !== commit || result?.object?.type !== "commit") throw new Error("tag reservation response did not match");
      },
      noRelease: (tag) =>
        !listPages(`repos/${repository}/releases?per_page=100`).some((release) => sameNumericPatch(release.tag_name, version)) &&
        !listPages(`repos/${repository}/tags?per_page=100`).some((existing) => existing.name !== tag && sameNumericPatch(existing.name, version)),
      getMain: () => currentMain(repository),
    });
    writeOutputs({ publish: true, sha: reserved });
  } else throw new Error("usage: release-guard.mjs authorize|reserve-tag <version>|verify-release <version>");
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) main();
