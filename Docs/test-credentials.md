# Test Credentials for QA Testing

> Verified live against the running API on 2026-12-08. The login page also has
> temporary "Quick login" buttons that sign in with these same accounts.

## Test Users

### Admin User (ADMIN role)
- **Username**: `admin`
- **Password**: `Tt-bNqaT3Q85mwU`
- **Expected Redirect**: `/dashboard`
- **API Endpoints**: everything (ADMIN passes all role checks)

### Gate Clerk User (GATE_CLERK role)
- **Username**: `clerk`
- **Password**: `Tt-UbS7w8E7_tGi`
- **Expected Redirect**: `/waybills`
- **API Endpoints**:
  - GET `/api/gate/waybills`
  - POST `/api/gate/check-in`

### Executive User (EXECUTIVE role)
- **Username**: `exec`
- **Password**: `Tt-Xe9k2mQp4Rw7`
- **Expected Redirect**: `/dashboard`
- **API Endpoint**: GET `/api/executive/summary`

## Expected API Responses

### POST /api/auth/login
```json
{
  "success": true,
  "message": "Login successful",
  "token": "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9...",
  "user": {
    "user_id": 1,
    "username": "admin",
    "role": "ADMIN"
  }
}
```

On bad credentials the API returns `{ "success": false, "error": "Invalid credentials." }`
with HTTP 401 — note the field is `error`, not `message`.

## Resetting a password (no DDL needed)

```bash
node -e "console.log(require('bcrypt').hashSync('NEW_PASS', 10))"
```

Then `UPDATE users SET password_hash = '<hash>' WHERE username = '<user>';`
