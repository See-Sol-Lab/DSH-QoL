import {
  projectMemoryFileName
} from "../chunks/chunk-O7M7O2T2.js";
import {
  dshHome
} from "../chunks/chunk-TZ7PW3YJ.js";
import {
  __callDispose,
  __decorateElement,
  __decoratorMetadata,
  __decoratorStart,
  __publicField,
  __runInitializers,
  __using
} from "../chunks/chunk-QDQBS6CD.js";

// src/host/workbench-inspector/index.ts
import { Remote, RemoteError, TypertRemoteService } from "@deepseek-ai/dsh-typert-protocol";

// src/host/workbench-inspector/usage.ts
var USAGE_ORIGIN = "https://platform.deepseek.com";
var USAGE_PAGE_URL = `${USAGE_ORIGIN}/usage`;
var USAGE_API_PREFIX = "/api/v0/";
var USAGE_HEATMAP_DAYS = 60;
var USAGE_BODY_MAX = 2e6;
var USAGE_FETCH_TIMEOUT_MS = 15e3;
var SECONDS_PER_DAY = 86400;
function dayStartOf(seconds, tz) {
  return Math.floor((seconds + tz) / SECONDS_PER_DAY) * SECONDS_PER_DAY - tz;
}
function localDateOf(seconds, tz) {
  return new Date((seconds + tz) * 1e3).toISOString().slice(0, 10);
}
function planUsageFetch(nowMs, tz) {
  const now = Math.floor(nowMs / 1e3);
  const todayStart = dayStartOf(now, tz);
  const tomorrowStart = todayStart + SECONDS_PER_DAY;
  const start30 = todayStart - 29 * SECONDS_PER_DAY;
  const startPrev = todayStart - (USAGE_HEATMAP_DAYS - 1) * SECONDS_PER_DAY;
  return {
    tz,
    now,
    todayStart,
    window30: { start: start30, end: tomorrowStart },
    windowPrev: { start: startPrev, end: start30 },
    windowToday: { start: todayStart, end: tomorrowStart }
  };
}
function usageRequestPaths(plan) {
  const query = (window) => `?start=${String(window.start)}&end=${String(window.end)}&tz=${String(plan.tz)}`;
  return {
    summary: `${USAGE_API_PREFIX}users/get_user_summary`,
    amount30: `${USAGE_API_PREFIX}usage/by_api_key/amount${query(plan.window30)}`,
    cost30: `${USAGE_API_PREFIX}usage/by_api_key/cost${query(plan.window30)}`,
    amountPrev: `${USAGE_API_PREFIX}usage/by_api_key/amount${query(plan.windowPrev)}`,
    amountToday: `${USAGE_API_PREFIX}usage/by_api_key/amount${query(plan.windowToday)}`
  };
}
var BLOCKED_STATUS = /* @__PURE__ */ new Set([202, 403, 429]);
var CODE_MISSING_TOKEN = 40002;
function judgeUsageResponse(raw) {
  if (raw === void 0) return { kind: "missing" };
  if (raw.status === 401) return { kind: "signed-out" };
  if (BLOCKED_STATUS.has(raw.status) || raw.body?.trimStart().startsWith("<") === true) return { kind: "blocked" };
  if (raw.body === null) return { kind: "format" };
  let parsed;
  try {
    parsed = JSON.parse(raw.body);
  } catch {
    return { kind: "format" };
  }
  if (!isRecord(parsed)) return { kind: "format" };
  const envelope = parsed;
  if (envelope.code === CODE_MISSING_TOKEN) return { kind: "signed-out" };
  if (raw.status !== 200 || envelope.code !== 0) return { kind: "format" };
  const data = envelope.data;
  if (!isRecord(data) || data.biz_data === void 0 || data.biz_data === null) return { kind: "format" };
  return { kind: "ok", bizData: data.biz_data };
}
function isRecord(value) {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}
var DECIMAL = /^(-?)(\d+)(?:\.(\d+))?$/u;
function addDecimalStrings(a, b) {
  const left = parseDecimal(a);
  const right = parseDecimal(b);
  const scale = Math.max(left.scale, right.scale);
  const sum = left.units * 10n ** BigInt(scale - left.scale) + right.units * 10n ** BigInt(scale - right.scale);
  return formatDecimal(sum, scale);
}
function isDecimalString(text) {
  return typeof text === "string" && DECIMAL.test(text);
}
function parseDecimal(text) {
  const match = DECIMAL.exec(text);
  if (match === null) throw new UsageFormatError(`not a decimal string: ${JSON.stringify(text)}`);
  const fraction = match[3] ?? "";
  const units = BigInt(`${match[2] ?? "0"}${fraction}`) * (match[1] === "-" ? -1n : 1n);
  return { units, scale: fraction.length };
}
function formatDecimal(units, scale) {
  const negative = units < 0n;
  const digits = (negative ? -units : units).toString().padStart(scale + 1, "0");
  const whole = digits.slice(0, digits.length - scale);
  const fraction = digits.slice(digits.length - scale);
  return `${negative ? "-" : ""}${whole}${scale > 0 ? `.${fraction}` : ""}`;
}
var UsageFormatError = class extends Error {
};
function numberField(record, key) {
  const value = record[key];
  if (typeof value !== "number" || !Number.isFinite(value)) throw new UsageFormatError(`${key} is not a number`);
  return value;
}
function stringField(record, key) {
  const value = record[key];
  if (typeof value !== "string") throw new UsageFormatError(`${key} is not a string`);
  return value;
}
function amountBuckets(bizData) {
  if (!isRecord(bizData) || !Array.isArray(bizData.series)) throw new UsageFormatError("amount.series missing");
  const buckets = [];
  for (const series of bizData.series) {
    if (!isRecord(series) || !Array.isArray(series.buckets)) throw new UsageFormatError("amount.series[] malformed");
    for (const bucket of series.buckets) {
      if (!isRecord(bucket) || !isRecord(bucket.usage)) throw new UsageFormatError("amount bucket malformed");
      const usage = bucket.usage;
      buckets.push({
        time: numberField(bucket, "time"),
        request: numberField(usage, "REQUEST"),
        hit: numberField(usage, "PROMPT_CACHE_HIT_TOKEN"),
        miss: numberField(usage, "PROMPT_CACHE_MISS_TOKEN"),
        response: numberField(usage, "RESPONSE_TOKEN")
      });
    }
  }
  return buckets;
}
function costBuckets(bizData) {
  if (!isRecord(bizData) || !Array.isArray(bizData.data)) throw new UsageFormatError("cost.data missing");
  const buckets = [];
  for (const group of bizData.data) {
    if (!isRecord(group) || !Array.isArray(group.series)) throw new UsageFormatError("cost.data[] malformed");
    const currency = stringField(group, "currency");
    for (const series of group.series) {
      if (!isRecord(series) || !Array.isArray(series.buckets)) throw new UsageFormatError("cost.series[] malformed");
      for (const bucket of series.buckets) {
        if (!isRecord(bucket)) throw new UsageFormatError("cost bucket malformed");
        const cost = stringField(bucket, "cost");
        if (!isDecimalString(cost)) throw new UsageFormatError("cost is not a decimal string");
        buckets.push({ time: numberField(bucket, "time"), currency, cost });
      }
    }
  }
  return buckets;
}
function summaryOf(bizData) {
  if (!isRecord(bizData)) throw new UsageFormatError("summary malformed");
  const list = bizData["total_costs"];
  if (!Array.isArray(list)) throw new UsageFormatError("summary.total_costs missing");
  const totalCosts = list.map((entry) => {
    if (!isRecord(entry)) throw new UsageFormatError("summary.total_costs[] malformed");
    const currency = stringField(entry, "currency");
    const amount = entry["amount"];
    if (!isDecimalString(amount)) throw new UsageFormatError("summary.total_costs[].amount is not a decimal string");
    return { currency, amount };
  });
  return { totalCosts };
}
function windowView(amounts, costs, window) {
  let requests = 0;
  let hit = 0;
  let miss = 0;
  let response = 0;
  for (const bucket of amounts) {
    if (bucket.time < window.start || bucket.time > window.end) continue;
    requests += bucket.request;
    hit += bucket.hit;
    miss += bucket.miss;
    response += bucket.response;
  }
  const byCurrency = /* @__PURE__ */ new Map();
  for (const bucket of costs) {
    if (bucket.time < window.start || bucket.time > window.end) continue;
    byCurrency.set(bucket.currency, addDecimalStrings(byCurrency.get(bucket.currency) ?? "0", bucket.cost));
  }
  const input = hit + miss;
  return {
    costs: [...byCurrency.entries()].map(([currency, amount]) => ({ currency, amount })),
    requests,
    tokens: hit + miss + response,
    cacheHitRate: input === 0 ? null : hit / input
  };
}
function interpretUsageResult(plan, responses) {
  const verdicts = {
    summary: judgeUsageResponse(responses.summary),
    amount30: judgeUsageResponse(responses.amount30),
    cost30: judgeUsageResponse(responses.cost30),
    amountPrev: judgeUsageResponse(responses.amountPrev),
    amountToday: judgeUsageResponse(responses.amountToday)
  };
  if (Object.values(verdicts).some((verdict) => verdict.kind === "signed-out")) return { kind: "signed-out" };
  const required = [verdicts.summary, verdicts.amount30, verdicts.cost30, verdicts.amountPrev];
  if (required.some((verdict) => verdict.kind === "missing")) return { kind: "unavailable", reason: "network" };
  if (required.some((verdict) => verdict.kind === "blocked")) return { kind: "unavailable", reason: "blocked" };
  if (required.some((verdict) => verdict.kind === "format")) return { kind: "unavailable", reason: "format" };
  try {
    const summary = summaryOf(bizDataOf(verdicts.summary));
    const amount30 = amountBuckets(bizDataOf(verdicts.amount30));
    const cost30 = costBuckets(bizDataOf(verdicts.cost30));
    const amountPrev = amountBuckets(bizDataOf(verdicts.amountPrev));
    const amountToday = verdicts.amountToday.kind === "ok" ? amountBuckets(verdicts.amountToday.bizData) : null;
    const days7 = { start: plan.todayStart - 6 * SECONDS_PER_DAY, end: plan.now };
    const todayFromDays = windowView(amount30, cost30, plan.windowToday);
    const today = amountToday === null ? todayFromDays : { ...windowView(amountToday, [], plan.windowToday), costs: todayFromDays.costs };
    return {
      kind: "ready",
      data: {
        ...summary,
        today,
        days7: windowView(amount30, cost30, days7),
        days30: windowView(amount30, cost30, plan.window30),
        heatmap: heatmapOf(plan, amount30, amountPrev)
      }
    };
  } catch (error) {
    if (error instanceof UsageFormatError) return { kind: "unavailable", reason: "format" };
    throw error;
  }
}
function bizDataOf(verdict) {
  return verdict.kind === "ok" ? verdict.bizData : void 0;
}
function heatmapOf(plan, amount30, amountPrev) {
  const tokensByDate = /* @__PURE__ */ new Map();
  const fold = (buckets, overwrite) => {
    const seen = /* @__PURE__ */ new Map();
    for (const bucket of buckets) {
      const date = localDateOf(bucket.time, plan.tz);
      seen.set(date, (seen.get(date) ?? 0) + bucket.hit + bucket.miss + bucket.response);
    }
    for (const [date, tokens] of seen) {
      if (overwrite || !tokensByDate.has(date)) tokensByDate.set(date, tokens);
    }
  };
  fold(amount30, true);
  fold(amountPrev, false);
  const days = [];
  for (let offset = USAGE_HEATMAP_DAYS - 1; offset >= 0; offset -= 1) {
    const date = localDateOf(plan.todayStart - offset * SECONDS_PER_DAY, plan.tz);
    days.push({ date, tokens: tokensByDate.get(date) ?? 0 });
  }
  return days;
}
var PLATFORM_GRANT_KEY = "deepseek-account-platform/default";
async function readGrant(credentials) {
  const record = await credentials.readRecord(PLATFORM_GRANT_KEY);
  if (record?.kind !== "grant" || !isRecord(record.payload)) return null;
  const { token, issuer } = record.payload;
  if (typeof token !== "string" || token === "" || typeof issuer !== "string") return null;
  try {
    const origin = new URL(issuer);
    if (origin.protocol !== "https:") return null;
    return { token, origin: origin.origin };
  } catch {
    return null;
  }
}
async function fetchAccountUsage(credentials, locale, signal, nowMs) {
  const tz = -new Date(nowMs).getTimezoneOffset() * 60;
  const plan = planUsageFetch(nowMs, tz);
  const fetchedAt = new Date(nowMs).toISOString();
  const grant = await readGrant(credentials);
  const outcome = grant === null ? { kind: "signed-out" } : interpretUsageResult(plan, await requestAll(grant, plan, locale, signal));
  return {
    status: outcome.kind,
    reason: outcome.kind === "unavailable" ? outcome.reason : null,
    fetchedAt,
    data: outcome.kind === "ready" ? outcome.data : null,
    usagePageUrl: grant === null ? USAGE_PAGE_URL : new URL("/usage", grant.origin).href
  };
}
async function requestAll(grant, plan, locale, signal) {
  const headers = {
    accept: "application/json",
    "x-client-bundle-id": "",
    "x-client-platform": process.platform === "win32" ? "desktop-win" : process.platform === "darwin" ? "desktop-mac" : "web",
    "x-client-version": process.env.DSH_CLIENT_VERSION ?? "",
    "x-client-locale": locale === "zh" ? "zh_CN" : "en_US",
    "x-client-timezone-offset": String(plan.tz),
    "x-dsh-auth-token": grant.token
  };
  const paths = usageRequestPaths(plan);
  const responses = {};
  for (const key of Object.keys(paths)) {
    signal.throwIfAborted();
    try {
      const response = await fetch(new URL(paths[key], grant.origin), {
        method: "GET",
        headers,
        // 带着令牌绝不跟随跳转：跳到别处等于把令牌交出去。
        redirect: "error",
        signal: AbortSignal.any([signal, AbortSignal.timeout(USAGE_FETCH_TIMEOUT_MS)])
      });
      let body;
      try {
        body = (await response.text()).slice(0, USAGE_BODY_MAX);
      } catch {
        body = null;
      }
      responses[key] = { status: response.status, body };
    } catch (error) {
      if (signal.aborted) throw error;
    }
  }
  return responses;
}

// src/host/workbench-inspector/index.ts
import { existsSync, lstatSync, readdirSync, readFileSync, renameSync, rmSync, statSync, writeFileSync } from "node:fs";
import { isAbsolute, join, relative } from "node:path";

// assets/AGENTS.project.zh.md
var AGENTS_project_zh_default = "# \u9879\u76EE\u534F\u4F5C\u6307\u5F15\n\n## \u57FA\u672C\u8981\u6C42\n- \u6839\u636E\u7528\u6237\u5F53\u524D\u4EFB\u52A1\u548C\u9879\u76EE\u5B9E\u9645\u5185\u5BB9\u5F00\u5C55\u5DE5\u4F5C\u3002\n- \u4FEE\u6539\u524D\u4E86\u89E3\u76F8\u5173\u6587\u4EF6\uFF0C\u4FDD\u7559\u7528\u6237\u5DF2\u6709\u6210\u679C\uFF0C\u5C06\u6539\u52A8\u63A7\u5236\u5728\u4EFB\u52A1\u9700\u8981\u7684\u8303\u56F4\u5185\u3002\n- \u5C0A\u91CD\u7528\u6237\u660E\u786E\u786E\u8BA4\u7684\u5185\u5BB9\u3001\u683C\u5F0F\u548C\u4FEE\u6539\u8303\u56F4\u3002\n- \u5B8C\u6210\u540E\u7B80\u8981\u8BF4\u660E\u4FEE\u6539\u5185\u5BB9\u4E0E\u9A8C\u8BC1\u7ED3\u679C\u3002\n\n## \u4EE3\u7801\u4EFB\u52A1\n\u4EE5\u4E0B\u8981\u6C42\u9002\u7528\u4E8E\u4EE3\u7801\u5F00\u53D1\u4E0E\u7EF4\u62A4\uFF1A\n- \u9075\u5FAA\u9879\u76EE\u5DF2\u6709\u7684\u6280\u672F\u6808\u3001\u76EE\u5F55\u7ED3\u6784\u548C\u4EE3\u7801\u98CE\u683C\u3002\n- \u4F18\u5148\u91C7\u7528\u7B80\u5355\u3001\u6E05\u6670\u3001\u6EE1\u8DB3\u5F53\u524D\u9700\u6C42\u7684\u5B9E\u73B0\u3002\n- \u4F7F\u7528\u9879\u76EE\u5DF2\u6709\u7684\u8FD0\u884C\u548C\u6D4B\u8BD5\u65B9\u5F0F\uFF0C\u8FDB\u884C\u4E0E\u6539\u52A8\u76F8\u79F0\u7684\u9A8C\u8BC1\u3002\n- \u4FDD\u7559\u7528\u6237\u5C1A\u672A\u63D0\u4EA4\u7684\u6539\u52A8\uFF0C\u4E0D\u5C06\u51ED\u636E\u6216\u654F\u611F\u4FE1\u606F\u5199\u5165\u4EE3\u7801\u3002\n\n## \u9884\u8BBE\u9002\u7528\u6027\n- \u672C\u6587\u4EF6\u662F\u901A\u7528\u521D\u59CB\u9884\u8BBE\uFF0C\u4E0D\u4EE3\u8868\u5DF2\u7ECF\u786E\u8BA4\u7684\u9879\u76EE\u4E8B\u5B9E\u3002\n- \u5F53\u5B9E\u9645\u5DE5\u4F5C\u662F\u5176\u4ED6\u975E\u4EE3\u7801\u5185\u5BB9\uFF0C\u6216\u9884\u8BBE\u4E0E\u5F53\u524D\u4EFB\u52A1\u660E\u663E\u4E0D\u7B26\u65F6\uFF0C\u52A9\u624B\u9700\u8981\u4E3B\u52A8\u63D0\u9192\u7528\u6237\u4FEE\u6539\u672C\u9879\u76EE\u7684 AGENTS.md\uFF0C\u4EE5\u7B26\u5408\u7528\u6237\u7684\u5B9E\u9645\u5DE5\u4F5C\u9700\u6C42\u3002\n- \u540C\u4E00\u5904\u4E0D\u5339\u914D\u63D0\u9192\u4E00\u6B21\u5373\u53EF\uFF1B\u80FD\u591F\u6309\u7528\u6237\u8981\u6C42\u7EE7\u7EED\u7684\u5DE5\u4F5C\u5E94\u6B63\u5E38\u8FDB\u884C\u3002\n- \u7528\u6237\u672A\u6388\u6743\u4FEE\u6539\u672C\u6587\u4EF6\u65F6\uFF0C\u4FDD\u7559\u539F\u6587\u3002\n";

// assets/AGENTS.project.en.md
var AGENTS_project_en_default = "# Project collaboration guide\n\n## Basics\n- Work from the user's current task and the project's actual contents.\n- Understand the relevant files before changing them; keep the user's existing work and limit changes to what the task needs.\n- Respect the content, format, and scope the user has explicitly confirmed.\n- When done, summarize what changed and how it was verified.\n\n## Code tasks\nThese apply to software development and maintenance:\n- Follow the project's existing stack, directory layout, and code style.\n- Prefer simple, clear implementations that satisfy the current need.\n- Use the project's own run and test commands; verify in proportion to the change.\n- Keep the user's uncommitted changes; never write credentials or secrets into code.\n\n## About this preset\n- This file is a generic starting preset, not a confirmed description of the project.\n- When the actual work is not code, or this preset clearly does not fit the task, the assistant should prompt the user to edit this project's AGENTS.md to match their real work.\n- Mention each mismatch once; work the user can continue with should proceed normally.\n- Without the user's authorization to edit this file, leave it as is.\n";

// src/host/workbench-inspector/index.ts
var LOG_LIMIT = 30;
var MAX_TEXT_BYTES = 512 * 1024;
function samePath(left, right) {
  const norm = (value) => {
    const slashes = value.replace(/\\/gu, "/").replace(/\/+$/u, "");
    return process.platform === "win32" ? slashes.toLowerCase() : slashes;
  };
  return norm(left) === norm(right);
}
var _overview_dec, _deleteSession_dec, _diff_dec, _status_dec, _createProjectAgents_dec, _saveProjectMemory_dec, _saveGlobalMemory_dec, _globalMemory_dec, _memory_dec, _text_dec, _accountUsage_dec, _a, _init;
var WorkbenchInspector = class extends (_a = TypertRemoteService, _accountUsage_dec = [Remote], _text_dec = [Remote], _memory_dec = [Remote], _globalMemory_dec = [Remote], _saveGlobalMemory_dec = [Remote], _saveProjectMemory_dec = [Remote], _createProjectAgents_dec = [Remote], _status_dec = [Remote], _diff_dec = [Remote], _deleteSession_dec = [Remote], _overview_dec = [Remote], _a) {
  /** @param ctx - Composed host providers. */
  constructor(ctx) {
    super(ctx, "workbenchInspector", { namespace: "workbenchInspector" });
    __runInitializers(_init, 5, this);
    /** DSH-QoL：官方凭据服务（读平台令牌）。 */
    __publicField(this, "credentials");
    /** DSH-QoL：最近一次用量结果；5 秒内再问直接给它，连点刷新不会连发请求。 */
    __publicField(this, "lastUsage");
    /** DSH-QoL：官方工作区注册表（归档集合）。 */
    __publicField(this, "registry");
    /** DSH-QoL：Host 里当前加载着的会话。 */
    __publicField(this, "liveSessions");
    ctx.inject(["workspaceRegistry"], (registryCtx) => {
      this.registry = registryCtx.workspaceRegistry;
      registryCtx.effect(() => () => {
        this.registry = void 0;
      });
    });
    ctx.inject(["credentials"], (credentialsCtx) => {
      this.credentials = credentialsCtx.get("credentials");
      credentialsCtx.effect(() => () => {
        this.credentials = void 0;
      });
    });
    ctx.inject(["sessions"], (sessionsCtx) => {
      this.liveSessions = sessionsCtx.get("sessions");
      sessionsCtx.effect(() => () => {
        this.liveSessions = void 0;
      });
    });
  }
  async accountUsage(locale, signal) {
    const now = Date.now();
    if (this.lastUsage !== void 0 && now - this.lastUsage.at < 5e3) return this.lastUsage.value;
    const credentials = this.credentials;
    const value = credentials === void 0 ? Promise.resolve({ status: "signed-out", reason: null, fetchedAt: new Date(now).toISOString(), data: null, usagePageUrl: "https://platform.deepseek.com/usage" }) : fetchAccountUsage(credentials, locale, signal, now);
    this.lastUsage = { at: now, value };
    value.catch(() => {
      if (this.lastUsage?.value === value) this.lastUsage = void 0;
    });
    return value;
  }
  async cwd(sessionId, signal) {
    var _stack = [];
    try {
      const observation = __using(_stack, await this.ctx.sessionQuery.observeSession(sessionId, { signal, projectionMode: "none" }));
      const cwd = observation.header.cwd;
      if (cwd === void 0) throw new Error("inspection requires a Session working directory");
      const root = await this.ctx.fs.resolve(cwd, { signal });
      if (await this.ctx.fs.stat(root, signal) === void 0) {
        throw new Error(`workspace directory does not exist: ${cwd}`);
      }
      return cwd;
    } catch (_) {
      var _error = _, _hasError = true;
    } finally {
      __callDispose(_stack, _error, _hasError);
    }
  }
  /**
   * The Git identity of a Session folder. Only the confirmed "not inside a
   * repository" answer becomes the `workbench/not-a-repository` failure;
   * a missing git, a broken repository, or a permission error keep their own
   * message. Matched by error name because the class crosses package copies.
   * @param cwd - The Session working directory.
   * @returns the repository identity.
   */
  async repoIdentity(cwd) {
    try {
      return await this.ctx.git.repoIdentity(cwd);
    } catch (error) {
      if (error instanceof Error && error.name === "GitNotARepositoryError") {
        throw new RemoteError("workbench/not-a-repository", error.message, { cwd });
      }
      throw error;
    }
  }
  async target(rootPath, path, signal) {
    const root = await this.ctx.fs.resolve(rootPath, { signal });
    const target = await this.ctx.fs.resolve(path, { cwd: rootPath, signal });
    if (!this.ctx.fs.contains(root, target)) throw new Error("inspection path is outside the selected root");
    return target;
  }
  async text(sessionId, path, repository, signal) {
    const cwd = await this.cwd(sessionId, signal);
    const root = repository ? (await this.repoIdentity(cwd)).root : cwd;
    return { path, text: await this.readText(await this.target(root, path, signal), signal) };
  }
  async readText(target, signal) {
    let text = "";
    let bytes = 0;
    for await (const chunk of await this.ctx.fs.streamText(target, signal)) {
      bytes += Buffer.byteLength(chunk);
      if (bytes > MAX_TEXT_BYTES) throw new Error("file exceeds the configured text inspection limit");
      text += chunk;
    }
    return text;
  }
  async memory(sessionId, signal) {
    const cwd = await this.cwd(sessionId, signal);
    const fileName = projectMemoryFileName(cwd);
    const memoryTarget = await this.target(cwd, fileName, signal);
    const text = await this.ctx.fs.stat(memoryTarget, signal) === void 0 ? null : await this.readText(memoryTarget, signal);
    const agents = await this.ctx.fs.stat(await this.target(cwd, "AGENTS.md", signal), signal) !== void 0;
    return { cwd, fileName, text, agents };
  }
  async globalMemory(signal) {
    signal.throwIfAborted();
    const home = dshHome();
    return { home, text: readMemoryText(join(home, "memory.md")) };
  }
  async saveGlobalMemory(content, expected, signal) {
    signal.throwIfAborted();
    const path = join(dshHome(), "memory.md");
    refuseOversized(content, path);
    if (readMemoryText(path) !== expected) {
      throw new RemoteError("workbench/memory-changed", "The global memory file changed. Reopen it before saving.", { path });
    }
    atomicWriteText(path, content);
  }
  async saveProjectMemory(sessionId, content, expected, signal) {
    const cwd = await this.cwd(sessionId, signal);
    const path = join(cwd, projectMemoryFileName(cwd));
    refuseOversized(content, path);
    if (withoutBom(readMemoryText(path)) !== withoutBom(expected)) {
      throw new RemoteError("workbench/memory-changed", "The project memory file changed. Refresh before saving.", { path });
    }
    atomicWriteText(path, content);
  }
  async createProjectAgents(sessionId, locale, signal) {
    const cwd = await this.cwd(sessionId, signal);
    const path = join(cwd, "AGENTS.md");
    if (existsSync(path)) return "exists";
    try {
      writeFileSync(path, locale === "zh" ? AGENTS_project_zh_default : AGENTS_project_en_default, { encoding: "utf8", flag: "wx" });
    } catch (error) {
      if (error.code === "EEXIST") return "exists";
      throw error;
    }
    return "created";
  }
  async status(sessionId, signal) {
    signal.throwIfAborted();
    const identity = await this.repoIdentity(await this.cwd(sessionId, signal));
    const status = await this.ctx.git.status(identity.root);
    signal.throwIfAborted();
    return { root: identity.root, status };
  }
  async diff(sessionId, scope, path, signal) {
    signal.throwIfAborted();
    const root = (await this.repoIdentity(await this.cwd(sessionId, signal))).root;
    if (path !== "") await this.target(root, path, signal);
    const value = await this.ctx.git.diff(root, scope, path === "" ? void 0 : path, true, MAX_TEXT_BYTES);
    signal.throwIfAborted();
    return value;
  }
  async deleteSession(sessionId) {
    const registry = this.registry;
    if (registry === void 0 || !registry.archivedSessionIds.includes(sessionId)) {
      throw new RemoteError("workbench/unsupported", "only an archived session can be deleted", {});
    }
    if (this.liveSessions === void 0 || this.liveSessions.get(sessionId) !== void 0) {
      throw new RemoteError("workbench/session-busy", "the session is still loaded; restart the app and try again", {});
    }
    const home = dshHome();
    const directory = findSessionDirectory(join(home, "sessions"), sessionId);
    rmSync(directory, { recursive: true, force: false });
    try {
      await registry.unarchiveSession(sessionId);
    } catch {
    }
    rmSync(join(home, "storages", "session_projcache", "sessions", `${sessionId}.json`), { force: true });
    this.ctx.emit("api-session/removed", sessionId);
  }
  async overview(sessionId, signal) {
    signal.throwIfAborted();
    const identity = await this.repoIdentity(await this.cwd(sessionId, signal));
    const [status, remotes, commits, trees] = await Promise.all([
      this.ctx.git.status(identity.root),
      this.ctx.git.remotes(identity.root),
      this.ctx.git.log(identity.root, LOG_LIMIT),
      this.ctx.git.worktrees(identity.root)
    ]);
    signal.throwIfAborted();
    const worktrees = [];
    for (const tree of trees) {
      const current = samePath(tree.path, identity.root);
      let changedPaths = [];
      let statusError;
      if (current) {
        changedPaths = status.entries.map((entry) => entry.path);
      } else if (!tree.bare) {
        const other = await this.ctx.git.status(tree.path).catch((error) => {
          statusError = error instanceof Error ? error.message : String(error);
          return void 0;
        });
        changedPaths = other?.entries.map((entry) => entry.path) ?? [];
      }
      signal.throwIfAborted();
      worktrees.push({ ...tree, current, changedPaths, ...statusError === void 0 ? {} : { statusError } });
    }
    return { root: identity.root, status, remotes, commits, worktrees };
  }
};
_init = __decoratorStart(_a);
__decorateElement(_init, 1, "accountUsage", _accountUsage_dec, WorkbenchInspector);
__decorateElement(_init, 1, "text", _text_dec, WorkbenchInspector);
__decorateElement(_init, 1, "memory", _memory_dec, WorkbenchInspector);
__decorateElement(_init, 1, "globalMemory", _globalMemory_dec, WorkbenchInspector);
__decorateElement(_init, 1, "saveGlobalMemory", _saveGlobalMemory_dec, WorkbenchInspector);
__decorateElement(_init, 1, "saveProjectMemory", _saveProjectMemory_dec, WorkbenchInspector);
__decorateElement(_init, 1, "createProjectAgents", _createProjectAgents_dec, WorkbenchInspector);
__decorateElement(_init, 1, "status", _status_dec, WorkbenchInspector);
__decorateElement(_init, 1, "diff", _diff_dec, WorkbenchInspector);
__decorateElement(_init, 1, "deleteSession", _deleteSession_dec, WorkbenchInspector);
__decorateElement(_init, 1, "overview", _overview_dec, WorkbenchInspector);
__decoratorMetadata(_init, WorkbenchInspector);
__publicField(WorkbenchInspector, "inject", ["fs", "git", "typert", "sessionQuery"]);
function findSessionDirectory(root, sessionId) {
  if (!/^session-[A-Za-z0-9-]+$/u.test(sessionId)) throw new Error(`unexpected session id: ${sessionId}`);
  const matches = [];
  for (const group of readdirSync(root, { withFileTypes: true })) {
    if (!group.isDirectory()) continue;
    const candidate = join(root, group.name, sessionId);
    if (existsSync(candidate)) matches.push(candidate);
  }
  if (matches.length !== 1) throw new Error(`expected one stored directory for ${sessionId}, found ${String(matches.length)}`);
  const directory = matches[0];
  const stats = lstatSync(directory);
  if (stats.isSymbolicLink() || !stats.isDirectory()) throw new Error(`refusing to delete a linked or non-directory session path: ${directory}`);
  const rel = relative(root, directory);
  if (rel.startsWith("..") || isAbsolute(rel)) throw new Error(`session path is outside session storage: ${directory}`);
  return directory;
}
var MEMORY_CONTENT_MAX = 2e5;
function readMemoryText(path) {
  try {
    if (!existsSync(path)) return "";
    if (statSync(path).size > MEMORY_CONTENT_MAX * 4) return null;
    const content = readFileSync(path, "utf8");
    return content.length > MEMORY_CONTENT_MAX ? null : content;
  } catch {
    return null;
  }
}
function refuseOversized(content, path) {
  if (content.length > MEMORY_CONTENT_MAX) {
    throw new RemoteError("workbench/memory-too-large", `Memory text exceeds ${String(MEMORY_CONTENT_MAX)} characters; shorten it before saving.`, { path });
  }
}
function withoutBom(text) {
  return text?.startsWith("\uFEFF") === true ? text.slice(1) : text;
}
function atomicWriteText(path, text) {
  const temp = `${path}.${process.pid}.${Date.now()}.tmp`;
  try {
    writeFileSync(temp, text, "utf8");
    renameSync(temp, path);
  } catch (error) {
    rmSync(temp, { force: true });
    throw error;
  }
}
var workbench_inspector_default = WorkbenchInspector;
export {
  WorkbenchInspector,
  workbench_inspector_default as default,
  projectMemoryFileName
};
