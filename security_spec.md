# SIPAS Security Specification (Phase 0)

## 1. Data Invariants
1. Every document across all SIPAS Firestore collections (`pengguna`, `kelas`, `siswa`, `jadwal`, `kehadiran`, `tugas`, `pengajuan`, `permintaan_cuti`, `pengumuman`, `obrolan_orang_tua`, `pengaturan`, `log_pemberitahuan`) MUST carry an `ownerId` string matching `request.auth.uid` on creation and remaining immutable on update (`incoming().ownerId == existing().ownerId`).
2. Every write operation requires an authenticated user with a verified email (`request.auth != null && request.auth.token.email_verified == true`).
3. Every single-document target (`get`, `create`, `update`, `delete`) enforces `isValidId(docId)` (`^[a-zA-Z0-9_\-]+$`, max 128 chars).
4. `list` queries are strictly constrained to `resource.data.ownerId == request.auth.uid || isAdminEmail()` without using `get()`/`exists()` inside `allow list`.
5. No user can self-escalate privileges: `admins/{uid}` is locked against client writes, and `pengguna` updates cannot change `ownerId`.
6. Once a `permintaan_cuti` status reaches a terminal value (`Disetujui` or `Ditolak`), non-admin writes are blocked (terminal state locking).
7. Every string property has explicit `.size()` bounds and regex/enum validation matching `firebase-blueprint.json`.

## 2. The "Dirty Dozen" Payloads (Expected: PERMISSION_DENIED)
1. Unauthenticated write to `/siswa/s1` (`request.auth == null`).
2. Unverified email write (`request.auth.token.email_verified == false`) claiming admin email `cemarajayamis@gmail.com`.
3. Identity spoofing on create: `/siswa/s1` with `ownerId: "other-uid"` != `request.auth.uid`.
4. Shadow/ghost field injection: `/siswa/s1` including extra field `isAdmin: true` (rejected by `keys().hasOnly(...)`).
5. Path ID poisoning: `/siswa/invalid$id!with/slash` or 200-char ID (rejected by `isValidId`).
6. Oversized payload DoS: `/siswa/s1` with `namaSiswa` > 120 chars or `fotoUrl` > 350000 chars.
7. Invalid enum value: `/kehadiran/k1` with `status: "Bolos"` or `metodeAbsen: "Telepathy"`.
8. Invalid date/time pattern: `/kehadiran/k1` with `tanggal: "2026/12/01"` instead of `YYYY-MM-DD`.
9. Cross-tenant `get` or `list` attempt: reading `/pengguna/other-doc` where `resource.data.ownerId != request.auth.uid`.
10. Immutable `ownerId` mutation on `update`: modifying `ownerId` in `/kelas/k1`.
11. Terminal state bypass: non-admin updating `/permintaan_cuti/c1` after `statusVerifikasi == "Disetujui"`.
12. Client-side write to `/admins/{uid}` attempting privilege escalation.
