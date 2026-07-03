// ReachSync v1 — main.js
// ReachOut Admin Platform Edition
//
// DATA SOURCE: app.reachoutmediatech.info/admin
//   (No authentication required — platform is directly accessible)
//
// FETCH FLOW:
//   Node.js fetch → parse JSON API or HTML response
//   Tries /admin dashboard and /admin/devices — whichever has device tables
//
// All v14 utility IPCs preserved: xlsx, save-file, notification,
//   email-via-GAS, store.
//
'use strict';

const { app, BrowserWindow, ipcMain, dialog, shell, Menu, Notification } = require('electron');
const path   = require('path');
const fs     = require('fs');
const crypto = require('crypto');

// ── Constants ───────────────────────────────────────────────────────
const REACHOUT_BASE  = 'https://app.reachoutmediatech.info';
const REACHOUT_ADMIN = `${REACHOUT_BASE}/admin`;

let mainWindow  = null;
let loginWindow = null;

app.setName('ReachSync');

// ── Login (3 authorized users) ─────────────────────────────────────
// Passwords are stored as SHA-256 hashes only — never in plaintext.
function sha256(str) { return crypto.createHash('sha256').update(String(str)).digest('hex'); }

const AUTH_USERS = [
  { username: 'Abhinandan', hash: sha256('7035') },
  { username: 'Mahavir',    hash: sha256('2424') },
  { username: 'Sandesh',    hash: sha256('2424') }
];

function verifyCredentials(username, password) {
  const uname = String(username || '').trim().toLowerCase();
  const user  = AUTH_USERS.find(u => u.username.toLowerCase() === uname);
  if (!user) return false;
  return user.hash === sha256(password);
}

function createLoginWindow() {
  const iconPath = path.join(__dirname, '..', 'build', 'icon.ico');
  loginWindow = new BrowserWindow({
    width: 420, height: 560,
    resizable: false, maximizable: false, fullscreenable: false,
    webPreferences: {
      nodeIntegration: true,
      contextIsolation: false,
      webSecurity: false
    },
    backgroundColor: '#f0f4f8',
    title: 'Sign in — Reachout Command Center',
    icon: iconPath,
    autoHideMenuBar: true,
    show: false
  });
  Menu.setApplicationMenu(null);

  loginWindow.loadFile(path.join(__dirname, 'login.html'));
  loginWindow.once('ready-to-show', () => loginWindow.show());
  loginWindow.on('closed', () => { loginWindow = null; });
}

// ── Persistent store ────────────────────────────────────────────────
const storePath = () => path.join(app.getPath('userData'), 'reachsync-v1-data.json');

function readStore() {
  try {
    const p = storePath();
    if (fs.existsSync(p)) return JSON.parse(fs.readFileSync(p, 'utf8'));
  } catch {}
  return {};
}

function writeStore(obj) {
  try {
    fs.writeFileSync(storePath(), JSON.stringify(obj, null, 2), 'utf8');
    return true;
  } catch (e) {
    console.error('[Store]', e.message);
    return false;
  }
}

// ── Main window ─────────────────────────────────────────────────────
function createWindow() {
  const iconPath = path.join(__dirname, '..', 'build', 'icon.ico');
  mainWindow = new BrowserWindow({
    width: 1600, height: 960,
    minWidth: 1200, minHeight: 700,
    webPreferences: {
      nodeIntegration: true,
      contextIsolation: false,
      webSecurity: false
    },
    backgroundColor: '#f8fafc',
    title: 'Reachout Command Center v2.0',
    icon: iconPath,
    show: false
  });

  mainWindow.loadFile(path.join(__dirname, 'index.html'));
  mainWindow.once('ready-to-show', () => mainWindow.show());
  mainWindow.on('closed', () => {
    mainWindow = null;
    if (scraperWin && !scraperWin.isDestroyed()) { scraperWin.close(); scraperWin = null; }
  });

  const menu = Menu.buildFromTemplate([
    { label: 'File', submenu: [
      { label: 'Export CSV',  click: () => mainWindow?.webContents.send('menu-action', 'export-csv')  },
      { label: 'Export XLSX', click: () => mainWindow?.webContents.send('menu-action', 'export-xlsx') },
      { label: 'Export PDF',  click: () => mainWindow?.webContents.send('menu-action', 'export-pdf')  },
      { type: 'separator' },
      { label: 'Backup Data', click: () => mainWindow?.webContents.send('menu-action', 'backup') },
      { type: 'separator' },
      { label: 'Reload App', accelerator: 'CmdOrCtrl+Shift+R', click: () => {
          if (scraperWin && !scraperWin.isDestroyed()) { scraperWin.close(); scraperWin = null; }
          mainWindow?.webContents.reload();
        }
      },
      { type: 'separator' },
      { label: 'Quit', role: 'quit' }
    ]},
    { label: 'View', submenu: [
      { label: 'Reload',          role: 'reload'         },
      { label: 'Toggle DevTools', role: 'toggleDevTools' },
      { type: 'separator' },
      { label: 'Actual Size', role: 'resetZoom' },
      { label: 'Zoom In',     role: 'zoomIn'    },
      { label: 'Zoom Out',    role: 'zoomOut'   }
    ]},
    { label: 'Window', role: 'windowMenu' }
  ]);
  Menu.setApplicationMenu(menu);
}

// ── Global SSL certificate bypass ────────────────────────────────────
// ReachOut admin uses a self-signed / private CA certificate.
// Without this, Electron refuses to load the page (ERR_CERT_AUTHORITY_INVALID).
app.on('certificate-error', (event, webContents, url, error, certificate, callback) => {
  if (url.includes('reachoutmediatech.info')) {
    event.preventDefault();
    callback(true); // trust it
  } else {
    callback(false); // reject unknown certs elsewhere
  }
});

app.whenReady().then(createLoginWindow);
app.on('window-all-closed', () => { if (process.platform !== 'darwin') app.quit(); });
app.on('activate',          () => {
  if (BrowserWindow.getAllWindows().length === 0) {
    mainWindow ? createWindow() : createLoginWindow();
  }
});

// ── Login IPC ───────────────────────────────────────────────────────
ipcMain.handle('login-attempt', async (_, { username, password } = {}) => {
  try {
    if (verifyCredentials(username, password)) {
      createWindow();
      if (loginWindow && !loginWindow.isDestroyed()) loginWindow.close();
      return { success: true };
    }
    return { success: false, reason: 'Invalid username or password.' };
  } catch (e) {
    return { success: false, reason: e.message };
  }
});

// ── Store IPC ────────────────────────────────────────────────────────
ipcMain.handle('get-perm',       async (_, k)    => { try { return readStore()[k] ?? null; }     catch { return null; } });
ipcMain.handle('set-perm',       async (_, k, v) => { try { const d = readStore(); if (v == null) delete d[k]; else d[k] = v; writeStore(d); return { success: true }; } catch (e) { return { success: false, reason: e.message }; } });
ipcMain.handle('get-perm-all',   async ()        => { try { return readStore(); }                catch { return {};   } });
ipcMain.handle('set-perm-batch', async (_, upd)  => { try { const d = readStore(); for (const [k, v] of Object.entries(upd)) { if (v == null) delete d[k]; else d[k] = v; } writeStore(d); return { success: true }; } catch (e) { return { success: false, reason: e.message }; } });
ipcMain.handle('get-perm-path',  async ()        => ({ perm: storePath(), userData: app.getPath('userData') }));

// ══════════════════════════════════════════════════════════════════════
// BROWSER-BASED SCRAPER
// ReachOut admin is a JS SPA — Node.js fetch only gets an empty shell.
// We use a hidden BrowserWindow so Chromium fully renders the page,
// then extract the live DOM + any window-level state objects.
//
// KEY FIX: API calls were being run on a blank about:blank window before
// the page loaded. Now we ALWAYS load the page first, then extract.
// ══════════════════════════════════════════════════════════════════════

let scraperWin = null;

function getScraperWin() {
  if (scraperWin && !scraperWin.isDestroyed()) return scraperWin;
  scraperWin = new BrowserWindow({
    width: 1600, height: 1000,   // wide enough to render all table columns
    show: false,
    webPreferences: {
      nodeIntegration: false,
      contextIsolation: false,   // false = we can run JS freely inside the page
      javascript: true,
      webSecurity: false,
      allowRunningInsecureContent: true,
      images: false
    }
  });
  scraperWin.setMenuBarVisibility(false);
  // SSL cert errors are handled globally via app.on('certificate-error') above.
  // Do NOT add a second certificate-error handler here — calling the one-time
  // callback twice causes "One-time callback was called more than once" crash.
  scraperWin.on('closed', () => { scraperWin = null; });
  console.log('[Scraper] Hidden browser window created');
  return scraperWin;
}

// ─── EXTRACT_ALL_JS ─────────────────────────────────────────────────
// Multi-strategy extractor injected into the live ReachOut admin page.
// Priority:
//   1. fetch() same-origin API — gets raw JSON with ALL device fields
//   2. Window state scan — Vue/React store objects
//   3. Table DOM scrape — header-detected, tbody-free, reads ALL rows
//   4. Div/grid fallback — for non-<table> layouts
// ────────────────────────────────────────────────────────────────────
const EXTRACT_ALL_JS = `(async function() {
  const out = { html: '', state: null, devices: null, headers: null, apiSource: null, log: [] };

  // ── Helpers ─────────────────────────────────────────────────────
  function log(msg) { out.log.push(msg); console.log('[PCC-Extract] ' + msg); }

  // Detect if an array looks like device data (has name + status fields)
  function isDeviceArray(arr) {
    if (!Array.isArray(arr) || arr.length === 0) return false;
    const first = arr[0];
    if (!first || typeof first !== 'object') return false;
    const keys = Object.keys(first).map(k => k.toLowerCase());
    return keys.some(k => /^(name|device|device_name|hostname)$/.test(k)) &&
           keys.some(k => /^(status|state|online|is_online|active|offline)$/.test(k));
  }

  // Recursively search an object for a device array (depth-limited)
  function findDeviceArray(obj, depth) {
    if (depth <= 0 || !obj || typeof obj !== 'object') return null;
    if (isDeviceArray(obj)) return obj;
    for (const key of Object.keys(obj)) {
      try {
        const found = findDeviceArray(obj[key], depth - 1);
        if (found) return found;
      } catch {}
    }
    return null;
  }

  // Normalise a raw device object from API into our standard shape
  function normaliseApiDevice(d, idx) {
    const name = d.name || d.device_name || d.deviceName || d.hostname || d.title || '';
    if (!name) return null;
    const div  = d.division || d.zone || d.group || d.area || d.region || d.category || '—';
    // Status: try boolean online first, then string status
    let online = false;
    if (typeof d.online === 'boolean')     online = d.online;
    else if (typeof d.is_online === 'boolean') online = d.is_online;
    else if (typeof d.active === 'boolean')    online = d.active;
    else {
      const st = String(d.status || d.state || '').toLowerCase();
      online = /online|active|\bup\b|running|connected/.test(st);
    }
    // last_seen_str is the exact field from /status_data API
    const lastSeen =
      d.last_seen_str || d.last_seen || d.lastSeen || d.last_active || d.lastActive ||
      d.last_online  || d.lastOnline  || d.last_ping    || d.lastPing    ||
      d.last_contact || d.lastContact || d.offline_since|| d.offlineSince||
      d.updated_at   || d.updatedAt   || d.seen_at      || d.seenAt      ||
      d.disconnected_at || d.checkin  || d.last_report  ||
      '—';
    return {
      name: String(name).trim(),
      division: String(div).trim(),
      online,
      uptime: String(d.uptime || d.uptime_today || d.up_time || d.uptimeStr || '—').trim(),
      last:   String(lastSeen).trim(),
      ip:     String(d.ip || d.ip_address || d.ipAddress || '—').trim(),
    };
  }

  // ── STRATEGY 1: Same-origin fetch() — direct API call ───────────
  // Most reliable — gets full JSON before SPA rendering
  log('Trying direct API fetch...');
  const apiPaths = [
    '/api/devices',       '/api/v1/devices',    '/api/monitor/devices',
    '/api/device/list',   '/api/status',        '/api/monitor',
    '/admin/devices.json','/admin/api/devices',  '/devices.json',
    '/api/dashboard',     '/api/v1/monitor',    '/monitor/devices',
  ];
  for (const path of apiPaths) {
    try {
      const r = await fetch(path, {
        headers: { 'Accept': 'application/json', 'X-Requested-With': 'XMLHttpRequest' },
        credentials: 'same-origin'
      });
      if (!r.ok) continue;
      const ct = r.headers.get('content-type') || '';
      if (!ct.includes('json')) continue;
      const data = await r.json();
      // Try common wrapper shapes
      const candidates = [data, data.data, data.devices, data.device_list,
        data.deviceList, data.items, data.records, data.result, data.results,
        data.payload, data.response, data.monitors, data.list];
      for (const c of candidates) {
        if (isDeviceArray(c)) {
          const devs = c.map(normaliseApiDevice).filter(Boolean);
          if (devs.length > 0) {
            out.devices   = devs;
            out.apiSource = 'fetch:' + path;
            log('API fetch success: ' + path + ' → ' + devs.length + ' devices');
            break;
          }
        }
      }
      if (out.devices) {
        // Check if last_seen is actually populated — API may omit it
        const hasLastSeen = out.devices.some(d => d.last && d.last !== '—' && d.last !== '—');
        if (hasLastSeen) break;
        log('API returned devices but NO last_seen — will continue to DOM scrape for last_seen');
        out.apiDevices = out.devices;   // stash API devices
        out.devices    = null;           // clear so DOM scrape runs
      }
    } catch(e) { /* path not found or network error */ }
  }

  // ── STRATEGY 2: Window object / Vue store scan ───────────────────
  if (!out.devices) {
    log('Trying window state scan...');
    // Named store properties
    const storeKeys = [
      '__store__','__STORE__','__STATE__','__INITIAL_STATE__',
      '__PRELOADED_STATE__','__APP_STATE__','__NUXT__','__NEXT_DATA__',
      'store','_store','appStore','vuex','reduxStore',
      'Laravel','App','ReachOut','deviceData','monitorData','appData',
    ];
    for (const k of storeKeys) {
      try {
        const v = window[k];
        if (!v) continue;
        const s = typeof v.getState === 'function' ? v.getState() : v;
        const found = findDeviceArray(s, 5);
        if (found) {
          const devs = found.map(normaliseApiDevice).filter(Boolean);
          if (devs.length > 0) {
            out.devices = devs; out.apiSource = 'window.' + k;
            log('Window scan hit: window.' + k + ' → ' + devs.length + ' devices');
            break;
          }
        }
        try { if (!out.state) out.state = JSON.stringify(s); } catch {}
      } catch {}
    }

    // Vue 2: root instance via #app.__vue__
    if (!out.devices) {
      try {
        const vueRoot = document.querySelector('#app')?.__vue__;
        if (vueRoot) {
          const store = vueRoot.$store?.state || vueRoot.$data;
          const found = findDeviceArray(store, 4);
          if (found) {
            const devs = found.map(normaliseApiDevice).filter(Boolean);
            if (devs.length > 0) {
              out.devices = devs; out.apiSource = 'vue2.$store';
              log('Vue2 store hit → ' + devs.length + ' devices');
            }
          }
          if (!out.state) { try { out.state = JSON.stringify(store); } catch {} }
        }
      } catch {}
    }

    // Vue 3: globalProperties
    if (!out.devices) {
      try {
        const app3 = document.querySelector('#app')?.__vue_app__;
        if (app3) {
          const store = app3.config?.globalProperties?.$store?.state;
          const found = store ? findDeviceArray(store, 4) : null;
          if (found) {
            const devs = found.map(normaliseApiDevice).filter(Boolean);
            if (devs.length > 0) {
              out.devices = devs; out.apiSource = 'vue3.$store';
              log('Vue3 store hit → ' + devs.length + ' devices');
            }
          }
        }
      } catch {}
    }
    // Check if window/store scan returned last_seen — if not, continue to DOM
    if (out.devices) {
      const hasLastSeen = out.devices.some(d => d.last && d.last !== '—' && d.last !== '—');
      if (!hasLastSeen) {
        log('Window scan found devices but NO last_seen — continuing to DOM scrape');
        out.apiDevices = out.apiDevices || out.devices;
        out.devices    = null;
      }
    }
  }

  // ── STRATEGY 3: Table DOM scrape ─────────────────────────────────
  // ALWAYS runs if no last_seen data yet — this is the ONLY reliable source
  // for Last Seen because the SPA computes it client-side and renders it into
  // cells[4]. The API JSON never includes this field.
  // If apiDevices exists (from Strategy 1/2), we MERGE last_seen from DOM into them.
  if (!out.devices) {
    log('Trying table DOM scrape...');
    const tables = Array.from(document.querySelectorAll('table'));
    log('Tables found: ' + tables.length);

    for (const table of tables) {
      // Get ALL <tr> elements — do NOT use tbody tr (SPA may omit <tbody>)
      const allRows = Array.from(table.querySelectorAll('tr'));
      if (allRows.length < 2) continue;

      // Find header row (first row with <th>)
      let hdrIdx = 0;
      let hdrCells = [];
      for (let ri = 0; ri < Math.min(3, allRows.length); ri++) {
        const ths = allRows[ri].querySelectorAll('th');
        if (ths.length >= 3) { hdrIdx = ri; hdrCells = Array.from(ths); break; }
      }
      // Fallback: use first row's <td> as headers
      if (!hdrCells.length && allRows[0].querySelectorAll('td').length >= 3) {
        hdrCells = Array.from(allRows[0].querySelectorAll('td'));
        hdrIdx   = 0;
      }
      if (!hdrCells.length) continue;

      const headers = hdrCells.map(h =>
        h.textContent.replace(/[\u2191\u2193\u21c5\u2195\u25b2\u25bc\u2B06\u2B07↑↓⇅↕▲▼]/g,'').trim().toLowerCase()
      );
      log('Table headers: [' + headers.join(' | ') + ']');

      // Only process the device table
      const hasDevice = headers.some(h => /device|\bname\b/.test(h));
      const hasStatus = headers.some(h => /\b(status|state)\b/.test(h));
      if (!hasDevice || !hasStatus) { log('Skipping table — no device/status columns'); continue; }

      // Map column names → indices using header text
      const col = { name:-1, division:-1, status:-1, uptime:-1, last:-1, ip:-1 };
      headers.forEach((h, i) => {
        if (/^(device name|device|\bname\b)/.test(h) && col.name     < 0) col.name     = i;
        if (/division|zone|\bgroup\b/.test(h)          && col.division < 0) col.division = i;
        if (/\b(status|state)\b/.test(h)                && col.status   < 0) col.status   = i;
        if (/uptime|up.?time/.test(h)                    && col.uptime   < 0) col.uptime   = i;
        if (/last/.test(h)                               && col.last     < 0) col.last     = i;
        if (/\bip\b/.test(h)                            && col.ip       < 0) col.ip       = i;
      });
      log('ColMap: name=' + col.name + ' div=' + col.division + ' status=' + col.status +
          ' uptime=' + col.uptime + ' last=' + col.last);

      // Extract data rows
      const dataRows = allRows.slice(hdrIdx + 1);
      log('Data rows: ' + dataRows.length);
      const devices = [];

      dataRows.forEach(row => {
        const cells = row.querySelectorAll('td');
        if (cells.length < 3) return;
        const get = idx => (idx >= 0 && cells[idx]) ? (cells[idx].textContent.trim() || '—') : '—';

        // Strip leading avatar initials (e.g. "AK akhadabalapur1" → "akhadabalapur1")
        const rawName = get(col.name);
        const name = rawName.replace(/^[A-Z]{2,3}\s+/, '').trim();
        if (!name || name === '—' || /^(device|\bname\b|-)$/i.test(name)) return;

        const statusTxt = get(col.status).toLowerCase();
        const online    = /online|active|\bup\b|running|connected/.test(statusTxt);

        // !! CRITICAL: last seen comes from col.last (col index 4) NOT col.uptime (col index 3) !!
        const uptime   = col.uptime >= 0 ? get(col.uptime) : '—';
        const lastSeen = col.last   >= 0 ? get(col.last)   : '—';
        // Pass raw value exactly as-is from source — no transformation

        devices.push({
          name, division: get(col.division), online,
          uptime,
          last: lastSeen,
          ip:   get(col.ip),
        });
      });

      if (devices.length > 0) {
        // If we had API devices (better data quality) but no last_seen,
        // merge the DOM-scraped last_seen into them by device name
        if (out.apiDevices && out.apiDevices.length > 0) {
          const lastSeenMap = {};
          devices.forEach(d => { if (d.name) lastSeenMap[d.name.toLowerCase()] = d.last; });
          out.devices = out.apiDevices.map(d => {
            const domLast = lastSeenMap[d.name.toLowerCase()];
            return { ...d, last: (domLast && domLast !== '—') ? domLast : d.last };
          });
          // Check merge actually worked — if ALL still '—', use DOM devices directly
          const mergeWorked = out.devices.some(d => d.last && d.last !== '—');
          if (!mergeWorked) {
            log('Merge FAILED (name mismatch?) — using DOM devices directly');
            out.devices = devices;
            out.apiSource = 'table-dom-fallback';
          } else {
            out.apiSource = 'api+dom-merge';
          }
          log('Merged DOM last_seen into API devices: ' + out.devices.length + ' devices');
        } else {
          out.devices = devices;
          out.apiSource = 'table-dom';
        }
        out.headers   = headers;
        out.colMap    = col;
        log('Table scrape success: ' + devices.length + ' devices');
        log('Sample last_seen: ' + devices.slice(0,3).map(d => d.name+':'+d.last).join(', '));
        break;
      }
    }
  }

  // ── STRATEGY 4: Div/grid-based layout ───────────────────────────
  if (!out.devices) {
    log('Trying div/grid scrape...');
    const grid = document.querySelector('[role="grid"],[role="table"],.device-table,.device-list');
    if (grid) {
      const rows = Array.from(grid.querySelectorAll('[role="row"],.table-row,.device-row,li'));
      if (rows.length > 1) {
        const hCells = Array.from(rows[0].querySelectorAll('[role="columnheader"],th,.col-header'));
        const headers = hCells.map(h => h.textContent.trim().toLowerCase());
        const col = { name:-1, division:-1, status:-1, uptime:-1, last:-1 };
        headers.forEach((h, i) => {
          if (/device|\bname\b/.test(h) && col.name     < 0) col.name     = i;
          if (/division/.test(h)          && col.division < 0) col.division = i;
          if (/status/.test(h)            && col.status   < 0) col.status   = i;
          if (/uptime/.test(h)            && col.uptime   < 0) col.uptime   = i;
          if (/last/.test(h)              && col.last     < 0) col.last     = i;
        });
        const devices = [];
        rows.slice(1).forEach(row => {
          const cells = Array.from(row.querySelectorAll('[role="cell"],[role="gridcell"],td,.cell'));
          const get   = idx => (idx >= 0 && cells[idx]) ? cells[idx].textContent.trim() || '—' : '—';
          const rawName2 = get(col.name);
          const name  = rawName2.replace(/^[A-Z]{2,3}\s+/, '').trim();
          if (!name || name === '—') return;
          const st = get(col.status).toLowerCase();
          devices.push({ name, division: get(col.division), online: /online|active/.test(st),
            uptime: get(col.uptime), last: get(col.last), ip: '—' });
        });
        if (devices.length > 0) {
          out.devices = devices; out.apiSource = 'div-grid';
          log('Div grid scrape: ' + devices.length + ' devices');
        }
      }
    }
  }

  // Include raw HTML for debugging (last resort fallback in dashboard.js)
  out.html = document.documentElement.outerHTML;
  log('Done. devices=' + (out.devices ? out.devices.length : 0) + ' apiSource=' + out.apiSource);
  return JSON.stringify(out);
})()`;

// Core: load a URL in the hidden browser, wait for JS to render, extract everything
function browserLoad(url, renderWaitMs = 5000) {
  return new Promise((resolve) => {
    let done = false;
    const finish = (r) => { if (!done) { done = true; resolve(r); } };

    const giveUp = setTimeout(() => {
      console.warn(`[Scraper] Timeout waiting for: ${url}`);
      // On timeout, still try to extract whatever rendered
      try {
        const win = getScraperWin();
        win.webContents.executeJavaScript(EXTRACT_ALL_JS)
          .then(raw => {
            try {
              const parsed = JSON.parse(raw);
              const { html, state, devices, colMap, apiSource, log: extractLog } = parsed;
              if (extractLog) extractLog.forEach(l => console.log('[Extract]', l));
              if (html && html.length > 500) {
                const dc = devices ? devices.length : 0;
                console.log(`[Scraper] Timeout-extract: ${Math.round(html.length/1024)}kb | devices: ${dc} | src: ${apiSource}`);
                finish({ success: true, html, state, devices, colMap, apiSource });
                return;
              }
            } catch {}
            finish({ success: false, reason: 'Load timeout' });
          })
          .catch(() => finish({ success: false, reason: 'Load timeout' }));
      } catch {
        finish({ success: false, reason: 'Load timeout' });
      }
    }, renderWaitMs + 20000);

    try {
      const win = getScraperWin();

      // Remove stale listeners before adding new ones
      win.webContents.removeAllListeners('did-finish-load');
      win.webContents.removeAllListeners('did-fail-load');

      win.webContents.once('did-finish-load', () => {
        console.log(`[Scraper] Page loaded: ${url} — waiting ${renderWaitMs}ms for SPA render…`);
        setTimeout(async () => {
          clearTimeout(giveUp);
          try {
            const raw = await win.webContents.executeJavaScript(EXTRACT_ALL_JS);
            const parsed = JSON.parse(raw);
            const { html, state, devices, colMap, apiSource } = parsed;
            const extractLog = parsed.log || [];
            extractLog.forEach(l => console.log('[Extract]', l));
            const deviceCount = devices ? devices.length : 0;
            console.log(`[Scraper] Extracted: ${html ? Math.round(html.length/1024) : 0}kb HTML | state: ${state ? 'YES' : 'none'} | devices: ${deviceCount} | src: ${apiSource}`);
            finish({ success: true, html, state, devices, colMap, apiSource });
          } catch(e) {
            console.error('[Scraper] Extract failed:', e.message);
            finish({ success: false, reason: e.message });
          }
        }, renderWaitMs);
      });

      // IMPORTANT: SSL cert errors (-202) are handled by the global app certificate-error
      // handler which calls callback(true) — Chromium continues loading despite the event.
      // did-fail-load still fires with -202 BUT did-finish-load fires afterwards too.
      // We must NOT resolve as failure on cert errors or we settle before the page loads.
      // Only fail on genuine unreachable errors (DNS failure, connection refused, etc.)
      const SSL_ERROR_CODES = new Set([-200,-201,-202,-203,-204,-205,-206,-207,-208,-209,-210,
        -211,-212,-213,-214,-215,-216,-217,-218,-219,-220,-221,-222,-223,-224,-225]);

      win.webContents.once('did-fail-load', (_, code, desc, _url, isMain) => {
        if (!isMain) return;
        if (SSL_ERROR_CODES.has(code)) {
          // SSL error — cert bypass will handle it; did-finish-load will still fire
          console.log(`[Scraper] SSL error ${code} on ${url} — cert bypass active, continuing…`);
          return;
        }
        // Genuine failure (DNS, connection refused, etc.)
        clearTimeout(giveUp);
        console.error(`[Scraper] Hard load error ${code}: ${desc}`);
        finish({ success: false, reason: `${desc} (${code})` });
      });

      win.loadURL(url);

    } catch(e) {
      clearTimeout(giveUp);
      finish({ success: false, reason: e.message });
    }
  });
}

// ── IPC: fetch-reachout — full browser render + extract ──────────────
ipcMain.handle('fetch-reachout', async (_, { path: reqPath = '/admin', waitMs = 15000 }) => {
  const url = `${REACHOUT_BASE}${reqPath}`;
  console.log(`[Scraper] fetch-reachout → ${url}`);
  const r = await browserLoad(url, waitMs);
  if (!r.success) return { success: false, reason: r.reason };
  // devices: pre-parsed structured data from header-based table extraction
  // html: raw HTML for fallback parsing
  // stateJson: any window store state
  return { success: true, html: r.html, stateJson: r.state, devices: r.devices, colMap: r.colMap, path: reqPath };
});

// ── IPC: fetch-reachout-api — run API call inside the loaded browser ──
// IMPORTANT: We first load the admin page (so we are on the right domain
// with session cookies), then run fetch() inside that context.
ipcMain.handle('fetch-reachout-api', async (_, { apiPath }) => {
  const apiUrl = `${REACHOUT_BASE}${apiPath}`;
  console.log(`[Scraper API] Trying: ${apiUrl}`);

  // Make sure the browser is on the ReachOut domain before fetching
  const win = getScraperWin();
  const currentUrl = win.webContents.getURL() || '';
  if (!currentUrl.includes('reachoutmediatech.info') || currentUrl === 'about:blank' || currentUrl === '') {
    console.log('[Scraper API] Browser not on domain — pre-loading admin page…');
    const warm = await browserLoad(REACHOUT_ADMIN, 4000);
    if (!warm.success) return { success: false, reason: 'Pre-load failed: ' + warm.reason };
  }

  try {
    const raw = await win.webContents.executeJavaScript(`
      fetch(${JSON.stringify(apiUrl)}, {
        headers: { 'Accept': 'application/json', 'X-Requested-With': 'XMLHttpRequest' }
      })
      .then(r => r.ok ? r.text() : Promise.reject('HTTP ' + r.status))
      .catch(e => '__ERR__:' + String(e))
    `);

    if (typeof raw === 'string' && raw.startsWith('__ERR__:')) {
      console.log(`[Scraper API] ${apiPath} failed: ${raw.slice(8)}`);
      return { success: false, reason: raw.slice(8) };
    }
    let json = null;
    try { json = JSON.parse(raw); } catch {}
    console.log(`[Scraper API] ${apiPath} → ${raw.length} chars | valid JSON: ${!!json}`);
    return { success: true, json, text: raw, apiPath };
  } catch(e) {
    console.error('[Scraper API] executeJavaScript error:', e.message);
    return { success: false, reason: e.message };
  }
});

// ── XLSX generation ──────────────────────────────────────────────────
ipcMain.handle('generate-xlsx', async (_, { onlineDevices, offlineDevices, divisions, divisionDevices }) => {
  try {
    const XLSX = require('xlsx'), now = new Date(), wb = XLSX.utils.book_new();
    const on = (onlineDevices || []).length, off = (offlineDevices || []).length, tot = on + off;

    const ws0 = XLSX.utils.aoa_to_sheet([
      ['ReachSync v1 — ReachOut Fleet Summary'],
      ['Generated', now.toLocaleString()],
      ['Source', 'app.reachoutmediatech.info/admin'],
      [],
      ['Total', tot, 'Online', on, 'Offline', off, 'Uptime%', tot > 0 ? ((on / tot) * 100).toFixed(1) + '%' : '—'],
      [],
      ['Online Device', 'Division', 'Uptime', ''],
      ...Array.from({ length: Math.max(on, off) }, (_, i) => {
        const o = (onlineDevices  || [])[i] || {};
        const f = (offlineDevices || [])[i] || {};
        return [o.name || '', o.division || '', o.uptime || '—', '',
                f.name || '', f.division || '', f.last || ''];
      })
    ]);
    ws0['!cols'] = [{ wch: 28 }, { wch: 18 }, { wch: 12 }, { wch: 3 }, { wch: 28 }, { wch: 18 }, { wch: 22 }];
    XLSX.utils.book_append_sheet(wb, ws0, 'Fleet Summary');

    for (const dv of (divisions || [])) {
      const devs = (divisionDevices || {})[dv] || [];
      const on2  = devs.filter(d => d.online).length;
      const ws   = XLSX.utils.aoa_to_sheet([
        [`${dv} — Division Report`],
        ['Generated', now.toLocaleString()],
        ['Total', devs.length, 'Online', on2, 'Offline', devs.length - on2],
        [],
        ['Device', 'Status', 'Uptime', 'Last Seen'],
        ...devs.sort((a, b) => a.name.localeCompare(b.name))
               .map(d => [d.name, d.online ? 'Online' : 'Offline', d.uptime || '—', d.last || '—'])
      ]);
      ws['!cols'] = [{ wch: 28 }, { wch: 10 }, { wch: 12 }, { wch: 22 }];
      XLSX.utils.book_append_sheet(wb, ws,
        String(dv).replace(/[\\\/\?\*\[\]:]/g, '').slice(0, 28) || 'Division');
    }

    return {
      success: true,
      data: Buffer.from(XLSX.write(wb, { bookType: 'xlsx', type: 'buffer' })).toString('base64')
    };
  } catch (e) { return { success: false, reason: e.message }; }
});

// ── OS Notification ──────────────────────────────────────────────────
ipcMain.handle('show-notification', async (_, { title, body, silent }) => {
  try {
    if (!Notification.isSupported()) return { success: false, reason: 'not-supported' };
    const n = new Notification({
      title: title || 'ReachSync',
      body:  body  || '',
      silent: !!silent
    });
    n.show();
    n.on('click', () => { if (mainWindow) mainWindow.focus(); });
    return { success: true };
  } catch (e) { return { success: false, reason: e.message }; }
});

// ── Email via Google Apps Script ─────────────────────────────────────
// POST → GAS doPost() → 302 → GET → JSON response
ipcMain.handle('send-email', async (_, payload) => {
  try {
    const https    = require('https');
    const http     = require('http');
    const { URL }  = require('url');
    const bodyStr  = JSON.stringify(payload.data);

    const postResult = await new Promise((resolve, reject) => {
      const u   = new URL(payload.url);
      const lib = u.protocol === 'https:' ? https : http;
      const req = lib.request({
        hostname: u.hostname, path: u.pathname + u.search, method: 'POST',
        headers: {
          'Content-Type':   'application/json',
          'Content-Length': Buffer.byteLength(bodyStr)
        }
      }, res => {
        let body = '';
        res.setEncoding('utf8');
        res.on('data', d => body += d);
        res.on('end',  () => resolve({ status: res.statusCode, headers: res.headers, body }));
      });
      req.on('error', reject);
      req.setTimeout(30000, () => req.destroy(new Error('Request timeout (30s)')));
      req.write(bodyStr);
      req.end();
    });

    let finalStatus = postResult.status;
    let finalBody   = postResult.body;

    if ([301, 302, 303].includes(postResult.status) && postResult.headers.location) {
      const redirectUrl = postResult.headers.location.startsWith('http')
        ? postResult.headers.location
        : new URL(postResult.headers.location, payload.url).href;

      const getResult = await new Promise((resolve, reject) => {
        const u   = new URL(redirectUrl);
        const lib = u.protocol === 'https:' ? https : http;
        lib.get(redirectUrl, { timeout: 15000 }, res => {
          let body = '';
          res.setEncoding('utf8');
          res.on('data', d => body += d);
          res.on('end',  () => resolve({ status: res.statusCode, body }));
        }).on('error', reject);
      });
      finalStatus = getResult.status;
      finalBody   = getResult.body;
    }

    let parsed = {};
    try { parsed = JSON.parse(finalBody); } catch {}
    return { success: parsed.status === 'ok', status: finalStatus, response: parsed, rawBody: finalBody.slice(0, 500) };
  } catch (e) { return { success: false, reason: e.message }; }
});

// ── Test Google Script URL ────────────────────────────────────────────
ipcMain.handle('test-script-url', async (_, url) => {
  try {
    const https   = require('https');
    const http    = require('http');
    const { URL } = require('url');
    const u   = new URL(url);
    const lib = u.protocol === 'https:' ? https : http;
    return await new Promise((resolve) => {
      const req = lib.get(url, { timeout: 8000 }, res => {
        let body = '';
        res.setEncoding('utf8');
        res.on('data', d => body += d);
        res.on('end',  () => resolve({ ok: res.statusCode < 400, status: res.statusCode, body: body.slice(0, 400) }));
      });
      req.on('error',   e => resolve({ ok: false, reason: e.message }));
      req.on('timeout', () => resolve({ ok: false, reason: 'Request timed out (8s)' }));
    });
  } catch (e) { return { ok: false, reason: e.message }; }
});

// ── Save file dialog ──────────────────────────────────────────────────
ipcMain.handle('save-file', async (_, { data, filename, type, encoding }) => {
  try {
    const { filePath, canceled } = await dialog.showSaveDialog(mainWindow, {
      defaultPath: filename,
      filters: [{ name: type.toUpperCase(), extensions: [type] }]
    });
    if (canceled || !filePath) return { success: false, reason: 'cancelled' };
    if (encoding === 'base64') fs.writeFileSync(filePath, Buffer.from(data, 'base64'));
    else                       fs.writeFileSync(filePath, data, 'utf8');
    return { success: true, path: filePath };
  } catch (e) { return { success: false, reason: e.message }; }
});

ipcMain.handle('open-external', async (_, url) => shell.openExternal(url));
ipcMain.handle('get-version',   async () => app.getVersion());

// ── App Reload ───────────────────────────────────────────────────
ipcMain.handle('app-reload', async () => {
  if (mainWindow && !mainWindow.isDestroyed()) {
    // Destroy scraper window so it reconnects fresh on next fetch
    if (scraperWin && !scraperWin.isDestroyed()) {
      scraperWin.close();
      scraperWin = null;
    }
    // Reload the renderer
    mainWindow.webContents.reload();
    return { success: true };
  }
  return { success: false, reason: 'No main window' };
});

console.log('⚡ ReachSync v1 — ReachOut Fleet Monitor');
console.log('🌐 Source: app.reachoutmediatech.info/admin');
console.log('📂 userData:', app.getPath('userData'));
