# Netatmo → Weather Underground Agent (indoor + outdoor fork)

**Based on [brbeaird/netatmo-wunderground-agent](https://github.com/brbeaird/netatmo-wunderground-agent), created by Brian Beaird.**

This repository is a fork of the original Netatmo → Weather Underground uploader. The original concept and codebase are credited to Brian Beaird; these changes adapt the agent for indoor measurements and optional outdoor sensors, and correct token-expiration handling. GitHub's **forked from** banner preserves upstream history and attribution.

## What this fork changes

- Reads **indoor temperature, humidity, and atmospheric pressure** from the primary Netatmo weather station.
- Adds **outdoor temperature, humidity and calculated dew point** when an outdoor module is present. Optional wind and rain readings are included when available.
- Uploads indoor and outdoor fields under their appropriate Weather Underground parameter names; never substitutes indoor readings for outdoor ones.
- Skips missing/undefined measurements.
- **Keeps the token-expiration timer intact across polls**, refreshes OAuth tokens automatically, and saves the rotated tokens and expiration to `tokens/auth.json` for future restarts.
- Polls once every **2.5 minutes** and exposes a local status endpoint at `http://localhost:3000/health`.
- Uses a **local `.env` file** for credentials, excluded from Git.

## Windows quick start

1. Fork [the original repository](https://github.com/brbeaird/netatmo-wunderground-agent) to your GitHub account, then `git clone` **your fork**.
2. Copy these updated files into the cloned fork.
3. In Command Prompt inside the cloned fork, run:

   ```cmd
   copy .env.example .env
   notepad .env
   npm install
   node server.js
   ```

4. In `.env`, replace all placeholders with your own **four Netatmo OAuth credentials** and the **Weather Underground station ID and station key**. Netatmo app scope: `read_station`. The key named `wundergroundUserPassword` is the **station key**, not your Weather Underground account password.
5. Look for `Weather Underground accepted the upload.` and visit `http://localhost:3000/health`.

When `node server.js` is stopped, uploads stop. To upload continuously, run it on a computer that remains on, optionally using a process manager or Windows Task Scheduler.

## Security

- **Never commit real credentials.** `.env`, `tokens/`, and `auth.json` are Git-ignored.
- If you previously entered keys directly in an old `server.js`, **do not copy that version to GitHub**. Use this placeholder-only `server.js` and place secrets in `.env` instead.
- If credentials have ever been committed to a remote repository, revoke/rotate them, even if you later delete the commit.
- Don't run two copies sharing the same refresh tokens; rotation can invalidate one copy's tokens.

## Important limitations

- Weather Underground can accept indoor measurements without displaying them on its public outdoor-focused dashboard.
- The program selects the first Netatmo weather station returned by the API.
- `dailyrainin` is deliberately omitted because Netatmo's last-24-hour total is not necessarily rainfall since local midnight.
- This fork contains adaptations of the original project; the original `package.json` declares an ISC license. No standalone LICENSE file was found in the upstream repository when these changes were prepared; check licensing before distributing beyond your fork.

## Credits

- **Original author:** [Brian Beaird](https://github.com/brbeaird)
- **Upstream project:** [brbeaird/netatmo-wunderground-agent](https://github.com/brbeaird/netatmo-wunderground-agent)
- **Underlying uploader library:** [brbeaird/netatmo-wunderground-pws](https://github.com/brbeaird/netatmo-wunderground-pws)

This fork is independently maintained and is not an official Netatmo or Weather Underground product.
