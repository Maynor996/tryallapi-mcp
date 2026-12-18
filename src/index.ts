#!/usr/bin/env node
/**
 * tryallapi-mcp — MCP server for TryAllAPI (https://tryallapi.com)
 *
 * One OpenAI-compatible API key for 300+ models: GPT, Claude, Gemini,
 * DeepSeek, Qwen, GLM, image models and more. Pay-as-you-go from $1,
 * balance never expires.
 *
 * Environment:
 *   TRYALLAPI_API_KEY   API key from https://tryallapi.com (console → tokens).
 *                       Required for chat / generate_image / embed / get_balance.
 *                       list_models works without a key.
 *   TRYALLAPI_BASE_URL  Override the API base (default https://tryallapi.com/v1).
 */
import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { StdioServerTransport } from "@modelcontextprotocol/sdk/server/stdio.js";
import { z } from "zod";

const BASE_URL = (process.env.TRYALLAPI_BASE_URL || "https://tryallapi.com/v1").replace(/\/$/, "");
const SITE_URL = BASE_URL.replace(/\/v1$/, "");
const API_KEY = process.env.TRYALLAPI_API_KEY || "";

function textResult(text: string, isError = false) {
  return { content: [{ type: "text" as const, text }], isError };
}

function requireKey(): string | null {
  if (API_KEY) return null;
  return (
    "TRYALLAPI_API_KEY is not set. Get a key at https://tryallapi.com " +
    "(sign up, top up from $1, create a token in the console), then set " +
    "TRYALLAPI_API_KEY in this MCP server's env config. " +
    "The list_models tool works without a key."
  );
}

async function apiFetch(path: string, init: RequestInit = {}): Promise<any> {
  const res = await fetch(`${BASE_URL}${path}`, {
    ...init,
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${API_KEY}`,
      ...(init.headers || {}),
    },
  });
  const body = await res.text();
  let json: any;
  try {
    json = JSON.parse(body);
  } catch {
    throw new Error(`TryAllAPI returned HTTP ${res.status} with a non-JSON body: ${body.slice(0, 300)}`);
  }
  if (!res.ok || json?.error) {
    const msg = json?.error?.message || json?.message || `HTTP ${res.status}`;
    throw new Error(`TryAllAPI error: ${msg}`);
  }
  return json;
}

interface PricingModel {
  model_name: string;
  description?: string;
  model_type?: string;
  tags?: string;
  quota_type?: number;
  model_ratio?: number;
  model_price?: number;
  completion_ratio?: number;
}

let pricingCache: { at: number; models: PricingModel[] } | null = null;

async function fetchCatalog(): Promise<PricingModel[]> {
  if (pricingCache && Date.now() - pricingCache.at < 10 * 60 * 1000) {
    return pricingCache.models;
  }
  const res = await fetch(`${SITE_URL}/api/pricing`);
  if (!res.ok) throw new Error(`Could not load the model catalog (HTTP ${res.status}).`);
  const json: any = await res.json();
  const models: PricingModel[] = Array.isArray(json?.data) ? json.data : [];
  pricingCache = { at: Date.now(), models };
  return models;
}

function priceLine(m: PricingModel): string {
  if (m.quota_type === 1 && typeof m.model_price === "number") {
    return `$${m.model_price}/call`;
  }
  if (typeof m.model_ratio === "number") {
    // new-api convention: ratio 1 = $0.002 / 1K tokens = $2 / 1M tokens.
    const input = (m.model_ratio * 2).toFixed(4).replace(/\.?0+$/, "");
    const output = (m.model_ratio * (m.completion_ratio ?? 1) * 2).toFixed(4).replace(/\.?0+$/, "");
    return `$${input}/1M input, $${output}/1M output`;
  }
  return "see https://tryallapi.com/pricing";
}

const server = new McpServer({ name: "tryallapi-mcp", version: "1.0.0" });

server.tool(
  "list_models",
  "List models available on TryAllAPI (tryallapi.com) with live pricing. " +
    "300+ models behind one OpenAI-compatible key: GPT, Claude, Gemini, DeepSeek, Qwen, GLM, image, audio/video and embedding models. " +
    "Works without an API key. Use the returned model ids with the chat / generate_image / embed tools.",
  {
    keyword: z.string().optional().describe("Filter by keyword in the model id or description, e.g. 'claude', 'gemini', 'image'."),
    type: z.string().optional().describe("Filter by category as shown on the site, e.g. '对话' (chat), '图像' (image), '音视频' (audio/video), '检索' (embedding)."),
    limit: z.number().int().min(1).max(300).optional().describe("Max models to return (default 50)."),
  },
  async ({ keyword, type, limit }) => {
    try {
      const models = await fetchCatalog();
      const kw = keyword?.toLowerCase();
      const filtered = models.filter((m) => {
        if (type && m.model_type !== type) return false;
        if (kw && !`${m.model_name} ${m.description || ""} ${m.tags || ""}`.toLowerCase().includes(kw)) return false;
        return true;
      });
      const shown = filtered.slice(0, limit ?? 50);
      const lines = shown.map(
        (m) => `- ${m.model_name} [${m.model_type || "model"}] ${priceLine(m)}${m.description ? ` — ${m.description.slice(0, 120)}` : ""}`
      );
      return textResult(
        `${filtered.length} model(s) match (${models.length} total on TryAllAPI), showing ${shown.length}:\n` +
          lines.join("\n") +
          `\n\nFull catalog and pricing: https://tryallapi.com/pricing`
      );
    } catch (e: any) {
      return textResult(e.message, true);
    }
  }
);

server.tool(
  "chat",
  "Chat with any LLM on TryAllAPI using one OpenAI-compatible key — GPT, Claude, Gemini, DeepSeek, Qwen, GLM and 300+ more. " +
    "Call list_models first if you are unsure of a model id. Billed pay-as-you-go from your TryAllAPI balance.",
  {
    model: z.string().describe("Model id from list_models, e.g. 'gpt-4o' or a Claude/Gemini model id."),
    prompt: z.string().describe("The user message to send."),
    system: z.string().optional().describe("Optional system prompt."),
    temperature: z.number().min(0).max(2).optional().describe("Sampling temperature (default: model default)."),
    max_tokens: z.number().int().min(1).optional().describe("Max output tokens."),
  },
  async ({ model, prompt, system, temperature, max_tokens }) => {
    const missing = requireKey();
    if (missing) return textResult(missing, true);
    try {
      const messages: any[] = [];
      if (system) messages.push({ role: "system", content: system });
      messages.push({ role: "user", content: prompt });
      const json = await apiFetch("/chat/completions", {
        method: "POST",
        body: JSON.stringify({ model, messages, temperature, max_tokens }),
      });
      const content = json?.choices?.[0]?.message?.content ?? JSON.stringify(json).slice(0, 2000);
      const usage = json?.usage
        ? `\n\n[usage: ${json.usage.prompt_tokens ?? "?"} prompt + ${json.usage.completion_tokens ?? "?"} completion tokens, model ${json.model || model}]`
        : "";
      return textResult(String(content) + usage);
    } catch (e: any) {
      return textResult(e.message, true);
    }
  }
);

server.tool(
  "generate_image",
  "Generate an image with an image model on TryAllAPI (e.g. GPT Image, Gemini Image / Nano Banana and other image models from list_models). " +
    "Returns image URL(s). Billed per image from your TryAllAPI balance.",
  {
    model: z.string().describe("Image model id from list_models (category 图像), e.g. a GPT Image or Gemini Image model id."),
    prompt: z.string().describe("Image description."),
    size: z.string().optional().describe("Image size, e.g. '1024x1024' (default), '1024x1536', '1536x1024'. Model-dependent."),
    n: z.number().int().min(1).max(4).optional().describe("Number of images (default 1)."),
  },
  async ({ model, prompt, size, n }) => {
    const missing = requireKey();
    if (missing) return textResult(missing, true);
    try {
      const json = await apiFetch("/images/generations", {
        method: "POST",
        body: JSON.stringify({ model, prompt, size: size || "1024x1024", n: n ?? 1 }),
      });
      const items: any[] = Array.isArray(json?.data) ? json.data : [];
      if (!items.length) return textResult(`No image returned: ${JSON.stringify(json).slice(0, 500)}`, true);
      const lines = items.map((it, i) =>
        it.url ? `${i + 1}. ${it.url}` : `${i + 1}. (base64 image, ${String(it.b64_json || "").length} chars — ask for URL output or use a model that returns URLs)`
      );
      return textResult(`Generated ${items.length} image(s) with ${model}:\n${lines.join("\n")}`);
    } catch (e: any) {
      return textResult(e.message, true);
    }
  }
);

server.tool(
  "embed",
  "Create text embeddings with an embedding model on TryAllAPI. Returns the embedding vector(s) as JSON.",
  {
    model: z.string().describe("Embedding model id from list_models (category 检索)."),
    input: z.union([z.string(), z.array(z.string())]).describe("Text or list of texts to embed."),
  },
  async ({ model, input }) => {
    const missing = requireKey();
    if (missing) return textResult(missing, true);
    try {
      const json = await apiFetch("/embeddings", {
        method: "POST",
        body: JSON.stringify({ model, input }),
      });
      const data: any[] = Array.isArray(json?.data) ? json.data : [];
      const summary = data.map((d, i) => ({
        index: i,
        dimensions: Array.isArray(d.embedding) ? d.embedding.length : 0,
        embedding: d.embedding,
      }));
      return textResult(JSON.stringify({ model: json.model || model, data: summary }));
    } catch (e: any) {
      return textResult(e.message, true);
    }
  }
);

server.tool(
  "get_balance",
  "Check the remaining quota on your TryAllAPI API key. TryAllAPI is pay-as-you-go (top up from $1, balance never expires), " +
    "so the agent can check before a batch of calls.",
  {},
  async () => {
    const missing = requireKey();
    if (missing) return textResult(missing, true);
    try {
      const res = await fetch(`${SITE_URL}/api/usage/token`, {
        headers: { Authorization: `Bearer ${API_KEY}` },
      });
      const json: any = await res.json().catch(() => null);
      if (!res.ok || !json?.data) {
        return textResult(
          `Could not read key usage (HTTP ${res.status}). Check the balance in the console at https://tryallapi.com.`,
          true
        );
      }
      const d = json.data;
      // new-api quota unit: 500000 = $1.
      const usd = (q: number) => `$${(q / 500000).toFixed(4)}`;
      const lines = [`Key: ${d.name || "(unnamed)"}`];
      if (d.unlimited_quota) {
        lines.push("Quota: unlimited for this key (draws from account balance).");
      } else {
        lines.push(`Granted: ${usd(d.total_granted ?? 0)}`);
        lines.push(`Used: ${usd(d.total_used ?? 0)}`);
        lines.push(`Remaining on this key: ${usd(d.total_available ?? 0)}`);
      }
      if (d.expires_at && d.expires_at > 0) {
        lines.push(`Expires: ${new Date(d.expires_at * 1000).toISOString()}`);
      }
      return textResult(lines.join("\n"));
    } catch (e: any) {
      return textResult(e.message, true);
    }
  }
);

const transport = new StdioServerTransport();
await server.connect(transport);
