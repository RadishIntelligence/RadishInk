import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";
import { fileURLToPath } from "node:url";
import { checkArchitectureMap, mapPath } from "./check-architecture-map.mjs";
import {
  AGENTS_MAX_BYTES,
  AGENTS_MAX_LINES,
  CLAUDE_ENTRY_TEMPLATE,
  agentEntryErrors,
  checkPrRoute,
  docFrontmatterErrors,
  governanceErrors,
  loadGovernance,
  licenseErrors,
  parseYaml,
  textErrors,
  validCommitSubject,
} from "./check-repo.mjs";

const baseline = loadGovernance();
test("current repository contract is coherent", () => {
  assert.deepEqual(governanceErrors(baseline), []);
});

const mutations = [
  [
    "publish workflow allows a replacement repository with the same name",
    (x) => {
      x.publication.jobs.publish.if = x.publication.jobs.publish.if.replace(
        "github.repository_id == '1405083121' && ",
        "",
      );
    },
  ],
  [
    "publish retry is not bound to the current repository",
    (x) => {
      const step = x.publication.jobs.publish.steps.find((entry) =>
        entry.run?.includes("--check-tags"),
      );
      step.run = step.run.replace('--repository "$GITHUB_REPOSITORY"', "");
    },
  ],
  [
    "publish workflow downloads the complete source companion again",
    (x) => {
      x.publication.jobs.publish.steps.unshift({
        run: "node scripts/distribution/source-bundle.mjs --fetch\n",
      });
    },
  ],
  [
    "containerd image store verification removed",
    (x) => {
      x.workflow.jobs["server-quality"].steps = x.workflow.jobs[
        "server-quality"
      ].steps.filter(
        (step) => !step.run?.includes("io.containerd.snapshotter.v1"),
      );
    },
  ],
  [
    "base source inventory gate removed",
    (x) => {
      x.workflow.jobs["server-quality"].steps = x.workflow.jobs[
        "server-quality"
      ].steps.filter(
        (step) => !step.run?.startsWith("pnpm check:base-image-plan"),
      );
    },
  ],
  [
    "source identities omitted from reviewed plan",
    (x) => {
      x.baseImagePlan.requirements.pop();
    },
  ],
  [
    "candidate build can write a full version tag",
    (x) => {
      x.publication.jobs.publish.steps.find(
        (step) => step.id === "web",
      ).with.tags = "radishink-web:v26.11.1-test";
    },
  ],
  [
    "candidate build pins the old image name after transfer",
    (x) => {
      const step = x.publication.jobs.publish.steps.find(
        (entry) => entry.id === "server",
      );
      step.with.outputs = step.with.outputs.replace(
        "${{ steps.release.outputs.server_image }}",
        "ghcr.io/laugh0608/radishink-server",
      );
    },
  ],
  [
    "publish workflow loses the conflict check",
    (x) => {
      const step = x.publication.jobs.publish.steps.find((entry) =>
        entry.run?.includes("--check-tags"),
      );
      step.run = step.run.replace(
        "release-pair.mjs --check-tags",
        "release-pair.mjs",
      );
    },
  ],
  [
    "pull deployment loses smoke",
    (x) => {
      x.workflow.jobs["server-quality"].steps = x.workflow.jobs[
        "server-quality"
      ].steps.filter((step) => !step.run?.startsWith("pnpm test:deployment"));
    },
  ],
  [
    "pull Compose silently builds",
    (x) => {
      x.releaseCompose.services.server.build = ".";
    },
  ],
  [
    "pull Compose uses a floating image",
    (x) => {
      x.releaseCompose.services.web.image =
        "ghcr.io/laugh0608/radishink-web:latest";
    },
  ],
  [
    "pull Compose creates an implicit empty volume",
    (x) => {
      delete x.releaseCompose.volumes.workspace.external;
    },
  ],
  [
    "missing image verification",
    (x) => {
      x.workflow.jobs["server-quality"].steps = x.workflow.jobs[
        "server-quality"
      ].steps.filter(
        (step) => !step.run?.startsWith("pnpm check:image-distribution"),
      );
    },
  ],
  [
    "missing source material build gate",
    (x) => {
      x.serverDockerfile = x.serverDockerfile.replace(
        "node scripts/distribution/image-notices.mjs --modules",
        "echo scripts/distribution/image-notices.mjs --modules",
      );
    },
  ],
  [
    "generated materials omitted from final image",
    (x) => {
      x.serverDockerfile = x.serverDockerfile.replace(
        "COPY --from=builder /runtime/distribution ./distribution\n",
        "",
      );
    },
  ],
  [
    "server metadata loses historical license scope",
    (x) => {
      x.serverPackage.license = "UNLICENSED";
    },
  ],
  [
    "Web base notices omitted",
    (x) => {
      x.webDockerfile = x.webDockerfile.replace(
        "RUN sh /tmp/capture-web-base-notices.sh",
        "RUN true #",
      );
    },
  ],
  [
    "server test bypasses build",
    (x) => {
      x.serverPackage.scripts["test:ci"] = "echo success";
    },
  ],
  [
    "missing server dependency",
    (x) => {
      x.workflow.jobs["candidate-quality"].needs = [
        "repo-hygiene",
        "web-quality",
      ];
    },
  ],
  [
    "missing server tests",
    (x) => {
      x.workflow.jobs["server-quality"].steps = x.workflow.jobs[
        "server-quality"
      ].steps.filter((step) => step.run !== "pnpm test:server");
    },
  ],
  [
    "missing server architecture",
    (x) => {
      x.workflow.jobs["server-quality"].strategy.matrix.os = ["ubuntu-24.04"];
    },
  ],
  [
    "server result replaced with success",
    (x) => {
      x.workflow.jobs["candidate-quality"].steps[0].env.SERVER_RESULT =
        "success";
    },
  ],
  [
    "unrelated dependency build disabled",
    (x) => {
      x.pkg.pnpm.neverBuiltDependencies.push("esbuild");
    },
  ],
  [
    "accidental release activation",
    (x) => x.activeWorkflows.push("release.yml"),
  ],
  [
    "push-triggered CI",
    (x) => {
      x.workflow.on.push = { branches: ["dev"] };
    },
  ],
  [
    "path filter leaving checks pending",
    (x) => {
      x.workflow.on.pull_request.paths = ["apps/web/**"];
    },
  ],
  [
    "aggregator skips after failures",
    (x) => {
      delete x.workflow.jobs["candidate-quality"].if;
    },
  ],
  [
    "missing Web dependency",
    (x) => {
      x.workflow.jobs["candidate-quality"].needs = ["repo-hygiene"];
    },
  ],
  [
    "masked aggregate failure",
    (x) => {
      x.workflow.jobs["candidate-quality"].steps[0].run += "\nexit 0\n";
    },
  ],
  [
    "component skipped",
    (x) => {
      x.workflow.jobs["web-quality"].if = "false";
    },
  ],
  [
    "lint failure ignored",
    (x) => {
      x.workflow.jobs["web-quality"].steps[4]["continue-on-error"] = true;
    },
  ],
  [
    "missing binary asset check",
    (x) => {
      const hygiene = x.workflow.jobs["repo-hygiene"];
      hygiene.steps = hygiene.steps.filter(
        (step) => step.name !== "Check binary asset policy",
      );
    },
  ],
  [
    "binary asset check skipped on pull requests",
    (x) => {
      const step = x.workflow.jobs["repo-hygiene"].steps.find(
        (step) => step.name === "Check binary asset policy",
      );
      step.if = "github.event_name != 'pull_request'";
    },
  ],
  [
    "binary asset check failure ignored",
    (x) => {
      const step = x.workflow.jobs["repo-hygiene"].steps.find(
        (step) => step.name === "Check binary asset policy",
      );
      step["continue-on-error"] = true;
    },
  ],
  [
    "missing tests",
    (x) => {
      x.workflow.jobs["web-quality"].steps = x.workflow.jobs[
        "web-quality"
      ].steps.filter((s) => s.run !== "pnpm test:web");
    },
  ],
  [
    "mismatched required context",
    (x) => {
      x.ruleset.rules[3].parameters.required_status_checks[0].context =
        "Old CI";
    },
  ],
  [
    "unrestricted admin bypass",
    (x) => {
      x.ruleset.bypass_actors[0].bypass_mode = "always";
    },
  ],
  [
    "wrong protected branch",
    (x) => {
      x.ruleset.conditions.ref_name.include = ["refs/heads/master"];
    },
  ],
  [
    "release tag track excluded from protection",
    (x) => {
      x.tagProtectionRuleset.conditions.ref_name.include.pop();
    },
  ],
  [
    "tag creation bypass extends to moving or deleting tags",
    (x) => {
      x.tagProtectionRuleset.bypass_actors = x.tagCreationRuleset.bypass_actors;
    },
  ],
  [
    "release tag creation rule removed",
    (x) => {
      x.tagCreationRuleset.rules = [];
    },
  ],
  [
    "squash introduced",
    (x) => {
      x.settings.allow_squash_merge = true;
    },
  ],
  [
    "dev deletion after merge",
    (x) => {
      x.settings.delete_branch_on_merge = true;
    },
  ],
  [
    "empty test script",
    (x) => {
      x.pkg.scripts["test:web"] = "echo passed";
    },
  ],
  [
    "wrong package manager",
    (x) => {
      x.pkg.packageManager = "pnpm@11.19.0";
    },
  ],
  [
    "wrong Vercel output",
    (x) => {
      x.vercel.outputDirectory = "dist";
    },
  ],
  [
    "main deployment disabled",
    (x) => {
      x.vercel.git.deploymentEnabled.main = false;
    },
  ],
  [
    "dev deployment enabled",
    (x) => {
      x.vercel.git.deploymentEnabled.dev = true;
    },
  ],
  [
    "unmatched branch deployments enabled",
    (x) => {
      delete x.vercel.git.deploymentEnabled["**"];
    },
  ],
  [
    "builds unconditionally skipped",
    (x) => {
      x.vercel.ignoreCommand = "exit 0";
    },
  ],
];
for (const [name, mutate] of mutations) {
  test(`reject ${name}`, () => {
    const broken = structuredClone(baseline);
    mutate(broken);
    assert.notDeepEqual(governanceErrors(broken), []);
  });
}

test("actual aggregate shell rejects failed, cancelled, skipped and missing results", () => {
  const directory = mkdtempSync(join(tmpdir(), "radishink-governance-"));
  const step = baseline.workflow.jobs["candidate-quality"].steps[0];
  try {
    for (const repo of ["success", "failure", "cancelled", "skipped", ""]) {
      for (const web of ["success", "failure", "cancelled", "skipped", ""]) {
        for (const server of [
          "success",
          "failure",
          "cancelled",
          "skipped",
          "",
        ]) {
          const result = spawnSync(
            "bash",
            ["-e", "-o", "pipefail", "-c", step.run],
            {
              env: {
                ...process.env,
                REPO_RESULT: repo,
                WEB_RESULT: web,
                SERVER_RESULT: server,
                GITHUB_STEP_SUMMARY: join(directory, "summary"),
              },
            },
          );
          assert.ifError(result.error);
          assert.equal(
            result.status === 0,
            repo === "success" && web === "success" && server === "success",
            `${repo}/${web}/${server}`,
          );
        }
      }
    }
    assert.match(
      readFileSync(join(directory, "summary"), "utf8"),
      /Repo Hygiene:/,
    );
  } finally {
    rmSync(directory, { recursive: true, force: true });
  }
});

test("PR routing allows daily dev work and main integration/hotfix only", () => {
  assert.equal(checkPrRoute("dev", "agent/fix-copy"), null);
  assert.equal(checkPrRoute("main", "dev"), null);
  assert.equal(checkPrRoute("main", "hotfix/copy"), null);
  assert.ok(checkPrRoute("main", "agent/new-feature"));
  assert.ok(checkPrRoute("main", "hotfix/"));
  assert.ok(checkPrRoute("master", "dev"));
});

test("agent entry checks enforce CLAUDE.md pointer template and AGENTS.md line and byte budgets", () => {
  const root = fileURLToPath(new URL("../", import.meta.url));
  assert.deepEqual(
    agentEntryErrors(
      readFileSync(join(root, "AGENTS.md"), "utf8"),
      readFileSync(join(root, "CLAUDE.md"), "utf8"),
    ),
    [],
  );
  const exactBudget = `${Array(AGENTS_MAX_LINES).fill("line").join("\n")}\n`;
  const overBudget = `${Array(AGENTS_MAX_LINES + 1).fill("line").join("\n")}\n`;
  const exactBytes = `${"a".repeat(AGENTS_MAX_BYTES - 1)}\n`;
  const overBytes = `${"a".repeat(AGENTS_MAX_BYTES)}\n`;
  const overUtf8Bytes = `${"字".repeat(Math.floor(AGENTS_MAX_BYTES / 3) + 1)}\n`;
  assert.deepEqual(agentEntryErrors(exactBudget, CLAUDE_ENTRY_TEMPLATE), []);
  assert.ok(agentEntryErrors(overBudget, CLAUDE_ENTRY_TEMPLATE).length > 0);
  assert.deepEqual(agentEntryErrors(exactBytes, CLAUDE_ENTRY_TEMPLATE), []);
  assert.ok(agentEntryErrors(overBytes, CLAUDE_ENTRY_TEMPLATE).length > 0);
  assert.ok(agentEntryErrors(overUtf8Bytes, CLAUDE_ENTRY_TEMPLATE).length > 0);
  assert.ok(agentEntryErrors("", CLAUDE_ENTRY_TEMPLATE).length > 0);
  assert.ok(agentEntryErrors(exactBudget, exactBudget).length > 0);
  assert.ok(
    agentEntryErrors(exactBudget, CLAUDE_ENTRY_TEMPLATE.trimEnd()).length > 0,
  );
  assert.ok(
    agentEntryErrors(
      exactBudget,
      CLAUDE_ENTRY_TEMPLATE.replace(/\n/g, "\r\n"),
    ).length > 0,
  );
});

test("commit policy preserves true merges, not forged merge titles", () => {
  assert.equal(validCommitSubject("fix(copy): 修复公式"), true);
  assert.equal(validCommitSubject("feat!: 改变存储格式"), true);
  assert.equal(validCommitSubject("Merge branch 'main'", 2), true);
  assert.equal(validCommitSubject("Merge branch 'main'", 1), false);
  assert.equal(validCommitSubject("update stuff"), false);
});

test("text rules catch BOM, CRLF, missing newline and trailing space", () => {
  assert.deepEqual(textErrors("ok.md", "说明  \n继续\n"), []);
  assert.ok(textErrors("bad.ts", "\uFEFFconst a = 1; \r\n").length >= 3);
  assert.ok(textErrors("bad.md", "说明").length);
});

test("docFrontmatterErrors allows legacy docs and valid controlled values while rejecting violations", () => {
  const root = fileURLToPath(new URL("../", import.meta.url));
  assert.deepEqual(
    docFrontmatterErrors(
      "docs/STANDARDS.md",
      readFileSync(join(root, "docs/STANDARDS.md"), "utf8"),
    ),
    [],
  );
  assert.deepEqual(docFrontmatterErrors("docs/legacy.md", "# 无元数据文档\n"), []);
  assert.deepEqual(
    docFrontmatterErrors("docs/unclosed.md", "---\nmaintenance: invalid\n"),
    [],
  );
  for (const valid of [
    "---\nmaintenance: frozen\n---\n# Title\n",
    "---\nmaintenance: living\nstatus: open\n---\n# Title\n",
    "---\nmaintenance: normative\nstatus: done\nauthority: reference\n---\n",
    "---\nmaintenance: living\nstatus: closed\n---\n",
    "---\nmaintenance: living\nstatus: partial\nstatusNote: 等待上游契约确认\n---\n",
    '---\nmaintenance: "living" # 注释\nstatus: \'blocked\'\nstatusNote: "等待外部验收 #1"\nauthority: reference\ntitle: 兼容其他字段\n---\n',
    "---\nstatus: open\nstatusNote: 补充背景说明\n---\n",
  ]) {
    assert.deepEqual(docFrontmatterErrors("docs/valid.md", valid), [], valid);
  }
  for (const [invalid, pattern] of [
    ["---\nmaintenance: active\n---\n", /maintenance/],
    ["---\nmaintenance:\n---\n", /maintenance/],
    ["---\nstatus: wip\n---\n", /status 值无效/],
    ["---\nstatus: done ✅\n---\n", /status 值无效/],
    ["---\nstatus: partial\n---\n", /statusNote/],
    ["---\nstatus: partial\nstatusNote:   \n---\n", /statusNote/],
    ['---\nstatus: blocked\nstatusNote: ""\n---\n', /statusNote/],
    ["---\nstatus: blocked\nstatusNote: null\n---\n", /statusNote/],
    ["---\nstatusNote: 孤立备注\n---\n", /同时声明 status/],
    ["---\nstatus: open\nstatusNote:\n---\n", /statusNote 不能为空/],
    ["---\nauthority: official\n---\n", /authority/],
    ["---\nauthority:\n---\n", /authority/],
  ]) {
    const errors = docFrontmatterErrors("docs/invalid.md", invalid);
    assert.ok(errors.length > 0, `expected error for:\n${invalid}`);
    assert.match(errors.join("\n"), pattern);
  }
});

test("YAML parser rejects duplicate keys rather than silently overriding rules", () => {
  assert.throws(() => parseYaml("on: {}\non: {push: null}\n"));
  assert.ok(parseYaml("on:\n  workflow_dispatch:\n").on);
});

test("license checks preserve upstream text and detect stale or swapped distribution notices", () => {
  const project = "RadishInk Source-Available License\nNew terms\n";
  const original = "MIT License\nOriginal attribution and terms\n";
  const contract = {
    project,
    original,
    upstream: original,
    distributedProject: project,
    distributedUpstream: original,
  };
  assert.deepEqual(licenseErrors(contract), []);
  for (const mutation of [
    { upstream: project },
    { upstream: "" },
    { upstream: original.replace("attribution", "replacement") },
    { distributedUpstream: project },
    { distributedProject: original },
    { project: original, distributedProject: original },
  ])
    assert.ok(licenseErrors({ ...contract, ...mutation }).length > 0);
});

test("architecture map loads the actual module tree and evidence paths", () => {
  const root = fileURLToPath(new URL("../", import.meta.url));
  checkArchitectureMap(readFileSync(join(root, mapPath), "utf8"), root);
});

test("architecture map rejects broken hierarchy, dependency and evidence data", () => {
  const leaf = {
    id: "leaf",
    parent: "root",
    name: "模块",
    status: "已实现",
    stage: "P1",
    note: "本地实现",
    sources: ["README.md"],
    needs: [],
  };
  const data = {
    reviewed: "2026-11-30",
    states: ["已实现"],
    nodes: [
      { ...leaf, id: "root", parent: null },
      leaf,
      { ...leaf, id: "other", needs: ["leaf"] },
    ],
  };
  const root = fileURLToPath(new URL("../", import.meta.url));
  const check = (fixture) =>
    checkArchitectureMap(
      `<script id="architecture-data" type="application/json">${JSON.stringify(fixture)}</script>`,
      root,
    );
  check(data);
  for (const [change, diagnostic] of [
    [{ id: "root" }, /重复的节点 ID/],
    [{ parent: null }, /根节点/],
    [{ parent: "absent" }, /父节点不存在/],
    [{ parent: "leaf" }, /归属.*循环/],
    [{ needs: ["absent"] }, /上游节点/],
    [{ needs: ["other"] }, /依赖.*循环/],
    [{ status: "任意值" }, /有效状态/],
    [{ stage: "" }, /阶段/],
    [{ sources: [] }, /缺少依据/],
    [{ sources: ["absent.md"] }, /仓库文件不存在/],
    [{ sources: ["../README.md"] }, /路径无效/],
  ]) {
    const broken = structuredClone(data);
    Object.assign(broken.nodes[1], change);
    assert.throws(() => check(broken), diagnostic);
  }
  assert.throws(() => check({ ...data, reviewed: "2026-02-31" }), /日期无效/);
});
