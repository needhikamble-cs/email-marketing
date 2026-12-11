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

### Contact topics (called categories in the database)

Topics (Clients, Candidates, Employees, HR, Vendors, Marketing, plus your own) group contacts across
all lists. A contact can have several. Everything is stored in MongoDB.

- **Manage:** Contacts > **Manage Topics** (also the **+** menu > Add topic). Add a topic with a short
  description, edit or delete any topic, including the six starter ones (they are created once and never
  come back after deletion). Deleting a topic only removes the label; no contact or list is deleted.
  The "N contacts" link opens All Contacts filtered to that topic.
- **Assign:** pick topics when importing a file (every contact in it gets them), edit one
  contact's topics on the list page, or tick contacts on All Contacts and use **Add topic / Remove topic**.
  Contacts saved before this feature simply have no category until you add one.
- **Filter:** use **Associated Topics** in the All Contacts filter panel to see those contacts from every list, or use
  **Filter by topic** inside one list. **No topic** shows contacts with none.
- **Campaigns:** in the Recipients step choose **By topic** and tick one or more. Contacts from all
  lists are combined into one recipient set. Repeated addresses, invalid addresses, do-not-send
  addresses and people who unsubscribed are left out, and the counts are shown. If lists use different
  column names, the address goes in one column and the other columns are merged. The recipients are
  rebuilt each time the draft is opened, so new unsubscribes are picked up. The send checks the
  do-not-send list again.
- Test with `npm run test:categories` against a throw-away database (see the header of
  `scripts/categories-test.mjs`). It refuses to run unless `MONGODB_DB` contains "test".

### Contacts screens (Zoho-style layout)

The Contacts area follows the Zoho Campaigns layout: a left rail (Campaigns, Contacts, Templates, Reports),
with **All Contacts**, **Manage Lists** and **Manage Topics** under Contacts.

- **All Contacts** (`/contacts`): views (Marketing Contacts, Not in any list, Unsubscribed, Invalid address),
  filters (owner, tags, topics, activity from sent campaigns, list), search, sortable columns, a column chooser,
  rows per page, and selection actions (add to list, add/remove topic, delete contacts not in a list).
  **More > Export contacts** downloads a CSV of what the filters show (`GET /api/contacts/export`).
  Email addresses are masked by default; **Display settings > Show full email addresses** reveals them for the visit.
- Company, first name, last name and mobile are read from each list's own headers by name (for example
  "Organisation", "Phone No."). A header that is not recognised shows "--".
- **Manage Lists** (`/contacts/lists`) keeps every earlier feature in the new layout. **Manage Topics** is `/contacts/topics`.
- The shell has a **+** menu, search, settings (sender profiles, do-not-send, send logs, users), favourite pages
  (saved in the browser) and the account menu.

### Manage lists (Contacts > Manage lists)

A Zoho Campaigns-style page for organising lists. Everything is stored in MongoDB and calculated on
the server; nothing is kept in the browser.

- **Create list:** name (must be unique in the account), description, owner, optional tags, and where
  the contacts come from: start empty, import a .xlsx/.csv, or copy from existing lists. The new list
  shows at once with its real contact count. Edit it later from the row menu or the list page.
- **Each row** shows name and count, e.g. `Marketing Contacts (150)`, the created date and time
  (`09-Dec-2026 10:30 AM`, India time), owner and tags. Click it to open the list's contacts.
- **Filter by:** List owner (several at once; "Unassigned" for older lists), Form opt-in, Created
  date (Today, Last 7 / 30 / 90 days, or a custom start and end date, both included). Filters combine
  with search (name, description, owner, tag) and with each other. **Clear filters** resets them.
- **Form opt-in:** this app has no signup forms and no double opt-in, so those statuses are not
  offered. The only real consent state is unsubscribe, so the filter is "Fully subscribed" or "Has
  unsubscribed contacts".
- **Sort:** Recently created, Oldest created, Name A-Z, Name Z-A, Most contacts, Least contacts,
  Recently updated.
- **Favourites:** the heart marks a list as a favourite for you only. The folder menu next to the
  heading switches between All lists, My lists, Favourites and tags.
- **Select and bulk:** tick lists (also across pages: "Select all N lists matching your filters").
  Delete selected, Export selected (CSV of the lists), Update details (description, add or remove
  tags) and Change owner. Lists you may not change are skipped and counted in the message.
- **Deleting a list keeps its contacts.** They stay in the database, show on **All contacts** as
  "Not in any list", and are never mailed until you add them to a list. Only the tick-box "Also
  permanently delete the contacts" (or deleting them from All contacts) removes them.
- **List page:** description, owner, tags, created, last updated and total; add, edit, remove, import
  (columns matched by name, new columns added), add from existing contacts, copy to another list,
  search, filter by category, export. A contact can be in several lists; each list keeps its own copy.
- **Who can change what:** administrators can change any list. Otherwise only the owner can (older
  lists with no owner stay open to all staff). Staff can create lists only for themselves; an
  administrator can create for or reassign to any active user. Everyone can see every list.
- **Account:** lists carry an `ACCOUNT_ID` (default `default`) and every query is limited to it. This
  is a single-company app, so there is one account unless you set a different value.
- Test with `npm run test:lists` (offline rules) and `npm run test:lists-e2e` (real server and
  database, real sign-ins; see the header of `scripts/lists-e2e-test.mjs`). The second one drops its
  database when it finishes and refuses to run unless `MONGODB_DB` contains "test".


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
5. **Send** — optionally send yourself a test (recommended, not required). Tick the warnings
   acknowledgement if any are shown, then confirm and watch live progress. You can pause, resume or stop at any point.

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
log as evidence the request was honoured. Anyone who clicks the unsubscribe link in an email is added
to this list automatically (see "Tracking, unsubscribe, bounces and reports" below).

---

## Putting it on a server

See [DEPLOY.md](DEPLOY.md): one copy only, public HTTPS address, sign-in redirect, keeping it running, updating, backups and a go-live checklist.

## Layout

A left sidebar (Campaigns, Templates, Contacts, Reports, then Settings: Sender profiles, Do-not-send, Send logs) and a top bar with "+ Create campaign" and your sign-in. On a phone or narrow window the sidebar opens from the menu button. The login and unsubscribe pages show no staff navigation. The layout lives in `src/components/AppShell.tsx`.

## Tracking, unsubscribe, bounces and reports

**Set `PUBLIC_BASE_URL`** in `.env.local` to the public **https** address of the server. Real campaign sends are **blocked** while it is empty, `localhost`, a private address (such as 192.168.x.x) or plain `http`, because open, click and unsubscribe links would not work for recipients. Test emails are still allowed.

- **Opens:** a 1x1 image with a unique address per recipient. The first open and its time are stored, and later opens add to the total. **Clicks:** links are rewritten to go through the app first; the clicked address and time are stored, then the person is sent on. The redirect target is signed, so it cannot be used to send people to other sites.
- **Scanners and bots:** company mail filters often open every link and image the moment an email arrives. These hits are recognised by their browser signature, stored for reference, and left out of the counts. The report says how many were left out. Scanners that pretend to be a normal browser, and Apple Mail Privacy Protection, cannot be told apart.
- **Unsubscribe:** every email gets a footer link (or put `{{Unsubscribe URL}}` in your template) plus the `List-Unsubscribe` and one-click headers. Each link holds a long random token that belongs to one recipient and one email. It expires after 365 days (change with `UNSUBSCRIBE_LINK_DAYS`; 0 = never). The page shows the Envirocare Labs layout, needs no login, and has three states: *You are unsubscribed*, *You are already unsubscribed*, and *This unsubscribe link is invalid or has expired*. The email address is shown masked. **Opening the page changes nothing**; only the button (or a mail app's one-click request) does, so link scanners cannot unsubscribe anyone. Confirming adds the address to Do-not-send, marks the contact `subscriptionStatus: unsubscribed` and stores the time. Every later campaign skips it.
- **Tracking switch:** each campaign has "Track opens and clicks" in Setup. Unsubscribe links are always added.
- **What the report numbers mean:**
  - *Sent* = the mail server accepted the message. It is not proof of delivery.
  - *Delivered* = the recipient's mail server accepted the message **and it has not bounced**. If a bounce is read later, that message is taken out of Delivered. A delivery receipt (DSN) from the mail system, or an open or click, is extra proof; the report shows how many Delivered messages also have a receipt. Time passing is never used.
  - *Opened* and *Clicked* count each recipient once (unique). The small "total" figure counts every event. A click also counts as an open.
  - *Bounced* is split into hard (address does not exist) and soft (mailbox full, temporary). *Unsubscribed* is unique recipients.
  - Every percentage is out of **Sent**, so the six figures can be compared directly.
  - *Opened* can still be too high or too low (image blocking, Apple Mail Privacy Protection). Clicks are more reliable.
- **Delivery receipts and bounces:** Office 365 offers no live notification (webhook) for delivery. The app asks for delivery status notifications (DSN) when it sends, and Exchange mails the receipts and bounce messages back to the sending mailbox. The app reads that mailbox through Microsoft Graph every `BOUNCE_POLL_MINUTES`, matches each message to the email it sent, and records it once. There is a "Check for bounces now" button on the report. Addresses that do not exist (permanent failure) go to Do-not-send automatically. Blocks (5.7.x) and full mailboxes never do.
  - Without the Graph settings, no bounce is ever read, so Bounced stays at 0 and a message that fails after the mail server accepts it still counts as Delivered. The report says so.
  - Exchange does not issue a delivery receipt for every outside recipient, so "with receipt" may stay low for external clients. That does not change Delivered. `npm run probe:smtp` run against smtp.office365.com showed that the server advertises DSN.
- **Reports:** sidebar link "Reports". The list and each campaign show Total Sent, Delivered, Opened, Clicked, Bounced and Unsubscribed with rates, plus funnel, timeline, top links, and the recipient table with status filters and CSV export.
- Campaigns sent before this step have no delivery receipts or scanner filtering.

### Development mode (no public address yet)

Real campaigns are blocked while `PUBLIC_BASE_URL` is localhost, a private address or http. To test with your own team before going public, add `ALLOW_LOCAL_BASE_URL=true` to `.env.local` and restart. The send page then shows a "Development mode" warning that you must tick. While it is on, you can send only to addresses on the **sender's own domain**; anyone else is refused, because open, click and unsubscribe links point at this computer and do not work for them. Opens, clicks and unsubscribe only work when the email is opened on this same computer. To mail clients, set `PUBLIC_BASE_URL` to the public https address and remove the line.

### Testing tracking

- `npm run test:tracking`: fast offline checks (no database, no server).
- `npm run test:tracking-e2e`: full workflow (send, delivery receipt, open, click, bounce, unsubscribe, database, reports) against a fake mail server and a fake Graph mailbox, so nothing leaves your computer. Start the app on a throw-away database first. The script refuses to run unless `MONGODB_DB` contains "test", and drops that database at the end. The settings it needs are listed at the top of `scripts/tracking-e2e-test.mjs`. `GRAPH_LOGIN_BASE`, `GRAPH_API_BASE` and `ALLOW_LOCAL_BASE_URL` exist for testing only. Do not set them on the live server.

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
| MongoDB `lists`, `contacts` | Saved contact lists and their contacts (each contact holds its `categoryIds`). |
| MongoDB `categories`, `meta` | Contact categories; a marker that the starter categories were created. |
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
