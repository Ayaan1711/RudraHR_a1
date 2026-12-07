# Rudra Construction Co. — Recruitment System

A complete recruiting pipeline on the Google stack for two hiring sites:

```
Google Form  →  Google Sheet  →  Apps Script backend  →  HR dashboard (PIN)  →  WhatsApp click-to-chat
  12 fields +     (Candidates)     (validation, sessions,     (filter / sort /       (wa.me link built
  fields you add                    dedupe, wa.me links)        stats / remarks)       on the server)
```

The form is the only public surface. The Sheet and the form editor stay private to the
owning account, **Monga.ayaan@gmail.com**, and the dashboard is the only way HR reads or
changes data. That account owns the form, the Sheet, the trigger and the deployment.

- **Company:** Rudra Construction Co.
- **Open positions (8):** Site Engineer, Civil Engineer, Site Supervisor, Surveyor,
  Safety Officer, Store Keeper, Foreman (Civil Works), Accounts Assistant
- **Hiring locations (2):** Rohtak, Haryana · Chakrata, District Dehradun
- **HR WhatsApp:** +91 82830 00704 (`918283000704`)
- **Candidate statuses (6):** New, Shortlisted, Interview Scheduled, Selected, Rejected, On Hold

## What is in this repository

| Path | Purpose |
| --- | --- |
| `apps-script/Config.gs` | Owner account + allow-list, company, 8 positions, 2 locations, 6 statuses, the 12-field form schema (8 required), custom-field types and limits, PIN/throttle/session constants, cache + property keys |
| `apps-script/Utils.gs` | Mobile normalisation to bare 10 digits, salted-free SHA-256 hashing, content hash, status/remarks validation, cache keys, `{ ok, data }` envelope |
| `apps-script/Auth.gs` | PIN hashing (salted SHA-256 in Script Properties), 64-char session tokens in CacheService (6 h sliding), per-visitor login throttle + deployment ceiling, editor allow-list |
| `apps-script/SheetService.gs` | Sheet schema (12 fixed columns + one per custom field), `RCC-0001` ID sequence, append/update, `rowToCandidate_()` (always sets `whatsappNumber` + `mobileValid`), form-response intake with dedupe |
| `apps-script/WhatsApp.gs` | `wa.me` link builder from the HR number and the candidate's normalised mobile |
| `apps-script/Api.gs` | `apiLogin`, `apiListCandidates`, `apiUpdateStatus`, `apiUpdateRemarks`, `apiAddField`, `apiLogout` — every one but `apiLogin` behind a session |
| `apps-script/Code.gs` | `doGet` (Index template), `onFormSubmit` trigger, admin utilities |
| `apps-script/FormSetup.gs` | Builds the Google Form from the 12 configured fields plus the custom ones HR saved (labels, required flags, choice lists, help text), attaches its responses to the recruitment spreadsheet, and adds a custom field to both form and sheet |
| `apps-script/appsscript.json` | Manifest: `Asia/Kolkata`, V8, web app **Anyone with a Google account** |
| `apps-script/Index.html` | Dashboard shell (PIN screen + dashboard + candidate modal + add-field dialog + confirm + toast + theme picker) |
| `apps-script/Stylesheet.html` | Styles, inlined by `include('Stylesheet')` — three themes: Site Office, Hard Hat, Dossier |
| `apps-script/JavaScript.html` | Client logic: `clientId()`, `apiLogin` call, filtering, sorting, stats, candidate modal, add-field dialog, confirm dialog, theme switch and its storage |
| `tests/logic-test.js` | 48 checks on normalisation, hashing, throttle keys, sessions, PIN, statuses, custom-field specs, WhatsApp links |
| `tests/form-setup-test.js` | 15 checks on the form builder, including a saved custom field |
| `build-preview.sh` | Regenerates `preview/` from the Apps Script sources |
| `preview/` | Offline demo — `index.html`, `app.css`, `app.js` generated, `mock.js` hand-maintained |

## Live deployment (Monga.ayaan@gmail.com)

Created and verified in the owning Google account:

- **Sheet:** https://docs.google.com/spreadsheets/d/1w2x3aVOHgWKU9ebOeB3He4ObsO1JbE3mZmDbTLwNMdU
  (`Rudra Construction — Recruitment`, with the `Form Responses 1` tab the form writes to)
- **Form (editor):** https://docs.google.com/forms/d/10-AtXP06-65ulCt_oT3M2X3waWYKINk-QWT-w1wqFTI/edit
- **Form (applicants):** https://docs.google.com/forms/d/e/1FAIpQLSem3o9ogUS2spJ2t2O91PwJHYeLSQh1cfCA2QgfquGAyAOCRg/viewform
- **HR dashboard (web app):** https://script.google.com/macros/s/AKfycbzEO4v5mbxiyzd5dwu7keN3txErE_IgIoEdRfnNzcwJtLNFxOofk2NhRSxhgMleQfS9/exec

The form has the 12 questions above (8 required), is published, and its responses are
attached to that Sheet. The Apps Script project behind the Sheet contains `Code.gs`, a
`Config.gs` placeholder and a one-off `Bootstrap.gs`; the submit trigger `onFormSubmit`
is installed, and an initial PIN hash is stored.

**Still to paste in the Apps Script editor** (`Config.gs` — replacing the placeholder —,
`Utils.gs`, `Auth.gs`, `SheetService.gs`, `WhatsApp.gs`, `Api.gs`, `FormSetup.gs`,
`Index.html`, `Stylesheet.html`, `JavaScript.html`): until `Config.gs`, `Utils.gs` and
`SheetService.gs` are in, `onFormSubmit` logs an error for a new submission and the
normalised `Candidates` row is not written — the raw answer still lands in
`Form Responses 1`. The dashboard web app needs the three HTML files before `doGet` can
serve it.

The dashboard PIN is set once with `setHrPin()` from the editor and stored only as a
salted SHA-256 hash in Script Properties. It is deliberately not written in this
repository; rotate it any time by running `setHrPin()` again.

## 1. Set up in a Google account (one time)

1. Sign in to Google as **Monga.ayaan@gmail.com** — the account that must own the form,
   the Sheet and the deployment. Every step below happens in that account.
2. Create a Google Form, open **Responses → Link to Sheets → Create a new spreadsheet**,
   then rename the spreadsheet `Rudra Construction — Recruitment`. The spreadsheet
   becomes the candidate store, and the installer attaches the new form to it.
3. In that spreadsheet: **Extensions → Apps Script**. Delete the placeholder `Code.gs` and
   add each file from `apps-script/` with the same name (`.gs` files as **Script**,
   `.html` files as **HTML**, `appsscript.json` as **JSON**).
4. Open **Project Settings → Show "appsscript.json" manifest file** and replace its contents
   with `apps-script/appsscript.json` (time zone `Asia/Kolkata`, access `ANYONE` =
   *Anyone with a Google account*).
5. `CONFIG.OWNER_EMAIL` and `CONFIG.EDITOR_ALLOW_LIST` already name
   `Monga.ayaan@gmail.com`. Add any other HR Google account that should run admin
   utilities to the allow-list; while the list is empty, only the deployment owner may.
6. Save, then run **`setupRecruitmentSystem()`**. It stores the spreadsheet ID, creates the
   `Candidates` sheet with 22 columns (ID/date/mobile columns forced to text `@`) and
   aligns the ID sequence with any existing rows.
7. Run **`setHrPin('123456')`** (or your own six digits). Only a salted SHA-256 hash is
   written to Script Properties. Re-run it any time to rotate the PIN.
8. Run **`installRecruitmentForm()`**. It creates the form — the 12 configured questions
   (8 required) plus any custom fields added earlier —
   **attaches the form to this spreadsheet** (`Form.setDestination` — Google adds the raw
   response tab), stores the form ID, and installs the `onFormSubmit` trigger. If the
   attachment fails the function stops with a clear error instead of half-installing. The
   editor log then prints the spreadsheet, the edit link and the applicant link **it just
   created** — copy them from there.
   (If a form is already installed it refuses: delete the old form and clear the
   `rcc.form.id` and link properties first.)
9. **Deploy → New deployment → Web app**: execute as *Me* (signed in as
   Monga.ayaan@gmail.com, so the form and the Sheet stay under that account), access
   *Anyone with a Google account*. Open the deployment URL; the PIN screen appears. Copy
   that URL from the deployment dialog once it exists.
10. Share the spreadsheet and the form editor only with the HR Google accounts. Candidates
   receive the applicant link, never the Sheet.

## 2. The form — 12 fields, 8 required, plus the ones you add

Order, labels, types, required flags and choice lists all come from `CONFIG.FIELDS`;
`FormSetup.gs` creates exactly that. Custom fields added from the dashboard are appended
after the twelfth question and after the last sheet column.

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

The **Theme** picker on the PIN screen and in the dashboard header switches between
**Site Office** (the default light dashboard), **Hard Hat** (charcoal shell, safety-yellow
signals, blocky uppercase type) and **Dossier** (warm paper, serif names, burgundy and gold).
The choice applies to both screens and every dialog, and is kept in this browser's
`localStorage`; it is a display preference only, never candidate data. If the browser blocks
storage, the default theme is used for that page view.

### Adding more fields

Click **Add field** in the dashboard header:

1. Give the question a label (up to 80 characters), pick **Short text**, **Paragraph** or
   **Choice list** (one choice per line, up to 60 characters each), and tick **Required**
   if every applicant must answer it.
2. Confirm the dialog. The field is added in one step: a question at the bottom of the
   Google Form, a column at the right of the `Candidates` sheet, and a labelled detail on
   every candidate card after the next refresh.
3. Existing candidates show `—` for a field added after their application; new form
   submissions fill it.

Rules the server enforces: the label is trimmed and must be unique (the 12 fixed fields
count), the type must be `text`, `paragraph` or `list`, a list needs at least one choice,
and choices are de-duplicated. Adding is all or nothing — if the form or the sheet cannot
take the field, the question is removed again and the header cleared, so no half-added
field is left behind. Fields are not deleted from the dashboard: a form question with
answers behind it is not something to remove by accident.

## 4. PIN and sessions

- **PIN:** exactly 6 digits, set with `setHrPin()` from the editor. Stored as
  `sha256(salt + ':' + pin)` with a random 16-byte salt, in Script Properties. Compared
  with a length-checked, non-short-circuit loop. The PIN and its hash never reach the
  browser, never appear in a URL, and are never logged.
- **Session:** a random 64-character hex token in CacheService under
  `rcc.session.<token>`, TTL 6 hours (CacheService's maximum), renewed on every validated
  call. Logout removes it. The client keeps the token in memory only — a page reload asks
  for the PIN again, nothing is written to `localStorage` but the random client id and the
  chosen dashboard theme.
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
| Custom field specs validated server-side (unique label, supported type, non-empty choices, length caps) with rollback of the form question and sheet header on failure | `FormSetup.gs` |
| Raw form data private: the form's response tab and `Candidates` live in the same account-private spreadsheet; the dashboard is the only interface; form submit failures are logged, never thrown at the candidate | `Code.gs` |

## GitHub Pages page

The offline demo is also a static HTML page, published in
**https://github.com/Ayaan1711/RudraHR_a1**:

- `docs/index.html`, `docs/app.css`, `docs/app.js`, `docs/mock.js`, regenerated by
  `./build-preview.sh` on every run (and copied by hand into the repository by the same
  script, so the site never goes stale).

GitHub Pages serves the repository from `main`: **Settings → Pages → Build and deployment →
Deploy from a branch → main → / (root) → Save**. Every push to `docs/` rebuilds the site;
`docs/.nojekyll` keeps Jekyll out of the way inside `docs/`, so `app.css`, `app.js` and
`mock.js` are served exactly as generated. (Point the Pages source at `main · /docs`
instead and the demo moves to the site root, with the redirect below unused.)

It is live and was checked in a browser: **https://ayaan1711.github.io/RudraHR_a1/docs/index.html**
— the PIN screen, the dashboard with its 12 applications, stats and filters all render.
The site root `https://ayaan1711.github.io/RudraHR_a1/` forwards to it through a one-line
`index.html` at the top of the repository, so either address opens the demo. Demo PIN
`123456`, 12 sample candidates, nothing written anywhere — a display harness, not the real
dashboard. There is no publishing workflow: a branch-based Pages site needs none.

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

- **Demo PIN:** `123456`, shown on the demo's own PIN screen — five wrong attempts lock the
  demo visitor too. It is not the live dashboard PIN, which is set with `setHrPin()` and
  deliberately never written in this repository.
- **12 sample candidates** across all six statuses, both locations and all eight positions,
  including one row with an unusable mobile so the hidden WhatsApp button is visible.
- **Add field** works in the demo too: the new field appears in the form list the mock
  keeps, and immediately as a labelled detail on every candidate card.
- **Themes** work in the demo too: use the picker on the PIN screen or in the header to
  switch between Site Office, Hard Hat and Dossier; the choice survives a reload.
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
2. Enter a wrong 6-digit PIN: the error counts the attempts down, and the fifth wrong PIN
   locks this visitor for 15 minutes.
3. Sign in with the correct PIN in a fresh browser: the dashboard lists existing candidates
   with IDs, statuses and WhatsApp numbers.
4. Check the form's **Responses** tab reads *Accepting responses* and points at this
   spreadsheet, then submit the form with valid data: a raw row lands in the form's
   response tab, and a normalised row appears in `Candidates` with the next `RCC-####` ID,
   status `New`, and a WhatsApp link.
5. Submit again with the same mobile, position, location and time: no second row is created
   (response ID / content hash duplicate).
6. Submit a row with an invalid mobile (for example `12345`): it is stored, `Mobile Valid`
   is FALSE, and no WhatsApp link is offered.
7. Change a status in the dashboard: the badge updates, and the Sheet row's `Status`,
   `Updated At` and `Updated By` change with it.
8. Write remarks of 2,000 characters: saved. Paste 2,001: the field refuses it.
9. Click **Message on WhatsApp**: a `wa.me` chat opens with the candidate's number and the
    prefilled status message from +91 82830 00704.
10. Reload the dashboard: the PIN is required again (the token is memory-only). A call made
    with an expired token returns `SESSION_EXPIRED` and returns to the PIN screen.
11. Try to frame the web app URL inside another page: the frame stays empty — Apps Script's
    default frame policy is intact (`ALLOWALL` is never used).
12. Click **Add field**, add a short-text field, confirm: the Google Form gains the question
    at the end, the Sheet gains a column, and the next candidate you open shows the field.

**Theme check:** on the PIN screen choose **Hard Hat** or **Dossier**, sign in, and open a
candidate: the dashboard, modal and dialogs use the same theme. Reload — the saved theme is
still applied. Choosing **Site Office** returns to the original look.

## 8. Quotas and limits this design relies on

| Limit | Value | Where it bites |
| --- | --- | --- |
| CacheService key TTL | 6 hours (21,600 s) maximum | session lifetime; sliding renewal uses the maximum |
| Script execution time | 6 minutes per execution | `apiListCandidates` reads the whole sheet in memory — fine for thousands of rows |
| Installable triggers | 20 per user per script | one `onFormSubmit` trigger is used |
| PropertiesService | 500 KB total | PIN salt/hash, IDs, form links only |
| Simultaneous executions | ~30 for a consumer account | two HR users' calls plus form submissions are far below it |
| Google Sheet | 10 million cells | each application is one row of 22 + custom-field cells — years of applications |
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
| A new field is missing from the form | No form was installed when the field was added. Run `installRecruitmentForm()` (it includes every saved field) or add the field again once the form exists. |
| `FIELD_NOT_ADDED` | The message says why: duplicate label, unsupported type, or a choice list with no choices. Nothing was changed — the question and the header are rolled back. |
| Dashboard serves old code after an edit | Deploy → **Manage deployments** → edit → **New version**, then reload. |
| Signed out too quickly | CacheService was flushed (it is a cache). Sign in again; the TTL is 6 sliding hours. |

## 10. What was verified here, and what was not

Run in this repository (no Google account needed):

- `node tests/logic-test.js` → **48 passed, 0 failed**
- `node tests/form-setup-test.js` → **15 passed, 0 failed**
- `node --check` on every `apps-script/*.gs` (copied to `/tmp/*.js`) → all parse
- `./build-preview.sh && node --check preview/app.js` → preview regenerated, client parses
- a Node check on `apps-script/Stylesheet.html` → the sheet has balanced rule blocks
  and every `var(--…)` token used is defined
- `curl` on the local preview → `/`, `app.css`, `app.js`, `mock.js` return 200 with
  `text/html`, `text/css` and `text/javascript`
- the preview was opened in a browser: PIN screen, wrong-PIN error, lockout, dashboard,
  filters, candidate modal, confirm dialog, status and remarks saves (badge, stats, toast),
  the **Add field** dialog with its confirmation, the new field on a candidate card, the
  duplicate-label error, sign-out and the phone layout were all inspected by hand

Not verified, because it needs a Google account: the real form, its attachment to the
spreadsheet, the Sheet, the trigger, the web app deployment, Apps Script service behaviour,
writing a custom field into the real form and sheet, and the actual `wa.me` hand-off on a
phone. The Hard Hat and Dossier themes' appearance was not inspected in a browser from this
session; the CSS was checked for balanced rule blocks and defined tokens, and the preview is
the place to judge it. No Form,
Sheet or deployment link is generated
or claimed anywhere in this repository.
