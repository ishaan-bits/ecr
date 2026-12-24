# Employee authentication

`/` and `/login` use the same form. The Next frontend calls same-origin `/api/v1` through `next.config.ts`; `API_PROXY_TARGET` defaults to `http://127.0.0.1:8000`. The proxy adds Django's trailing slash. The browser fetches `/auth/csrf/` before unsafe requests when it has no CSRF cookie, and sends `X-CSRFToken` using the latest cookie. Sign-in also checks CSRF on anonymous requests.

Login accepts username or employee code, verifies the password and active account/profile, rotates the session, and returns the same workspace description as `/auth/me/`. A signed-in employee without a valid assignment gets `/unauthorized`. Existing sessions restore the selected grant if still valid. The application always re-enters through an authorised destination rather than following an arbitrary redirect parameter.

The Django session cookie is HttpOnly and SameSite=Lax. `SESSION_COOKIE_AGE_SECONDS` defaults to 43200 (12 hours), sliding on requests. The CSRF cookie is readable for header submission. Both use Secure outside debug mode. The API returns `private, no-store`. The frontend holds session information in memory, clears the query cache on identity or grant changes and rechecks visibility/restored pages. A 401 triggers session refresh; logout flushes the server session and returns to login. Token authentication is disabled; historical token tables are retained for migration compatibility.

## Account lifecycle

- Employee Accounts sets a temporary password through a write-only field. The employee must supply it and choose a different password at next sign-in. Django validation includes a ten-character minimum. Password changes refresh the current session hash. Other sessions become invalid. Administrator resets, deactivations and access changes revoke existing sessions.
- Use **My profile → Change password** for a voluntary change. Use **Employee Accounts → View / manage → Reset password** for a different employee. Deliver temporary credentials privately. Never send them through issue trackers or shared screenshots.
- `seed_demo_users` requires development mode and the organisation/project seed. It skips existing usernames, so it neither restores revoked access nor recovers lost passwords. It generates random credentials and writes new entries to ignored `backend/.demo_credentials` (0600). Demo accounts are ready to use; the file only reflects their original passwords. If the local demo administrator password is lost, an authorised operator can run `.venv/bin/python manage.py changepassword demo.admin` from `backend/` interactively.
- Legacy shared-password fixtures are disabled by `accounts.0004`; employee records and report authorship remain. Use the new `demo.*` accounts.

## Operating limits

Local failed-login throttling uses process memory, ten failures per address/identifier in a five-minute window. Login failure audit entries use a shortened digest, never the submitted password. For deployment: review permissions and retention, configure HTTPS and secure proxy handling, a private `DJANGO_SECRET_KEY`, `DJANGO_DEBUG=false`, explicit `DJANGO_ALLOWED_HOSTS`, `CSRF_TRUSTED_ORIGINS` and `CORS_ALLOWED_ORIGINS`. Replace the development throttle/session scanning with coordinated controls at scale. Disable fixture access and review active sessions before any pilot. SSO, MFA and email recovery are deferred.
