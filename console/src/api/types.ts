// Shapes returned by the TAP control plane (/v1). Mirrors backend/app/api/*.py.

export type Kind = "vm" | "database" | "vectordb" | "llm";
export type ResourceStatus = "provisioning" | "running" | "stopping" | "stopped" | "error" | "deleted";
export type OperationStatus = "running" | "succeeded" | "failed";

export interface User {
  id: string;
  email: string;
  name: string;
  role: string;
  email_verified: boolean;
  is_platform_admin: boolean;
  /** TMC staff who may work the payment-verification queue (may be set without full platform admin). */
  is_payment_reviewer?: boolean;
  must_change_password: boolean;
  organization: { id: string; name: string; slug: string };
}

export interface OrgUser {
  id: string;
  email: string;
  name: string;
  role: "admin" | "member";
  created_at: number;
  must_change_password: boolean;
  /** On the TMC finance team (works the payment-verification queue). Platform-admin-managed, TMC staff only. */
  is_finance: boolean;
  /** A member's spend allocation (budget) in paisa, or null for no cap (admins, or an unrestricted member). */
  allocation_paisa: number | null;
}

export interface NewUserResult {
  id: string;
  email: string;
  name: string;
  role: string;
  temporary_password: string;
}

export interface CustomerOrganization {
  id: string;
  name: string;
  slug: string;
  created_at: number;
  customer_id: string | null;
  account_type: string;
  activation_status: string;
  balance_paisa: number;
  users: number;
  projects: number;
  resources: number;
}

export interface LedgerRow {
  id: string;
  type: string;
  label: string;
  amount_paisa: number;
  amount: string;
  created_at: number;
}

export interface CustomerBilling {
  id: string;
  customer_id: string | null;
  name: string;
  account_type: string;
  activation_status: string;
  balance_paisa: number;
  balance: string;
  trial_remaining_paisa: number;
  ledger: LedgerRow[];
}

export interface NewCustomerResult {
  id: string;
  name: string;
  slug: string;
  project: string;
  admin: { email: string; temporary_password: string };
}

export interface LoginResponse {
  access_token: string;
  token_type: string;
  expires_in: number;
  user: User;
}

export interface Project {
  id: string;
  name: string;
  created_at: number;
}

export interface Flavour {
  id: string;
  name: string;
  vcpu: number;
  memory_gb: number;
  /** Persistent root disk of a VM machine type. */
  disk_gb?: number;
}

export interface DatabasePlan extends Flavour {
  storage_gb: number;
  instances: number;
}

export interface UnitPrices {
  vcpu_hour: number;
  memory_gb_hour: number;
  storage_gb_hour: number;
}

export interface TokenPrices {
  input: number;
  output: number;
}

export interface CatalogModel {
  id: string;
  name: string;
  description: string;
  params: string;
  context: number;
  /** "embedding" models serve /v1/embeddings instead of chat. */
  kind?: "chat" | "embedding";
  /** Accepts images in chat messages. */
  vision?: boolean;
  /** Embedding models: full vector size (shorter prefixes are valid, Matryoshka). */
  dimensions?: number | null;
  price_per_million: TokenPrices;
}

export interface Catalog {
  region: { id: string; name: string; zone: string };
  flavours: Flavour[];
  database_plans: DatabasePlan[];
  /** PostgreSQL with pgvector, sized for in-memory vector indexes. */
  vector_plans: DatabasePlan[];
  models: CatalogModel[];
  price_book: { vm: UnitPrices; database: UnitPrices; vectordb?: UnitPrices };
  hours_per_month: number;
}

export interface Operation {
  id: string;
  resource_id: string;
  action: string;
  status: OperationStatus;
  error: string;
  created_at: number;
  finished_at: number | null;
}

export interface VmConnection {
  host: string;
  port: number;
  user: string;
  ssh_command: string;
}

export interface DatabaseConnection {
  host: string;
  port: number;
  database: string;
  username: string;
  password: string;
  uri: string;
}

export interface Resource {
  id: string;
  kind: Kind;
  name: string;
  status: ResourceStatus;
  status_detail: string;
  // Copied from the catalogue at create time; keys depend on the kind.
  spec: Record<string, unknown>;
  created_at: number;
  connection: Record<string, unknown> | null;
  operation?: Operation | null;
  // Model endpoints only (detail view).
  api_key?: string | null;
  base_url?: string;
  token_usage?: { input: number; output: number; cost: number };
}

export interface CreateResult {
  resource: Resource;
  operation: Operation;
}

export interface OperationWithResource extends Operation {
  resource: Resource;
}

export interface ChargeLine {
  name: string;
  detail: string;
  monthly: number;
}

export interface PlatformCharge {
  tier: string;
  name: string;
  total: number;
  lines: ChargeLine[];
}

export interface ComputeUsage {
  vcpu_hours: number;
  memory_gb_hours: number;
  storage_gb_hours: number;
  cost: number;
}

export interface Usage {
  period: { start: number; end: number };
  compute: Partial<Record<"vm" | "database" | "vectordb", ComputeUsage>>;
  totals: { vcpu_hours: number; memory_gb_hours: number; storage_gb_hours: number; tokens: number };
  tokens: { input: number; output: number; cost: number };
  platform_charges: PlatformCharge[];
  workloads: { compute: number; llm: number; total: number };
  total: number;
}

/** One audit-trail entry (backend/app/audit.py). */
export interface AuditEvent {
  id: number;
  at: number;
  actor: string;
  action: string;
  target: string;
  detail: Record<string, unknown>;
  ip: string;
}

/** A request for a service that is not self-service yet (backend/app/api/requests.py). */
export interface AccessRequest {
  id: string;
  service: string;
  message: string;
  status: "open" | "handled";
  requester: string;
  created_at: number;
  handled_at: number | null;
  /** Present in the platform operators' queue only. */
  organization?: string;
}

/** The console's embeddings tester (POST /v1/projects/{p}/llm/{id}/embed). */
export interface EmbedResult {
  dimensions: number;
  preview: number[][];
  similarity: number[][];
  input_tokens: number;
  cost: number;
}
