import { spawn } from "node:child_process";
import assert from "node:assert/strict";
import readline from "node:readline";

const child = spawn(process.execPath, ["dist/index.js"], {
  stdio: ["pipe", "pipe", "pipe"],
});

const rl = readline.createInterface({ input: child.stdout });
const pending = new Map();
let nextId = 1;

rl.on("line", (line) => {
  if (!line.trim()) return;
  const msg = JSON.parse(line);
  if (msg.id && pending.has(msg.id)) {
    const { resolve } = pending.get(msg.id);
    pending.delete(msg.id);
    resolve(msg);
  }
});

let stderrBuf = "";
child.stderr.on("data", (d) => { stderrBuf += d.toString(); });

function rpc(method, params = {}) {
  const id = nextId++;
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error("Timeout waiting for " + method)), 20000);
    pending.set(id, {
      resolve: (v) => { clearTimeout(timer); resolve(v); },
    });
    child.stdin.write(JSON.stringify({ jsonrpc: "2.0", id, method, params }) + "\n");
  });
}

function notify(method, params = {}) {
  child.stdin.write(JSON.stringify({ jsonrpc: "2.0", method, params }) + "\n");
}

try {
  // 1. initialize
  const init = await rpc("initialize", {
    protocolVersion: "2024-11-05",
    capabilities: {},
    clientInfo: { name: "cfj-e2e-test", version: "1.0.0" },
  });
  assert.equal(init.result?.serverInfo?.name, "cfj-link-mcp-server");
  notify("notifications/initialized");

  // 2. tools/list
  const list = await rpc("tools/list");
  const toolNames = (list.result?.tools || []).map((t) => t.name).sort();
  assert.deepEqual(toolNames, [
    "compare_plans",
    "get_checkout_link",
    "get_destination_pricing",
    "search_esim_plans",
  ]);

  // 3. search_esim_plans
  const s1 = await rpc("tools/call", {
    name: "search_esim_plans",
    arguments: { destination: "日本", max_price_usd: 55 },
  });
  assert.ok(!s1.result?.isError, "search_esim_plans failed");
  const s1Data = JSON.parse(s1.result.content[0].text);
  assert.equal(s1Data.total_catalog_plans, 67);
  assert.ok(s1Data.matched_count > 0);
  assert.ok(s1Data.plans.every((p) => p.price_usd <= 55 && p.coverage.includes("JP")));

  // 4. get_destination_pricing
  const d1 = await rpc("tools/call", {
    name: "get_destination_pricing",
    arguments: { destination: "HK" },
  });
  assert.ok(!d1.result?.isError, "get_destination_pricing failed");
  const d1Data = JSON.parse(d1.result.content[0].text);
  assert.equal(d1Data.destination_code, "HK");
  assert.ok(d1Data.plan_count >= 12);
  assert.equal(d1Data.official_pages.en, "https://www.cfj-global.com/en/esim/hk");

  // 5. compare_plans
  const ids = d1Data.plans.slice(0, 3).map((p) => p.package_id);
  const c1 = await rpc("tools/call", {
    name: "compare_plans",
    arguments: { package_ids: ids },
  });
  assert.ok(!c1.result?.isError, "compare_plans failed");
  const c1Data = JSON.parse(c1.result.content[0].text);
  assert.equal(c1Data.compared_count, 3);

  // 6. get_checkout_link
  const l1 = await rpc("tools/call", {
    name: "get_checkout_link",
    arguments: { package_id: ids[0], lang: "zh-TW" },
  });
  assert.ok(!l1.result?.isError, "get_checkout_link failed");
  const l1Data = JSON.parse(l1.result.content[0].text);
  assert.ok(l1Data.checkout_url.startsWith("https://web-app.cfj-global.com/?country="));
  assert.equal(l1Data.destination_page_url, "https://www.cfj-global.com/esim/hk");

  console.log(JSON.stringify({
    status: "PASS",
    tools: toolNames,
    catalog_plans: s1Data.total_catalog_plans,
    jp_matched: s1Data.matched_count,
    hk_plans: d1Data.plan_count,
    compared: c1Data.compared_count,
    checkout_url: l1Data.checkout_url,
  }, null, 2));
} finally {
  child.kill();
  if (stderrBuf) console.error("SERVER STDERR:", stderrBuf);
}
