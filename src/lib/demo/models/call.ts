import type { ProviderConfig } from "./config";
import { stubEnabled } from "./config";
import { stubResponse } from "./stub";
import type { OutputSchema } from "./schemas";

export interface ModelCall {
  system: string;
  user: string;
  maxTokens?: number;
  /** Which task the call is for; only used by the local test stub. */
  task: "review" | "ask" | "drift" | "fix";
  /** Shape of the expected JSON. Anthropic enforces it through structured outputs. */
  schema: OutputSchema;
}

export interface ModelUsage {
  provider: ProviderConfig["id"];
  model: string;
  inputTokens: number;
  outputTokens: number;
  stub: boolean;
}

export interface ModelTextResult {
  text: string;
  usage: ModelUsage;
}

export interface ModelJsonResult {
  data: Record<string, unknown>;
  usage: ModelUsage;
}

const TIMEOUT_MS = 50_000;

async function post(url: string, headers: Record<string, string>, body: unknown): Promise<unknown> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), TIMEOUT_MS);
  try {
    const res = await fetch(url, {
      method: "POST",
      headers: { "Content-Type": "application/json", ...headers },
      body: JSON.stringify(body),
      signal: controller.signal,
    });
    const text = await res.text();
    if (!res.ok) {
      let message = text.slice(0, 300);
      try {
        const parsed = JSON.parse(text);
        message = parsed?.error?.message || message;
      } catch {}
      throw new Error(`${res.status} ${message}`);
    }
    return JSON.parse(text);
  } catch (err) {
    if ((err as Error).name === "AbortError") throw new Error("The model took too long to respond.");
    throw err;
  } finally {
    clearTimeout(timer);
  }
}

/** Calls a provider and returns its text output alongside provider token usage. Keys stay on the server. */
export async function callModelWithUsage(provider: ProviderConfig, call: ModelCall): Promise<ModelTextResult> {
  if (!provider.apiKey) {
    if (stubEnabled()) {
      return {
        text: stubResponse(provider.id, call),
        usage: { provider: provider.id, model: provider.model, inputTokens: 0, outputTokens: 0, stub: true },
      };
    }
    throw new Error(`${provider.label} is not configured.`);
  }
  const maxTokens = call.maxTokens ?? 2000;

  if (provider.id === "anthropic") {
    // Structured outputs: the API constrains the reply to the JSON Schema.
    const request = {
      model: provider.model,
      max_tokens: maxTokens,
      system: call.system,
      messages: [{ role: "user", content: call.user }],
    };
    const headers = { "x-api-key": provider.apiKey, "anthropic-version": "2023-06-01" };
    let data: {
      content?: { type: string; text?: string }[];
      stop_reason?: string;
      usage?: { input_tokens?: number; output_tokens?: number };
    };
    try {
      data = (await post("https://api.anthropic.com/v1/messages", headers, {
        ...request,
        output_config: { format: { type: "json_schema", schema: call.schema.schema } },
      })) as typeof data;
    } catch (err) {
      // Models without structured-output support: fall back to plain JSON-in-text (parsed and retried below).
      if (!/^400 .*(output_config|json_schema|format)/i.test((err as Error).message)) throw err;
      data = (await post("https://api.anthropic.com/v1/messages", headers, request)) as typeof data;
    }
    if (data.stop_reason === "max_tokens") throw new MalformedOutputError("The model's answer was cut off.");
    if (data.stop_reason === "refusal") throw new Error("The model declined to answer.");
    return {
      text: (data.content ?? []).filter((c) => c.type === "text").map((c) => c.text ?? "").join(""),
      usage: {
        provider: provider.id,
        model: provider.model,
        inputTokens: Number(data.usage?.input_tokens ?? 0),
        outputTokens: Number(data.usage?.output_tokens ?? 0),
        stub: false,
      },
    };
  }

  if (provider.id === "openai") {
    const data = (await post(
      "https://api.openai.com/v1/chat/completions",
      { Authorization: `Bearer ${provider.apiKey}` },
      {
        model: provider.model,
        max_completion_tokens: maxTokens * 4, // reasoning models spend tokens before answering
        response_format: { type: "json_object" },
        messages: [
          { role: "system", content: call.system },
          { role: "user", content: call.user },
        ],
      }
    )) as {
      choices?: { message?: { content?: string } }[];
      usage?: { prompt_tokens?: number; completion_tokens?: number };
    };
    return {
      text: data.choices?.[0]?.message?.content ?? "",
      usage: {
        provider: provider.id,
        model: provider.model,
        inputTokens: Number(data.usage?.prompt_tokens ?? 0),
        outputTokens: Number(data.usage?.completion_tokens ?? 0),
        stub: false,
      },
    };
  }

  const data = (await post(
    `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(provider.model)}:generateContent`,
    { "x-goog-api-key": provider.apiKey },
    {
      systemInstruction: { parts: [{ text: call.system }] },
      contents: [{ role: "user", parts: [{ text: call.user }] }],
      generationConfig: { responseMimeType: "application/json", maxOutputTokens: maxTokens * 4 },
    }
  )) as {
    candidates?: { content?: { parts?: { text?: string }[] } }[];
    usageMetadata?: { promptTokenCount?: number; candidatesTokenCount?: number };
  };
  return {
    text: (data.candidates?.[0]?.content?.parts ?? []).map((p) => p.text ?? "").join(""),
    usage: {
      provider: provider.id,
      model: provider.model,
      inputTokens: Number(data.usageMetadata?.promptTokenCount ?? 0),
      outputTokens: Number(data.usageMetadata?.candidatesTokenCount ?? 0),
      stub: false,
    },
  };
}

/** Calls a provider and returns its text output. Keys stay on the server. */
export async function callModel(provider: ProviderConfig, call: ModelCall): Promise<string> {
  return (await callModelWithUsage(provider, call)).text;
}

export class MalformedOutputError extends Error {}

/** Extracts the first JSON object from model output (tolerates code fences and surrounding text). */
export function parseJsonObject(text: string): Record<string, unknown> {
  const cleaned = text.replace(/```(?:json)?/gi, "").trim();
  const start = cleaned.indexOf("{");
  const end = cleaned.lastIndexOf("}");
  if (start === -1 || end <= start) throw new MalformedOutputError("The model did not return JSON.");
  try {
    return JSON.parse(cleaned.slice(start, end + 1)) as Record<string, unknown>;
  } catch {
    throw new MalformedOutputError("The model returned malformed JSON.");
  }
}

/** Calls the model and parses its JSON alongside aggregated token usage, retrying once if malformed. */
export async function callModelJsonWithUsage(provider: ProviderConfig, call: ModelCall): Promise<ModelJsonResult> {
  let inputTokens = 0;
  let outputTokens = 0;
  let stub = false;
  for (let attempt = 1; ; attempt++) {
    try {
      const res = await callModelWithUsage(provider, call);
      inputTokens += res.usage.inputTokens;
      outputTokens += res.usage.outputTokens;
      stub = res.usage.stub;
      return {
        data: parseJsonObject(res.text),
        usage: { provider: provider.id, model: provider.model, inputTokens, outputTokens, stub },
      };
    } catch (err) {
      if (!(err instanceof MalformedOutputError) || attempt >= 2) {
        if (err instanceof MalformedOutputError) {
          throw new Error(`${err.message} It happened twice in a row; please run it again.`);
        }
        throw err;
      }
    }
  }
}

/** Calls the model and parses its JSON, retrying once if the output is malformed. */
export async function callModelJson(provider: ProviderConfig, call: ModelCall): Promise<Record<string, unknown>> {
  return (await callModelJsonWithUsage(provider, call)).data;
}
