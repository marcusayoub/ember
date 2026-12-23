import Anthropic from "@anthropic-ai/sdk";

/** The slice of the Messages API the agent uses. The live client and the fake both implement it. */
export interface LlmClient {
  readonly kind: "live" | "fake";
  create(params: LlmRequest): Promise<Anthropic.Message>;
}

export interface LlmRequest {
  /** A plain string, or blocks: a stable cached block first, then today's details. */
  system: string | Anthropic.TextBlockParam[];
  messages: Anthropic.MessageParam[];
  tools?: Anthropic.Tool[];
  maxTokens?: number;
  /** A short limit for quick asks, such as a habit's group, with no retries. Default the client's 60 seconds and 2 retries. */
  timeoutMs?: number;
}

export class LlmUnavailableError extends Error {
  constructor(public reason: "auth" | "rate_limit" | "refusal" | "network" | "api") {
    super(`Language model unavailable: ${reason}`);
  }
}

export type Effort = "low" | "medium" | "high";

export function liveClaude(apiKey: string, model: string, effort: Effort = "low"): LlmClient {
  const client = new Anthropic({ apiKey, maxRetries: 2, timeout: 60_000 });
  return {
    kind: "live",
    async create(params) {
      try {
        // The tool list is long and the same on every request, so the last tool carries a cache breakpoint.
        const tools = params.tools?.map((t, i, all) => (i === all.length - 1 ? { ...t, cache_control: { type: "ephemeral" as const } } : t));
        const res = await client.beta.messages.create(
          {
            model,
            max_tokens: params.maxTokens ?? 4096,
            system: params.system,
            messages: params.messages as Anthropic.Beta.BetaMessageParam[],
            ...(tools ? { tools: tools as Anthropic.Beta.BetaToolUnion[] } : {}),
            // Chat should feel instant, so thinking is kept short (low) unless chosen otherwise.
            output_config: { effort },
            // A false refusal is retried on a fallback model inside the same call, so the message is not lost.
            betas: ["server-side-fallback-2026-07-01"],
            fallbacks: "default",
          },
          params.timeoutMs ? { timeout: params.timeoutMs, maxRetries: 0 } : undefined,
        );
        if (res.stop_reason === "refusal") throw new LlmUnavailableError("refusal");
        return res as unknown as Anthropic.Message;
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
