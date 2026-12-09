import OpenAI from "openai";

export class LlmUnavailableError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "LlmUnavailableError";
  }
}

export function getOpenAIClient(): OpenAI {
  const key = process.env.OPENAI_API_KEY?.trim();
  if (!key) {
    throw new LlmUnavailableError(
      "OPENAI_API_KEY is not configured. Add it in Cursor Secrets / Grok Build to generate live Buyer and Sellers reports.",
    );
  }
  return new OpenAI({ apiKey: key });
}

export async function generateJsonReport<T>(args: {
  system: string;
  user: string;
}): Promise<{ data: T; model: string }> {
  const client = getOpenAIClient();
  const model = process.env.OPENAI_MODEL?.trim() || "gpt-4o-mini";
  const completion = await client.chat.completions.create({
    model,
    temperature: 0.3,
    response_format: { type: "json_object" },
    messages: [
      { role: "system", content: args.system },
      { role: "user", content: args.user },
    ],
  });
  const content = completion.choices[0]?.message?.content;
  if (!content) {
    throw new Error("LLM returned an empty response");
  }
  return { data: JSON.parse(content) as T, model };
}
