# Putting the app on your own server

Written for whoever sets up the server (IT). Follow it top to bottom, then tick the checklist at the end.

## Rules that decide the setup

1. **Run exactly one copy of the app.** Live send progress and the bounce checker run inside the one process. Two copies (or a cluster) would double-check bounces and lose track of running sends. Do not use PM2 cluster mode or load balancing.
2. **It must be reachable from the internet over HTTPS.** Recipients' mail apps call the open, click and unsubscribe links. If only your office network can reach the server, those links fail for clients.
3. **Only some addresses must be public.** The staff pages are protected by the app's own email and password sign-in. The links under `/t/` and `/u/` must work without sign-in. The app already handles this. Do not put a second login (such as basic auth) in front of the whole site, or the client links will break.
4. **Restarting the app stops any send in progress.** Restart only when no campaign is running. After a restart, check the campaign's report for rows still marked pending.

## What you need

- A Windows or Linux machine with Node.js 20 or newer (the project was developed on Node 26). Check with `node -v`.
- A DNS name, for example `campaigns.example.com`, and a valid HTTPS certificate for it.
- A MongoDB Atlas cluster. Add the server's public IP in Atlas, Network Access.
- Needed so that bounces are read and taken out of Delivered: an Entra app registration with the Microsoft Graph **application** permission `Mail.Read`, admin consent, and an Exchange Application Access Policy limiting it to the sending mailbox. Office 365 has no delivery webhook, so delivery receipts and bounce messages arrive in that mailbox and the app reads them (see README, Tracking). Put the tenant, client ID, secret and mailbox in `GRAPH_TENANT_ID`, `GRAPH_CLIENT_ID`, `GRAPH_CLIENT_SECRET` and `BOUNCE_MAILBOX`. Without them the app still sends, but Bounced stays at 0 and later failures stay in Delivered.

## Steps

1. Copy the project folder to the server. Do not copy `node_modules` or `.next`.
2. Create `.env.local` from `.env.example` and fill it. Required for a live server:
   - `APP_SECRET`, `MONGODB_URI`
   - `AUTH_SECRET`
   - `ADMIN_EMAIL` and `ADMIN_PASSWORD` (at least 10 characters) for the first administrator. Remove `ADMIN_PASSWORD` after the first sign-in (see README, Login).
   - `PUBLIC_BASE_URL=https://campaigns.example.com` (no trailing slash)
   - Leave `AUTH_DISABLED` empty. It is ignored in production anyway.
   - Keep `SEND_RATE_PER_MINUTE` at 25 or lower.
3. (Nothing to register for sign-in. The administrator creates accounts inside the app.)
4. Install and build:
   ```
   npm ci
   npm run build
   ```
5. Move the old data, once, if you still have the `data/` folder: `npm run migrate:data` (see README). Do this before the first real use.
6. Start it (see "Keeping it running"). It listens on port 3000 unless you set `PORT`.
7. Put an HTTPS front end in front of port 3000 (IIS with URL Rewrite and ARR, nginx, Caddy, or your firewall's reverse proxy). It must:
   - forward to `http://localhost:3000`,
   - pass the original host and protocol (`X-Forwarded-Host`, `X-Forwarded-Proto`), so sign-in redirects use the public address,
   - allow request bodies up to the size of your largest attachment or contact file (the default limit on some proxies is 1 MB, which is too small),
   - allow responses to stay open for a minute or two (report export and CSV downloads).
8. Open `https://campaigns.example.com`. You should be sent to the sign-in page. Sign in as the first administrator, open Settings > Users and add the staff.

## Keeping it running

Pick one. Both need the app started from the project folder after `npm run build`.

**PM2 (any OS).** `ecosystem.config.cjs` is included, with a single instance.
```
npm install -g pm2
pm2 start ecosystem.config.cjs
pm2 save
```
On Windows, PM2 does not start itself at boot. Use `pm2-installer` or the NSSM option below.

**Windows service with NSSM.**
```
nssm install EnvirocareCampaigns "C:\Program Files\nodejs\node.exe" "node_modules\next\dist\bin\next" start
nssm set EnvirocareCampaigns AppDirectory "D:\apps\email-campaign"
nssm set EnvirocareCampaigns Start SERVICE_AUTO_START
nssm start EnvirocareCampaigns
```
Adjust the paths to your machine. I have not run these exact commands on your server, so test them.

## Updating the app

1. Wait until no campaign is sending.
2. Copy the new files over the old ones (keep `.env.local`).
3. `npm ci` then `npm run build`.
4. Restart the service (`pm2 restart envirocare-campaigns` or restart the Windows service).
5. Open the site and check one campaign report loads.

## Backups

Everything lives in MongoDB Atlas: templates, contact lists, campaigns, results, tracking, the do-not-send list and sender profiles.

- Check which backup option your Atlas plan includes. I don't know your plan. Some plans, including free ones, have no automatic backups. If yours has none, schedule an export with `mongodump` and store it somewhere safe.
- **Keep a copy of `APP_SECRET` in a safe place.** Without it the saved sender passwords cannot be read, even from a good backup.
- The do-not-send list is the most important data to protect. Mailing someone who unsubscribed is a real harm to the client relationship.

## Security notes

- `.env.local` holds secrets. Restrict it to the account that runs the service. Never put it in email or chat.
- Only accounts created by an administrator can sign in. Remove `ADMIN_PASSWORD` from `.env.local` after the first sign-in. Disable accounts of people who leave.
- The Graph app secret expires. Put the expiry date in a calendar. When it expires, bounce checking stops and the report shows the error.
- Tracking records which addresses opened and clicked. Treat the reports as confidential client data.

## Go-live checklist

- [ ] `node -v` is 20 or newer
- [ ] `https://<your address>` opens and redirects to the sign-in page
- [ ] Signing in as the first administrator works, and a wrong password is refused
- [ ] `ADMIN_PASSWORD` has been removed from `.env.local`
- [ ] Only one copy of the app is running
- [ ] `PUBLIC_BASE_URL` is the https address, with no trailing slash
- [ ] From a phone on mobile data (not office Wi-Fi), `https://<your address>/u/test-preview` opens
- [ ] A test send to your own address arrives, with an unsubscribe link in the footer
- [ ] Opening the test email and clicking a link shows in that campaign's report
- [ ] Unsubscribing from the test email adds the address to Do-not-send
- [ ] Real sends are refused while `PUBLIC_BASE_URL` is empty, localhost or http (this is deliberate)
- [ ] `npm run probe:smtp` reports that DSN is advertised
- [ ] "Check for bounces now" works on a report (if Graph is set up), and a test send to an internal mailbox shows a delivery receipt after a few minutes
- [ ] To test a bounce safely, send a campaign to one address that does not exist on your own domain, then check for bounces. It should show one hard bounce and be added to Do-not-send
- [ ] Atlas backup or `mongodump` schedule is in place
- [ ] `APP_SECRET` is stored safely outside the server
