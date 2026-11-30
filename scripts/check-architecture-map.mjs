import { statSync } from "node:fs";
import { resolve } from "node:path";

export const mapPath = "docs/architecture/architecture-map.html";

// The browser and the repository check read the same embedded data.
export function checkArchitectureMap(html, root) {
  const match = html.match(
    /<script id="architecture-data" type="application\/json">([^]*?)<\/script>/,
  );
  function requireValue(condition, message) {
    if (!condition) throw new Error(`${mapPath}: ${message}`);
  }
  requireValue(match, "缺少内嵌节点数据");
  const { reviewed, states, nodes } = JSON.parse(match[1]);
  const date = new Date(reviewed);
  requireValue(
    /^\d{4}-\d{2}-\d{2}$/.test(reviewed) &&
      Number.isFinite(+date) &&
      date.toISOString().startsWith(reviewed),
    "全图复核日期无效",
  );
  requireValue(
    Array.isArray(states) &&
      states.length &&
      states.every(nonempty) &&
      new Set(states).size === states.length,
    "状态表为空或有重复值",
  );
  requireValue(Array.isArray(nodes) && nodes.length > 1, "需要项目与模块节点");
  const ids = new Set();
  for (const node of nodes) {
    requireValue(
      typeof node?.id === "string" &&
        /^[a-z][a-z0-9-]*$/.test(node.id) &&
        !ids.has(node.id),
      `无效或重复的节点 ID ${node?.id}`,
    );
    ids.add(node.id);
    requireValue(
      [node.name, node.stage, node.note].every(nonempty) &&
        states.includes(node.status),
      `${node.id} 缺少名称、阶段、说明或有效状态`,
    );
    requireValue(
      Array.isArray(node.sources) && node.sources.length,
      `${node.id} 缺少依据`,
    );
    for (const source of node.sources) {
      requireValue(
        nonempty(source) &&
          source
            .split("/")
            .every(
              (part) =>
                part.length > 0 &&
                part !== "." &&
                part !== ".." &&
                !part.includes("\\"),
            ) &&
          statSync(resolve(root, source), { throwIfNoEntry: false })?.isFile(),
        `${node.id} 的仓库文件不存在或路径无效：${source}`,
      );
    }
  }
  requireValue(
    nodes.filter((node) => node.parent === null).length === 1,
    "必须恰有一个根节点",
  );
  for (const { id, parent, needs } of nodes) {
    requireValue(parent === null || ids.has(parent), `${id} 的父节点不存在`);
    requireValue(
      Array.isArray(needs) &&
        new Set(needs).size === needs.length &&
        needs.every((upstream) => ids.has(upstream)),
      `${id} 的上游节点不存在或重复`,
    );
  }
  function checkCycles(label, targets) {
    const graph = new Map(nodes.map((node) => [node.id, targets(node)]));
    const visiting = new Set();
    const done = new Set();
    function visit(id) {
      if (done.has(id)) return;
      requireValue(!visiting.has(id), `${label}在 ${id} 形成循环`);
      visiting.add(id);
      graph.get(id).forEach(visit);
      visiting.delete(id);
      done.add(id);
    }
    ids.forEach(visit);
  }
  checkCycles("归属", (node) => (node.parent === null ? [] : [node.parent]));
  checkCycles("前置依赖", (node) => node.needs);
}

function nonempty(value) {
  return typeof value === "string" && value.trim().length > 0;
}
