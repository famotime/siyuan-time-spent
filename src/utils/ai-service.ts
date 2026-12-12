import type TimeSpentPlugin from "../index";
import type { TimeLog } from "../models/TimeLog";
import { AIExportManager } from "./ai-export";
import { aggregateByTitle } from "./format";
import { docTitles } from "./title-cache";
import Logger from "./logger";
import { currentLang, formatDurationI18n } from "../i18n";

export interface AISummaryRequestOptions {
  plugin: TimeSpentPlugin;
  logs: TimeLog[];
  scopeTitle: string;
  scopeType: "day" | "week" | "month" | "year";
  focusGoal?: string;
  signal?: AbortSignal;
  onChunk?: (delta: string, accumulated: string) => void;
}

interface PromptLocaleTemplate {
  lang: "en_US" | "zh_CN";
  unknownDoc: string;
  scopeLabels: Record<string, string>;
  defaultScopeLabel: string;
  formatPeriodLine: (scopeTitle: string, scopeLabel: string) => string;
  formatTotalsLine: (total: string, count: number, idle: string) => string;
  formatTopDocsHeader: (count: number) => string;
  formatTopDocItem: (title: string, dur: string, pct: string, sessions: number) => string;
  systemPrompt: string;
  formatGoalLine: (goal: string) => string;
  withGoalBody: string;
  withoutGoalBody: string;
}

const PROMPT_TEMPLATES: Record<"en_US" | "zh_CN", PromptLocaleTemplate> = {
  en_US: {
    lang: "en_US",
    unknownDoc: "Unknown Document",
    scopeLabels: { day: "Today", week: "This Week", month: "This Month", year: "This Year" },
    defaultScopeLabel: "Period",
    formatPeriodLine: (title, label) => `[Review Period]: ${title} (${label})\n`,
    formatTotalsLine: (total, count, idle) =>
      `- Total Focus Duration: ${total}, Total Sessions: ${count}, Idle Deducted: ${idle}\n`,
    formatTopDocsHeader: (count) => `- Core Documents (Top ${count}):\n`,
    formatTopDocItem: (title, dur, pct, sessions) =>
      `  • ${title}: ${dur} (${pct}%, ${sessions} sessions)\n`,
    systemPrompt: `You are an elite productivity and deep work performance coach.
Your task is to provide a concise, sharp, high-impact review and actionable insights based on the user's note-taking focus data.
Principles:
1. Extremely concise and direct. No pleasantries, no fluff, no meaningless intro or outro.
2. No repetitive long paragraphs. Keep the whole response strictly under 250 words.
3. Output format must be clean, tight Markdown with bullet points.`,
    formatGoalLine: (goal) => `[User Focus Goal]: ${goal}\n\n`,
    withGoalBody: `Please provide a compact review directly using the following 3 sections (cut straight to the point):
### Goal Assessment
(1-2 sentences directly evaluating pace and completion)

### Key Focus Insights
(2 concise bullet points highlighting core time allocation, flow state or fragmentation)

### Actionable Recommendations
(2-3 concrete next steps to take, max 2 sentences each)`,
    withoutGoalBody: `Please provide a compact review directly using the following 3 sections (cut straight to the point):
### Efficiency Overview
(1-2 sentences highlighting key achievements in this period)

### Key Focus Insights
(2 concise bullet points highlighting focus distribution, flow state or fragmentation)

### Actionable Recommendations
(2-3 concrete, high-leverage steps, max 2 sentences each)`,
  },
  zh_CN: {
    lang: "zh_CN",
    unknownDoc: "未知文档",
    scopeLabels: { day: "今日", week: "本周", month: "本月", year: "今年" },
    defaultScopeLabel: "统计周期",
    formatPeriodLine: (title, label) => `【统计周期】: ${title} (${label})\n`,
    formatTotalsLine: (total, count, idle) =>
      `- 总专注时长: ${total}，会话次数: ${count} 次，闲置扣除: ${idle}\n`,
    formatTopDocsHeader: (count) => `- 核心投入文档 (Top ${count}):\n`,
    formatTopDocItem: (title, dur, pct, sessions) =>
      `  • ${title}: ${dur} (${pct}%, ${sessions}次会话)\n`,
    systemPrompt: `你是一位高效专注与深度工作复盘教练。
你的任务是对用户的笔记专注数据给出短小精悍、直击本质的复盘与建议。
原则：
1. 语言极其精炼、干货直接，严禁寒暄客套、废话与无意义铺垫；
2. 严禁冗长长篇段落和大段复述数据，全篇严格控制在 200~350 字以内；
3. 输出格式必须为清晰紧凑的 Markdown 结构与简短要点（Bullet points）。`,
    formatGoalLine: (goal) => `【用户设定的专注目标】: ${goal}\n\n`,
    withGoalBody: `请直接按以下 3 个模块给出极其精简的复盘（拒绝套话，直奔主题）：
### 目标达成度评估
（用 1~2 句话直接评估推进节奏与完成情况）

### 关键专注洞察
（给出 2 条精练要点，指出最核心的时间去向及碎片化/心流状况）

### 改进建议
（给出 2~3 条可立即执行的具体动作，每条不超过两句话）`,
    withoutGoalBody: `请直接按以下 3 个模块给出极其精简的复盘（拒绝套话，直奔主题）：
### 效率概览
（用 1~2 句话指出当前周期投入核心亮点）

### 关键专注洞察
（给出 2 条精练要点，指出精力聚焦度及是否存在注意力碎片化）

### 行动建议
（给出 2~3 条精简可落地的动作建议，每条不超过两句话）`,
  },
};

export class AIService {
  /**
   * 规范化 OpenAI 兼容的 chat/completions URL
   */
  public static normalizeEndpoint(baseUrl: string): string {
    let url = (baseUrl || "").trim().replace(/\/+$/, "");
    if (!url) return "https://api.openai.com/v1/chat/completions";

    if (url.endsWith("/chat/completions")) {
      return url;
    }
    if (url.endsWith("/v1")) {
      return `${url}/chat/completions`;
    }
    return `${url}/v1/chat/completions`;
  }

  /**
   * 生成精炼高效的时间复盘 Prompt（自适应中英双语）
   */
  public static buildPrompt(
    logs: TimeLog[],
    scopeTitle: string,
    scopeType: "day" | "week" | "month" | "year",
    focusGoal?: string
  ): { systemPrompt: string; userPrompt: string } {
    const tpl = PROMPT_TEMPLATES[currentLang.value === "en_US" ? "en_US" : "zh_CN"];
    const safeLogs = logs || [];

    const totalSeconds = safeLogs.reduce((acc, log) => acc + log.duration, 0);
    const totalIdle = safeLogs.reduce((acc, log) => acc + log.idleTime, 0);

    // 聚合文档投入并取前 5 项
    const topDocs = aggregateByTitle(
      safeLogs,
      (id) => docTitles.value[id] || id || tpl.unknownDoc,
    ).slice(0, 5);

    const scopeLabel = tpl.scopeLabels[scopeType] || tpl.defaultScopeLabel;
    let statsText = tpl.formatPeriodLine(scopeTitle, scopeLabel);
    statsText += tpl.formatTotalsLine(
      formatDurationI18n(totalSeconds, tpl.lang),
      safeLogs.length,
      formatDurationI18n(totalIdle, tpl.lang),
    );
    if (topDocs.length > 0) {
      statsText += tpl.formatTopDocsHeader(topDocs.length);
      topDocs.forEach((doc) => {
        const pct = totalSeconds > 0 ? ((doc.duration / totalSeconds) * 100).toFixed(0) : "0";
        statsText += tpl.formatTopDocItem(
          doc.title,
          formatDurationI18n(doc.duration, tpl.lang),
          pct,
          doc.sessions,
        );
      });
    }

    let userPrompt = `${statsText}\n`;
    const trimmedGoal = focusGoal?.trim();
    if (trimmedGoal) {
      userPrompt += tpl.formatGoalLine(trimmedGoal) + tpl.withGoalBody;
    } else {
      userPrompt += tpl.withoutGoalBody;
    }

    return { systemPrompt: tpl.systemPrompt, userPrompt };
  }

  /**
   * 发送请求给大模型服务并获取总结，支持流式 SSE 逐字返回
   */
  public static async generateSummary(options: AISummaryRequestOptions): Promise<string> {
    const { plugin, logs, scopeTitle, scopeType, focusGoal, signal, onChunk } = options;

    const config = plugin.getActiveAiConfig();
    const apiKey = (config.apiKey || "").trim();
    const baseUrl = (config.baseUrl || "").trim();
    const model = (config.model || "").trim() || "gpt-4o";
    const temperature = typeof config.temperature === "number" ? config.temperature : 0.7;
    const maxTokens = typeof config.maxTokens === "number" ? config.maxTokens : 4096;
    const timeoutSeconds = config.requestTimeoutSeconds ?? 30;

    // 检查 API Key 与 BaseUrl 是否存在
    if (!apiKey) {
      throw new Error("NO_API_KEY");
    }
    if (!baseUrl) {
      throw new Error("NO_BASE_URL");
    }

    const endpoint = this.normalizeEndpoint(baseUrl);
    const { systemPrompt, userPrompt } = this.buildPrompt(logs, scopeTitle, scopeType, focusGoal);

    // 超时控制与外部中止信号组合
    const controller = new AbortController();
    let timedOut = false;
    const timer = setTimeout(() => {
      timedOut = true;
      controller.abort();
    }, timeoutSeconds * 1000);

    const onExternalAbort = () => controller.abort();
    if (signal) {
      if (signal.aborted) {
        controller.abort();
      } else {
        signal.addEventListener("abort", onExternalAbort);
      }
    }

    try {
      const response = await fetch(endpoint, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${apiKey}`,
          ...((config as any).headers || {}),
        },
        body: JSON.stringify({
          model,
          messages: [
            { role: "system", content: systemPrompt },
            { role: "user", content: userPrompt },
          ],
          temperature,
          max_tokens: maxTokens,
          stream: true,
        }),
        signal: controller.signal,
      });

      clearTimeout(timer);

      if (!response.ok) {
        let errDetail = "";
        try {
          const errJson = await response.json();
          errDetail = errJson.error?.message || JSON.stringify(errJson);
        } catch {
          errDetail = await response.text();
        }
        throw new Error(`HTTP ${response.status}: ${errDetail || response.statusText}`);
      }

      // 处理流式响应（一旦读取过 response.body，不再回退调用 response.json() 以免触发 stream already read）
      if (response.body) {
        const reader = response.body.getReader();
        const decoder = new TextDecoder("utf-8");
        let accumulated = "";
        let buffer = "";
        let streamDone = false;

        while (!streamDone) {
          if (controller.signal.aborted) {
            await reader.cancel().catch(() => {});
            break;
          }
          const { done, value } = await reader.read();
          if (done) break;

          buffer += decoder.decode(value, { stream: true });
          const lines = buffer.split("\n");
          buffer = lines.pop() || "";

          for (const line of lines) {
            const trimmed = line.trim();
            if (!trimmed || !trimmed.startsWith("data:")) continue;

            const dataStr = trimmed.replace(/^data:\s*/, "");
            if (dataStr === "[DONE]") {
              streamDone = true;
              break;
            }

            try {
              const parsed = JSON.parse(dataStr);
              const delta = parsed.choices?.[0]?.delta?.content || "";
              if (delta) {
                accumulated += delta;
                if (onChunk) {
                  onChunk(delta, accumulated);
                }
              }
            } catch {
              // 忽略解析中间未闭合包的错误
            }
          }
        }

        if (accumulated.trim()) {
          return accumulated;
        }
        throw new Error("EMPTY_AI_RESPONSE");
      }

      // 非流式响应体为空时读取完整 JSON
      const fallbackData = await response.json();
      const content = fallbackData.choices?.[0]?.message?.content || "";
      if (onChunk && content) {
        onChunk(content, content);
      }
      return content;
    } catch (err: any) {
      if (err.name === "AbortError") {
        const msg = timedOut
          ? `请求超时（限制 ${timeoutSeconds} 秒）`
          : "请求已被手动取消";
        const abortErr = new Error(msg);
        abortErr.name = "AbortError";
        throw abortErr;
      }
      Logger.error("[siyuan-time-spent] AI Summary request failed:", err);
      throw err;
    } finally {
      clearTimeout(timer);
      if (signal) {
        signal.removeEventListener("abort", onExternalAbort);
      }
    }
  }
}
