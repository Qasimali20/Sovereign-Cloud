// The console's embeddings tester: embed a few texts and see how similar they are. Metered like the API.

import { api } from "./client";
import type { EmbedResult } from "./types";

export function embedTest(project: string, endpointId: string, inputs: string[], dimensions?: number): Promise<EmbedResult> {
  return api<EmbedResult>("POST", `/projects/${project}/llm/${endpointId}/embed`, {
    inputs,
    ...(dimensions ? { dimensions } : {}),
  });
}
