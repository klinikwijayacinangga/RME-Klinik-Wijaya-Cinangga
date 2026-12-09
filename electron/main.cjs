const { app, BrowserWindow, Menu, shell, dialog } = require('electron');
const fs = require('node:fs');
const http = require('node:http');
const os = require('node:os');
const path = require('node:path');
const { pathToFileURL } = require('node:url');

const PORT = Number(process.env.PORT) || 3000;
let mainWindow = null;

app.setName('Klinik Wijaya');
if (process.platform === 'linux') {
  app.commandLine.appendSwitch('no-sandbox');
}

function getLocalLanIp() {
  const interfaces = os.networkInterfaces();
  for (const name of Object.keys(interfaces)) {
    for (const iface of interfaces[name] || []) {
      if (iface.family === 'IPv4' && !iface.internal) {
        return iface.address;
      }
    }
  }
  return '127.0.0.1';
}

function waitForServer(url, retries = 40) {
  return new Promise((resolve, reject) => {
    let attempts = 0;
    const ping = () => {
      attempts += 1;
      const req = http.get(url, (res) => {
        res.resume();
        resolve();
      });
      req.on('error', () => {
        if (attempts >= retries) {
          reject(new Error('Server Klinik Wijaya tidak merespons tepat waktu.'));
          return;
        }
        setTimeout(ping, 250);
      });
    };
    ping();
  });
}

async function startEmbeddedBackend() {
  const appRoot = path.resolve(__dirname, '..');
  const dataDir = path.join(app.getPath('userData'), 'data');

  process.env.NODE_ENV = 'production';
  process.env.PORT = String(PORT);
  process.env.KLINIK_APP_ROOT = appRoot;
  process.env.KLINIK_DATA_DIR = dataDir;

  const bundledServer = path.join(appRoot, 'dist-server', 'server.mjs');
  if (!fs.existsSync(bundledServer)) {
    throw new Error(
      'Berkas server produksi (dist-server/server.mjs) tidak ditemukan. Jalankan npm run build terlebih dahulu.'
    );
  }

  await import(pathToFileURL(bundledServer).href);
  await waitForServer(`http://127.0.0.1:${PORT}/api/auth/status`);
}

function buildAppMenu() {
  const lanIp = getLocalLanIp();
  const dataDir = path.join(app.getPath('userData'), 'data');

  const template = [
    {
      label: 'Klinik Wijaya',
      submenu: [
        {
          label: 'Buka Portal Daftar Online',
          click: () => {
            if (mainWindow) {
              mainWindow.loadURL(`http://localhost:${PORT}/?portal=online`);
            }
          },
        },
        {
          label: 'Kembali ke Workstation Utama',
          click: () => {
            if (mainWindow) {
              mainWindow.loadURL(`http://localhost:${PORT}/`);
            }
          },
        },
        { type: 'separator' },
        {
          label: 'Buka Folder Database & Backup',
          click: () => {
            shell.openPath(dataDir);
          },
        },
        {
          label: 'Info Alamat Server Jaringan (Multi-PC)',
          click: () => {
            dialog.showMessageBox(mainWindow, {
              type: 'info',
              title: 'Alamat Server Multi-PC Klinik Wijaya',
              message: `Server aktif di jaringan lokal:\nhttp://${lanIp}:${PORT}`,
              detail:
                `Buka alamat di atas pada browser Chrome/Edge di PC Klien (Dokter, Perawat, atau Loket).\n\nLokasi data rekam medis:\n${dataDir}`,
            });
          },
        },
        { type: 'separator' },
        { role: 'quit', label: 'Keluar' },
      ],
    },
    {
      label: 'Tampilan',
      submenu: [
        { role: 'reload', label: 'Muat Ulang' },
        { role: 'togglefullscreen', label: 'Layar Penuh' },
        { role: 'toggleDevTools', label: 'Alat Pengembang' },
      ],
    },
  ];

  Menu.setApplicationMenu(Menu.buildFromTemplate(template));
}

function createMainWindow() {
  const pngIconPath = path.join(__dirname, 'icon.png');
  const jpgIconPath = path.join(
    __dirname,
    '..',
    'dist',
    'src',
    'assets',
    'images',
    'klinik_wijaya_emblem_1796218543093.jpg'
  );
  const iconPath = fs.existsSync(pngIconPath)
    ? pngIconPath
    : fs.existsSync(jpgIconPath)
      ? jpgIconPath
      : undefined;

  mainWindow = new BrowserWindow({
    width: 1380,
    height: 860,
    minWidth: 1024,
    minHeight: 680,
    title: 'Klinik Wijaya — Sistem Rekam Medis & SATUSEHAT',
    icon: iconPath,
    backgroundColor: '#091520',
    webPreferences: {
      contextIsolation: true,
      nodeIntegration: false,
    },
  });

  mainWindow.loadURL(`http://localhost:${PORT}/`);

  mainWindow.webContents.setWindowOpenHandler(({ url }) => {
    if (
      url.startsWith('https://accounts.google.com') ||
      url.includes('firebaseapp.com/__/auth')
    ) {
      return { action: 'allow' };
    }
    if (url.startsWith('https://')) {
      shell.openExternal(url);
      return { action: 'deny' };
    }
    return { action: 'deny' };
  });

  mainWindow.on('closed', () => {
    mainWindow = null;
  });
}

const gotLock = app.requestSingleInstanceLock();
if (!gotLock) {
  app.quit();
} else {
  app.on('second-instance', () => {
    if (mainWindow) {
      if (mainWindow.isMinimized()) mainWindow.restore();
      mainWindow.focus();
    }
  });

  app.whenReady().then(async () => {
    try {
      await startEmbeddedBackend();
      buildAppMenu();
      createMainWindow();
    } catch (err) {
      dialog.showErrorBox(
        'Gagal Memulai Klinik Wijaya',
        err instanceof Error ? err.message : String(err)
      );
      app.quit();
    }
  });

  app.on('window-all-closed', () => {
    if (process.platform !== 'darwin') {
      app.quit();
    }
  });
}
