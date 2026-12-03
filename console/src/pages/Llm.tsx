import Rocket from "@mui/icons-material/RocketLaunchOutlined";
import { Alert, Box, Button, Card, CardActionArea, CardContent, Chip, Grid, Stack, TextField, Typography } from "@mui/material";
import { useState } from "react";
import { useNavigate } from "react-router-dom";

import { useCatalog, useCreate } from "../api/hooks";
import type { Catalog, CatalogModel, Resource } from "../api/types";
import { EmbeddingsTester } from "../components/EmbeddingsTester";
import { ConnectionPending, ResourceDetail, ResourceList } from "../components/ResourcePages";
import { Playground } from "../components/Playground";
import { CodeBlock, CopyField, KeyValues, Loading, PageHeader, Panel } from "../components/ui";
import { contextLabel, count, rupees } from "../format";
import { useProjectId } from "../project";
import { brand } from "../theme";

const NAME = /^[a-z]([-a-z0-9]{0,38}[a-z0-9])?$/;

/** What a model is for: chat, chat with images, or embeddings. */
function modelBadge(m: Pick<CatalogModel, "kind" | "vision" | "dimensions">): string {
  if (m.kind === "embedding") return m.dimensions ? `Embeddings · ${m.dimensions} dims` : "Embeddings";
  return m.vision ? "Chat · Vision" : "Chat";
}

/** An endpoint's model kind: recorded on the endpoint at creation, or looked up in the catalogue. */
function isEmbedding(ep: Resource, catalog: Catalog | undefined): boolean {
  const kind = ep.spec.model_kind ?? catalog?.models.find((m) => m.id === ep.spec.model)?.kind;
  return kind === "embedding";
}

export function LlmList() {
  return (
    <ResourceList
      kind="llm"
      columns={[
        { label: "Model", value: (r) => String(r.spec.model_name) },
        { label: "Context", value: (r) => `${contextLabel(Number(r.spec.context))} tokens` },
        {
          label: "Price per 1M (in / out)",
          value: (r) => {
            const p = r.spec.price_per_million as { input: number; output: number };
            return `Rs ${p.input} / Rs ${p.output}`;
          },
        },
      ]}
    />
  );
}

export function LlmCreate() {
  const project = useProjectId();
  const navigate = useNavigate();
  const { data: catalog } = useCatalog();
  const create = useCreate<{ name: string; model: string }>(project, "llm");
  const [modelId, setModelId] = useState<string | null>(null);
  const [name, setName] = useState("");

  if (!catalog) return <Loading />;
  const selected = modelId ?? catalog.models[0]?.id ?? "";

  const submit = () =>
    create.mutate({ name, model: selected }, { onSuccess: (r) => navigate(`/llm/${r.resource.id}?op=${r.operation.id}`) });

  return (
    <>
      <PageHeader
        crumbs={[{ label: "Home", to: "/" }, { label: "Private LLM Inference", to: "/llm" }, { label: "Deploy" }]}
        title="Deploy a model"
        subtitle="Choose a sovereign model. It deploys as a private, OpenAI-compatible endpoint, billed per token."
      />
      {create.error && (
        <Alert severity="error" sx={{ mb: 2 }}>
          {create.error.message}
        </Alert>
      )}
      <Grid container spacing={1.5} sx={{ mb: 3 }}>
        {[...catalog.models].sort((a, b) => Number(a.kind === "embedding") - Number(b.kind === "embedding")).map((m) => {
          const active = m.id === selected;
          return (
            <Grid key={m.id} size={{ xs: 12, sm: 6, md: 4 }}>
              <Card sx={{ height: "100%", borderColor: active ? brand.green : brand.line, borderWidth: active ? 2 : 1, bgcolor: active ? brand.greenTint : undefined }}>
                <CardActionArea onClick={() => setModelId(m.id)} sx={{ height: "100%" }}>
                  <CardContent>
                    <Stack direction="row" sx={{ justifyContent: "space-between", alignItems: "center", mb: 0.5 }}>
                      <Typography sx={{ fontWeight: 600 }}>{m.name}</Typography>
                      <Chip size="small" label={m.params} sx={{ height: 20, fontSize: 11 }} />
                    </Stack>
                    <Chip
                      size="small"
                      variant="outlined"
                      label={modelBadge(m)}
                      sx={{ height: 20, fontSize: 11, mb: 0.75, borderColor: m.kind === "embedding" ? brand.amber : brand.green }}
                    />
                    <Typography variant="body2" color="text.secondary" sx={{ mb: 1, minHeight: 40 }}>
                      {m.description}
                    </Typography>
                    <Stack direction="row" sx={{ justifyContent: "space-between" }}>
                      <Typography variant="caption" color="text.secondary">
                        {contextLabel(m.context)} context
                      </Typography>
                      <Typography variant="caption" color="text.secondary">
                        {m.kind === "embedding"
                          ? `Rs ${m.price_per_million.input} per 1M input`
                          : `Rs ${m.price_per_million.input} / Rs ${m.price_per_million.output} per 1M`}
                      </Typography>
                    </Stack>
                  </CardContent>
                </CardActionArea>
              </Card>
            </Grid>
          );
        })}
      </Grid>
      <Box sx={{ maxWidth: 420 }}>
        <TextField
          label="Endpoint name"
          value={name}
          onChange={(e) => setName(e.target.value.toLowerCase())}
          error={name.length > 0 && !NAME.test(name)}
          helperText="Lowercase letters, numbers and dashes."
          sx={{ mb: 2 }}
        />
        <Stack direction="row" sx={{ gap: 1 }}>
          <Button variant="contained" startIcon={<Rocket />} disabled={!NAME.test(name) || create.isPending} onClick={submit}>
            {create.isPending ? "Deploying…" : "Deploy"}
          </Button>
          <Button onClick={() => navigate("/llm")}>Cancel</Button>
        </Stack>
      </Box>
    </>
  );
}

function curlFor(endpoint: Resource, embedding: boolean): string {
  if (embedding)
    return [
      `curl ${endpoint.base_url}/embeddings \\`,
      `  -H "Authorization: Bearer ${endpoint.api_key ?? "<your key>"}" \\`,
      `  -H "Content-Type: application/json" \\`,
      `  -d '{"model":"${String(endpoint.spec.model)}","input":["How do I open a bank account?"],"dimensions":1024}'`,
    ].join("\n");
  return [
    `curl ${endpoint.base_url}/chat/completions \\`,
    `  -H "Authorization: Bearer ${endpoint.api_key ?? "<your key>"}" \\`,
    `  -H "Content-Type: application/json" \\`,
    `  -d '{"model":"${String(endpoint.spec.model)}","messages":[{"role":"user","content":"Hello"}]}'`,
  ].join("\n");
}

export function LlmDetail() {
  const { data: catalog } = useCatalog();
  return (
    <ResourceDetail kind="llm">
      {(ep) => {
        const embedding = isEmbedding(ep, catalog);
        return (
          <Grid container spacing={2}>
            <Grid size={{ xs: 12, md: 5 }}>
              <Panel title="Configuration">
                <KeyValues
                  items={[
                    ["Model", String(ep.spec.model_name)],
                    ["Parameters", String(ep.spec.params)],
                    ["Context", `${contextLabel(Number(ep.spec.context))} tokens`],
                    ...(embedding && ep.spec.dimensions
                      ? ([["Dimensions", `${String(ep.spec.dimensions)} (shorter on request)`]] as [string, string][])
                      : []),
                  ]}
                />
              </Panel>
              <Panel title="Endpoint">
                {ep.status === "running" && ep.base_url ? (
                  <>
                    <CopyField label="Base URL" value={ep.base_url} />
                    <CopyField label="Model" value={String(ep.spec.model)} />
                    {ep.api_key && <CopyField label="API key" value={ep.api_key} secret />}
                    <Typography variant="caption" color="text.secondary" sx={{ display: "block", mb: 0.5 }}>
                      OpenAI-compatible request
                    </Typography>
                    <CodeBlock code={curlFor(ep, embedding)} />
                  </>
                ) : (
                  <ConnectionPending resource={ep} />
                )}
              </Panel>
              <Panel title="Token usage" action={<Typography variant="caption" color="text.secondary">this endpoint · billed live</Typography>}>
                <KeyValues
                  items={[
                    ["Token cost", <Box component="span" sx={{ color: "primary.dark" }}>{rupees(ep.token_usage?.cost ?? 0)}</Box>],
                    ["Input tokens", count(ep.token_usage?.input ?? 0)],
                    ...(embedding ? [] : ([["Output tokens", count(ep.token_usage?.output ?? 0)]] as [string, string][])),
                  ]}
                />
              </Panel>
            </Grid>
            <Grid size={{ xs: 12, md: 7 }}>
              {embedding ? <EmbeddingsTester endpoint={ep} /> : <Playground endpoint={ep} />}
            </Grid>
          </Grid>
        );
      }}
    </ResourceDetail>
  );
}
