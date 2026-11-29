# Demo Blood Centre — Clinical Reference Implementation

> **Flagship Reference Architecture built on the NANDI Framework.**

This example demonstrates how NANDI models complex, regulated, and high-consequence clinical workflows with immutable state machines, multi-gate laboratory tests, and complete vein-to-vein traceability.

---

> [!CAUTION]
> **Regulatory & Medical Disclaimer**:
> This project is a **reference implementation for architectural and educational demonstration**. It is **not certified medical device software**.
>
> Blood banking and transfusion services are strictly regulated clinical procedures. Consult your national statutory and regulatory authorities (e.g. **CDSCO / NBTC guidelines in India**, or **FDA 21 CFR Part 606/640** internationally) before deploying any software in clinical production.
>
> All names, phone numbers, donor records, and medical data in this repository and tests are **100% synthetic/fictional**. No real patient or donor personal health information (PHI) is included.

---

## The Clinical Challenge

Blood bank management is one of the most audit-heavy operational workflows in modern healthcare:
1. **Vein-to-Vein Traceability**: Every blood component (PRBC, FFP, Platelets, Cryo) must be permanently traceable back to the exact phlebotomy donation session and onward to the recipient transfusion.
2. **Mandatory 5-Test Screening Gate**: A unit of collected blood must **never** be released for cross-matching or transfusion until 5 mandatory Transfusion Transmitted Infection (TTI) tests (HIV, HBsAg, HCV, VDRL, Malaria) have been validated by laboratory technicians and moved to immutable `DocStatus.Submitted`.
3. **Cold-Chain & Bag Expiry Gating**: Blood bags have strict shelf-life limitations (e.g. 35 days for CPDA-1 Whole Blood, 5 days for Platelets). Expired or reactive units must be atomically quarantined.

---

## 12 Clinical Entities Modeled

All entities are defined as declarative JSON metamodels in [`entities/`](entities/):

| Entity | Description | DocStatus Enabled |
| :--- | :--- | :---: |
| `donor` | Donor demographic profile, deferral status, and donation frequency | Yes |
| `empty_bag` | Inventory master for sterile collection bags (CPDA-1, SAGM, Triple) | No |
| `empty_bag_transaction` | Issue and return audit of sterile empty collection bags | Yes |
| `blood_bag` | Unit collected during phlebotomy, volume, barcoding, and cold-chain status | Yes |
| `screening_test` | Mandatory TTI laboratory panel (HIV 1&2, HBsAg, HCV, Syphilis/VDRL, Malaria) | Yes |
| `recipient` | Patient medical record, ABO/Rh type, clinical indications, and hospital IPD | Yes |
| `blood_request` | Clinical request raised by attending clinician for packed red cells/plasma | Yes |
| `cross_match` | Serological major/minor compatibility test (Gel card technique) | Yes |
| `transfusion` | Bedside administration monitoring, vital signs, and post-transfusion audit | Yes |
| `charge` | Schedule of laboratory and processing service charges | No |
| `receipt_item` | Billing and subsidized financial reconciliation | Yes |
| `culture` | Microbial sterility testing of component batches | Yes |

---

## The 5-Gate TTI Screening Workflow

```mermaid
flowchart TD
    A["1. Phlebotomy Donation<br/>(blood_bag created, DocStatus: Draft)"] --> B["2. Laboratory TTI Panel<br/>(screening_test created)"]
    B --> C{"TTI Panel<br/>All 5 Negative?"}
    C -- "No (Any Reactive)" --> D["QUARANTINE & DISCARD<br/>Bag marked Non-Conforming<br/>Donor permanently/temporarily deferred"]
    C -- "Yes (5 Validated Negatives)" --> E["DocStatus.Submitted (Immutable)<br/>Component Released to Available Inventory"]
    E --> F["Crossmatching & Compatibility<br/>(cross_match test)"]
    F --> G["Bedside Transfusion<br/>(transfusion audit)"]
```

---

## How NANDI Enforces Safety

1. **DocStatus Immutability**:
   Once laboratory technicians submit a negative `screening_test`, its results are locked through the API and repository layer. Neither REST API calls nor Studio forms can alter the values.
2. **Tamper-Evident Hash-Chained Audit Log**:
   Every state change appends a SHA-256 hash-chained audit entry (`prev_hash` + `hash`). Direct out-of-band database tampering is detected via `/api/v1/system/audit/verify`.
3. **Pure TypeScript Barcode & QR Generation**:
   Generates Code-128 linear barcodes (`GET /api/v1/system/barcode?text=BB-2026-0814&type=code128`) and ISBT-128 compliant donation labels without external dependencies.
4. **Anti-SSRF Protection**:
   Protects clinical laboratory integrations against internal host metadata probing.

---

## Running the Clinical Demo

You can run the full clinical demo server from this repository:

```bash
# 1. Install dependencies
npm install

# 2. Start the server from the repository root
npm run dev

# 3. Open Nandi Studio Console
open http://localhost:8080/studio
```
