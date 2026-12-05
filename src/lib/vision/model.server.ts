import { streamResponse } from "@lovable.dev/ai-gateway";
import { verdictSchema, verdictJsonSchema, type Verdict } from "./rules";
export interface VisionAdapter {
  analyze(
    prompt: string,
    frame: string,
    baseline?: string,
  ): Promise<{ verdict: Verdict; model: string; cost: number | null }>;
}
export const lovableVision: VisionAdapter = {
  async analyze(prompt, frame, baseline) {
    const stream = await streamResponse({
      model: "openai/gpt-6-astra",
      reasoning: { effort: "low" },
      input: [
        {
          role: "user",
          content: [
            { type: "input_text", text: prompt },
            { type: "input_image", image_url: frame, detail: "auto" },
            ...(baseline
              ? [{ type: "input_image" as const, image_url: baseline, detail: "auto" as const }]
              : []),
          ],
        },
      ],
      text: {
        format: {
          type: "json_schema",
          name: "cctv_verdict",
          strict: true,
          schema: verdictJsonSchema,
        },
      },
    });
    let text = "",
      cost: number | null = null;
    for await (const event of stream) {
      if (event.type === "response.output_text.delta") text += event.delta;
      if (event.type === "response.completed" && event.response.usage) {
        const u = event.response.usage;
        cost = u.input_tokens * 0.00004 + u.output_tokens * 0.0002;
      }
      if (event.type === "response.incomplete") throw new Error("AI analysis did not complete");
    }
    return { verdict: verdictSchema.parse(JSON.parse(text)), model: "openai/gpt-6-astra", cost };
  },
};
export async function structuredText(prompt: string, schema: Record<string, unknown>) {
  const stream = await streamResponse({
    model: "openai/gpt-6-astra",
    reasoning: { effort: "low" },
    input: [{ role: "user", content: prompt }],
    text: { format: { type: "json_schema", name: "vision_structure", strict: true, schema } },
  });
  let text = "";
  for await (const e of stream) {
    if (e.type === "response.output_text.delta") text += e.delta;
    if (e.type === "response.incomplete") throw new Error("AI request incomplete");
  }
  return JSON.parse(text) as unknown;
}
