# ECR S&T employee demonstration

From the repository root run `./scripts/setup.sh` for first-time setup, then `./scripts/dev.sh`. For an existing database, stop writes and back it up privately before running migrations. Do not use the destructive reset option. Open <http://localhost:3000>. The initial screen is employee sign-in.

**Sign-in password: `EcrDemo2026!`** — the login page shows it and offers a *Use password* button; clicking any demo account below fills both fields. This is a shared password for synthetic demo accounts in a public repository; never use it for real employees. `scripts/setup.sh` seeds the same password (override with `ECR_DEMO_PASSWORD`), and `backend/.demo_credentials` (owner-only, gitignored) records what each account received. See [Authentication](docs/AUTHENTICATION.md) for resets.

| Username | Illustrative designation / role | Assignment |
| --- | --- | --- |
| `demo.je.see` | JE | Sonpur ABS |
| `demo.sse.see` | SSE | Sonpur ABS supervision |
| `demo.srdste.see` | Sr. DSTE | Sonpur Division |
| `demo.dste.see` | DSTE | Sonpur verification |
| `demo.srdste.dnr` | Sr. DSTE | Danapur Division |
| `demo.je.dhn` | JE | Dhanbad OFC |
| `demo.pcste` | PCSTE | HQ executive |
| `demo.hq` | Dy. CSTE | HQ officer |
| `demo.viewer` | Read-only viewer | Sonpur Division |
| `demo.admin` | Departmental Administrator | Employee administration |

## Walkthrough

Sign out from the account menu after each step. **Switch workspace** only changes assignments belonging to the same employee.

1. **Field — `demo.je.see`.** My Workspace lists the ABS project, individual activity targets and recent reports. Open `ECR-SEE-ABS-001`, then **Record Daily Progress**. Pick a date without a report. Record a small quantity on an incomplete activity, manpower and remarks. Save draft, check the live calculations, then Save and submit. Confirm history and read-only status. A quantity beyond planned scope requires explicit confirmation.
2. **Excel import — `demo.je.see`.** Reporting → **Upload Excel** (`/portal/reports/excel`). Upload the departmental `.xlsx` Daily/Weekly Progress sheet (not committed; keep a local copy). The wizard extracts the week, project, rows, quantities and manpower; review shows blocking issues and warnings. Map activities / exclude rows, tick only the days with values, then Confirm — draft daily reports appear for the selected dates. Nothing is written before Confirm; Cancel discards the batch. See [Excel Import](docs/EXCEL_IMPORT.md).
3. **Supervisor — `demo.sse.see`.** In Project Supervision open the JE's submission. Verify progress, or supply a correction reason and return it. If returned, sign in as the author to correct and resubmit, then verify as supervisor.
4. **Division — `demo.srdste.see`.** Check the Sonpur-only portfolio, open Awaiting approval and approve the verified report. Check project/activity management. Select Weekly progress, choose the ABS project and reporting week, then Export Excel. Submitted, verified and approved reports count once. Drafts and returns do not contribute.
5. **Headquarters — `demo.pcste`.** Review the five divisions, separate headquarters projects, delayed work and reporting expectations. Drill into Sonpur and inspect the updated project. Compare the restricted Dhanbad JE or Sonpur viewer if desired.
6. **Administration — `demo.admin`.** Open Employee Accounts. Create a synthetic JE with a unique employee ID, username, Sonpur posting, Field Engineer role, project scope and the ABS project. Set a private temporary password. Check Roles and Permissions, then sign out. Sign in as that employee, change the temporary password and confirm the single-project workspace. Return as administrator and deactivate the test account. See [Access control](docs/ACCESS_CONTROL.md) for transfers.

The hierarchy, delegation, reporting deadlines, approvals and calculations are demonstration assumptions. Use synthetic data only. For repeatable practice use an isolated database copy; actions persist across sign-outs.
