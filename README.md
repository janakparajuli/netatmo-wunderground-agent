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

1. Download and install [Node.js](https://nodejs.org/en/download), [Git for Windows](https://git-scm.com/install/windows?)
2. Open Command Prompts (cmd) at a folder of your choice and verify the installations:
   ```cmd
   node -v
   npm -v
   git --version
   ```
3. Clone the [Application]
   ```
   git clone https://github.com/janakparajuli/netatmo-wunderground-agent.git
   ```
   and enter the project folder
```
cd netatmo-wunderground-agent
```
This downloads the application to your chosen folder
4. Install dependencies, run:
```
npm install
```
This installs the necessary Node.js packages, including dotenv, express, netatmo-api-client, and wunderground-pws
5. Configure the credentials (six, in total) by:
```
copy .env.example .env
notepad .env
```
Fill in:
```
netamo_client_id=YOUR_CLIENT_ID
netamo_client_secret=YOUR_CLIENT_SECRET
netamo_accessToken=YOUR_ACCESS_TOKEN
netamo_refreshToken=YOUR_REFRESH_TOKEN

wundergroundStationId=YOUR_STATION_ID
wundergroundUserPassword=YOUR_STATION_KEY

PORT=3000
```
6. Start uploading observations, execute
node server.js
```
If everything is configured correctly, you should see messages similar to:
```
Server running on port 3000
Requesting station data
Netatmo authenticated using saved tokens.
No outdoor module installed; indoor measurements will still be uploaded.
Sending fields: ...
Weather Underground accepted the upload.
```
6. Verify the connection @ [Localhose](http://localhost:3000/health?). Check your sattion at [Weather Underground](https://www.wunderground.com/dashboard/pws/<STATION_NAME>?)
7. ```
When `node server.js` is stopped, uploads stop. To upload continuously, run it on a computer that remains on, optionally using a process manager or Windows Task Scheduler.

## Security

- **Never commit real credentials.** `.env`, `tokens/`, and `auth.json` are Git-ignored.
- Do not enter keys directly in `server.js`. Use placeholder-only in `server.js` and place secrets in `.env` instead.
- If credentials have ever been committed to a remote repository, revoke/rotate them.
- Don't run two copies sharing the same refresh tokens; rotation can invalidate one copy's tokens.

## Important limitations

- Weather Underground can accept indoor measurements without displaying them on its public outdoor-focused dashboard.
- The program selects the first Netatmo weather station returned by the API.
- This fork contains adaptations of the original project; the original `package.json` declares an ISC license. No standalone LICENSE file was found in the upstream repository when these changes were prepared; check licensing before distributing beyond your fork.

## Credits

- **Original author:** [Brian Beaird](https://github.com/brbeaird)
- **Upstream project:** [brbeaird/netatmo-wunderground-agent](https://github.com/brbeaird/netatmo-wunderground-agent)
- **Underlying uploader library:** [brbeaird/netatmo-wunderground-pws](https://github.com/brbeaird/netatmo-wunderground-pws)

This fork is independently maintained and is not an official Netatmo or Weather Underground product.
