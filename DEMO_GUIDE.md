# ECR S&T employee demonstration

From the repository root run `./scripts/setup.sh` for first-time setup, then `./scripts/dev.sh`. For an existing database, stop writes and back it up privately before running migrations. Do not use the destructive reset option. Open <http://localhost:3000>. The initial screen is employee sign-in.

**Sign-in password: `EcrDemo2026!`** — the login page shows it and offers a *Use password* button; clicking any demo account below fills both fields. This is a shared password for synthetic demo accounts in a public repository; never use it for real employees. `scripts/setup.sh` seeds the same password (override with `ECR_DEMO_PASSWORD`), and `backend/.demo_credentials` (owner-only, gitignored) records what each account received. See [Authentication](docs/AUTHENTICATION.md) for resets.

The seed provisions **16 accounts in three types** — 1 CSTE, 5 Deputy CSTE (one per division) and 10 SSE (two per division). When `NEXT_PUBLIC_DEMO_PASSWORD` is configured, the sign-in picker shows three representative accounts only: **CSTE · Headquarters**, **Deputy CSTE · Sonpur** and **SSE · Sonpur**; all 16 can still be typed in manually.

## Accounts

| Username | Designation | Role | Division | Assigned projects |
| --- | --- | --- | --- | --- |
| `demo.cste` | CSTE (Demo) | CSTE | Headquarters (zone) | all (monitoring) |
| `demo.dycste.dnr` | Dy. CSTE - Danapur (Demo) | Deputy CSTE | Danapur | divisional portfolio |
| `demo.dycste.dhn` | Dy. CSTE - Dhanbad (Demo) | Deputy CSTE | Dhanbad | divisional portfolio |
| `demo.dycste.see` | Dy. CSTE - Sonpur (Demo) | Deputy CSTE | Sonpur | divisional portfolio |
| `demo.dycste.spj` | Dy. CSTE - Samastipur (Demo) | Deputy CSTE | Samastipur | divisional portfolio |
| `demo.dycste.ddu` | Dy. CSTE - DDU (Demo) | Deputy CSTE | DDU | divisional portfolio |
| `demo.sse.dnr.01` | SSE - Danapur 01 (Demo) | SSE | Danapur | ABS Automatic Block - Danapur Section; Electronic Interlocking - Daniyawan |
| `demo.sse.dnr.02` | SSE - Danapur 02 (Demo) | SSE | Danapur | Telecom - Danapur HQ; ABS Automatic Block - Danapur Section |
| `demo.sse.dhn.01` | SSE - Dhanbad 01 (Demo) | SSE | Dhanbad | OFC Laying - Dhanbad Section; Maintenance Works - Dhanbad |
| `demo.sse.dhn.02` | SSE - Dhanbad 02 (Demo) | SSE | Dhanbad | Kavach Pilot - Dhanbad |
| `demo.sse.see.01` | SSE - Sonpur 01 (Demo) | SSE | Sonpur | ABS (DES-SPP) - Sonpur Section; Signalling Upgradation - Sonpur |
| `demo.sse.see.02` | SSE - Sonpur 02 (Demo) | SSE | Sonpur | Telecom Infrastructure - Sonpur HQ; ABS (DES-SPP) - Sonpur Section |
| `demo.sse.spj.01` | SSE - Samastipur 01 (Demo) | SSE | Samastipur | Signalling Upgradation - Samastipur; ABS - Samastipur to Bachwara |
| `demo.sse.spj.02` | SSE - Samastipur 02 (Demo) | SSE | Samastipur | Maintenance Works - Samastipur |
| `demo.sse.ddu.01` | SSE - DDU 01 (Demo) | SSE | DDU | ABS - DDU Section; Electronic Interlocking - DDU Yard |
| `demo.sse.ddu.02` | SSE - DDU 02 (Demo) | SSE | DDU | Telecom - DDU Section; ABS - DDU Section |

Legacy demonstration users from the earlier nine-role catalogue remain in the
database for history but are inert: their roles were deactivated by
`accounts.0007_three_tier_roles`, so they cannot reach an authorised workspace.
New accounts created through the Employees screen get their credentials written
to `backend/.demo_credentials`.

> The three-tier arrangement is a stakeholder-defined application requirement
> for this system, not a claim about official Indian Railways organisational
> policy. See [Three-tier workflow](docs/THREE_TIER_WORKFLOW.md).

## Walkthrough

Sign out from the account menu after each step. The whole cycle below is one
report travelling the three tiers — there is **no approval stage** anywhere in
it.

**A · SSE records and submits — `demo.sse.see.01`.** *My projects* lists the
ABS and Signalling Upgradation projects. Open **ABS (DES-SPP) - Sonpur
Section** → daily progress, or use the sidebar's **New DPR** button. Pick a
date with no report, enter a small quantity on an incomplete activity plus
manpower and remarks. The sheet shows `previously_completed` (verified) and
`pending_quantity` (submitted, not yet verified) separately. **Save draft**,
check the live cumulative/remaining/completion figures, then **Submit for
review**. Status becomes *Pending review*; the report is read-only and appears
in the Deputy's queue. A quantity beyond planned scope requires explicit
confirmation.

**B · CSTE sees the workload — `demo.cste`.** The headquarters dashboard opens
on StatBoxes; **Pending verification** counts submitted reports awaiting a
Deputy. Drill into **Divisions** — each row shows the division's Deputy CSTE,
SSE count and pending reports — then open Sonpur for `pending_review`
(oldest submission first), `returned_count`, per-project `assigned_sse` and
verified-only recent reports. The CSTE can create employees (Account type =
CSTE | Deputy CSTE | SSE) but has no verify/return action anywhere.

**C · Deputy returns with a remark — `demo.dycste.see`.** Open **Review
reports** in the sidebar (the count pill shows the queue size) or
`/portal/reports/review`. Open the SSE's submission, read the entries, choose
**Return for correction** and type a mandatory remark (1–400 characters).
Status becomes *Returned for correction* and the report drops out of verified
totals.

**D · SSE corrects and resubmits — `demo.sse.see.01`.** *My reports* →
**Returned** tab; open the report, correct the quantity, **Submit for review**
again. It re-enters the Deputy's queue.

**E · Deputy verifies — `demo.dycste.see`.** *Review reports* → open the
resubmitted report → **Verify**. Status becomes *Verified*. Verification is
final: `approve` and `reopen` return HTTP 400 with *"This workflow has no
approval stage; verified reports are final."* A reviewer cannot verify or
return their own submission.

**F · CSTE monitors — `demo.cste`.** Re-open the headquarters dashboard: the
verified quantity now flows into cumulative progress and completion %, and
`latest_report_date` advances. Nothing in the CSTE's screens can move a report
further — monitoring only.

**G · Excel upload and submit — `demo.sse.see.01`.** *My reports* → **Upload
Excel** (`/portal/reports/excel`). Upload the departmental `.xlsx` Daily/Weekly
Progress sheet (not committed; keep a local copy). The wizard extracts the
week, project, rows, quantities and manpower; review shows blocking issues and
warnings. Map activities / exclude rows, tick only the days with values, then
choose **Save as drafts** or **Submit for review** — the second option creates
the reports directly in the Deputy's queue (`{submit: true}`), with **no
automatic verification**. Nothing is written before the confirm step; Cancel
discards the batch. Opening-balance initialisation is not offered to SSEs.
See [Excel Import](docs/EXCEL_IMPORT.md).

**H · Isolation.** As `demo.sse.see.01`, nothing from Danapur or Dhanbad is
visible: no divisions list, no other SSEs' reports, no employee directory. As
`demo.dycste.dnr`, the review queue holds only Danapur submissions. As
`demo.cste`, every division is visible but no verify/return control exists.

The hierarchy, reporting deadlines, verification chain and calculations are
demonstration assumptions. Use synthetic data only. For repeatable practice use
an isolated database copy; actions persist across sign-outs.
