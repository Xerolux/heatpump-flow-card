import test from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, writeFileSync, mkdirSync, rmSync, readFileSync, copyFileSync } from "node:fs";
import { resolve, dirname } from "node:path";
import { fileURLToPath } from "node:url";
import { tmpdir } from "node:os";
import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import * as yaml from "js-yaml";
import {
  authorize, checksEligibility, markerVersion, nextPatchEligibility,
  resolveTagCommit, reserveTag, verifyReleaseAsset, REPOSITORY, MARKER, REQUIRED_CHECKS,
} from "../tools/release-guard.mjs";

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const SHA = "a".repeat(40), OLD = "b".repeat(40);
const VERSION = "1.31.3", TAG = `v${VERSION}`;
const repository = { full_name: REPOSITORY };
const event = (sha = SHA) => ({ action: "completed", repository,
  workflow_run: { repository, head_repository: repository, event: "push",
    head_branch: "main", head_sha: sha, name: "Validate", conclusion: "success", status: "completed" },
});
const release = (tag_name = "v1.31.2", flags = {}) => ({ tag_name, draft: false, prerelease: false, ...flags });
const checks = (sha = SHA) => Object.fromEntries(Object.entries(REQUIRED_CHECKS).map(([file, name]) => [file,
  { workflow_runs: [{ name, repository, head_repository: repository, event: "push", head_branch: "main",
    head_sha: sha, status: "completed", conclusion: "success", run_number: 1, run_attempt: 1 }] },
]));
const fixture = () => ({ tags: ["v1.30.0", "v1.31.2", "v2.0.0-beta.1"], releases: [release()],
  latest: release(), runsByFile: checks() });
const candidate = (overrides = {}) => ({ event: event(), repository: REPOSITORY, sha: SHA,
  markerChanged: true, marker: { version: VERSION }, versions: [VERSION, VERSION, VERSION, VERSION],
  snapshot: fixture, getMain: () => SHA, isAncestor: (previous, sha) => {
    assert.equal(previous, "v1.31.2"); assert.equal(sha, SHA); return true;
  }, ...overrides,
});

test("explicit next patch requires all workflows green on exact current main", () => {
  assert.deepEqual(authorize(candidate()), { eligible: true,
    reason: "explicit next stable patch; all checks passed on exact main SHA", version: VERSION, sha: SHA });
  assert.equal(authorize(candidate({ markerChanged: false })).eligible, false);
  assert.equal(authorize(candidate({ versions: [VERSION, VERSION, VERSION, "1.31.2"] })).eligible, false);
  assert.equal(authorize(candidate({ getMain: () => OLD })).eligible, false);
  assert.equal(authorize(candidate({ isAncestor: () => false })).eligible, false);
  let mainCalls = 0;
  assert.equal(authorize(candidate({ getMain: () => (++mainCalls === 1 ? SHA : OLD) })).eligible, false);
  for (const [file, name] of Object.entries(REQUIRED_CHECKS)) {
    for (const change of [{ conclusion: "failure" }, { status: "in_progress", conclusion: null },
      { head_sha: OLD }, { head_branch: "feature" }, { event: "workflow_dispatch" },
      { head_repository: { full_name: "another/fork" } }, { name: `${name} fake` }]) {
      const snap = fixture();
      Object.assign(snap.runsByFile[file].workflow_runs[0], change);
      assert.equal(authorize(candidate({ snapshot: () => snap })).eligible, false, `${name}: ${JSON.stringify(change)}`);
    }
    const snap = fixture();
    snap.runsByFile[file].workflow_runs = [];
    assert.equal(authorize(candidate({ snapshot: () => snap })).eligible, false);
  }
  const stale = checks();
  stale["validate.yml"].workflow_runs.push({ ...stale["validate.yml"].workflow_runs[0], run_number: 2, conclusion: "failure" });
  assert.equal(checksEligibility(stale, REPOSITORY, SHA).eligible, false);
});

test("an untrusted event never reads the marker or calls the API", () => {
  for (const overrides of [
    { repository: "someone/fork" }, { sha: OLD }, { event: { ...event(), action: "requested" } },
    { event: { ...event(), repository: { full_name: "another/repo" } } },
    ...[{ event: "pull_request" }, { event: "schedule" }, { event: "workflow_dispatch" },
      { name: "Other" }, { head_repository: { full_name: "someone/fork" } }, { head_branch: "branch" },
      { conclusion: "failure" }, { status: "queued" }, { repository: { full_name: "someone/fork" } }]
      .map((patch) => ({ event: { ...event(), workflow_run: { ...event().workflow_run, ...patch } } })),
  ]) {
    assert.equal(authorize(candidate({ ...overrides, snapshot: () => assert.fail("untrusted API access"),
      getMain: () => assert.fail("untrusted main lookup") })).eligible, false);
  }
});

test("marker and latest version must be exact; skip already-released, drafts, minor, major or prerelease", () => {
  for (const marker of [null, "1.31.3", [], { version: 1 }, { version: "1.31.03" },
    { version: "v1.31.3" }, { version: "1.31.3-beta" }, { version: "1.31.3", extra: true }]) {
    assert.equal(markerVersion(marker), null);
  }
  const snap = fixture();
  assert.ok(nextPatchEligibility(VERSION, snap.tags, snap.releases, snap.latest).eligible);
  for (const version of ["1.31.2", "1.31.4", "1.32.0", "2.0.0", "1.31.3-rc.1", "1.31.3+build"]) {
    assert.equal(nextPatchEligibility(version, snap.tags, snap.releases, snap.latest).eligible, false);
  }
  assert.equal(nextPatchEligibility(VERSION, [...snap.tags, TAG], snap.releases, snap.latest).eligible, false);
  for (const previousVariant of [`${TAG}-rc.1`, `${TAG}-beta`, `${TAG}+build`, `${VERSION}-beta`]) {
    assert.equal(nextPatchEligibility(VERSION, [...snap.tags, previousVariant], snap.releases, snap.latest).eligible, false);
    assert.equal(nextPatchEligibility(VERSION, snap.tags, [...snap.releases, release(previousVariant, { prerelease: true })], snap.latest).eligible, false);
  }
  assert.equal(nextPatchEligibility(VERSION, [...snap.tags, "v1.31.30-beta"], snap.releases, snap.latest).eligible, true);
  assert.equal(nextPatchEligibility(VERSION, snap.tags, [...snap.releases, release(TAG, { draft: true })], snap.latest).eligible, false);
  assert.equal(nextPatchEligibility(VERSION, [...snap.tags, "v2.0.0"], snap.releases, snap.latest).eligible, false);
  assert.equal(nextPatchEligibility(VERSION, snap.tags, snap.releases, release("v1.31.1")).eligible, false);
});

test("tag reservation pins exact SHA, skips reruns and refuses to retag", () => {
  let tag = null, writes = 0;
  const args = { version: VERSION, sha: SHA, automatic: true, expectedSha: SHA,
    getExisting: () => tag, create: (tagName, sha) => { assert.equal(tagName, TAG); writes++; tag = sha; },
    reauthorize: () => authorize(candidate()), noRelease: () => true, getMain: () => SHA };
  assert.equal(reserveTag(args), SHA);
  assert.equal(writes, 1);
  assert.throws(() => reserveTag(args), /tag already exists/);
  assert.equal(writes, 1);
  assert.equal(reserveTag({ ...args, automatic: false }), SHA, "manual recovery of a matching tag");
  tag = OLD;
  assert.throws(() => reserveTag({ ...args, automatic: false }), /different commit/);
  assert.equal(writes, 1);
  tag = null;
  assert.throws(() => reserveTag({ ...args, expectedSha: OLD }), /no longer authorized/);
  assert.throws(() => reserveTag({ ...args, getMain: () => OLD }), /main advanced before/);
  assert.equal(writes, 1);
  assert.throws(() => reserveTag({ ...args, create: () => { throw new Error("422 ref exists"); } }), /422 ref exists/);
  assert.throws(() => reserveTag({ ...args, noRelease: () => false }), /release appeared/);
  assert.equal(writes, 2, "release appeared; tag stays reserved for manual recovery");
});

test("an exact remote ref is selected and annotated tags are peeled to the commit", () => {
  const ref = (tag, sha, type = "commit") => ({ ref: `refs/tags/${tag}`, object: { sha, type } });
  const never = () => assert.fail("unexpected tag peel");
  assert.equal(resolveTagCommit([], TAG, never), null);
  assert.equal(resolveTagCommit([ref(`${TAG}-beta`, OLD), ref(TAG, SHA)], TAG, never), SHA);
  assert.equal(resolveTagCommit([ref(TAG, OLD, "tag")], TAG, (sha) => {
    assert.equal(sha, OLD); return { object: { type: "commit", sha: SHA } };
  }), SHA);
  assert.throws(() => resolveTagCommit([ref(TAG, OLD, "tag")], TAG, () => ({ object: { type: "tag", sha: OLD } })), /annotated tag chain/);
  assert.throws(() => resolveTagCommit([ref(TAG, OLD), ref(TAG, SHA)], TAG, never), /ambiguous matching tag/);
  assert.throws(() => resolveTagCommit([ref(TAG, OLD, "tree")], TAG, never), /does not resolve to a commit/);
});

test("published release verification matches the exact bundle digest and type", () => {
  const bytes = Buffer.from("hello");
  const asset = { name: "heatpump-flow-card.js", state: "uploaded", size: 5,
    digest: "sha256:2cf24dba5fb0a30e26e83b2ac5b9e29e1b161e5c1fa7425e73043362938b9824" };
  const published = { ...release(TAG), assets: [asset] };
  assert.doesNotThrow(() => verifyReleaseAsset(published, VERSION, bytes));
  assert.throws(() => verifyReleaseAsset({ ...published, draft: true }, VERSION, bytes), /not published/);
  assert.throws(() => verifyReleaseAsset({ ...published, prerelease: true }, VERSION, bytes), /not published/);
  assert.throws(() => verifyReleaseAsset({ ...published, assets: [{ ...asset, digest: "sha256:wrong" }] }, VERSION, bytes), /asset does not match/);
  assert.throws(() => verifyReleaseAsset({ ...published, assets: [asset, asset] }, VERSION, bytes), /asset does not match/);
});

test("workflow wiring is opt-in and keeps the write token away from untrusted triggers", () => {
  const workflow = yaml.load(readFileSync(resolve(ROOT, ".github/workflows/release.yml"), "utf8"));
  assert.deepEqual(workflow.on.workflow_run, { workflows: Object.values(REQUIRED_CHECKS), branches: ["main"], types: ["completed"] });
  assert.deepEqual(workflow.on.push.tags, ["v*"]);
  assert.ok(workflow.on.workflow_dispatch);
  assert.equal(workflow.permissions.contents, "read");
  assert.equal(workflow.jobs.auto_guard.permissions, undefined, "guard inherits read-only permissions");
  assert.match(workflow.jobs.auto_guard.if, /workflow_run.event == 'push'/);
  assert.match(workflow.jobs.auto_guard.if, /head_repository.full_name == github.repository/);
  assert.match(workflow.jobs.release.if, /auto_guard.outputs.eligible == 'true'/);
  assert.equal(workflow.jobs.release.permissions.contents, "write");
  for (const job of [workflow.jobs.auto_guard, workflow.jobs.release]) {
    const checkout = job.steps.find((step) => step.uses?.startsWith("actions/checkout@"));
    assert.equal(checkout.with.ref, undefined, "use the trusted default checkout, never an event-derived ref");
    assert.equal(checkout.with["persist-credentials"], false);
  }
  assert.equal(workflow.jobs.release.concurrency["cancel-in-progress"], false);
  const publisher = workflow.jobs.release.steps.find((step) => step.name === "Publish release");
  assert.equal(publisher.if, "steps.tag.outputs.publish == 'true'");
  assert.equal(publisher.with.target_commitish, "${{ steps.tag.outputs.sha }}");
  assert.equal(publisher.with.overwrite_files, "${{ github.event_name != 'workflow_run' }}");
  for (const file of ["security.yml", "docs.yml"]) {
    const trigger = yaml.load(readFileSync(resolve(ROOT, ".github/workflows", file), "utf8")).on.push;
    assert.ok(trigger.paths.includes(MARKER), `${file} must run on explicit marker preparation`);
  }
});

// Exercise the actual guard CLI on a real git checkout with a file-backed fake
// gh API. It is intentionally impossible for this test to publish to GitHub.
test("workflow entry point checks HEAD marker, exact API runs and emits a pinned SHA", () => {
  const temp = mkdtempSync(resolve(tmpdir(), "flow-release-"));
  try {
    const git = (...args) => execFileSync("git", args, { cwd: temp, encoding: "utf8", stdio: ["ignore", "pipe", "pipe"] }).trim();
    const write = (p, value) => writeFileSync(resolve(temp, p), JSON.stringify(value));
    const cli = resolve(ROOT, "tools/release-guard.mjs");
    git("init", "-q", "-b", "main");
    git("config", "user.name", "fixture"); git("config", "user.email", "fixture@example.invalid");
    mkdirSync(resolve(temp, ".github")); mkdirSync(resolve(temp, "dist")); mkdirSync(resolve(temp, "tools")); mkdirSync(resolve(temp, "bin"));
    copyFileSync(resolve(ROOT, "tools/release-notes.mjs"), resolve(temp, "tools/release-notes.mjs"));
    writeFileSync(resolve(temp, "CHANGELOG.md"), "## [1.31.3]\n\nPatch notes.\n");
    writeFileSync(resolve(temp, "dist/heatpump-flow-card.js"), `const CARD_VERSION = "${VERSION}";\n`);
    write("package.json", { version: VERSION }); write("package-lock.json", { version: VERSION, packages: { "": { version: VERSION } } });
    git("add", "."); git("commit", "-qm", "base");
    const baseSha = git("rev-parse", "HEAD");
    git("checkout", "-qb", "unrelated");
    git("commit", "--allow-empty", "-qm", "unrelated branch");
    const divergentSha = git("rev-parse", "HEAD");
    git("checkout", "-q", "main");
    write(MARKER, { version: VERSION }); git("add", MARKER); git("commit", "-qm", "prepare patch");
    const sha = git("rev-parse", "HEAD");
    // The test double handles precisely the allowed API endpoints; it only
    // creates a ref in its local JSON file. No network access or token exists.
    writeFileSync(resolve(temp, "bin/gh"), `#!/usr/bin/env node
const fs=require('node:fs');
const data=JSON.parse(fs.readFileSync(process.env.TEST_API));
const args=process.argv.slice(2);const path=args.find(arg=>arg.startsWith('repos/'));
let out;
if(path.includes('/git/ref/heads/main'))out={object:{sha:data.sha}};
else if(path.includes('/actions/workflows/'))out=data.runs[path.match(/workflows\\/([^/]+)\\/runs/)[1]];
else if(path.includes('/releases/latest'))out=data.latest;
else if(path.includes('/releases/tags/'))out=data.releases.find(r=>r.tag_name===path.split('/').at(-1));
else if(path.includes('/releases?'))out=[data.releases];
else if(path.includes('/tags?'))out=[data.tags.map(name=>({name}))];
else if(path.includes('/git/matching-refs/tags/'))out=(data.refs||[]).filter(r=>r.ref.startsWith('refs/tags/'+path.split('/').at(-1)));
else if(path.endsWith('/git/refs')&&args.includes('POST')){
 const ref=args.find(a=>a.startsWith('ref=')).slice(4),sha=args.find(a=>a.startsWith('sha=')).slice(4);
 if((data.refs||[]).some(r=>r.ref===ref))process.exit(92);
 out={ref,object:{type:'commit',sha}};data.refs=[...(data.refs||[]),out];data.tags.push(ref.slice(10));data.writes=(data.writes||0)+1;
 fs.writeFileSync(process.env.TEST_API,JSON.stringify(data));
}else process.exit(91);
console.log(JSON.stringify(out));
`, { mode: 0o755 });
    const previousRef = { ref: "refs/tags/v1.31.2", object: { type: "commit", sha: baseSha } };
    const data = { ...fixture(), refs: [previousRef] };
    write("event.json", event(sha)); write("api.json", { ...data, sha, runs: checks(sha) });
    const output = resolve(temp, "output.txt");
    const env = { ...process.env, PATH: `${resolve(temp, "bin")}:${process.env.PATH}`, GH_TOKEN: "", GITHUB_REPOSITORY: REPOSITORY,
      GITHUB_EVENT_NAME: "workflow_run", GITHUB_SHA: sha, EXPECTED_SHA: sha, GITHUB_EVENT_PATH: resolve(temp, "event.json"), GITHUB_OUTPUT: output, TEST_API: resolve(temp, "api.json") };
    const call = (...args) => { writeFileSync(output, ""); execFileSync(process.execPath, [cli, ...(args.length ? args : ["authorize"])], { cwd: temp, env, encoding: "utf8" }); return readFileSync(output, "utf8"); };
    assert.equal(call(), `eligible=true\nversion=${VERSION}\nsha=${sha}\n`);
    for (const wrongSha of [divergentSha, sha]) {
      write("api.json", { ...data, sha, runs: checks(sha), refs: [{ ...previousRef, object: { type: "commit", sha: wrongSha } }] });
      assert.equal(call(), "eligible=false\n", "previous stable tag must be a strict ancestor");
    }
    write("api.json", { ...data, sha, runs: checks(sha), refs: [] });
    assert.equal(call(), "eligible=false\n", "previous stable tag must resolve");
    write("api.json", { ...data, sha, runs: checks(sha), tags: [...data.tags, `${TAG}-rc.1`] });
    assert.equal(call(), "eligible=false\n", "prerelease promotion remains manual");
    const existing = fixture(); write("api.json", { ...existing, tags: [...existing.tags, TAG], sha, runs: checks(sha) });
    assert.equal(call(), "eligible=false\n");
    write("api.json", { ...data, sha, runs: checks(sha) });
    assert.equal(call("reserve-tag", VERSION), `publish=true\nsha=${sha}\n`);
    assert.equal(call("reserve-tag", VERSION), "publish=false\n", "duplicate workflow_run is no-op");
    const reserved = JSON.parse(readFileSync(resolve(temp, "api.json"), "utf8"));
    assert.equal(reserved.writes, 1);
    assert.deepEqual(reserved.refs, [previousRef, { ref: `refs/tags/${TAG}`, object: { type: "commit", sha } }]);
    // Verify the exact bundle and published release using the same real CLI.
    const bytes = readFileSync(resolve(temp, "dist/heatpump-flow-card.js"));
    const published = { ...release(TAG), assets: [{ name: "heatpump-flow-card.js", state: "uploaded",
      size: bytes.length, digest: `sha256:${createHash("sha256").update(bytes).digest("hex")}` }] };
    write("api.json", { ...reserved, releases: [...reserved.releases, published], latest: published });
    assert.equal(call("verify-release", VERSION), "");
    // A next ordinary main commit does not inherit/reuse the marker from HEAD's parent.
    git("commit", "--allow-empty", "-qm", "unrelated push");
    const newer = git("rev-parse", "HEAD"); env.GITHUB_SHA = newer; write("event.json", event(newer)); write("api.json", { ...data, sha: newer, runs: checks(newer) });
    assert.equal(call(), "eligible=false\n");
  } finally { rmSync(temp, { recursive: true, force: true }); }
});
