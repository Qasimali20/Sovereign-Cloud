// Managed PostgreSQL and Vector Database share one set of pages: a vector database is a PostgreSQL cluster
// with pgvector enabled, its own plans and prices, and a quick start for similarity search.

import { Alert, FormControlLabel, Grid, MenuItem, Radio, RadioGroup, TextField, Typography } from "@mui/material";
import { useState } from "react";
import { useNavigate } from "react-router-dom";

import { useCatalog, useCreate } from "../api/hooks";
import type { DatabaseConnection, Resource } from "../api/types";
import { CostRail } from "../components/CostRail";
import { ConnectionPending, ResourceDetail, ResourceList } from "../components/ResourcePages";
import { CodeBlock, CopyField, KeyValues, Loading, PageHeader, Panel } from "../components/ui";
import { KINDS } from "../kinds";
import { useProjectId } from "../project";

type DatabaseKind = "database" | "vectordb";

const NAME = /^[a-z]([-a-z0-9]{0,38}[a-z0-9])?$/;

const COPY: Record<DatabaseKind, { create: string; subtitle: string; engine: string; submit: string; defaultPlan: string }> = {
  database: {
    create: "Create a managed database",
    subtitle: "PostgreSQL, delivered as an endpoint rather than a server.",
    engine: "PostgreSQL (CloudNativePG)",
    submit: "Create database",
    defaultPlan: "standard",
  },
  vectordb: {
    create: "Create a vector database",
    subtitle: "PostgreSQL with pgvector: store embeddings next to your data and search them with SQL.",
    engine: "PostgreSQL + pgvector (HNSW and IVFFlat indexes)",
    submit: "Create vector database",
    defaultPlan: "vector-dev",
  },
};

function DatabaseListFor({ kind }: { kind: DatabaseKind }) {
  return (
    <ResourceList
      kind={kind}
      columns={[
        { label: "Engine", value: (r) => String(r.spec.engine ?? "PostgreSQL") },
        { label: "Plan", value: (r) => `${String(r.spec.plan)} · ${String(r.spec.vcpu)} vCPU · ${String(r.spec.memory_gb)} GB` },
        { label: "Instances", value: (r) => String(r.spec.instances) },
      ]}
    />
  );
}

function DatabaseCreateFor({ kind }: { kind: DatabaseKind }) {
  const info = KINDS[kind];
  const copy = COPY[kind];
  const project = useProjectId();
  const navigate = useNavigate();
  const { data: catalog } = useCatalog();
  const create = useCreate<{ name: string; plan: string }>(project, kind);
  const [name, setName] = useState("");
  const [planId, setPlanId] = useState(copy.defaultPlan);

  if (!catalog) return <Loading />;
  const plans = kind === "vectordb" ? (catalog.vector_plans ?? []) : catalog.database_plans;
  const plan = plans.find((p) => p.id === planId) ?? plans[0];
  const prices = (kind === "vectordb" ? catalog.price_book.vectordb : undefined) ?? catalog.price_book.database;
  const h = catalog.hours_per_month;
  const nameError = name.length > 0 && !NAME.test(name);

  const submit = () =>
    plan &&
    create.mutate(
      { name, plan: plan.id },
      { onSuccess: (r) => navigate(`/${info.path}/${r.resource.id}?op=${r.operation.id}`) },
    );

  return (
    <>
      <PageHeader
        crumbs={[{ label: "Home", to: "/" }, { label: info.title, to: `/${info.path}` }, { label: "Create" }]}
        title={copy.create}
      />
      <Grid container spacing={3}>
        <Grid size={{ xs: 12, md: 8 }}>
          {create.error && (
            <Alert severity="error" sx={{ mb: 2 }}>
              {create.error.message}
            </Alert>
          )}
          <Panel title="Instance" subtitle={copy.subtitle}>
            <TextField
              label="Name"
              value={name}
              onChange={(e) => setName(e.target.value.toLowerCase())}
              error={nameError}
              helperText="Lowercase letters, numbers and dashes."
              sx={{ mb: 2 }}
              autoFocus
            />
            <TextField select label="Database engine" value="postgresql" sx={{ mb: 2 }}>
              <MenuItem value="postgresql">{copy.engine}</MenuItem>
            </TextField>
            <TextField select label="Region" value={catalog.region.id} helperText="Sovereign data-residency zone">
              <MenuItem value={catalog.region.id}>{catalog.region.name}</MenuItem>
            </TextField>
          </Panel>
          <Panel title="Availability" subtitle="How the cluster survives the loss of a node.">
            <RadioGroup value="ha">
              <FormControlLabel
                value="ha"
                control={<Radio />}
                label={`Highly available (${plan?.instances ?? 3} instances, automatic failover)`}
              />
            </RadioGroup>
          </Panel>
          <Panel
            title="Machine configuration"
            subtitle={
              kind === "vectordb"
                ? "vCPUs and memory for each instance. Vector indexes are fastest when they fit in memory."
                : "vCPUs and memory for each instance."
            }
          >
            <TextField select label="Plan" value={plan?.id ?? ""} onChange={(e) => setPlanId(e.target.value)}>
              {plans.map((p) => (
                <MenuItem key={p.id} value={p.id}>
                  {p.name} — {p.vcpu} vCPU · {p.memory_gb} GB memory · {p.storage_gb} GB SSD
                </MenuItem>
              ))}
            </TextField>
          </Panel>
          <Panel title="Connections" subtitle="How clients reach the database.">
            <KeyValues
              items={[
                ["Endpoint", "Always routed to the current primary"],
                ["Encryption", "TLS required (sslmode=require)"],
                ["Credentials", "Generated by the operator"],
                ...(kind === "vectordb" ? ([["Extension", "vector (pgvector), enabled in the app database"]] as [string, string][]) : []),
              ]}
            />
          </Panel>
        </Grid>
        <Grid size={{ xs: 12, md: 4 }}>
          {plan && (
            <CostRail
              hoursPerMonth={h}
              lines={[
                { label: `${plan.vcpu} vCPU × ${plan.instances}`, monthly: plan.vcpu * plan.instances * prices.vcpu_hour * h },
                { label: `${plan.memory_gb} GB memory × ${plan.instances}`, monthly: plan.memory_gb * plan.instances * prices.memory_gb_hour * h },
                { label: `${plan.storage_gb} GB SSD × ${plan.instances}`, monthly: plan.storage_gb * plan.instances * prices.storage_gb_hour * h },
              ]}
              submitLabel={copy.submit}
              submitting={create.isPending}
              disabled={!NAME.test(name)}
              cancelTo={`/${info.path}`}
              onSubmit={submit}
            />
          )}
        </Grid>
      </Grid>
    </>
  );
}

function ConnectionPanel({ db }: { db: Resource }) {
  const conn = db.connection as DatabaseConnection | null;
  return (
    <Panel title="Connection">
      {conn && db.status !== "provisioning" ? (
        <>
          <CopyField label="Connection URI" value={conn.uri} secret />
          <Grid container spacing={2}>
            <Grid size={{ xs: 12, sm: 6 }}>
              <CopyField label="Host" value={conn.host} />
            </Grid>
            <Grid size={{ xs: 6, sm: 3 }}>
              <CopyField label="Port" value={String(conn.port)} />
            </Grid>
            <Grid size={{ xs: 6, sm: 3 }}>
              <CopyField label="Database" value={conn.database} />
            </Grid>
            <Grid size={{ xs: 12, sm: 6 }}>
              <CopyField label="Username" value={conn.username} />
            </Grid>
            <Grid size={{ xs: 12, sm: 6 }}>
              <CopyField label="Password" value={conn.password} secret />
            </Grid>
          </Grid>
        </>
      ) : (
        <ConnectionPending resource={db} />
      )}
    </Panel>
  );
}

const SQL_SNIPPET = `-- 1024 dimensions: Qwen3-Embedding with "dimensions": 1024 (HNSW indexes up to 2000)
CREATE TABLE documents (
  id        bigserial PRIMARY KEY,
  content   text NOT NULL,
  embedding vector(1024) NOT NULL
);
CREATE INDEX ON documents USING hnsw (embedding vector_cosine_ops);

-- The 5 nearest documents to a query embedding ($1), by cosine distance
SELECT id, content, 1 - (embedding <=> $1) AS similarity
FROM documents
ORDER BY embedding <=> $1
LIMIT 5;`;

function pythonSnippet(apiBase: string): string {
  return `# pip install openai "psycopg[binary]"
import os
import psycopg
from openai import OpenAI

ai = OpenAI(base_url="${apiBase}", api_key=os.environ["TMC_EMBEDDINGS_KEY"])

def embed(texts):
    r = ai.embeddings.create(model="qwen3-embedding-4b", input=texts, dimensions=1024)
    return [d.embedding for d in r.data]

def vec(v):  # pgvector's text form: [0.1,0.2,...]
    return "[" + ",".join(map(str, v)) + "]"

with psycopg.connect(os.environ["DATABASE_URL"]) as db:
    docs = ["How do I open a bank account?", "Branch opening hours are 9 to 5."]
    for text, v in zip(docs, embed(docs)):
        db.execute("INSERT INTO documents (content, embedding) VALUES (%s, %s::vector)", (text, vec(v)))

    q = vec(embed(["account opening requirements"])[0])
    rows = db.execute(
        "SELECT content, 1 - (embedding <=> %s::vector) AS similarity "
        "FROM documents ORDER BY embedding <=> %s::vector LIMIT 5",
        (q, q),
    ).fetchall()
    for content, similarity in rows:
        print(f"{similarity:.3f}  {content}")`;
}

function VectorQuickStart({ db }: { db: Resource }) {
  const conn = db.connection as DatabaseConnection | null;
  const apiBase = `${window.location.origin}/v1`;
  return (
    <Panel title="Quick start" subtitle="Store embeddings next to your data and search them with SQL.">
      <Typography variant="subtitle2" sx={{ mb: 0.75 }}>
        1. Connect
      </Typography>
      <CodeBlock code={`psql "${conn && db.status !== "provisioning" ? conn.uri : "<connection URI>"}"`} />
      <Typography variant="subtitle2" sx={{ mt: 2, mb: 0.75 }}>
        2. Create a table and an index
      </Typography>
      <CodeBlock code={SQL_SNIPPET} />
      <Typography variant="subtitle2" sx={{ mt: 2, mb: 0.75 }}>
        3. Embed and search from Python
      </Typography>
      <Typography variant="body2" color="text.secondary" sx={{ mb: 1 }}>
        Embeddings come from a model endpoint: create one under Private LLM Inference with an embeddings model (for
        example Qwen3-Embedding 4B) and put its API key in <code>TMC_EMBEDDINGS_KEY</code>, and this database's
        connection URI in <code>DATABASE_URL</code>.
      </Typography>
      <CodeBlock code={pythonSnippet(apiBase)} />
    </Panel>
  );
}

function DatabaseDetailFor({ kind }: { kind: DatabaseKind }) {
  return (
    <ResourceDetail kind={kind}>
      {(db) => (
        <>
          <Panel title="Configuration">
            <KeyValues
              items={[
                ["Plan", String(db.spec.plan)],
                ["Engine", String(db.spec.engine ?? "PostgreSQL")],
                ["vCPUs", String(db.spec.vcpu)],
                ["Memory", `${String(db.spec.memory_gb)} GB`],
                ["Storage", `${String(db.spec.storage_gb)} GB`],
                ["Instances", String(db.spec.instances)],
              ]}
            />
          </Panel>
          <ConnectionPanel db={db} />
          {kind === "vectordb" && <VectorQuickStart db={db} />}
        </>
      )}
    </ResourceDetail>
  );
}

export const DatabaseList = () => <DatabaseListFor kind="database" />;
export const DatabaseCreate = () => <DatabaseCreateFor kind="database" />;
export const DatabaseDetail = () => <DatabaseDetailFor kind="database" />;
export const VectorDatabaseList = () => <DatabaseListFor kind="vectordb" />;
export const VectorDatabaseCreate = () => <DatabaseCreateFor kind="vectordb" />;
export const VectorDatabaseDetail = () => <DatabaseDetailFor kind="vectordb" />;
