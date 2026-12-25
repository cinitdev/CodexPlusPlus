// Magpie 只替换本地预测的取值。灰字、Tab、草稿和账号权限沿用原生控制器。
(() => {
  const root = typeof window === "object" ? window : {};
  const native = () => root.__codexPlusNativePredictions;
  const enabled = () => native()?.runtime.status().enabled === true;
  const id = "[A-Za-z_$][\\w$]*";

  // 26.1212 把 live 与 catch_up 分到两个 Rspack 工厂。按调用结构匹配，
  // 不依赖资源哈希、模块 ID 或编译后的变量名。缺一处则整组放弃。
  function plan(factories) {
    const matched = new Map();
    const fail = reason => ({ ok: false, reason, factories: [] });
    for (const { key, source } of factories) {
      if (!source.includes(".requestUserMessagePrediction(")) continue;
      if (!new RegExp("^" + id + "$").test(key) || source.length > 2_000_000 ||
          !(source.startsWith("function(") || source.startsWith(key + "(")) ||
          /\bimport\s*[.(]/.test(source)) return fail("unsupported-prediction-factory");
      const call = new RegExp(
        "(?:\\(0," + id + "\\." + id + "\\)|" + id + "\\." + id + ")" +
        "\\(" + id + "\\.requestUserMessagePrediction\\((?<target>" + id + ")," + id + "\\)\\)", "g");
      const sites = [...source.matchAll(call)];
      if (sites.length !== 1) return fail("ambiguous-prediction-call");
      const site = sites[0];
      const target = site.groups.target;
      const nearby = source.slice(Math.max(0, site.index - 600), site.index);
      const assignment = new RegExp("(?:^|[^\\w$])" + target.replaceAll("$", "\\$") +
        "=\\{\\.\\.\\." + id + ",generationTrigger:\"(live|catch_up)\"\\}");
      const trigger = assignment.exec(nearby)?.[1];
      if (!trigger || matched.has(trigger)) return fail("ambiguous-prediction-trigger");
      const change = "window.__codexPlusMagpie.predict(" + target + ",()=>" + site[0] + ")";
      matched.set(trigger, { key, source: source.slice(0,site.index) + change + source.slice(site.index + site[0].length) });
    }
    if (matched.size !== 2) return fail("incomplete-prediction-pair");
    return { ok: true, factories: [...matched.values()] };
  }

  function context(turns, turnId) {
    const last = turns?.at(-1);
    if (last?.id !== turnId || last.status !== "completed") return [];
    const messages = [];
    for (const turn of turns.slice(-4)) {
      if (turn.status !== "completed") continue;
      const items = Array.isArray(turn.items) ? turn.items : [];
      const question = items.find(item => item.type === "userMessage");
      const reply = items.findLast(item => item.type === "agentMessage" &&
        (!item.phase || item.phase === "final_answer" || item.phase === "finalAnswer"));
      const user = question?.content?.filter(c => c.type === "text" && typeof c.text === "string")
        .map(c => c.text).join("\n").trim();
      if (!user || !reply?.text?.trim()) {
        if (turn === last) return [];
        continue;
      }
      // 仅取公开发言，排除工具、附件、进度消息以及注入的工程指令。
      const text = user.replace(/<environment_context>[\s\S]*?<\/environment_context>/gi, "")
        .replace(/<INSTRUCTIONS>[\s\S]*?<\/INSTRUCTIONS>/g, "").trim();
      if (!text || text.startsWith("# AGENTS.md instructions")) {
        if (turn === last) return [];
        continue;
      }
      messages.push({role:"user",text:text.slice(-1100)}, {role:"assistant",text:reply.text.trim().slice(-2200)});
    }
    return messages;
  }

  const entries = root.__codexPlusMagpie?.entries ?? new Map();
  async function generate(target, current) {
    const { threadId, latestTurnId } = target;
    const started = Date.now();
    const turns = await native().recentTurns(threadId);
    const messages = context(turns,latestTurnId);
    if (!current() || !enabled() || !messages.length) return null;
    const bridge = root.__codexSessionDeleteBridge;
    if (typeof bridge !== "function") return null;
    const result = await bridge("/magpie/predict", {messages});
    if (!current() || !enabled() || result?.status !== "ok" || typeof result.suggestion !== "string") return null;
    const text = result.suggestion.trim();
    if (!text || [...text].length > 320 || /[\n\r]/.test(text)) return null;
    return {
      text, requestedAt: new Date(started).toISOString(), hostKind: "local",
      generationTrigger: target.generationTrigger, sourceThreadId: threadId,
      sourceTurnId: latestTurnId, responseId: "magpie-" + root.crypto.randomUUID(),
      model: result.model, promptVersion: "magpie-v1", totalDurationMs: Date.now() - started,
      reasoningEffort: null, serviceTier: null, parentReasoningEffort: null, configuredReasoningEffort: null,
    };
  }

  function predict(target, original) {
    if (!enabled() || target?.hostId !== "local") return original();
    const {threadId,latestTurnId} = target;
    if (!threadId || !latestTurnId) return Promise.resolve(null);
    const cached = entries.get(threadId);
    if (cached?.turnId === latestTurnId) return cached.result;
    const entry = { turnId: latestTurnId };
    entries.delete(threadId);
    entries.set(threadId,entry);
    while (entries.size > 32) entries.delete(entries.keys().next().value);
    // 同一回合的后台与前台只花一次额度。失败时静默，不转发给主会话。
    entry.result = generate(target, () => entries.get(threadId) === entry).catch(() => null);
    return entry.result;
  }

  if (!root.__codexPlusMagpie) {
    root.addEventListener?.("message", ({data}) => {
      if (data?.type === "mcp-notification" && data.method === "turn/started" &&
          (data.hostId ?? "local") === "local") entries.delete(data.params?.threadId);
    });
  }
  const api = {plan, context, predict, entries};
  root.__codexPlusMagpie = api;
  if (typeof module === "object" && module.exports) module.exports = api;
})();
