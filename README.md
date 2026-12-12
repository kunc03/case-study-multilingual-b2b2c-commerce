# Multilingual B2B2C E-Commerce & QR-Agent Console

> **Architecture Case Study & Clean-Room Reference Implementation**  
> **NDA Notice:** This repository is a clean-room reference implementation and architectural write-up built from scratch to demonstrate core patterns behind a 5-language B2B2C ordering storefront and multi-tab administrative console. No proprietary code, client data, or third-party credentials are included.

---

## Context & Engineering Problem

Cross-border retail and B2B2C agent ordering workflows involve strict operational invariants:
- Storefronts must serve **5 languages** (`en`, `ja`, `id`, `ko`, `zh`) with consistent currency/integer Yen pricing and shipping bundle thresholds.
- Fulfillment eligibility depends on **Japan Standard Time (`Asia/Tokyo`, UTC+9)** daily cutoffs and national holiday calendars—regardless of the buyer's browser timezone.
- Subscription lifecycles (e.g., Stripe Elements checkout + mid-cycle cancellation + webhook reconciliation) must transition deterministically without double-billing or dangling access.
- Back-office operators juggle dozens of records simultaneously (orders, QR agents, inventory, audit logs) and benefit from a **Chrome-style multi-tabbed workspace** with dirty-form close protection.

---

## Reference System Architecture

```mermaid
flowchart TB
  subgraph Storefront["5-Language Storefront (Nuxt 4 + Vue 3 + Tailwind)"]
    I18N["Locale Switcher (EN / JA / ID / KO / ZH)"]
    QR["QR-Agent Referral Attribution"]
    PAY["Payment Elements Checkout"]
  end

  subgraph Admin["Operator Tabbed Workspace"]
    TABS["Chrome-Style Tab Manager (Dirty Guard)"]
    INV["Inventory & Bundle Rules"]
    AUD["Audit Log Viewer"]
  end

  subgraph DataLayer["Database RPC & Billing Core"]
    RPC["JST Holiday & Cutoff Scheduler"]
    SUB["Subscription State Machine"]
    RLS["Row-Level Security & Agent Scopes"]
  end

  Storefront -->|"Order + QR Token"| RPC
  Storefront -->|"Checkout Intent"| SUB
  Admin -->|"Isolated Tab State"| RLS
  RLS --- RPC
  RLS --- SUB
```

---

## Subscription Lifecycle State Machine

```mermaid
stateDiagram-v2
  [*] --> trialing: Start Trial
  [*] --> active: Immediate Charge Succeeded
  trialing --> active: First Invoice Paid
  trialing --> canceled: Cancel Before Trial End
  active --> cancel_at_period_end: Mid-Cycle Cancel Requested
  active --> past_due: Renewal Invoice Failed
  cancel_at_period_end --> active: Customer Reactivates Before Period End
  cancel_at_period_end --> canceled: Billing Period Ended
  past_due --> active: Retry Payment Succeeded
  past_due --> canceled: Grace Window Expired
```

---

## Key Architectural Decisions

| Area | Pattern Implemented in Reference Demo | Rationale |
| :--- | :--- | :--- |
| Timezone-safe delivery scheduling | Explicit `Asia/Tokyo` calendar conversion (`src/jstCutoffEngine.ts`) | Eliminates off-by-one-day bugs caused by UTC or local WIB browser offsets |
| Integer Yen & tax/bundle math | Basis-points (`bps`) integer arithmetic (`src/subscriptionLifecycle.ts`) | Prevents floating-point precision drift across taxes, discounts, and agent fees |
| Multi-tab operator ergonomics | Dirty-guarded Chrome-style tab registry (`src/tabWorkspaceManager.ts`) | Prevents accidental loss of unsaved order/inventory edits across concurrent views |

---

## Running Verification Locally

Requires **Node.js >= 22.6**:

```bash
npm test
npm run typecheck
```
