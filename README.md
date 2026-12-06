# Rudra Construction Co. — Recruitment System

A complete recruiting pipeline on the Google stack for two hiring sites:

```
Google Form  →  Google Sheet  →  Apps Script backend  →  HR dashboard (PIN)  →  WhatsApp click-to-chat
  (12 fields)     (Candidates)     (validation, sessions,     (filter / sort /       (wa.me link built
                                    dedupe, wa.me links)        stats / remarks)       on the server)
```

The form is the only public surface. The Sheet and the form editor stay private to the
Google account that owns them, and the dashboard is the only way HR reads or changes data.

- **Company:** Rudra Construction Co.
- **Open positions (8):** Site Engineer, Civil Engineer, Site Supervisor, Surveyor,
  Safety Officer, Store Keeper, Foreman (Civil Works), Accounts Assistant
- **Hiring locations (2):** Rohtak, Haryana · Chakrata, District Dehradun
- **HR WhatsApp:** +91 82830 00704 (`918283000704`)
- **Candidate statuses (6):** New, Shortlisted, Interview Scheduled, Selected, Rejected, On Hold

## What is in this repository

| Path | Purpose |
| --- | --- |
| `apps-script/Config.gs` | Company, 8 positions, 2 locations, 6 statuses, the 12-field form schema (8 required), PIN/throttle/session constants, cache + property keys |
| `apps-script/Utils.gs` | Mobile normalisation to bare 10 digits, salted-free SHA-256 hashing, content hash, status/remarks validation, cache keys, `{ ok, data }` envelope |
| `apps-script/Auth.gs` | PIN hashing (salted SHA-256 in Script Properties), 64-char session tokens in CacheService (6 h sliding), per-visitor login throttle + deployment ceiling, editor allow-list |
| `apps-script/SheetService.gs` | Sheet schema, `RCC-0001` ID sequence, append/update, `rowToCandidate_()` (always sets `whatsappNumber` + `mobileValid`), form-response intake with dedupe |
| `apps-script/WhatsApp.gs` | `wa.me` link builder from the HR number and the candidate's normalised mobile |
| `apps-script/Api.gs` | `apiLogin`, `apiListCandidates`, `apiUpdateStatus`, `apiUpdateRemarks`, `apiLogout` — every one but `apiLogin` behind a session |
| `apps-script/Code.gs` | `doGet` (Index template), `onFormSubmit` trigger, admin utilities |
| `apps-script/FormSetup.gs` | Builds the Google Form from `CONFIG.FIELDS` (labels, required flags, choice lists, help text) and attaches its responses to the recruitment spreadsheet |
| `apps-script/appsscript.json` | Manifest: `Asia/Kolkata`, V8, web app **Anyone with a Google account** |
| `apps-script/Index.html` | Dashboard shell (PIN screen + dashboard + modal + confirm + toast) |
| `apps-script/Stylesheet.html` | Styles, inlined by `include('Stylesheet')` |
| `apps-script/JavaScript.html` | Client logic: `clientId()`, `apiLogin` call, filtering, sorting, stats, modal, confirm dialog |
| `tests/logic-test.js` | 44 checks on normalisation, hashing, throttle keys, sessions, PIN, statuses, WhatsApp links |
| `tests/form-setup-test.js` | 13 checks on the form builder against `CONFIG.FIELDS` |
| `build-preview.sh` | Regenerates `preview/` from the Apps Script sources |
| `preview/` | Offline demo — `index.html`, `app.css`, `app.js` generated, `mock.js` hand-maintained |

Nothing in this repository is deployed. No Google Form, Sheet or web app URL exists yet,
and none is printed here: links appear only after you create them, from the editor log.

## 1. Set up in a Google account (one time)

1. Create a Google Form, open **Responses → Link to Sheets → Create a new spreadsheet**
   named `Rudra Construction — Recruitment`. The spreadsheet becomes the candidate store.
2. In that spreadsheet: **Extensions → Apps Script**. Delete the placeholder `Code.gs` and
   add each file from `apps-script/` with the same name (`.gs` files as **Script**,
   `.html` files as **HTML**, `appsscript.json` as **JSON**).
3. Open **Project Settings → Show "appsscript.json" manifest file** and replace its contents
   with `apps-script/appsscript.json` (time zone `Asia/Kolkata`, access `ANYONE` =
   *Anyone with a Google account*).
4. Optional but recommended: put the HR Google accounts in `CONFIG.EDITOR_ALLOW_LIST`.
   While it is empty, only the deployment owner (the account running the script) may run
   admin utilities.
5. Save, then run **`setupRecruitmentSystem()`**. It stores the spreadsheet ID, creates the
   `Candidates` sheet with 22 columns (ID/date/mobile columns forced to text `@`) and
   aligns the ID sequence with any existing rows.
6. Run **`setHrPin('123456')`** (or your own six digits). Only a salted SHA-256 hash is
   written to Script Properties. Re-run it any time to rotate the PIN.
7. Run **`installRecruitmentForm()`**. It creates the 12-field form (8 required),
   **attaches the form to this spreadsheet** (`Form.setDestination` — Google adds the raw
   response tab), stores the form ID, and installs the `onFormSubmit` trigger. If the
   attachment fails the function stops with a clear error instead of half-installing. The
   editor log then prints the spreadsheet, the edit link and the applicant link **it just
   created** — copy them from there.
   (If a form is already installed it refuses: delete the old form and clear the
   `rcc.form.id` and link properties first.)
8. **Deploy → New deployment → Web app**: execute as *Me*, access *Anyone with a Google
   account*. Open the deployment URL; the PIN screen appears. Copy that URL from the
   deployment dialog once it exists.
9. Share the spreadsheet and the form editor only with the HR Google accounts. Candidates
   receive the applicant link, never the Sheet.

## 2. The form — 12 fields, 8 required

Order, labels, types, required flags and choice lists all come from `CONFIG.FIELDS`;
`FormSetup.gs` creates exactly that.

| # | Field | Type | Required | Choices |
| --- | --- | --- | --- | --- |
| 1 | Full Name | text | yes | — |
| 2 | Mobile Number | text | yes | 10 digits, WhatsApp first |
| 3 | Email Address | text | no | — |
| 4 | Position Applied For | list | yes | the 8 positions |
| 5 | Preferred Hiring Location | list | yes | the 2 locations |
| 6 | Total Years of Experience | text | yes | numbers, `0` for freshers |
| 7 | Highest Qualification | list | yes | 6 qualification options |
| 8 | Current / Last Employer | text | no | — |
| 9 | Key Skills | paragraph | no | — |
| 10 | Expected Monthly Salary (INR) | text | yes | numbers only |
| 11 | Notice Period | list | yes | 4 options |
| 12 | How Did You Hear About Us | list | no | 5 sources |

## 3. The dashboard

PIN screen → table of every application, newest first. Search by name, mobile or candidate
ID; filter by position, location and status; sort by date, name or pipeline stage. Click a
stat card to filter to that status. **Open** shows the full application, lets HR change the
status and write remarks (2,000 characters, counted), then asks for confirmation before
saving. **Message on WhatsApp** opens a `wa.me` chat with the candidate's number and a
status-aware message from the HR number; it is hidden when the stored mobile cannot receive
WhatsApp. Sign out asks for confirmation and destroys the session token.

## 4. PIN and sessions

- **PIN:** exactly 6 digits, set with `setHrPin()` from the editor. Stored as
  `sha256(salt + ':' + pin)` with a random 16-byte salt, in Script Properties. Compared
  with a length-checked, non-short-circuit loop. The PIN and its hash never reach the
  browser, never appear in a URL, and are never logged.
- **Session:** a random 64-character hex token in CacheService under
  `rcc.session.<token>`, TTL 6 hours (CacheService's maximum), renewed on every validated
  call. Logout removes it. The client keeps the token in memory only — a page reload asks
  for the PIN again, nothing is written to `localStorage` but the random client id.
- **Visitor key (throttle bucket):** the signed-in Google account email, hashed, when
  visible; else a random 32-hex browser client id kept in `localStorage` **and memoised in
  memory**, so a storage-blocked browser still gets one bucket per tab instead of a fresh
  one per attempt; else the single shared `anon` bucket.
- **Throttle:** 5 wrong PINs per visitor per 15 minutes. A separate deployment-wide
  ceiling of 50 failures per 15 minutes stops a rotation attack that keeps changing the
  visitor key. Both gates are checked before the PIN is compared, so a correct PIN cannot
  bypass a lockout. Successful login clears the visitor bucket.

**Trade-off:** the deployment ceiling is a shared lock. A determined attacker rotating
client ids can lock the dashboard for everyone for up to 15 minutes — that is the price of
stopping PIN guessing, and it is why the ceiling is high (50) and short (15 min). Recovery:
wait, or the deployment owner runs `clearLoginThrottle()`. Lockouts are counted in
CacheService, not the Sheet, so they leave no candidate data behind and expire on their own.
Because duplicates are impossible, per-visitor lockout is deliberately not written to a
sheet where an attacker could bloat the file.

## 5. Security model

| Control | Where |
| --- | --- |
| PIN verified on the server only; browser holds just the session token | `Auth.gs`, `Api.gs` |
| Every endpoint but `apiLogin` requires a valid, sliding session | `Api.gs` |
| Salted PIN hash in Script Properties; rotating the PIN re-salts it | `Auth.gs` |
| 5 wrong PINs per visitor / 15 min, deployment ceiling of 50 | `Auth.gs` |
| Admin utilities restricted to the editor allow-list (owner-only when empty) | `Auth.gs` |
| Frame policy left at Apps Script's default — `ALLOWALL` is forbidden in a comment, so the PIN screen cannot be framed or clickjacked | `Code.gs` |
| Status must be one of the six; remarks capped at 2,000; IDs must exist | `Api.gs` |
| Mobile stored as bare 10 digits, mobile/ID/date columns as text `@` | `SheetService.gs` |
| Duplicate protection: response ID first, then content hash `mobile｜position｜location｜timestamp` | `SheetService.gs` |
| Raw form data private: the form's response tab and `Candidates` live in the same account-private spreadsheet; the dashboard is the only interface; form submit failures are logged, never thrown at the candidate | `Code.gs` |

## 6. Offline demo (no Google account)

```bash
./build-preview.sh
cd preview && python3 -m http.server 3000 --bind 0.0.0.0
# then open http://localhost:3000
```

`build-preview.sh` copies `Stylesheet.html → preview/app.css`, `JavaScript.html →
preview/app.js`, and rewrites the two `<?!= include(…) ?>` lines in `Index.html` into a
stylesheet link and two script tags (`mock.js` before `app.js`).

`preview/mock.js` is hand-maintained, is not part of the Apps Script project, and is never
deployed. It mocks `google.script.run` with the same endpoint names and the same
`{ ok, data }` envelope, so the demo runs the real dashboard client end to end.

- **Demo PIN:** `123456` — five wrong attempts lock the demo visitor too.
- **12 sample candidates** across all six statuses, both locations and all eight positions,
  including one row with an unusable mobile so the hidden WhatsApp button is visible.
- Demo changes live in memory only and are gone on reload.

**Offline-test paragraph:** the demo is a UI harness, not a security proof. Its PIN check,
throttle and sessions are browser-side mock code, so anyone reading `mock.js` can bypass
them. The real controls — salted PIN hash, server-side throttle, session tokens, validation
and duplicate protection — live in `Auth.gs`, `Api.gs` and `SheetService.gs` and were
exercised by `tests/logic-test.js` with stand-ins for the Apps Script services; they cannot
be exercised from this repository, because that needs a Google account, a real form and a
deployed web app.

## 7. Twelve-step test checklist (on the real deployment)

1. Open the web app URL in a private window: only the PIN screen appears; no candidate data
   is in the page source or in any network response before login.
2. Enter a wrong 6-digit PIN: the error states how many attempts remain.
3. Repeat wrong PINs until the message says the visitor is locked for 15 minutes.
4. Sign in with the correct PIN in a fresh browser: the dashboard lists existing candidates
   with IDs, statuses and WhatsApp numbers.
5. Check the form's **Responses** tab reads *Accepting responses* and points at this
   spreadsheet, then submit the form with valid data: a raw row lands in the form's
   response tab, and a normalised row appears in `Candidates` with the next `RCC-####` ID,
   status `New`, and a WhatsApp link.
6. Submit again with the same mobile, position, location and time: no second row is created
   (response ID / content hash duplicate).
7. Submit a row with an invalid mobile (for example `12345`): it is stored, `Mobile Valid`
   is FALSE, and no WhatsApp link is offered.
8. Change a status in the dashboard: the badge updates, and the Sheet row's `Status`,
   `Updated At` and `Updated By` change with it.
9. Write remarks of 2,000 characters: saved. Paste 2,001: the field refuses it.
10. Click **Message on WhatsApp**: a `wa.me` chat opens with the candidate's number and the
    prefilled status message from +91 82830 00704.
11. Reload the dashboard: the PIN is required again (the token is memory-only). A call made
    with an expired token returns `SESSION_EXPIRED` and returns to the PIN screen.
12. Try to frame the web app URL inside another page: the frame stays empty — Apps Script's
    default frame policy is intact (`ALLOWALL` is never used).

## 8. Quotas and limits this design relies on

| Limit | Value | Where it bites |
| --- | --- | --- |
| CacheService key TTL | 6 hours (21,600 s) maximum | session lifetime; sliding renewal uses the maximum |
| Script execution time | 6 minutes per execution | `apiListCandidates` reads the whole sheet in memory — fine for thousands of rows |
| Installable triggers | 20 per user per script | one `onFormSubmit` trigger is used |
| PropertiesService | 500 KB total | PIN salt/hash, IDs, form links only |
| Simultaneous executions | ~30 for a consumer account | two HR users' calls plus form submissions are far below it |
| Google Sheet | 10 million cells | each application is one row of 22 cells — years of applications |
| No UrlFetch | — | WhatsApp links are generated, not sent; no external API, no keys |

Check the current Apps Script quota page for your account type before a very large drive.

## 9. Troubleshooting

| Symptom | Cause and fix |
| --- | --- |
| `PIN_NOT_CONFIGURED` | No PIN stored yet. Run `setHrPin('……')` from the editor. |
| `CONFIG.EDITOR_ALLOW_LIST is empty, so only the deployment owner…` | Run admin utilities from the account that owns the deployment, or add your email to `CONFIG.EDITOR_ALLOW_LIST` and save. |
| `Admin utilities need a signed-in Google account` | Run the function from the Apps Script editor while signed in, not from the web app. |
| Locked out of the PIN screen | Wait 15 minutes, or the owner runs `clearLoginThrottle()`. |
| `No spreadsheet is available` | Bind the script to the recruitment Sheet (Extensions → Apps Script) and run `setupRecruitmentSystem()` again. |
| Form submissions do not appear | Check the form's **Responses** tab points at this spreadsheet, **Triggers** shows `onFormSubmit` on the form, and the **Executions** log for `onFormSubmit failed`. For a form linked to a different file, change the response destination or re-run `installRecruitmentForm()` after clearing the `rcc.form.id` properties. |
| `A recruitment form is already installed` | Delete the old form, clear `rcc.form.id`, `rcc.form.editUrl` and `rcc.form.publishedUrl` in Script Properties, then re-run. |
| No WhatsApp button for a candidate | The stored mobile is not a valid 10-digit Indian mobile. Correct the `Mobile` cell; the link reappears on refresh. |
| Dashboard serves old code after an edit | Deploy → **Manage deployments** → edit → **New version**, then reload. |
| Signed out too quickly | CacheService was flushed (it is a cache). Sign in again; the TTL is 6 sliding hours. |

## 10. What was verified here, and what was not

Run in this repository (no Google account needed):

- `node tests/logic-test.js` → **44 passed, 0 failed**
- `node tests/form-setup-test.js` → **13 passed, 0 failed**
- `node --check` on every `apps-script/*.gs` (copied to `/tmp/*.js`) → all parse
- `./build-preview.sh && node --check preview/app.js` → preview regenerated, client parses
- `curl` on the local preview → `/`, `app.css`, `app.js`, `mock.js` return 200 with
  `text/html`, `text/css` and `text/javascript`
- the preview was opened in a browser: PIN screen, wrong-PIN error, lockout, dashboard,
  filters, candidate modal, confirm dialog, save (badge, stats and toast), sign-out and the
  phone layout were all inspected by hand

Not verified, because it needs a Google account: the real form, its attachment to the
spreadsheet, the Sheet, the trigger, the web app deployment, Apps Script service behaviour
and the actual `wa.me` hand-off on a phone. No Form, Sheet or deployment link is generated
or claimed anywhere in this repository.
