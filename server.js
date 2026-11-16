'use strict';

// Load private credentials from .env (excluded from Git).
require('dotenv').config();

// Adapted for indoor + optional outdoor Netatmo measurements.
// Dependencies: npm install (see package.json)
const { NetatmoApiClient } = require('netatmo-api-client');
const WundergroundPWS = require('wunderground-pws');
const express = require('express');
const fs = require('node:fs/promises');
const path = require('node:path');

const app = express();

// Keep the original environment-variable names (including "netamo" spelling).
// Set credentials in a local .env file (never commit real credentials).
const authInfo = {
  netamo_client_id: process.env.netamo_client_id || 'YourClientId',
  netamo_client_secret: process.env.netamo_client_secret || 'YourclientSecret',
  netamo_accessToken: process.env.netamo_accessToken || 'YourAccessToken',
  netamo_refreshToken: process.env.netamo_refreshToken || 'YourRefreshToken',
  wundergroundStationId: process.env.wundergroundStationId || 'YourStation',
  wundergroundUserPassword: process.env.wundergroundUserPassword || 'YourStationKey',
  netamo_tokenFileDirectory: process.env.netamo_tokenFileDirectory || path.join(__dirname, 'tokens')
};

const PORT = Number(process.env.PORT || 3000);
const UPLOAD_INTERVAL_MS = 150_000; // 2.5 minutes; change to 60_000 for 1-minute updates
const tokenFilePath = path.join(authInfo.netamo_tokenFileDirectory, 'auth.json');
const client = new NetatmoApiClient(authInfo.netamo_client_id, authInfo.netamo_client_secret);

let busy = false;
let lastNetatmoRead = null;
let lastSuccessfulUpload = null;
let lastUploadError = null;
let tokensInitialized = false; // Preserve the OAuth expiration clock between uploads.

const log = (message) => console.log(`${new Date().toLocaleString()} | ${message}`);

function toNumber(value) {
  if (value !== null && value !== undefined && typeof value === 'object') {
    value = value.current ?? value.value;
  }
  if (value === null || value === undefined || value === '') return null;
  const numeric = Number(value);
  return Number.isFinite(numeric) ? numeric : null;
}

function firstNumber(...values) {
  for (const value of values) {
    const n = toNumber(value);
    if (n !== null) return n;
  }
  return null;
}

function cToF(c) { return (c * 9 / 5) + 32; }
function hPaToInHg(hPa) { return hPa * 0.0295299830714; }
function kphToMph(kph) { return kph * 0.621371; }
function mmToIn(mm) { return mm / 25.4; }

// Magnus approximation: dew point from outside temperature (C) and RH (%).
function dewpointC(temperatureC, humidity) {
  const a = 17.625, b = 243.04;
  const gamma = Math.log(humidity / 100) + (a * temperatureC) / (b + temperatureC);
  return (b * gamma) / (a - gamma);
}

function addIfPresent(target, key, value) {
  if (Number.isFinite(value)) target[key] = Number(value.toFixed(3));
}

function weatherUndergroundObservations(dev) {
  const obs = {};
  const dash = dev.dashboard_data || {};

  // Main Netatmo base station = INDOOR (not an outdoor sensor).
  const indoorC = firstNumber(dev.temperature, dash.Temperature, dash.temperature);
  const indoorRh = firstNumber(dev.humidity, dash.Humidity, dash.humidity);
  const pressure = firstNumber(dev.pressure, dash.Pressure, dash.pressure);

  if (dev.reachable === false) {
    log('Main indoor station reports unreachable; skipping its measurements.');
  } else {
    if (indoorC !== null) addIfPresent(obs, 'indoortempf', cToF(indoorC));
    if (indoorRh !== null && indoorRh >= 0 && indoorRh <= 100) {
      addIfPresent(obs, 'indoorhumidity', indoorRh);
    }
    if (pressure !== null && pressure > 0) addIfPresent(obs, 'baromin', hPaToInHg(pressure));
  }

  let outdoorFound = false;
  for (const mod of (dev.modules || [])) {
    const md = mod.dashboard_data || {};
    const type = mod.type;

    if (type === 'OUTDOOR_MODULE' || type === 'NAModule1') {
      outdoorFound = true;
      if (mod.reachable === false) {
        log('Outdoor module detected but unreachable; skipping outdoor measurements.');
        continue;
      }
      const outdoorC = firstNumber(mod.temperature, md.Temperature, md.temperature);
      const outdoorRh = firstNumber(mod.humidity, md.Humidity, md.humidity);
      if (outdoorC !== null) addIfPresent(obs, 'tempf', cToF(outdoorC));
      if (outdoorRh !== null && outdoorRh >= 0 && outdoorRh <= 100) {
        addIfPresent(obs, 'humidity', outdoorRh);
      }
      if (outdoorC !== null && outdoorRh !== null && outdoorRh > 0 && outdoorRh <= 100) {
        addIfPresent(obs, 'dewptf', cToF(dewpointC(outdoorC, outdoorRh)));
      }
    } else if (type === 'WIND_MODULE' || type === 'NAModule2') {
      if (mod.reachable === false) continue;
      const windDir = firstNumber(mod.wind?.windAngle, md.WindAngle);
      const windKph = firstNumber(mod.wind?.windStrength, md.WindStrength);
      const gustKph = firstNumber(mod.wind?.gustStrength, md.GustStrength);
      if (windDir !== null && windDir >= 0 && windDir <= 360) addIfPresent(obs, 'winddir', windDir);
      if (windKph !== null && windKph >= 0) addIfPresent(obs, 'windspeedmph', kphToMph(windKph));
      if (gustKph !== null && gustKph >= 0) addIfPresent(obs, 'windgustmph', kphToMph(gustKph));
    } else if (type === 'RAIN_MODULE' || type === 'NAModule3') {
      if (mod.reachable === false) continue;
      // Netatmo's 1-hour rain total; do NOT mistake last-24-hour total for rainfall since midnight.
      const rainLastHourMm = firstNumber(mod.rain?.current, md.sum_rain_1, md.SumRain1);
      if (rainLastHourMm !== null && rainLastHourMm >= 0) {
        addIfPresent(obs, 'rainin', mmToIn(rainLastHourMm));
      }
      // dailyrainin intentionally omitted unless a reliable local-midnight total is available.
    }
  }
  if (!outdoorFound) log('No outdoor module installed; indoor measurements will still be uploaded.');

  return obs;
}

// Keep the API client's token-expiration clock intact between upload cycles.
// Resetting it with setTokens() on every poll would prevent automatic refresh.
async function requestNetatmoData() {
  try {
    return await client.getStationData(); // Library refreshes tokens close to expiry.
  } catch (err) {
    const code = Number(err.data?.error?.code);
    const rejectedToken = err.status === 401 || (err.status === 403 && code === 2);
    if (!rejectedToken) throw err;

    // The server can reject an access token before the locally estimated expiry.
    // Force a one-time refresh using the refresh token, then retry the request.
    log('Netatmo rejected access token; refreshing and retrying once.');
    const active = client.getTokens();
    if (!active.refreshToken) throw err;
    client.setTokens(active.accessToken, active.refreshToken, 0);
    return await client.getStationData();
  }
}

async function saveCurrentTokens() {
  const active = client.getTokens();
  await fs.mkdir(authInfo.netamo_tokenFileDirectory, { recursive: true });
  // Also retain the actual expiry so a restarted program can refresh on time.
  await fs.writeFile(tokenFilePath, JSON.stringify({
    accessToken: active.accessToken,
    refreshToken: active.refreshToken,
    expiresAt: active.expiration
  }), { mode: 0o600 });
}

async function readStationsWithTokens() {
  if (tokensInitialized) {
    // CRITICAL: do not call setTokens() here again. It resets the expiry timer.
    const data = await requestNetatmoData();
    await saveCurrentTokens();
    return data;
  }

  // Only on startup: try previously rotated tokens first, then initial credentials.
  const candidates = [];
  try {
    const saved = JSON.parse(await fs.readFile(tokenFilePath, 'utf8'));
    if (saved.accessToken && saved.refreshToken) {
      candidates.push({ ...saved, source: 'saved tokens' });
    }
  } catch (err) {
    if (err.code !== 'ENOENT') log(`Could not read saved tokens: ${err.message}`);
  }
  candidates.push({
    accessToken: authInfo.netamo_accessToken,
    refreshToken: authInfo.netamo_refreshToken,
    source: 'startup credentials'
  });

  let lastError;
  for (const tokens of candidates) {
    try {
      if (tokens.source === 'saved tokens') {
        // Legacy auth.json has no expiresAt: refresh immediately after restart.
        const timeRemaining = Number.isFinite(Number(tokens.expiresAt))
          ? Math.max(0, Number(tokens.expiresAt) - Date.now()) : 0;
        client.setTokens(tokens.accessToken, tokens.refreshToken, timeRemaining);
      } else {
        client.setTokens(tokens.accessToken, tokens.refreshToken);
      }
      const data = await requestNetatmoData();
      tokensInitialized = true;
      await saveCurrentTokens();
      log(`Netatmo authenticated using ${tokens.source}.`);
      return data;
    } catch (err) {
      lastError = err;
      const apiError = err.data?.error;
      log(`Netatmo ${tokens.source} failed: HTTP ${err.status ?? 'unknown'}, ` +
          `code ${apiError?.code ?? 'unknown'}, ${apiError?.message ?? err.message}`);
    }
  }
  throw lastError || new Error('No usable Netatmo tokens');
}

function uploadToWU(observations) {
  return new Promise((resolve, reject) => {
    try {
      const pws = new WundergroundPWS(
        authInfo.wundergroundStationId,
        authInfo.wundergroundUserPassword
      );
      pws.resetObservations();
      const result = pws.setObservations({ ...observations, softwaretype: 'NetatmoIndoorOutdoorAgent' });
      if (result instanceof Error) return reject(result);
      pws.sendObservations((err, success) => {
        if (err) reject(err);
        else if (success === 'success') resolve();
        else reject(new Error(`Unexpected Weather Underground response: ${String(success)}`));
      });
    } catch (err) {
      reject(err);
    }
  });
}

async function update() {
  if (busy) return log('Previous update still running; skipping overlap.');
  busy = true;
  try {
    const stationData = await readStationsWithTokens();
    const devices = stationData?.devices;
    if (!Array.isArray(devices) || devices.length === 0) throw new Error('No Netatmo weather station found.');
    const dev = devices[0]; // Same first-station behavior as the original project.
    lastNetatmoRead = new Date().toISOString();
    const obs = weatherUndergroundObservations(dev);
    if (Object.keys(obs).length === 0) {
      log('No usable readings found; not uploading empty observations.');
      return;
    }
    log('Sending fields: ' + JSON.stringify(obs));
    await uploadToWU(obs);
    lastSuccessfulUpload = new Date().toISOString();
    lastUploadError = null;
    log('Weather Underground accepted the upload.');
  } catch (err) {
    lastUploadError = err.message;
    log('ERROR: ' + err.message);
  } finally {
    busy = false;
  }
}

app.get('/health', (_req, res) => {
  res.json({
    running: true,
    lastNetatmoRead,
    lastSuccessfulUpload,
    lastUploadError,
    busy
  });
});

const missing = [
  'netamo_client_id', 'netamo_client_secret', 'netamo_accessToken',
  'netamo_refreshToken', 'wundergroundStationId', 'wundergroundUserPassword'
].filter(key => !authInfo[key] || authInfo[key].startsWith('Your'));
if (missing.length) {
  console.error('Set credentials first: ' + missing.join(', '));
  process.exit(1);
}

app.listen(PORT, () => log(`Server running on port ${PORT}; status: http://localhost:${PORT}/health`));
update();
setInterval(update, UPLOAD_INTERVAL_MS);
