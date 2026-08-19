# ✅ Deploy Checklist - MFX Platform

## Step 1: Verify the ZIP has the fix

Extract the ZIP and check this file exists and contains `/login`:

```bash
grep -n "router.post('/login'" backend/routes/auth.js
```

Should output something like:
```
117: router.post('/login', asyncHandler(async (req, res) => {
```

If NOT found, the ZIP is old. Re-download it.

---

## Step 2: Push to GitHub

```bash
cd mfx-platform-final

# If you already have a git repo:
git add backend/routes/auth.js
git add backend/routes/students.js
git add backend/routes/exams.js
git add backend/routes/units.js
git add backend/routes/analytics.js
git add backend/routes/codes.js
git commit -m "Fix auth routes: add /api/auth/login aliases"
git push origin main
```

---

## Step 3: Verify Railway deployed

1. Go to https://railway.app/dashboard
2. Click your project
3. Check the **Deployments** tab
4. Make sure the latest commit shows ✅ (green check)
5. If not, click **Redeploy**

---

## Step 4: Test the endpoint

Open your browser console (F12 → Console) and paste:

```javascript
fetch('https://mrmomd-production.up.railway.app/api/auth/login', {
  method: 'POST',
  headers: { 'Content-Type': 'application/json' },
  body: JSON.stringify({ username: 'admin', password: 'YOUR_PASSWORD' })
})
.then(r => {
  console.log('Status:', r.status);
  return r.text();
})
.then(t => console.log('Response:', t.substring(0, 200)));
```

**Expected:** Status 200 (or 401 if wrong password)
**If still 404:** Railway is still running old code. Wait 30 seconds and try again.

---

## Step 5: If still 404 after 1 minute

### Option A: Check Railway logs
1. Railway Dashboard → your project → **Logs**
2. Look for errors during startup
3. If you see `SyntaxError` or `Cannot find module`, the code has an error

### Option B: Run test script on Railway

Add this file to your repo: `backend/test-routes.js`

Then in Railway Dashboard → **Shell** tab:
```bash
cd backend
node test-routes.js
```

---

## Step 6: CORS Check

Make sure Railway environment variable is set:

```
CLIENT_ORIGIN=https://admin-momdoh.vercel.app,https://student-momdoh.vercel.app
```

Railway Dashboard → Variables → Add `CLIENT_ORIGIN`

---

## Common Issues

| Problem | Solution |
|---------|----------|
| Still 404 after push | Railway hasn't redeployed. Click "Redeploy" manually |
| 500 Internal Server Error | Check Railway Logs for syntax errors |
| CORS error | Add `CLIENT_ORIGIN` env var |
| 401 Unauthorized | Password is wrong. Check `BOOTSTRAP_ADMIN_PASSWORD` |

---

## Contact

If nothing works, send me:
1. Railway Logs screenshot
2. The output of `git log --oneline -5`
3. The output of `ls backend/routes/`
