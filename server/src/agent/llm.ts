import { config } from '../config.js';

export type ResolvedLlmProvider = 'gemini' | 'openai' | 'groq' | 'openrouter' | 'local';

export interface LlmConfig {
  provider: ResolvedLlmProvider;
  model: string;
  apiKey: string;
  baseUrl: string;
  inputCostPer1M: number;
  outputCostPer1M: number;
}

export interface LlmToolDef {
  name: string;
  description: string;
  parameters: Record<string, unknown>;
}

export interface LlmMessage {
  role: 'system' | 'user' | 'assistant' | 'tool';
  content: string;
  name?: string;
  tool_call_id?: string;
  tool_calls?: Array<{
    id: string;
    name: string;
    arguments: Record<string, unknown>;
  }>;
}

export interface LlmResponse {
  text: string;
  toolCalls: Array<{
    id: string;
    name: string;
    arguments: Record<string, unknown>;
  }>;
  usage: {
    inputTokens: number;
    outputTokens: number;
    estimatedCostUsd: number;
  };
}

export function resolveLlmConfig(): LlmConfig {
  const pref = config.llm.provider;

  const choose = (p: ResolvedLlmProvider): LlmConfig | null => {
    if (p === 'gemini' && config.llm.geminiApiKey) {
      return {
        provider: 'gemini',
        model: config.llm.model || 'gemini-2.5-flash',
        apiKey: config.llm.geminiApiKey,
        baseUrl: config.llm.baseUrl || 'https://generativelanguage.googleapis.com/v1beta',
        inputCostPer1M: 0.15,
        outputCostPer1M: 0.6,
      };
    }
    if (p === 'groq' && config.llm.groqApiKey) {
      return {
        provider: 'groq',
        model: config.llm.model || 'llama-3.3-70b-versatile',
        apiKey: config.llm.groqApiKey,
        baseUrl: config.llm.baseUrl || 'https://api.groq.com/openai/v1',
        inputCostPer1M: 0.59,
        outputCostPer1M: 0.79,
      };
    }
    if (p === 'openrouter' && config.llm.openrouterApiKey) {
      return {
        provider: 'openrouter',
        model: config.llm.model || 'google/gemini-2.0-flash-001',
        apiKey: config.llm.openrouterApiKey,
        baseUrl: config.llm.baseUrl || 'https://openrouter.ai/api/v1',
        inputCostPer1M: 0.1,
        outputCostPer1M: 0.4,
      };
    }
    if (p === 'openai' && config.llm.openaiApiKey) {
      return {
        provider: 'openai',
        model: config.llm.model || 'gpt-4o-mini',
        apiKey: config.llm.openaiApiKey,
        baseUrl: config.llm.baseUrl || 'https://api.openai.com/v1',
        inputCostPer1M: 0.15,
        outputCostPer1M: 0.6,
      };
    }
    return null;
  };

  if (pref === 'local') {
    return {
      provider: 'local',
      model: 'local-deterministic-planner-v1',
      apiKey: '',
      baseUrl: '',
      inputCostPer1M: 0,
      outputCostPer1M: 0,
    };
  }

  if (pref === 'gemini' || pref === 'groq' || pref === 'openrouter' || pref === 'openai') {
    const selected = choose(pref);
    if (selected) return selected;
  }

  return (
    choose('gemini') ||
    choose('groq') ||
    choose('openrouter') ||
    choose('openai') || {
      provider: 'local',
      model: 'local-deterministic-planner-v1',
      apiKey: '',
      baseUrl: '',
      inputCostPer1M: 0,
      outputCostPer1M: 0,
    }
  );
}

function estimateCost(cfg: LlmConfig, inputTokens: number, outputTokens: number): number {
  return (
    (inputTokens / 1_000_000) * cfg.inputCostPer1M +
    (outputTokens / 1_000_000) * cfg.outputCostPer1M
  );
}

function stripSchemaUnsupportedForGemini(schema: unknown): unknown {
  if (!schema || typeof schema !== 'object') return schema;
  if (Array.isArray(schema)) return schema.map(stripSchemaUnsupportedForGemini);
  const out: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(schema as Record<string, unknown>)) {
    if (k === '$schema' || k === 'additionalProperties') continue;
    out[k] = stripSchemaUnsupportedForGemini(v);
  }
  return out;
}

export async function callLlm(
  cfg: LlmConfig,
  messages: LlmMessage[],
  tools: LlmToolDef[],
): Promise<LlmResponse> {
  if (cfg.provider === 'gemini') {
    const systemMsg = messages.find((m) => m.role === 'system')?.content ?? '';
    const contents: Array<Record<string, unknown>> = [];

    for (const m of messages) {
      if (m.role === 'system') continue;
      if (m.role === 'user') {
        contents.push({ role: 'user', parts: [{ text: m.content }] });
      } else if (m.role === 'assistant') {
        const parts: Array<Record<string, unknown>> = [];
        if (m.content) parts.push({ text: m.content });
        for (const tc of m.tool_calls ?? []) {
          parts.push({ functionCall: { name: tc.name, args: tc.arguments } });
        }
        contents.push({ role: 'model', parts });
      } else if (m.role === 'tool') {
        let parsed: Record<string, unknown> = { result: m.content };
        try {
          parsed = JSON.parse(m.content) as Record<string, unknown>;
        } catch {
          // keep wrapped string
        }
        contents.push({
          role: 'user',
          parts: [{ functionResponse: { name: m.name ?? 'tool', response: parsed } }],
        });
      }
    }

    const body = {
      systemInstruction: systemMsg ? { parts: [{ text: systemMsg }] } : undefined,
      contents,
      tools:
        tools.length > 0
          ? [
              {
                functionDeclarations: tools.map((t) => ({
                  name: t.name,
                  description: t.description,
                  parameters: stripSchemaUnsupportedForGemini(t.parameters),
                })),
              },
            ]
          : undefined,
      generationConfig: { temperature: 0.2 },
    };

    const url = `${cfg.baseUrl}/models/${cfg.model}:generateContent?key=${cfg.apiKey}`;
    const resp = await fetch(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
    });
    if (!resp.ok) {
      throw new Error(`Gemini API error ${resp.status}: ${await resp.text()}`);
    }
    const data = (await resp.json()) as {
      candidates?: Array<{
        content?: { parts?: Array<{ text?: string; functionCall?: { name: string; args?: Record<string, unknown> } }> };
      }>;
      usageMetadata?: { promptTokenCount?: number; candidatesTokenCount?: number };
    };
    const parts = data.candidates?.[0]?.content?.parts ?? [];
    const text = parts
      .filter((p) => typeof p.text === 'string')
      .map((p) => p.text)
      .join('');
    const toolCalls = parts
      .filter((p) => p.functionCall)
      .map((p, i) => ({
        id: `call_${Date.now()}_${i}`,
        name: p.functionCall!.name,
        arguments: p.functionCall!.args ?? {},
      }));
    const inputTokens = data.usageMetadata?.promptTokenCount ?? 0;
    const outputTokens = data.usageMetadata?.candidatesTokenCount ?? 0;
    return {
      text,
      toolCalls,
      usage: { inputTokens, outputTokens, estimatedCostUsd: estimateCost(cfg, inputTokens, outputTokens) },
    };
  }

  // OpenAI / Groq / OpenRouter compatible chat completions
  const apiMessages = messages.map((m) => {
    if (m.role === 'tool') {
      return { role: 'tool', tool_call_id: m.tool_call_id, content: m.content };
    }
    if (m.role === 'assistant' && m.tool_calls && m.tool_calls.length > 0) {
      return {
        role: 'assistant',
        content: m.content || null,
        tool_calls: m.tool_calls.map((tc) => ({
          id: tc.id,
          type: 'function',
          function: { name: tc.name, arguments: JSON.stringify(tc.arguments) },
        })),
      };
    }
    return { role: m.role, content: m.content };
  });

  const resp = await fetch(`${cfg.baseUrl}/chat/completions`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${cfg.apiKey}`,
    },
    body: JSON.stringify({
      model: cfg.model,
      messages: apiMessages,
      tools: tools.map((t) => ({
        type: 'function',
        function: { name: t.name, description: t.description, parameters: t.parameters },
      })),
      temperature: 0.2,
    }),
  });

  if (!resp.ok) {
    throw new Error(`${cfg.provider} API error ${resp.status}: ${await resp.text()}`);
  }

  const data = (await resp.json()) as {
    choices?: Array<{
      message?: {
        content?: string | null;
        tool_calls?: Array<{ id: string; function: { name: string; arguments: string } }>;
      };
    }>;
    usage?: { prompt_tokens?: number; completion_tokens?: number };
  };

  const msg = data.choices?.[0]?.message;
  const toolCalls = (msg?.tool_calls ?? []).map((tc) => {
    let args: Record<string, unknown> = {};
    try {
      args = JSON.parse(tc.function.arguments || '{}') as Record<string, unknown>;
    } catch {
      args = {};
    }
    return { id: tc.id, name: tc.function.name, arguments: args };
  });
  const inputTokens = data.usage?.prompt_tokens ?? 0;
  const outputTokens = data.usage?.completion_tokens ?? 0;

  return {
    text: msg?.content ?? '',
    toolCalls,
    usage: { inputTokens, outputTokens, estimatedCostUsd: estimateCost(cfg, inputTokens, outputTokens) },
  };
}
