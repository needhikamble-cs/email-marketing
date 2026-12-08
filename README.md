# Envirocare — Email Campaigns

Sends personalised HTML emails to a client list. You upload a finished HTML template with
`{{placeholders}}` and an Excel sheet with one row per client; the app merges them and sends each
client their own individual message over SMTP.

Data is stored in MongoDB Atlas (a cloud database). Client lists, addresses and send logs are
confidential: keep the Atlas cluster private, in the Mumbai region, with a strong database user.

---

## First-time setup

```powershell
npm install
```

Create `.env.local` in this folder (it is git-ignored) with an encryption key and the database
connection string:

```
APP_SECRET=<a long random string>
MONGODB_URI=<your MongoDB Atlas connection string>
```

In Atlas, add the IP address of the machine running the app to **Network Access**, otherwise the
app cannot connect.

Generate one with:

```powershell
node -e "console.log(require('crypto').randomBytes(32).toString('hex'))"
```

`APP_SECRET` encrypts the sender-account passwords stored in the database. **If you change
it, every saved password becomes unreadable and has to be re-entered.** See `.env.example` for the
optional settings (default SMTP host, send rate, retry count).

## Running it

```powershell
npm run dev
```

Then open <http://localhost:3000>.

---

## Login (email and password)

Everyone signs in with an email and password. **The administrator creates every account**; there is
no self sign-up. Sessions last 8 hours. Accounts are stored in MongoDB (collection `users`), and
passwords are kept only as salted hashes, so nobody can read them, not even an administrator.

**Roles**

- **Admin:** everything a User can do, plus the **Users** page (Settings > Users): add people, edit
  name or role, reset a password, disable or re-enable an account.
- **User:** runs campaigns, templates, contacts, reports and settings, but cannot open Users.

Disabled accounts are locked out within a few seconds, even if they are signed in. Accounts are
disabled, not deleted, so old campaigns keep their history. The app will not let you disable or demote
the last active administrator (or yourself). Everyone can change their own password from the top bar
(**Change password**). Passwords must be at least 10 characters.

**First administrator.** In `.env.local` set:

1. `AUTH_SECRET` to a long random string (see `.env.example`).
2. `ADMIN_EMAIL` and `ADMIN_PASSWORD` (and optionally `ADMIN_NAME`).

Start the app. While there are **no users**, it creates that account as an Admin. Sign in, then delete
`ADMIN_PASSWORD` from `.env.local`. Add everyone else from the Users page. If the only administrator
forgets their password, clear the `users` collection in MongoDB, set `ADMIN_EMAIL` / `ADMIN_PASSWORD`
again and restart, or ask your developer to reset it.

Public on purpose (no login): `/login`, `/api/auth/*`, and the open-tracking, click-redirect
(`/t/...`) and unsubscribe (`/u/...`) links.

**Testing on your own PC without signing in:** put `AUTH_DISABLED=true` in `.env.local`. This works
only in development (`npm run dev`) and is ignored by production builds. Remove it before deploying.

---

## Before your first real send

Go to **Sender profiles**, add the Office 365 account, and press **Test connection**.

Microsoft has been switching off SMTP AUTH on many Microsoft 365 tenants. If the test returns
`535 5.7.139 ... SmtpClientAuthentication is disabled for the mailbox`, no password change will fix
it — your IT team has to enable SMTP AUTH for that mailbox, or you need a different sending account.
Sort this out before building a campaign.

Exchange Online also throttles at roughly **30 messages per minute** and **10,000 recipients per
day**. The default send rate is 25/min to stay under it.

---

## Templates

Open **Templates** to build, save and reuse emails.

- **Library:** search by name, subject or placeholder. Edit, preview, duplicate or delete a template.
  Each shows when it was created and last saved.
- **Design tab:** build the email from blocks (heading, text, image, button, divider, spacer,
  footer). Drag blocks from the palette onto the email, drag to reorder, or use the arrow buttons.
  A live preview sits beside it, with a mobile view. Style settings set the brand colour, font and width.
- **HTML tab:** shows the HTML your design produces. To type HTML yourself, press *Edit HTML
  directly*. That switches the template to HTML-only and the blocks cannot be brought back.
- **Preview tab:** full-size preview with the subject line. Placeholders show as ‹name›.
- **Insert placeholder:** click in a text box, then pick from the menu: placeholders already used,
  the columns of a saved contact list, common names, or a custom one.
- **Subject:** each template can carry a default subject. It is filled in when you pick the template
  in a campaign, unless you have already typed one.
- **Import HTML:** upload a finished .html file (Library or inside the editor). It becomes an
  HTML-only template.
- **Warnings** (draft banner, missing unsubscribe wording, images that will not load, etc.) show
  live while you edit, and again in the campaign.

Image blocks need a public **https** link. The editor never embeds a local file path. Links in
blocks must be https, http, mailto or tel, anything else becomes "#". The previews run the HTML in a
locked-down frame (no scripts), but the template itself is whatever you write, so only paste HTML you trust.

---

## Contact lists

Open **Contacts** to keep client lists you reuse, so urgent mail does not need a re-upload.

- **Import:** upload .xlsx or .csv, check the preview, pick the email column, name the list, save.
  Blank-email rows and repeated addresses are skipped (and reported). Addresses that look invalid are
  kept but flagged, so you can fix them; they are never sent to.
- **Manage:** rename or delete a list. Open it to search, add, edit or remove contacts, show only
  invalid addresses, or export it to CSV for Excel.
- **Use:** in a campaign's Recipients step choose **Saved list**. Column mapping, row checks, the
  duplicate option and the do-not-send list all work as they do for an uploaded file. After uploading
  a file you can also save it as a list from that step.
- A list holds up to 20,000 contacts. Editing a list does not change campaigns already sent.

---

## Sending a campaign

The **Campaigns** page lists every campaign with its status (Draft, Sending, Sent, Stopped, Failed,
Interrupted). Press **New campaign**, then work through five steps. Click a finished step in the bar
to go back; **Next** unlocks when the step is complete.

1. **Setup** — campaign name, sender account, subject line (placeholders work), reply-to,
   attachments and send rate.
2. **Template** — reuse a saved one, or upload the HTML. The app lists the placeholders it found and
   warns about problems (draft banner still present, no unsubscribe line, images that will not load).
   A saved template's default subject is filled in if you have not typed one.
3. **Recipients** — pick a saved contact list, or upload the `.xlsx` or `.csv`. Columns are matched
   to placeholders automatically; check the mapping table and fix anything it got wrong.
4. **Review** — summary of the campaign and the row check, then step through every client to see
   exactly what they will receive.
5. **Send** — send yourself a test (required; the batch stays locked until you do), then confirm and
   watch live progress. You can pause, resume or stop at any point.

### Drafts are saved automatically

A draft is saved about a second after you stop typing, and the top right shows *Draft saved at …*.
Refreshing, closing the tab or coming back tomorrow does not lose it: open it from **Campaigns**
(Continue). If a save fails you are told, with a Retry link. If you try to leave with changes not
yet saved, the browser asks first.

- A campaign using a **saved contact list** stores no recipients itself. It reloads the list when
  opened, so it picks up any edits made to the list since.
- A campaign using an **uploaded sheet** keeps the sheet inside the draft. If the sheet is too large
  to save (about 12 MB), the app says so; save it as a contact list instead.
- Once sending starts the campaign is locked. **Duplicate** it from the Campaigns page to send a
  similar one (the copy keeps the template and recipients, but not attachments).
- If the server stops while a campaign is sending, it shows as **Interrupted**. Check **Send logs**
  to see who had already received it before sending anything again.

### Placeholders

Only `{{Curly braces}}` are merged. `[Square brackets]` are left alone on purpose — normal copy
contains them and silently replacing those would corrupt a signed-off email. The app warns if it
finds square brackets that look like they were meant to be placeholders.

Matching ignores case and punctuation, so `{{Client name}}` matches a column headed `Client Name`
or `client_name`.

Values from Excel are HTML-escaped, so a client called `Britannia & Co.` renders correctly rather
than breaking the markup.

### Duplicates and opt-outs

Repeat addresses are **skipped by default** so no client receives the same mail twice. Tick "Send to
repeated addresses anyway" when the repeats are deliberate — for example several test rows all going
to your own address.

Addresses on the **Do-not-send** list are skipped on every campaign, and the skip is written to the
log as evidence the request was honoured. There is no unsubscribe link (the app has no public URL);
put a line in the footer asking clients to reply UNSUBSCRIBE, and add those addresses to the list.

---

## Putting it on a server

See [DEPLOY.md](DEPLOY.md): one copy only, public HTTPS address, sign-in redirect, keeping it running, updating, backups and a go-live checklist.

## Layout

A left sidebar (Campaigns, Templates, Contacts, Reports, then Settings: Sender profiles, Do-not-send, Send logs) and a top bar with "+ Create campaign" and your sign-in. On a phone or narrow window the sidebar opens from the menu button. The login and unsubscribe pages show no staff navigation. The layout lives in `src/components/AppShell.tsx`.

## Tracking, unsubscribe, bounces and reports

**Set `PUBLIC_BASE_URL`** in `.env.local` to the public https address of the server. Sending is blocked without it, because open, click and unsubscribe links must point somewhere recipients can reach.

- **Opens:** a 1x1 image with a unique address per recipient. **Clicks:** links are rewritten to go through the app first. The redirect target is signed, so it cannot be used to send people to other sites.
- **Unsubscribe:** every email gets a footer link (or put `{{Unsubscribe URL}}` in your template to place it yourself) and the `List-Unsubscribe` headers. The page asks the person to confirm. Confirming adds the address to Do-not-send. Opening the page alone changes nothing.
- **Tracking switch:** each campaign has "Track opens and clicks" in Setup. Unsubscribe links are always added.
- **Honest numbers:**
  - *Sent* = the mail server accepted it. It is not proof of delivery.
  - *Delivered* = accepted, no bounce seen, and either opened or clicked, or `BOUNCE_WAIT_MINUTES` have passed. If bounce reading is not set up, it is shown as unverified.
  - *Opened* can be too high. Apple Mail Privacy Protection and security scanners load images automatically. Clicks are more reliable.
  - Percentages are of Sent.
- **Bounces:** the app reads the bounce mailbox through Microsoft Graph every `BOUNCE_POLL_MINUTES`, and there is a "Check for bounces now" button on the report. Addresses that do not exist (permanent failure) go to Do-not-send automatically. Blocks (5.7.x) and full mailboxes never do.
- **Reports:** sidebar link "Reports". Open a campaign for cards, funnel, timeline, top links, and the recipient table with status filters and CSV export.
- Campaigns sent before this step have no tracking data.

Run the offline checks with `npm run test:tracking`.

## Moving your existing data/ folder into MongoDB (one time)

Older versions kept everything in `data/`. To copy it across:

```powershell
npm run migrate:data -- --dry-run   # shows what would be copied, writes nothing
npm run migrate:data                # copies sender profiles, templates, do-not-send list and logs
```

Use the **same `APP_SECRET`** as before, or the copied passwords cannot be read. It is safe to run
twice. It never deletes anything, so keep `data/` as a backup until you have checked the app.
Saved attachments are not copied (they only belonged to campaigns that were never saved).

---

## What gets stored where

| Where | Contents |
|---|---|
| `.env.local` | `APP_SECRET`, `MONGODB_URI` and optional defaults. Never commit. |
| MongoDB `profiles` | Sender accounts. Passwords AES-256-GCM encrypted. |
| MongoDB `suppression` | Do-not-send list. |
| MongoDB `lists`, `contacts` | Saved contact lists and their contacts. |
| MongoDB `campaigns`, `campaign_rows` | Campaign drafts and their status; uploaded recipient rows for drafts. |
| MongoDB `templates` | Saved templates: name, subject, HTML, and design blocks for editor-built ones. |
| MongoDB `attachments` (GridFS) | Uploaded campaign attachments. |
| MongoDB `run_results` | One row per recipient, written as each message goes out. |
| MongoDB `run_logs` | The results and failures CSVs, downloadable from Send logs. |

All of this is confidential client information.

Every campaign produces two CSVs (download them from **Send logs**), both UTF-8 with a BOM so Excel opens them cleanly:

- `..._results.csv` — every row with its status, attempts, message ID, error and timestamp.
- `..._failures.csv` — only the failed rows, **in your original column layout** plus a `Send Error`
  column. Fix what is wrong and upload that file directly as the next batch.

Each result is saved to the database as the message goes out, so a crash or power cut still leaves
an accurate record of what was already sent. (The CSV files are built when the run finishes.)

---

## Sending behaviour

- Messages go out **one at a time** over a single pooled connection, paced by the send rate.
- Each message is sent to **one recipient only** — no client can see another client's address.
- Every message includes a plain-text alternative alongside the HTML, which improves spam scoring.
- Transient failures (timeouts, connection resets, SMTP 4xx) are retried with backoff. Permanent
  5xx rejections such as "mailbox does not exist" are not retried.
- An authentication failure aborts the whole run immediately rather than generating hundreds of
  identical failures.
- Stopping a run lets the in-flight message finish; nothing is killed mid-send.

A message counted as "sent" was accepted by the mail server. That is not proof it reached the
recipient's inbox — watch the sending mailbox for bounce replies.

---

## Testing

Four scripts. `npm run test:blocks` checks the email block compiler and needs no server or database. `test:auth` needs no database: start the app on port 3200 **without** `AUTH_DISABLED`
(`npx next dev --port 3200`) and run `npm run test:auth`; it proves anonymous visitors are blocked.
The other two need `AUTH_DISABLED=true` in `.env.local` and `MONGODB_URI` in `.env.local` and use the real database, creating and then
removing their own test records. They send nothing to the internet. Start `npm run dev` on port 3100 first
(`npx next dev --port 3100`).

```powershell
npm run make-test-sheet -- your.name@envirocare.co.in   # writes test-recipients.xlsx
npm run test:smoke                                      # parsing, mapping, merge, escaping, validation
npm run test:engine                                     # full send engine against a fake local SMTP server
```

`test:engine` starts a fake SMTP server on 127.0.0.1:2526, creates a temporary sender profile, runs
a real batch through it, and checks retries, permanent rejections, pause, resume, stop, live
progress and the CSV output. It cleans up after itself.

---

## Known limits

- **Legacy `.xls` is not supported.** Open it in Excel and save as `.xlsx`. The only maintained npm
  reader for `.xls` carries prototype-pollution advisories, so it is deliberately not installed.
- **Maximum 20,000 rows** per campaign, and smaller batches are safer for the daily sending cap.
- **Login is required**, with two roles (Admin, User). Every signed-in person can use every sender
  profile. There is no lock-out after wrong passwords and no sign-in log yet.
- **Draft attachments** are removed when the draft is deleted. Attachments of a sent campaign are kept.
- **Per-client attachments** (a different file per row) are not supported; attachments are the same
  for the whole batch.
