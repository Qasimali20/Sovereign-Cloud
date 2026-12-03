"""The resource kinds TAP offers, and the facts the rest of the platform needs about each."""

from typing import Literal

Kind = Literal["vm", "database", "vectordb", "llm"]
KINDS: tuple[Kind, ...] = ("vm", "database", "vectordb", "llm")

# PostgreSQL clusters run by CloudNativePG (a vector database is one with pgvector enabled).
DATABASE_KINDS = frozenset({"database", "vectordb"})
# Kinds that run on the substrate: metered by the sampler and counted against the capacity ceiling.
SUBSTRATE_KINDS = frozenset({"vm"}) | DATABASE_KINDS

LABEL: dict[str, str] = {"vm": "VM", "database": "Database", "vectordb": "Vector database", "llm": "Model endpoint"}
NOT_FOUND: dict[str, str] = {"vm": "Virtual machine", "database": "Database", "vectordb": "Vector database",
                             "llm": "Model endpoint"}
PLURAL: dict[str, str] = {"vm": "virtual machines", "database": "databases", "vectordb": "vector databases",
                          "llm": "model endpoints"}
CONSOLE_PATH: dict[str, str] = {"vm": "vms", "database": "databases", "vectordb": "vector-databases", "llm": "llm"}
EXTENSIONS: dict[str, tuple[str, ...]] = {"database": (), "vectordb": ("vector",)}
