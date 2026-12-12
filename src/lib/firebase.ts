import { initializeApp } from 'firebase/app';
import {
  getAuth,
  GoogleAuthProvider,
  onAuthStateChanged,
  signInWithPopup,
  signOut,
  type User,
} from 'firebase/auth';
import {
  collection,
  doc,
  getDocFromServer,
  getDocs,
  getFirestore,
  query,
  setDoc,
  where,
  writeBatch,
} from 'firebase/firestore';
import firebaseConfig from '../../firebase-applet-config.json';
import type { SipasState } from '../types/sipas';

export const WORKSPACE_SCOPES = [
  'https://www.googleapis.com/auth/spreadsheets',
  'https://www.googleapis.com/auth/drive.file',
  'https://www.googleapis.com/auth/calendar.events',
  'https://www.googleapis.com/auth/chat.spaces.readonly',
  'https://www.googleapis.com/auth/chat.messages.create',
];

const app = initializeApp(firebaseConfig);
const databaseId =
  (firebaseConfig as { firestoreDatabaseId?: string }).firestoreDatabaseId ||
  'ai-studio-f1cd77b2-0303-4e39-a953-6fdf4c44f024';
export const db = getFirestore(app, databaseId);
export const auth = getAuth(app);

const provider = new GoogleAuthProvider();
for (const scope of WORKSPACE_SCOPES) {
  provider.addScope(scope);
}
provider.setCustomParameters({ prompt: 'select_account' });

// In-memory access token cache (never stored in localStorage/sessionStorage)
let cachedAccessToken: string | null = null;
let isSigningIn = false;

export enum OperationType {
  CREATE = 'create',
  UPDATE = 'update',
  DELETE = 'delete',
  LIST = 'list',
  GET = 'get',
  WRITE = 'write',
}

export interface FirestoreErrorInfo {
  error: string;
  operationType: OperationType;
  path: string | null;
  authInfo: {
    userId?: string | null;
    email?: string | null;
    emailVerified?: boolean | null;
    isAnonymous?: boolean | null;
    tenantId?: string | null;
    providerInfo?: {
      providerId?: string | null;
      email?: string | null;
    }[];
  };
}

export function handleFirestoreError(
  error: unknown,
  operationType: OperationType,
  path: string | null
): never {
  const errInfo: FirestoreErrorInfo = {
    error: error instanceof Error ? error.message : String(error),
    authInfo: {
      userId: auth.currentUser?.uid,
      email: auth.currentUser?.email,
      emailVerified: auth.currentUser?.emailVerified,
      isAnonymous: auth.currentUser?.isAnonymous,
      tenantId: auth.currentUser?.tenantId,
      providerInfo:
        auth.currentUser?.providerData?.map((p) => ({
          providerId: p.providerId,
          email: p.email,
        })) || [],
    },
    operationType,
    path,
  };
  console.error('Firestore Error: ', JSON.stringify(errInfo));
  throw new Error(JSON.stringify(errInfo));
}

async function testConnection() {
  try {
    await getDocFromServer(doc(db, 'test', 'connection'));
  } catch (error) {
    if (error instanceof Error && error.message.includes('the client is offline')) {
      console.error('Please check your Firebase configuration.');
    }
  }
}
void testConnection();

export function subscribeAuthState(
  onUserChange: (user: User | null, accessToken: string | null) => void
) {
  return onAuthStateChanged(auth, (user) => {
    if (!user && !isSigningIn) {
      cachedAccessToken = null;
    }
    onUserChange(user, user ? cachedAccessToken : null);
  });
}

export async function signInWithGoogleWorkspace(): Promise<{
  user: User;
  accessToken: string | null;
}> {
  try {
    isSigningIn = true;
    const result = await signInWithPopup(auth, provider);
    const credential = GoogleAuthProvider.credentialFromResult(result);
    cachedAccessToken = credential?.accessToken ?? null;
    return { user: result.user, accessToken: cachedAccessToken };
  } finally {
    isSigningIn = false;
  }
}

export function getInMemoryAccessToken(): string | null {
  return cachedAccessToken;
}

export async function signOutGoogle(): Promise<void> {
  cachedAccessToken = null;
  await signOut(auth);
}

function clampStr(value: string | undefined, maxLen: number): string {
  return (value ?? '').slice(0, maxLen);
}

function safeDocId(raw: string): string {
  const cleaned = raw.replace(/[^a-zA-Z0-9_-]/g, '_').slice(0, 120);
  return cleaned || `doc_${Date.now()}`;
}

export async function syncStateToFirestore(state: SipasState, uid: string): Promise<number> {
  const nowIso = new Date().toISOString().slice(0, 19);
  const batch = writeBatch(db);
  let opCount = 0;

  // 1. pengguna
  for (const u of state.pengguna.slice(0, 40)) {
    const id = safeDocId(`${uid}_${u.id}`);
    batch.set(doc(db, 'pengguna', id), {
      ownerId: uid,
      username: clampStr(u.username || 'user', 64),
      namaLengkap: clampStr(u.namaLengkap || 'Pengguna', 120),
      role: u.role,
      statusAktif: Boolean(u.statusAktif),
      ...(u.linkedId ? { linkedId: clampStr(u.linkedId, 64) } : {}),
      updatedAt: nowIso,
    });
    opCount++;
  }

  // 2. kelas
  for (const k of state.kelas.slice(0, 30)) {
    const id = safeDocId(`${uid}_${k.id}`);
    const wali = state.guru.find((g) => g.id === k.idWaliKelas);
    batch.set(doc(db, 'kelas', id), {
      ownerId: uid,
      namaKelas: clampStr(k.namaKelas, 50),
      tingkat: clampStr(k.tingkat, 20),
      idWaliKelas: clampStr(k.idWaliKelas, 64),
      ...(wali ? { namaWaliKelas: clampStr(wali.namaGuru, 120) } : {}),
      updatedAt: nowIso,
    });
    opCount++;
  }

  // 3. siswa
  for (const s of state.siswa.slice(0, 80)) {
    const id = safeDocId(`${uid}_${s.id}`);
    const nisnDigits = s.nisn.replace(/\D/g, '') || '0000';
    const foto = s.fotoCutoutUrl || s.fotoUrl;
    batch.set(doc(db, 'siswa', id), {
      ownerId: uid,
      nisn: clampStr(nisnDigits, 20),
      namaSiswa: clampStr(s.namaSiswa, 120),
      jenisKelamin: s.jenisKelamin,
      idKelas: clampStr(s.idKelas, 64),
      kodeQr: clampStr(s.kodeQr.replace(/[^a-zA-Z0-9_-]/g, '-'), 64),
      noWaOrtu: clampStr(s.noWaOrtu, 20),
      ...(foto && foto.length <= 350000 ? { fotoUrl: foto } : {}),
      updatedAt: nowIso,
    });
    opCount++;
  }

  // 4. jadwal
  for (const j of state.jadwal.slice(0, 40)) {
    const id = safeDocId(`${uid}_${j.id}`);
    batch.set(doc(db, 'jadwal', id), {
      ownerId: uid,
      idKelas: clampStr(j.idKelas, 64),
      hari: j.hari,
      jamMulai: j.jamMulai,
      jamSelesai: j.jamSelesai,
      mataPelajaran: clampStr(j.mataPelajaran, 80),
      namaGuru: clampStr(j.namaGuru, 120),
      ruang: clampStr(j.ruang, 40),
    });
    opCount++;
  }

  // 5. kehadiran (latest 100)
  for (const a of state.absensi.slice(0, 100)) {
    const id = safeDocId(`${uid}_${a.id}`);
    batch.set(doc(db, 'kehadiran', id), {
      ownerId: uid,
      idSiswa: clampStr(a.idSiswa, 64),
      idTa: clampStr(a.idTa, 64),
      tanggal: a.tanggal,
      ...(a.jamMasuk ? { jamMasuk: clampStr(a.jamMasuk, 10) } : {}),
      ...(a.jamPulang ? { jamPulang: clampStr(a.jamPulang, 10) } : {}),
      status: a.status,
      metodeAbsen: a.metodeAbsen,
      ...(a.keterangan ? { keterangan: clampStr(a.keterangan, 300) } : {}),
      ...(typeof a.lat === 'number' ? { lat: a.lat } : {}),
      ...(typeof a.lng === 'number' ? { lng: a.lng } : {}),
    });
    opCount++;
  }

  // 6. tugas
  for (const t of state.tugas.slice(0, 30)) {
    const id = safeDocId(`${uid}_${t.id}`);
    batch.set(doc(db, 'tugas', id), {
      ownerId: uid,
      idKelas: clampStr(t.idKelas, 64),
      judul: clampStr(t.judul, 140),
      mataPelajaran: clampStr(t.mataPelajaran, 80),
      deskripsi: clampStr(t.deskripsi, 1000),
      tenggat: t.tenggat,
      namaGuru: clampStr(t.namaGuru, 120),
    });
    opCount++;
  }

  // 7. pengajuan
  for (const p of state.pengajuan.slice(0, 40)) {
    const id = safeDocId(`${uid}_${p.id}`);
    batch.set(doc(db, 'pengajuan', id), {
      ownerId: uid,
      idTugas: clampStr(p.idTugas, 64),
      idSiswa: clampStr(p.idSiswa, 64),
      catatan: clampStr(p.catatan, 500),
      ...(p.tautan ? { tautan: clampStr(p.tautan, 300) } : {}),
      status: p.status,
      ...(typeof p.nilai === 'number' ? { nilai: Math.max(0, Math.min(100, p.nilai)) } : {}),
      waktuKumpul: clampStr(p.waktuKumpul, 40),
    });
    opCount++;
  }

  // 8. permintaan_cuti
  for (const c of state.permintaanCuti.slice(0, 40)) {
    const id = safeDocId(`${uid}_${c.id}`);
    batch.set(doc(db, 'permintaan_cuti', id), {
      ownerId: uid,
      idSiswa: clampStr(c.idSiswa, 64),
      tanggal: c.tanggal,
      jenis: c.jenis,
      alasan: clampStr(c.alasan, 400),
      ...(c.buktiUrl && c.buktiUrl.length <= 350000 ? { buktiUrl: c.buktiUrl } : {}),
      statusVerifikasi: c.statusVerifikasi,
      ...(c.diverifikasiOleh ? { diverifikasiOleh: clampStr(c.diverifikasiOleh, 120) } : {}),
    });
    opCount++;
  }

  // 9. pengumuman
  for (const ann of state.pengumuman.slice(0, 20)) {
    const id = safeDocId(`${uid}_${ann.id}`);
    batch.set(doc(db, 'pengumuman', id), {
      ownerId: uid,
      ...(ann.idKelas ? { idKelas: clampStr(ann.idKelas, 64) } : {}),
      judul: clampStr(ann.judul, 140),
      isi: clampStr(ann.isi, 1500),
      targetRole: ann.targetRole,
      penulis: clampStr(ann.penulis, 120),
      tanggal: ann.tanggal,
    });
    opCount++;
  }

  // 10. obrolan_orang_tua
  for (const msg of state.obrolanOrangTua.slice(0, 40)) {
    const id = safeDocId(`${uid}_${msg.id}`);
    batch.set(doc(db, 'obrolan_orang_tua', id), {
      ownerId: uid,
      idSiswa: clampStr(msg.idSiswa, 64),
      ...(msg.idKelas ? { idKelas: clampStr(msg.idKelas, 64) } : {}),
      pengirim: clampStr(msg.pengirim, 120),
      peranPengirim: msg.peranPengirim,
      pesan: clampStr(msg.pesan, 600),
      waktu: clampStr(msg.waktu, 40),
    });
    opCount++;
  }

  // 11. log_pemberitahuan
  for (const lg of state.logPemberitahuan.slice(0, 40)) {
    const id = safeDocId(`${uid}_${lg.id}`);
    batch.set(doc(db, 'log_pemberitahuan', id), {
      ownerId: uid,
      idSiswa: clampStr(lg.idSiswa, 64),
      tujuanWa: clampStr(lg.tujuanWa, 24),
      pesan: clampStr(lg.pesan, 600),
      kanal: lg.kanal,
      statusKirim: lg.statusKirim,
      waktu: clampStr(lg.waktu, 40),
    });
    opCount++;
  }

  try {
    await batch.commit();
    await setDoc(doc(db, 'pengaturan', safeDocId(`${uid}_school`)), {
      ownerId: uid,
      namaSekolah: clampStr(state.pengaturan.namaSekolah, 140),
      alamatSekolah: clampStr(state.pengaturan.alamatSekolah, 250),
      kepalaSekolah: clampStr(state.pengaturan.cardDesign.kepalaSekolah, 120),
      nipKepalaSekolah: clampStr(state.pengaturan.cardDesign.nipKepalaSekolah, 40),
      latSekolah: state.pengaturan.latSekolah,
      lngSekolah: state.pengaturan.lngSekolah,
      radiusMeter: Math.max(20, Math.min(5000, state.pengaturan.radiusMeter)),
      updatedAt: nowIso,
    });
    opCount++;
    return opCount;
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, 'sipas_batch_sync');
  }
}

export async function checkCloudRecordCount(uid: string): Promise<number> {
  try {
    const q = query(collection(db, 'siswa'), where('ownerId', '==', uid));
    const snap = await getDocs(q);
    return snap.size;
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, 'siswa');
  }
}
