# 🤖 How NANDI Works With AI Agents (Architecture & Grounding Spec)

> **Core Question:** Since NANDI is a new framework that was not in an AI model's training data, how does the AI know how NANDI works, and how does NANDI safely work with the AI?

---

## 1. How the AI Agent Knows How NANDI Works

AI models do not need pre-existing training data about NANDI. NANDI grounds the AI through **4 deterministic knowledge channels**:

```
                                  ┌─────────────────────────────┐
                                  │   AI Coding Agent           │
                                  │   (Claude, Gemini, Cursor)  │
                                  └──────────────┬──────────────┘
                                                 │
          ┌───────────────────┬──────────────────┴───────────────────┬───────────────────┐
          │ (1) Grammar       │ (2) Context                          │ (3) Examples      │ (4) Feedback
          ▼                   ▼                                      ▼                   ▼
┌──────────────────┐ ┌───────────────────┐                 ┌───────────────────┐ ┌───────────────────┐
│ JSON Schema      │ │ AGENTS.md         │                 │ Reference Entity  │ │ Great Errors      │
│ (Formal Spec)    │ │ (Grounding Rules) │                 │ (Few-Shot Prompt) │ │ (Compiler Loop)   │
│                  │ │                   │                 │                   │ │                   │
│ Defines allowed  │ │ Explains file     │                 │ Reads existing    │ │ If AI errs, Nandi │
│ types, required  │ │ locations, naming │                 │ customer.json to  │ │ says: "E_INVALID, │
│ fields & formats │ │ rules & safety    │                 │ copy design style │ │ Did you mean X?"  │
└──────────────────┘ └───────────────────┘                 └───────────────────┘ └───────────────────┘
```

### Channel 1: The Formal JSON Schema (`schema/entity.schema.json`)
- Conforms to **JSON Schema Draft 2020-12**.
- Formally defines the exact schema structure:
  - Allowed field types: `string`, `text`, `richtext`, `number`, `decimal`, `currency`, `boolean`, `date`, `datetime`, `email`, `phone`, `select`, `badge`, `relation`, `sub_collection`, `json`, `vector`.
  - Required top-level attributes: `entity`, `module`, `table_name`, `fields`.
  - Relationship syntax: `target`, `on_delete: "cascade_soft" | "restrict" | "set_null"`.
- Modern IDEs (Cursor, VS Code) and agents use this schema for automated syntax validation and autocompletion.

### Channel 2: Context Guide (`AGENTS.md`)
- Automatically provided in the project root.
- Informs the AI:
  - File locations: `modules/<module_name>/entities/<entity_name>.json`.
  - Architectural constraints: keep definitions small and declarative; do not create 8 separate boilerplate files.
  - Verification command: `npm run validate -- --json <file>`.
  - Safety rules: treat database record contents as untrusted external data.

### Channel 3: Few-Shot Pattern Matching
- The AI inspects working entities (e.g. `modules/crm/entities/customer.json`).
- Demonstrates how to structure soft delete flags, permissions, search indexes, and field definitions.

### Channel 4: The Diagnostic Self-Repair Loop
If the AI makes a typo or omits a required field, NANDI’s compiler does not emit a generic stack trace. It returns structured JSON:
```json
{
  "code": "E_SCHEMA_INVALID_FIELD_TYPE",
  "category": "SCHEMA",
  "message": "Invalid field type \"currensy\" on field \"price\"",
  "entity": "Product",
  "field": "price",
  "jsonPointer": "/fields/0/type",
  "why": "\"currensy\" is not a recognized Nandi field type.",
  "suggestion": "Did you mean: \"currency\"?",
  "validOptions": ["string", "text", "number", "decimal", "currency", "..."]
}
```
The AI reads `jsonPointer` and applies `suggestion` to correct the schema autonomously.

---

## 2. The Two Operational Modes

NANDI communicates with AI agents through two distinct architectures:

```
MODE A: External IDE Agent                       MODE B: Embedded Studio Copilot
(Cursor, Claude Desktop, Antigravity)            (Built-In Web UI at /studio)

      ┌──────────────────┐                             ┌──────────────────┐
      │   Cursor / LLM   │                             │   Developer UI   │
      └────────┬─────────┘                             └────────┬─────────┘
               │                                                │ "Create Blood Bank app"
               ▼ (Model Context Protocol / CLI)                 ▼
      ┌──────────────────┐                             ┌──────────────────┐
      │  NANDI MCP Server│                             │  NANDI AI Agent  │
      │  (core/ai/mcp.ts)│                             │ (core/ai/agent.ts│
      └────────┬─────────┘                             └────────┬─────────┘
               │                                                │
               ▼                                                ▼
┌───────────────────────────────┐              ┌───────────────────────────────┐
│ • describe_entity_schema      │              │ 1. Drafts schema JSON         │
│ • query_records (RBAC-checked)│              │ 2. Validates against schema   │
│ • validate_entity (--json)    │              │ 3. Dry-runs in ephemeral DB   │
│ • Untrusted data envelope     │              │ 4. Previews SQL & live UI     │
└───────────────────────────────┘              │ 5. 1-Click Human Approval     │
                                               └───────────────────────────────┘
```

---

## 3. End-to-End Workflow: From Natural Language to Production

```
Step 1: Developer Prompt
"Build a Blood Bank module to track Donors and Blood Units with expiry and blood groups."
                           │
                           ▼
Step 2: AI Schema Generation
The AI reads schema/entity.schema.json and AGENTS.md, drafting:
modules/blood_bank/entities/donor.json
modules/blood_bank/entities/blood_unit.json
                           │
                           ▼
Step 3: Automated Self-Repair Loop
The agent executes:
npm run validate -- --json modules/blood_bank/entities/donor.json
(If any syntax or type error exists, the agent self-corrects using the JSON pointer & suggestion)
                           │
                           ▼
Step 4: Ephemeral In-Memory Sandbox Test
The schema is passed to the dry-run sandbox (core/schema/sandbox.ts):
- Compiles SQLite table DDL with partial unique indexes.
- Simulates inserting a sample record into a throwaway :memory: database.
- Confirms zero database engine errors.
                           │
                           ▼
Step 5: Visual Human Review & 1-Click Commit
The developer reviews the generated form, field list, and SQL preview in Nandi Studio.
The developer clicks [Approve & Deploy]:
- JSON is written to disk under modules/blood_bank/entities/.
- Database tables are synced non-destructively.
- REST API (/api/v1/blood_bank/donors) and Admin Console screens are immediately live.
```

---

## 4. Security & Safety Invariants

1. **Production Sandbox Guard:**  
   The dry-run schema endpoint (`/api/v1/system/test-entity`) is disabled in production (`NODE_ENV=production`) unless `NANDI_ADMIN_SECRET` authentication is provided. It runs only against throwaway in-memory databases.
2. **Caller Permission Inheritance:**  
   Through the MCP server, an AI agent only receives tools and data the authenticated human user is authorized to view (enforcing RBAC and Row-Level Security).
3. **Indirect Prompt Injection Defense:**  
   All database record fields returned to an AI agent are marked with an untrusted content security envelope (`_security_notice`) to prevent malicious user input from manipulating agent control flow.
4. **Human in the Loop for High-Value Actions:**  
   Destructive actions (purges, status transitions, payment authorizations) require explicit human confirmation.
