import type { Kind } from "./api/types";

/** Everything the console needs to know about each live resource kind, in one place. */
export interface KindInfo {
  kind: Kind;
  path: string; // API collection and console route
  title: string; // product name
  noun: string; // one resource
  plural: string;
  createLabel: string;
}

export const KINDS: Record<Kind, KindInfo> = {
  vm: {
    kind: "vm",
    path: "vms",
    title: "Private VMs",
    noun: "VM",
    plural: "virtual machines",
    createLabel: "Create VM",
  },
  database: {
    kind: "database",
    path: "databases",
    title: "Managed Database",
    noun: "Database",
    plural: "managed databases",
    createLabel: "Create Database",
  },
  vectordb: {
    kind: "vectordb",
    path: "vector-databases",
    title: "Vector Database",
    noun: "Vector database",
    plural: "vector databases",
    createLabel: "Create Vector database",
  },
  llm: {
    kind: "llm",
    path: "llm",
    title: "Private LLM Inference",
    noun: "Model endpoint",
    plural: "model endpoints",
    createLabel: "Create Model endpoint",
  },
};
