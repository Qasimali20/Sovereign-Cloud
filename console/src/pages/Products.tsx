import ArrowBack from "@mui/icons-material/ArrowBack";
import { Alert, Box, Button, Card, CardActionArea, CardContent, Chip, Grid, Stack, Typography } from "@mui/material";
import { useState } from "react";
import { Link as RouterLink, useParams } from "react-router-dom";

import { IconTile, PageHeader } from "../components/ui";
import { ALL_SERVICES, TIERS } from "../services";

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
  const [requested, setRequested] = useState(false);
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
          {requested ? (
            <Alert severity="success">Request received. Your account team will contact you to enable it.</Alert>
          ) : (
            <Stack direction="row" sx={{ gap: 1 }}>
              <Button variant="contained" onClick={() => setRequested(true)}>
                Request access
              </Button>
              <Button component={RouterLink} to="/products" startIcon={<ArrowBack />}>
                All products
              </Button>
            </Stack>
          )}
        </CardContent>
      </Card>
    </>
  );
}
