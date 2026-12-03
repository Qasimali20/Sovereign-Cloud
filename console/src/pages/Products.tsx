import ArrowBack from "@mui/icons-material/ArrowBack";
import CheckCircleOutlined from "@mui/icons-material/CheckCircleOutlined";
import {
  Alert,
  Box,
  Button,
  Card,
  CardActionArea,
  CardContent,
  Chip,
  Dialog,
  DialogActions,
  DialogContent,
  DialogTitle,
  Grid,
  Stack,
  TextField,
  Typography,
} from "@mui/material";
import { useState, type FormEvent } from "react";
import { Link as RouterLink, useParams } from "react-router-dom";

import { ApiError } from "../api/client";
import { useMyAccessRequests, useRequestAccess } from "../api/security";
import { IconTile, PageHeader } from "../components/ui";
import { ALL_SERVICES, TIERS, type Service } from "../services";

function RequestAccessDialog({ service, open, onClose }: { service: Service; open: boolean; onClose: () => void }) {
  const request = useRequestAccess();
  const [message, setMessage] = useState("");
  const close = () => {
    setMessage("");
    request.reset();
    onClose();
  };
  const submit = (event: FormEvent) => {
    event.preventDefault();
    request.mutate({ service: service.slug, message: message.trim() });
  };
  // 409: an open request already exists, which is as good as success for the person asking.
  const already = request.error instanceof ApiError && request.error.status === 409;
  const done = request.isSuccess || already;
  return (
    <Dialog open={open} onClose={request.isPending ? undefined : close} maxWidth="sm" fullWidth>
      <DialogTitle>Request access to {service.name}</DialogTitle>
      <DialogContent>
        {done ? (
          <Alert severity={already ? "info" : "success"}>
            {already ? request.error?.message : "Request received. Your TMC account team will contact you to enable it."}
          </Alert>
        ) : (
          <Box component="form" id="request-access" onSubmit={submit} sx={{ pt: 1 }}>
            {request.error && (
              <Alert severity="error" sx={{ mb: 2 }}>
                {request.error.message}
              </Alert>
            )}
            <TextField label="What would you like to use it for? (optional)" multiline minRows={3} fullWidth
              value={message} onChange={(e) => setMessage(e.target.value)} slotProps={{ htmlInput: { maxLength: 2000 } }} />
          </Box>
        )}
      </DialogContent>
      <DialogActions sx={{ px: 3, pb: 2 }}>
        {done ? (
          <Button variant="contained" onClick={close}>
            Done
          </Button>
        ) : (
          <>
            <Button onClick={close} disabled={request.isPending}>
              Cancel
            </Button>
            <Button type="submit" form="request-access" variant="contained" disabled={request.isPending}>
              {request.isPending ? "Sending…" : "Send request"}
            </Button>
          </>
        )}
      </DialogActions>
    </Dialog>
  );
}

export function AllProducts() {
  return (
    <>
      <PageHeader
        title="All products"
        subtitle={`${ALL_SERVICES.length} sovereign services across infrastructure, data, AI and operations.`}
      />
      {TIERS.map((tier) => (
        <Box key={tier.id} sx={{ mb: 3 }}>
          <Typography variant="overline" color="text.secondary">
            {tier.name}
          </Typography>
          <Grid container spacing={1.5} sx={{ mt: 0.25 }}>
            {tier.services.map((s) => (
              <Grid key={s.slug} size={{ xs: 12, sm: 6, md: 4 }}>
                <Card sx={{ height: "100%" }}>
                  <CardActionArea component={RouterLink} to={s.route} sx={{ height: "100%" }}>
                    <CardContent sx={{ display: "flex", gap: 1.5, alignItems: "flex-start" }}>
                      <IconTile>
                        <s.icon />
                      </IconTile>
                      <Box sx={{ flex: 1 }}>
                        <Stack direction="row" sx={{ alignItems: "center", gap: 1 }}>
                          <Typography sx={{ fontWeight: 600, fontSize: 14.5 }}>{s.name}</Typography>
                          {s.live && <Chip label="Live" size="small" color="primary" sx={{ height: 18, fontSize: 11 }} />}
                        </Stack>
                        <Typography variant="body2" color="text.secondary">
                          {s.tagline}
                        </Typography>
                      </Box>
                    </CardContent>
                  </CardActionArea>
                </Card>
              </Grid>
            ))}
          </Grid>
        </Box>
      ))}
    </>
  );
}

export function ProductPage() {
  const { slug } = useParams();
  const service = ALL_SERVICES.find((s) => s.slug === slug);
  const { data: requests } = useMyAccessRequests();
  const [asking, setAsking] = useState(false);
  const requested = Boolean(requests?.some((r) => r.service === slug && r.status === "open"));
  if (!service) {
    return <PageHeader crumbs={[{ label: "All products", to: "/products" }]} title="Product not found" />;
  }
  return (
    <>
      <PageHeader
        crumbs={[{ label: "Home", to: "/" }, { label: "All products", to: "/products" }, { label: service.name }]}
        title={
          <Stack direction="row" sx={{ alignItems: "center", gap: 1.5 }}>
            <IconTile>
              <service.icon />
            </IconTile>
            {service.name}
          </Stack>
        }
        subtitle={service.tagline}
      />
      <Card sx={{ maxWidth: 720 }}>
        <CardContent sx={{ p: 3 }}>
          <Typography sx={{ mb: 2 }}>{service.description}</Typography>
          <Typography color="text.secondary" sx={{ mb: 3 }}>
            {service.name} runs on the same sovereign infrastructure as the rest of TMC Cloud: inside your trust boundary,
            operated by TMC, and billed on one consolidated invoice. It is available to selected customers today.
          </Typography>
          <Stack direction="row" sx={{ gap: 1, alignItems: "center" }}>
            {requested ? (
              <Button variant="outlined" disabled startIcon={<CheckCircleOutlined />}>
                Requested
              </Button>
            ) : (
              <Button variant="contained" onClick={() => setAsking(true)}>
                Request access
              </Button>
            )}
            <Button component={RouterLink} to="/products" startIcon={<ArrowBack />}>
              All products
            </Button>
          </Stack>
          {requested && (
            <Typography variant="body2" color="text.secondary" sx={{ mt: 1.5 }}>
              Your organisation has asked for {service.name}. Your TMC account team will be in touch.
            </Typography>
          )}
        </CardContent>
      </Card>
      <RequestAccessDialog service={service} open={asking} onClose={() => setAsking(false)} />
    </>
  );
}
