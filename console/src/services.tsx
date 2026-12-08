// The TAP service catalogue: twenty services across six tiers. one is live (Private LLM Inference, provisioned through the API);
// the rest have a product page with positioning text and a request-access action.

import AccountTreeOutlined from "@mui/icons-material/AccountTreeOutlined";
import ApiOutlined from "@mui/icons-material/ApiOutlined";
import ArticleOutlined from "@mui/icons-material/ArticleOutlined";
import BackupOutlined from "@mui/icons-material/BackupOutlined";
import CameraAltOutlined from "@mui/icons-material/CameraAltOutlined";
import CodeOutlined from "@mui/icons-material/CodeOutlined";
import DnsOutlined from "@mui/icons-material/DnsOutlined";
import HubOutlined from "@mui/icons-material/HubOutlined";
import Inventory2Outlined from "@mui/icons-material/Inventory2Outlined";
import InsightsOutlined from "@mui/icons-material/InsightsOutlined";
import LockOutlined from "@mui/icons-material/LockOutlined";
import PsychologyOutlined from "@mui/icons-material/PsychologyOutlined";
import RouterOutlined from "@mui/icons-material/RouterOutlined";
import SearchOutlined from "@mui/icons-material/SearchOutlined";
import SmartToyOutlined from "@mui/icons-material/SmartToyOutlined";
import StorageOutlined from "@mui/icons-material/StorageOutlined";
import SupportAgentOutlined from "@mui/icons-material/SupportAgentOutlined";
import TableChartOutlined from "@mui/icons-material/TableChartOutlined";
import ViewInArOutlined from "@mui/icons-material/ViewInArOutlined";
import WorkspacesOutlined from "@mui/icons-material/WorkspacesOutlined";
import type { SvgIconComponent } from "@mui/icons-material";

export interface Service {
  slug: string;
  name: string;
  tagline: string;
  description: string;
  icon: SvgIconComponent;
  route: string; // live services go to their list page; others to their product page
  live: boolean;
}

export interface Tier {
  id: string;
  name: string;
  services: Service[];
}

function planned(slug: string, name: string, tagline: string, description: string, icon: SvgIconComponent): Service {
  return { slug, name, tagline, description, icon, route: `/products/${slug}`, live: false };
}

export const VM_SERVICE: Service = {
  slug: "private-vms",
  name: "Private VMs",
  tagline: "Sovereign virtual machines",
  description: "Ubuntu virtual machines on KubeVirt, reachable over SSH within seconds of creation.",
  icon: DnsOutlined,
  route: "/products/private-vms",
  live: false,
};

export const DB_SERVICE: Service = {
  slug: "managed-database",
  name: "Managed Database",
  tagline: "Fully managed PostgreSQL",
  description: "Highly available three-node PostgreSQL clusters, delivered as an endpoint rather than a server.",
  icon: TableChartOutlined,
  route: "/products/managed-database",
  live: false,
};

export const VECTOR_SERVICE: Service = {
  slug: "vector-database",
  name: "Vector Database",
  tagline: "Managed pgvector similarity search",
  description: "Three-node PostgreSQL clusters with pgvector and HNSW indexes, sized for retrieval workloads.",
  icon: HubOutlined,
  route: "/products/vector-database",
  live: false,
};

export const LLM_SERVICE: Service = {
  slug: "private-llm-inference",
  name: "Private LLM Inference",
  tagline: "Sovereign model endpoints",
  description: "Private, OpenAI-compatible model endpoints over a sovereign model catalogue, billed per token.",
  icon: PsychologyOutlined,
  route: "/llm",
  live: true,
};

export const TIERS: Tier[] = [
  {
    id: "infrastructure",
    name: "Infrastructure",
    services: [
      VM_SERVICE,
      planned("managed-kubernetes", "Managed Kubernetes", "Conformant clusters, operated for you",
        "Production Kubernetes clusters with upgrades, node pools and monitoring operated by TMC, inside your trust boundary.",
        ViewInArOutlined),
      planned("block-file-storage", "Block & File Storage", "Persistent volumes and shared file systems",
        "SSD block volumes and NFS file shares with snapshots, attached to your VMs and clusters.", Inventory2Outlined),
      planned("object-storage", "Object Storage", "S3-compatible buckets",
        "S3-compatible object storage with versioning and lifecycle rules, kept on sovereign hardware.", WorkspacesOutlined),
      planned("backup-vault", "Backup & Immutable Vault", "Ransomware-proof backups",
        "Scheduled backups into an immutable, air-gapped vault with tested restores.", BackupOutlined),
    ],
  },
  {
    id: "databases",
    name: "Databases & PaaS",
    services: [
      DB_SERVICE,
      planned("pci-database", "PCI-Compliant Database", "Card-data ready PostgreSQL",
        "PostgreSQL hardened and audited for PCI DSS workloads, with encryption and access logging.", LockOutlined),
      planned("alloydb-omni", "AlloyDB Omni", "High-performance PostgreSQL",
        "AlloyDB Omni for analytical and transactional workloads that outgrow standard PostgreSQL.", StorageOutlined),
      VECTOR_SERVICE,
      planned("managed-devops", "Managed DevOps", "Source, CI/CD & registry",
        "Git hosting, pipelines and a container registry that never leave your environment.", CodeOutlined),
      planned("api-management", "API Management", "Gateway for open banking & gov APIs",
        "An API gateway with keys, quotas and analytics for publishing regulated APIs.", ApiOutlined),
    ],
  },
  {
    id: "ai",
    name: "AI",
    services: [
      LLM_SERVICE,
      planned("rag-search", "RAG / Enterprise Search", "Retrieval over your own corpus",
        "Search and question answering over your documents, grounded in sources and kept private.", SearchOutlined),
      planned("document-intelligence", "Document Intelligence", "Structured extraction at scale",
        "OCR and extraction for forms, invoices and statements, in Urdu and English.", ArticleOutlined),
    ],
  },
  {
    id: "agentic",
    name: "Agentic AI",
    services: [
      planned("ai-assistants", "AI Assistants", "Per-user grounded copilots",
        "Assistants for each team, grounded in your knowledge and permissions.", SmartToyOutlined),
      planned("workflow-agents", "Workflow Automation Agents", "Agents that do the work",
        "Agents that carry out multi-step processes with approvals and a full audit trail.", AccountTreeOutlined),
    ],
  },
  {
    id: "edge",
    name: "Edge AI",
    services: [
      planned("computer-vision", "Computer Vision", "Per-stream edge video analytics",
        "Video analytics at the edge for safety, footfall and quality inspection.", CameraAltOutlined),
    ],
  },
  {
    id: "operator",
    name: "Operator services",
    services: [
      planned("observability", "Observability", "Metrics, logs, traces & alerts",
        "Managed metrics, logs, traces and alerting for everything you run on TAP.", InsightsOutlined),
      planned("managed-helpdesk", "Managed Helpdesk", "ITSM service desk with SLAs",
        "A staffed service desk with incident, change and request management under SLA.", SupportAgentOutlined),
      planned("sd-wan", "SD-WAN & Connectivity", "Managed private on-ramp",
        "Private connectivity from your branches and data centres into TAP.", RouterOutlined),
    ],
  },
];

export const ALL_SERVICES: Service[] = TIERS.flatMap((t) => t.services);
export const PINNED: Service[] = [LLM_SERVICE];

/** A catalogue service's display name from its short name; unknown names are shown as they are. */
export function serviceName(slug: string): string {
  return ALL_SERVICES.find((s) => s.slug === slug)?.name ?? slug;
}
