# Access control and administration

`apps/core/permissions.py` protects operational APIs. `apps/accounts/access.py` resolves valid roles, permission codes and jurisdiction. Only public health, CSRF bootstrap, sign-in and the anonymous session probe are available without authentication. `PortalGuard`, filtered navigation and action controls help users find their tools; the backend independently enforces access.

## Decision rules

1. Require an active user, active employee profile and completed password setup. A grant must be active, its role enabled, its references valid, and today's date inside its inclusive start/end dates (India time). Missing grants deny operational access. The stored profile role, designation and Django staff flag grant nothing.
2. Use the selected assignment if current, otherwise the primary or first valid grant. Switch through **My profile → My assignments**. Only the employee's own current IDs are accepted. Each operational HTTP request uses one assignment. A zone read assignment cannot lend its jurisdiction to a project edit assignment.
3. Filter before aggregation or serialization. `zone` permits all relevant units; `division` matches that division; `section` uses the responsible unit or the section name within its parent division; `project` matches one project. The model also supports organisational subtrees, dated assigned-record links, own DPR records and no access. Account administration exposes the narrower role-specific choices in `administration.ALLOWED_SCOPES`.
4. Missing sessions yield 401, forbidden operations 403 and unavailable scoped objects 404. Permissions for viewing, writing, submitting, verifying, returning, approval, export and audit are distinct. A dashboard permission alone does not give permission to change records.

## Employee Accounts

- As a system administrator choose **Employee Accounts → Create Employee Account**. Enter a unique employee ID, name, designation and username. Choose headquarters or a division, optional section and managers, then role, scope, effective dates and a project for project scope. Supply a temporary password; leave Active selected to permit login. A future assignment provides no access until its start date.
- Use **View / manage** to inspect assignment history. **Assign role or project** adds a separate responsibility. Repeat for another project. Select **Replace all existing assignments** to close previous authority immediately. **Revoke** closes a single grant. The role matrix links to the employees holding each current role.
- For transfers, **Edit employee**, update the posting and choose a new primary assignment. Old role and project links close in the same transaction. Add any explicitly retained access separately. Replacement takes effect immediately even if the new start date is in the future. Prior roles and report authors remain recorded.
- **Deactivate** blocks sign-in and revokes sessions. **Activate** restores eligibility, subject to currently valid grants. No permanent account deletion is offered. System administrators cannot manage themselves, change Django staff accounts or remove the last permanent administrator. The implementation delegates employee administration only at zone scope.
- A separate technical operator can add a designation in Django Admin under Organisation → Designations. Assigning it changes the job description only. For advanced role configuration use Django Admin → Application roles. Add new permission codes to the catalogue in `apps/accounts/permissions.py`, enforce the action and its scope on the server, add tests and frontend gates, then explicitly provision the grant on existing databases. Seed defaults alone do not modify an already migrated database.

## Reporting and audit

The creator is the authenticated user. Drafts and returns may be edited and submitted only by that creator. Verification and approval require distinct permissions and cannot be performed by the author. Return requires a reviewer remark and removes progress until resubmission. Approved records are locked; corrections require an authorised reconciliation outside this prototype. Never edit the original report simply to demonstrate another workflow.

`AuditEntry` records actor labels, time, action/outcome, entity, context and summaries. Administrative events and operational project history are separated. Field staff have no audit access. The log is lightweight, not tamper-proof, and does not version every entry value. Django Admin maintains its own technical change log.
