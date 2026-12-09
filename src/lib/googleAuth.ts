import { initializeApp, getApps, getApp } from 'firebase/app';
import {
  getAuth,
  GoogleAuthProvider,
  onAuthStateChanged,
  signInWithPopup,
  type User,
} from 'firebase/auth';
import firebaseConfig from '../../firebase-applet-config.json';

export const GOOGLE_WORKSPACE_SCOPES = [
  'https://www.googleapis.com/auth/drive.file',
  'https://www.googleapis.com/auth/drive.metadata.readonly',
] as const;

const app = getApps().length > 0 ? getApp() : initializeApp(firebaseConfig);
const auth = getAuth(app);

const provider = new GoogleAuthProvider();
for (const scope of GOOGLE_WORKSPACE_SCOPES) {
  provider.addScope(scope);
}

let isSigningIn = false;
let cachedAccessToken: string | null = null;
let cachedUser: User | null = null;

export const initGoogleAuth = (
  onAuthSuccess?: (user: User, token: string) => void,
  onAuthFailure?: () => void
) => {
  return onAuthStateChanged(auth, (user: User | null) => {
    if (user) {
      cachedUser = user;
      if (cachedAccessToken) {
        if (onAuthSuccess) onAuthSuccess(user, cachedAccessToken);
      } else if (!isSigningIn) {
        cachedAccessToken = null;
        if (onAuthFailure) onAuthFailure();
      }
    } else {
      cachedUser = null;
      cachedAccessToken = null;
      if (onAuthFailure) onAuthFailure();
    }
  });
};

export const googleSignIn = async (): Promise<{
  user: User;
  accessToken: string;
}> => {
  try {
    isSigningIn = true;
    const result = await signInWithPopup(auth, provider);
    const credential = GoogleAuthProvider.credentialFromResult(result);
    if (!credential?.accessToken) {
      throw new Error('Gagal mendapatkan token akses Google Drive.');
    }
    cachedAccessToken = credential.accessToken;
    cachedUser = result.user;
    return { user: result.user, accessToken: cachedAccessToken };
  } finally {
    isSigningIn = false;
  }
};

export const getGoogleAccessToken = (): string | null => cachedAccessToken;
export const getGoogleUser = (): User | null => cachedUser;

export const googleSignOut = async (): Promise<void> => {
  await auth.signOut();
  cachedAccessToken = null;
  cachedUser = null;
};

export interface PickedGoogleFile {
  id: string;
  name: string;
  mimeType: string;
  url: string;
}

interface GooglePickerDocument {
  id: string;
  name: string;
  mimeType: string;
  url: string;
}

interface GooglePickerResponse {
  action: string;
  docs?: GooglePickerDocument[];
}

declare global {
  interface Window {
    gapi?: {
      load: (api: string, callback: () => void) => void;
    };
    google?: {
      picker: {
        PickerBuilder: new () => {
          addView: (view: unknown) => unknown;
          setOAuthToken: (token: string) => unknown;
          setCallback: (cb: (data: GooglePickerResponse) => void) => unknown;
          setOrigin: (origin: string) => unknown;
          setTitle: (title: string) => unknown;
          build: () => { setVisible: (visible: boolean) => void };
        };
        DocsView: new (viewId?: unknown) => {
          setIncludeFolders: (include: boolean) => unknown;
          setMimeTypes: (mimeTypes: string) => unknown;
        };
        ViewId: {
          DOCS: unknown;
        };
        Action: {
          PICKED: string;
          CANCEL: string;
        };
      };
    };
  }
}

function loadPickerLibrary(): Promise<void> {
  return new Promise((resolve, reject) => {
    if (window.google?.picker) {
      resolve();
      return;
    }
    if (!window.gapi) {
      reject(
        new Error(
          'Skrip Google Picker API belum termuat. Periksa koneksi internet dan muat ulang halaman.'
        )
      );
      return;
    }
    window.gapi.load('picker', () => {
      if (window.google?.picker) {
        resolve();
      } else {
        reject(new Error('Gagal menginisialisasi Google Picker.'));
      }
    });
  });
}

export async function openGooglePicker(options: {
  title?: string;
  mimeTypes?: string;
}): Promise<PickedGoogleFile | null> {
  const accessToken = cachedAccessToken;
  if (!accessToken) {
    throw new Error('Silakan masuk dengan Google terlebih dahulu.');
  }

  await loadPickerLibrary();
  const pickerNs = window.google!.picker;

  const pickerOrigin =
    window.location.ancestorOrigins && window.location.ancestorOrigins.length > 0
      ? window.location.ancestorOrigins[window.location.ancestorOrigins.length - 1]
      : window.location.origin;

  return new Promise((resolve) => {
    const view = new pickerNs.DocsView(pickerNs.ViewId.DOCS);
    view.setIncludeFolders(true);
    if (options.mimeTypes) {
      view.setMimeTypes(options.mimeTypes);
    }

    const builder = new pickerNs.PickerBuilder() as {
      addView: (v: unknown) => typeof builder;
      setOAuthToken: (t: string) => typeof builder;
      setCallback: (cb: (d: GooglePickerResponse) => void) => typeof builder;
      setOrigin: (o: string) => typeof builder;
      setTitle: (t: string) => typeof builder;
      build: () => { setVisible: (visible: boolean) => void };
    };

    builder
      .addView(view)
      .setOAuthToken(accessToken)
      .setOrigin(pickerOrigin)
      .setTitle(options.title || 'Pilih Berkas dari Google Drive')
      .setCallback((data: GooglePickerResponse) => {
        if (data.action === pickerNs.Action.PICKED && data.docs && data.docs[0]) {
          const doc = data.docs[0];
          resolve({
            id: doc.id,
            name: doc.name,
            mimeType: doc.mimeType,
            url: doc.url,
          });
        } else if (data.action === pickerNs.Action.CANCEL) {
          resolve(null);
        }
      });

    const picker = builder.build();
    picker.setVisible(true);
  });
}

export async function downloadDriveFileText(fileId: string): Promise<string> {
  const accessToken = cachedAccessToken;
  if (!accessToken) {
    throw new Error('Silakan masuk dengan Google terlebih dahulu.');
  }
  const res = await fetch(
    `https://www.googleapis.com/drive/v3/files/${encodeURIComponent(fileId)}?alt=media`,
    {
      headers: { Authorization: `Bearer ${accessToken}` },
    }
  );
  if (!res.ok) {
    throw new Error(`Gagal mengunduh file dari Google Drive (HTTP ${res.status}).`);
  }
  return await res.text();
}

export async function uploadJsonToGoogleDrive(
  filename: string,
  jsonContent: string
): Promise<{ id: string; name: string; webViewLink?: string }> {
  const accessToken = cachedAccessToken;
  if (!accessToken) {
    throw new Error('Silakan masuk dengan Google terlebih dahulu.');
  }

  const metadata = {
    name: filename,
    mimeType: 'application/json',
  };

  const boundary = `kw-boundary-${Date.now()}`;
  const multipartBody = [
    `--${boundary}`,
    'Content-Type: application/json; charset=UTF-8',
    '',
    JSON.stringify(metadata),
    `--${boundary}`,
    'Content-Type: application/json',
    '',
    jsonContent,
    `--${boundary}--`,
  ].join('\r\n');

  const res = await fetch(
    'https://www.googleapis.com/upload/drive/v3/files?uploadType=multipart&fields=id,name,webViewLink',
    {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${accessToken}`,
        'Content-Type': `multipart/related; boundary=${boundary}`,
      },
      body: multipartBody,
    }
  );

  if (!res.ok) {
    throw new Error(`Gagal mengunggah backup ke Google Drive (HTTP ${res.status}).`);
  }
  return (await res.json()) as { id: string; name: string; webViewLink?: string };
}
