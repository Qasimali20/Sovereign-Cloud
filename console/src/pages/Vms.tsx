import { Alert, Grid, MenuItem, TextField } from "@mui/material";
import { useState } from "react";
import { useNavigate } from "react-router-dom";

import { useCatalog, useCreate } from "../api/hooks";
import type { VmConnection } from "../api/types";
import { CostRail } from "../components/CostRail";
import { ConnectionPending, ResourceDetail, ResourceList } from "../components/ResourcePages";
import { CopyField, KeyValues, Loading, PageHeader, Panel } from "../components/ui";
import { useProjectId } from "../project";

const NAME_HELP = "Lowercase letters, numbers and dashes.";
const NAME = /^[a-z]([-a-z0-9]{0,38}[a-z0-9])?$/;

export function VmList() {
  return (
    <ResourceList
      kind="vm"
      columns={[
        {
          label: "Machine type",
          value: (r) =>
            `${String(r.spec.flavour)} · ${String(r.spec.vcpu)} vCPU · ${String(r.spec.memory_gb)} GB · ${String(r.spec.storage_gb)} GB disk`,
        },
        { label: "Image", value: (r) => String(r.spec.image ?? "") },
        { label: "SSH", value: (r) => (r.connection ? `${String(r.connection.host)}:${String(r.connection.port)}` : "—") },
      ]}
    />
  );
}

export function VmCreate() {
  const project = useProjectId();
  const navigate = useNavigate();
  const { data: catalog } = useCatalog();
  const create = useCreate<{ name: string; flavour: string; ssh_public_key: string }>(project, "vm");
  const [name, setName] = useState("");
  const [flavourId, setFlavourId] = useState("small");
  const [sshKey, setSshKey] = useState("");

  if (!catalog) return <Loading />;
  const flavour = catalog.flavours.find((f) => f.id === flavourId) ?? catalog.flavours[0];
  const prices = catalog.price_book.vm;
  const h = catalog.hours_per_month;
  const nameError = name.length > 0 && !NAME.test(name);
  const valid = NAME.test(name) && sshKey.trim().length > 0 && Boolean(flavour);

  const submit = () =>
    create.mutate(
      { name, flavour: flavourId, ssh_public_key: sshKey.trim() },
      { onSuccess: (r) => navigate(`/vms/${r.resource.id}?op=${r.operation.id}`) },
    );

  return (
    <>
      <PageHeader
        crumbs={[{ label: "Home", to: "/" }, { label: "Private VMs", to: "/vms" }, { label: "Create" }]}
        title="Create a VM instance"
      />
      <Grid container spacing={3}>
        <Grid size={{ xs: 12, md: 8 }}>
          {create.error && (
            <Alert severity="error" sx={{ mb: 2 }}>
              {create.error.message}
            </Alert>
          )}
          <Panel title="Machine configuration" subtitle="Name your instance and choose where it runs.">
            <TextField
              label="Name"
              value={name}
              onChange={(e) => setName(e.target.value.toLowerCase())}
              error={nameError}
              helperText={nameError ? `${NAME_HELP} Start with a letter.` : NAME_HELP}
              sx={{ mb: 2 }}
              autoFocus
            />
            <Grid container spacing={2} sx={{ mb: 2 }}>
              <Grid size={6}>
                <TextField select label="Region" value={catalog.region.id} helperText="Sovereign data-residency zone">
                  <MenuItem value={catalog.region.id}>{catalog.region.name}</MenuItem>
                </TextField>
              </Grid>
              <Grid size={6}>
                <TextField select label="Zone" value={catalog.region.zone}>
                  <MenuItem value={catalog.region.zone}>{catalog.region.zone}</MenuItem>
                </TextField>
              </Grid>
            </Grid>
            <TextField select label="Series" value="n2" helperText="General purpose — balanced price/performance" sx={{ mb: 2 }}>
              <MenuItem value="n2">N2 · General purpose</MenuItem>
            </TextField>
            <TextField select label="Machine type" value={flavourId} onChange={(e) => setFlavourId(e.target.value)}>
              {catalog.flavours.map((f) => (
                <MenuItem key={f.id} value={f.id}>
                  {f.name} — {f.vcpu} vCPU · {f.memory_gb} GB memory · {f.disk_gb ?? 20} GB disk
                </MenuItem>
              ))}
            </TextField>
          </Panel>
          <Panel title="OS and storage" subtitle="The boot image and disk this instance starts from.">
            <Grid container spacing={2}>
              <Grid size={8}>
                <TextField select label="Operating system image" value="ubuntu-2404">
                  <MenuItem value="ubuntu-2404">Ubuntu 24.04 LTS (sovereign build)</MenuItem>
                </TextField>
              </Grid>
              <Grid size={4}>
                <TextField select label="Boot disk" value="persistent" helperText="Kept across restarts; deleted with the VM">
                  <MenuItem value="persistent">Persistent disk · {flavour?.disk_gb ?? 20} GB</MenuItem>
                </TextField>
              </Grid>
            </Grid>
          </Panel>
          <Panel title="Security" subtitle="Sign in with your SSH key. Password login and root are disabled.">
            <TextField
              label="SSH public key"
              placeholder="ssh-ed25519 AAAA… you@laptop"
              multiline
              minRows={3}
              value={sshKey}
              onChange={(e) => setSshKey(e.target.value)}
              helperText="Paste the contents of ~/.ssh/id_ed25519.pub. It is installed for the ubuntu user."
              slotProps={{ htmlInput: { style: { fontFamily: "ui-monospace, Menlo, monospace", fontSize: 13 } } }}
            />
          </Panel>
        </Grid>
        <Grid size={{ xs: 12, md: 4 }}>
          {flavour && (
            <CostRail
              hoursPerMonth={h}
              lines={[
                { label: `${flavour.vcpu} vCPU`, monthly: flavour.vcpu * prices.vcpu_hour * h },
                { label: `${flavour.memory_gb} GB memory`, monthly: flavour.memory_gb * prices.memory_gb_hour * h },
                { label: `${flavour.disk_gb ?? 20} GB disk`, monthly: (flavour.disk_gb ?? 20) * prices.storage_gb_hour * h },
              ]}
              submitLabel="Create VM"
              submitting={create.isPending}
              disabled={!valid}
              cancelTo="/vms"
              onSubmit={submit}
            />
          )}
        </Grid>
      </Grid>
    </>
  );
}

export function VmDetail() {
  return (
    <ResourceDetail kind="vm">
      {(vm) => {
        const conn = vm.connection as VmConnection | null;
        return (
          <>
            <Panel title="Configuration">
              <KeyValues
                items={[
                  ["Machine type", String(vm.spec.flavour)],
                  ["vCPUs", String(vm.spec.vcpu)],
                  ["Memory", `${String(vm.spec.memory_gb)} GB`],
                  ["Disk", `${String(vm.spec.storage_gb)} GB persistent`],
                  ["Image", String(vm.spec.image)],
                ]}
              />
            </Panel>
            <Panel title="Connection">
              {conn && vm.status === "running" ? (
                <>
                  <CopyField label="SSH command" value={conn.ssh_command} />
                  <Grid container spacing={2}>
                    <Grid size={6}>
                      <CopyField label="Host" value={conn.host} />
                    </Grid>
                    <Grid size={3}>
                      <CopyField label="Port" value={String(conn.port)} />
                    </Grid>
                    <Grid size={3}>
                      <CopyField label="User" value={conn.user} />
                    </Grid>
                  </Grid>
                </>
              ) : (
                <ConnectionPending resource={vm} />
              )}
            </Panel>
          </>
        );
      }}
    </ResourceDetail>
  );
}
