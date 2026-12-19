import Anthropic from "@anthropic-ai/sdk";

/** The slice of the Messages API the agent uses. The live client and the fake both implement it. */
export interface LlmClient {
  readonly kind: "live" | "fake";
  create(params: LlmRequest): Promise<Anthropic.Message>;
}

export interface LlmRequest {
  system: string;
  messages: Anthropic.MessageParam[];
  tools?: Anthropic.Tool[];
  maxTokens?: number;
}

export class LlmUnavailableError extends Error {
  constructor(public reason: "auth" | "rate_limit" | "refusal" | "network" | "api") {
    super(`Language model unavailable: ${reason}`);
  }
}

export function liveClaude(apiKey: string, model: string): LlmClient {
  const client = new Anthropic({ apiKey, maxRetries: 2, timeout: 60_000 });
  return {
    kind: "live",
    async create(params) {
      try {
        const res = await client.messages.create({
          model,
          max_tokens: params.maxTokens ?? 4096,
          system: params.system,
          messages: params.messages,
          ...(params.tools ? { tools: params.tools } : {}),
          // Logging should feel instant, so keep thinking short.
          output_config: { effort: "low" },
        });
        if (res.stop_reason === "refusal") throw new LlmUnavailableError("refusal");
        return res;
      } catch (e) {
        if (e instanceof LlmUnavailableError) throw e;
        if (e instanceof Anthropic.AuthenticationError || e instanceof Anthropic.PermissionDeniedError) throw new LlmUnavailableError("auth");
        if (e instanceof Anthropic.RateLimitError) throw new LlmUnavailableError("rate_limit");
        if (e instanceof Anthropic.APIConnectionError) throw new LlmUnavailableError("network");
        if (e instanceof Anthropic.APIError) throw new LlmUnavailableError("api");
        throw e;
      }
    },
  };
}
