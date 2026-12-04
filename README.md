# ScanNode — Event Pass & Check-in System

ScanNode is a full-stack Event Pass & Check-in System built across all 6 checkpoints: PostgreSQL schema, staff & attendee authentication, role-based authorization, super-admin/admin/volunteer/event management, transactional guest CSV import/export, attendee OTP passes, atomic QR scanning, live statistics, and the Next.js App Router frontend.

## Tech stack & database choice

- **Frontend:** Next.js (App Router), React, Tailwind CSS, `@yudiel/react-qr-scanner`, `qrcode.react`
- **Backend:** Node.js, Express 5 (REST API, JSON)
- **Database:** PostgreSQL using **plain parameterized SQL via `pg`** (chosen over Prisma for explicit transaction/row-locking control, `FOR UPDATE` / advisory locks, and atomic conditional `UPDATE ... RETURNING` check-ins)
- **Auth & Security:** Signed JWTs in `httpOnly` cookies, `bcryptjs` password/OTP hashing, Zod validation, Helmet, CORS origin allowlist, and rate limiting

## Folder structure

```text
ScanNode/
├── database/
│   └── schema.sql
├── samples/
│   └── guests.csv
├── backend/
│   ├── .env.example
│   ├── package.json
│   └── src/
│       ├── App.js
│       ├── server.js
│       ├── config/db.js
│       ├── controllers/
│       │   ├── admin.controller.js
│       │   ├── attendeeAuth.controller.js
│       │   ├── auth.controller.js
│       │   ├── event.controller.js
│       │   ├── scan.controller.js
│       │   ├── stats.controller.js
│       │   └── volunteer.controller.js
│       ├── middleware/
│       │   ├── auth.js
│       │   ├── requireRole.js
│       │   └── validate.js
│       ├── routes/
│       │   ├── admin.routes.js
│       │   ├── attendeeAuth.routes.js
│       │   ├── auth.routes.js
│       │   ├── event.routes.js
│       │   ├── scan.routes.js
│       │   ├── stats.routes.js
│       │   └── volunteer.routes.js
│       ├── scripts/seedSuperAdmin.js
│       ├── services/
│       │   ├── attendeeAuth.service.js
│       │   ├── auth.service.js
│       │   ├── event.service.js
│       │   ├── guestImport.service.js
│       │   ├── scan.service.js
│       │   ├── stats.service.js
│       │   └── userManagement.service.js
│       └── utils/
│           ├── AppError.js
│           ├── asyncHandler.js
│           └── cookies.js
└── frontend/
    ├── .env.example
    ├── package.json
    ├── app/
    │   ├── globals.css
    │   ├── layout.js
    │   ├── page.js
    │   ├── login/page.js
    │   ├── admin/
    │   │   ├── page.js
    │   │   └── admins/page.js
    │   ├── events/
    │   │   ├── page.js
    │   │   └── [id]/page.js
    │   ├── volunteers/page.js
    │   ├── stats/page.js
    │   ├── scanner/
    │   │   ├── page.js
    │   │   └── logs/page.js
    │   └── attendee/page.js
    ├── components/
    │   ├── Auth.js
    │   ├── Shell.js
    │   ├── States.js
    │   └── StatsPanel.js
    └── lib/api.js
```

## Setup & run

1. **Create a PostgreSQL database and apply the schema:**

   ```bash
   createdb scannode
   psql -d scannode -f database/schema.sql
   ```

   For an existing database, apply the additive signup migration:

   ```bash
   psql -d scannode -f database/migrations/20261203_attendee_signup.sql
   ```

2. **Configure and run the backend:**

   ```bash
   cp backend/.env.example backend/.env
   ```

   Edit `backend/.env` with your PostgreSQL credentials, a 32+-character `JWT_SECRET`, and `SEED_SUPER_ADMIN_*` values.

   ```bash
   cd backend
   npm install
   npm run seed:super-admin
   npm run dev
   ```

   The API defaults to `http://localhost:5001` (or whatever `PORT` is set in `backend/.env`).

3. **Configure and run the frontend:**

   ```bash
   cp frontend/.env.example frontend/.env.local
   ```

   Ensure `NEXT_PUBLIC_API_URL` in `frontend/.env.local` matches the backend API base URL (e.g., `http://localhost:5001/api`), and `CLIENT_ORIGIN` / `CLIENT_URL` in `backend/.env` matches the frontend origin (`http://localhost:3000`).

   ```bash
   cd frontend
   npm install
   npm run dev
   ```

   Open `http://localhost:3000`.

The login page offers **Super Admin**, **Admin**, **Volunteer**, and **Attendee** account types. Super Admin accounts are initialized during setup; a Super Admin creates Admin accounts from **Admin management**, and Admins create Volunteers from **Volunteer management**. Public Volunteer signup is also available and is restricted to the Volunteer role. Attendee signup requires email OTP verification before the account is created. After verification, attendees can sign in with their password; existing pass holders can still use OTP sign-in. In non-production environments, attendee verification codes are shown on the login screen and printed to the backend terminal. Codes are never returned in production; configure email/SMS delivery before enabling attendee signup in production.

Publicly registered volunteers are unowned, so a super admin can assign them to events; regular admins can manage only volunteers they created. Attendee accounts without a guest pass can sign in but will see passes only after an organizer imports a guest row for their verified email.

The Super Admin dashboard and Admin Events page show live guest/check-in metrics and volunteer scan charts, filterable by event and hourly/daily interval. The Super Admin dashboard also lists each event's linked guest spreadsheet and last sync time. Open an event to import guest details from Google Sheets or sync check-in results back; Google Sheets credentials must be configured as described below.

## End-to-end curl test guide

Set `API=http://localhost:5001/api` (adjust port if your `backend/.env` uses another port):

```bash
# 1. Health checks
curl "$API/health"
curl "$API/health/db"

# 2. Staff login (Super Admin)
curl -i -c super.txt -H 'Content-Type: application/json' \
  -d '{"email":"admin@example.com","password":"your-seed-password"}' \
  "$API/auth/login"
curl -b super.txt "$API/auth/me"

# Public volunteer signup (creates a volunteer account and sets the login cookie)
curl -i -c volunteer.txt -H 'Content-Type: application/json' \
  -d '{"name":"New Volunteer","email":"new-volunteer@example.com","password":"a-strong-12-char-password","role":"volunteer"}' \
  "$API/auth/signup"

# 3. Super Admin creates an Admin (and lists / soft-deletes admins)
curl -b super.txt -H 'Content-Type: application/json' \
  -d '{"name":"Event Admin","email":"events@example.com","password":"a-strong-12-char-password"}' \
  "$API/admins"
curl -b super.txt "$API/admins"

# 4. Admin login, Volunteer & Event creation, CSV guest import
curl -i -c admin.txt -H 'Content-Type: application/json' \
  -d '{"email":"events@example.com","password":"a-strong-12-char-password"}' \
  "$API/auth/login"

curl -b admin.txt -H 'Content-Type: application/json' \
  -d '{"name":"Door Volunteer","email":"door@example.com","password":"a-strong-12-char-password"}' \
  "$API/volunteers"
curl -b admin.txt "$API/volunteers"

curl -b admin.txt -H 'Content-Type: application/json' \
  -d '{"name":"Launch Night","venue":"Main Hall","startsAt":"2027-02-01T18:00:00Z","endsAt":"2027-02-01T21:00:00Z"}' \
  "$API/events"
curl -b admin.txt "$API/events"

# Replace EVENT_ID and VOLUNTEER_ID with IDs returned above
curl -b admin.txt -H 'Content-Type: application/json' \
  -d '{"volunteerId":"VOLUNTEER_ID"}' \
  "$API/events/EVENT_ID/volunteers"
curl -b admin.txt "$API/events/EVENT_ID"
curl -b admin.txt -F file=@samples/guests.csv "$API/events/EVENT_ID/guests/import"
curl -b admin.txt "$API/events/EVENT_ID/guests?page=1&pageSize=25"
curl -b admin.txt "$API/events/EVENT_ID/guests/export.csv" -o attendees.csv

# 5. Attendee OTP login & pass retrieval (ada@example.com is in samples/guests.csv)
curl -H 'Content-Type: application/json' \
  -d '{"email":"ada@example.com"}' \
  "$API/attendee-auth/request-otp"
# In development, copy the 6-digit code from the login screen or backend logs
curl -i -c attendee.txt -H 'Content-Type: application/json' \
  -d '{"email":"ada@example.com","code":"123456"}' \
  "$API/attendee-auth/verify-otp"
curl -b attendee.txt "$API/me/pass"

# 6. Volunteer scan & logs (use qrToken returned by /api/me/pass)
curl -i -c volunteer.txt -H 'Content-Type: application/json' \
  -d '{"email":"door@example.com","password":"a-strong-12-char-password"}' \
  "$API/auth/login"
curl -b volunteer.txt "$API/scan/assigned-events"
curl -b volunteer.txt -H 'Content-Type: application/json' \
  -d '{"qrToken":"QR_TOKEN_FROM_PASS","eventId":"EVENT_ID"}' \
  "$API/scan"
curl -b volunteer.txt "$API/scan/my-logs?page=1&pageSize=25"

# 7. Live stats (Admin sees own events; Super Admin sees all events)
curl -b admin.txt "$API/stats?interval=hour"
curl -b super.txt "$API/stats?eventId=EVENT_ID&interval=day"

# 8. Google Sheets integration (requires GOOGLE_SERVICE_ACCOUNT_* in backend/.env)
curl -b admin.txt "$API/events/google-sheets/status"
curl -b admin.txt -X PUT -H 'Content-Type: application/json' \
  -d '{"sheetUrlOrId":"https://docs.google.com/spreadsheets/d/SPREADSHEET_ID/edit","importTab":"Sheet1","syncTab":"ScanNode Check-ins"}' \
  "$API/events/EVENT_ID/google-sheet"
curl -b admin.txt -X POST -H 'Content-Type: application/json' -d '{}' \
  "$API/events/EVENT_ID/google-sheet/import"
curl -b admin.txt -X POST -H 'Content-Type: application/json' -d '{}' \
  "$API/events/EVENT_ID/google-sheet/sync"

# 9. Logout
curl -i -b admin.txt -X POST "$API/auth/logout"
```

## Google Sheets setup (Service Account)

1. In Google Cloud Console, enable the **Google Sheets API**, create a **Service Account**, and generate a JSON key.
2. Add one of the following to `backend/.env` (never commit keys):
   - `GOOGLE_SERVICE_ACCOUNT_EMAIL` + `GOOGLE_SERVICE_ACCOUNT_PRIVATE_KEY` (with `\n` newlines), **or**
   - `GOOGLE_SERVICE_ACCOUNT_KEY_FILE=/path/to/service-account.json`, **or**
   - `GOOGLE_SERVICE_ACCOUNT_JSON='{"client_email":...,"private_key":...}'`
3. Open your Google Sheet and click **Share** → grant **Editor** access to the Service Account email (the UI on `/events/[id]` displays this email with a copy button).
4. Ensure your import tab has `name` and `email` column headers. Use **Import from Sheet** to generate virtual IDs and QR tokens. Every authorized volunteer scan is appended to the `ScanNode Scan Log` tab (created automatically) with the event, scan time, volunteer, attendee, and result. **Sync check-ins to Sheet** refreshes the guest snapshot tab with attendance status, check-in time, volunteer, and scan time. The Admin and Super Admin dashboards show sheet-link status; open the event to manage imports, syncs, attendee details, and CSV export.

## Security decisions

- **Passwords & OTPs:** Bcrypt-hashed with cost 12. Staff login runs a dummy bcrypt compare for unknown emails, and OTP verification runs a dummy compare for missing emails so timing differences don't leak account existence. Both return generic `401` errors.
- **Immediate revocation:** `auth` middleware queries `users` on every authenticated request; setting `is_active = false` revokes access immediately even before JWT expiration.
- **JWT cookies & CSRF mitigation:** JWTs store only user ID (`sub`) and role in an `httpOnly` cookie (`SameSite=Lax` by default, `Secure` in production or when `SameSite=None`). Unsafe browser requests (`POST`/`PATCH`/`DELETE`) carrying a cookie are rejected if their `Origin` header is not in the allowlist.
- **Ownership & role enforcement:** `requireRole(...)` guards every route group, and SQL queries scope admin operations by `created_by = $requesterId` (with `super_admin` explicitly exempt) and volunteer scans by `event_volunteers`.
- **Transactional CSV import & virtual IDs:** CSV validation completes before database writes. Importing locks the target `events` row (`FOR UPDATE`) and acquires a PostgreSQL transaction advisory lock on the 4-character prefix so concurrent imports cannot collide on `virtual_id`. QR tokens are 24 random bytes encoded in `base64url` with no PII.
- **Atomic check-in:** `POST /api/scan` performs a single conditional `UPDATE attendees SET checked_in = TRUE, checked_in_at = now() WHERE qr_token = $1 AND event_id = $2 AND checked_in = FALSE RETURNING ...` inside a transaction and always writes a `scan_logs` record.
