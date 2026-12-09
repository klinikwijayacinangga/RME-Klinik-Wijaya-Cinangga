import React, { useState } from 'react';
import {
  BookOpen,
  Check,
  Copy,
  DatabaseBackup,
  FileSpreadsheet,
  Globe,
  Laptop,
  Network,
  Printer,
  Router,
  Server,
  ShieldCheck,
  Smartphone,
  Terminal,
  Wifi,
} from 'lucide-react';
import type { ClinicSettings, NetworkConnectionInfo } from '../types/clinic.ts';

interface TechnicalGuideViewProps {
  networkInfo: NetworkConnectionInfo | null;
  settings: ClinicSettings;
  onOpenNetworkTab?: () => void;
}

type GuideSection = 'workflow' | 'lan' | 'cellular' | 'excel_backup';

export const TechnicalGuideView: React.FC<TechnicalGuideViewProps> = ({
  networkInfo,
  settings,
  onOpenNetworkTab,
}) => {
  const [section, setSection] = useState<GuideSection>('lan');
  const [copiedKey, setCopiedKey] = useState<string | null>(null);

  const port = networkInfo?.port ?? 3000;
  const lanUrl = networkInfo?.lanUrls?.[0]?.url || `http://192.168.1.10:${port}`;
  const publicUrl =
    networkInfo?.publicBaseUrl ||
    (typeof window !== 'undefined' ? window.location.origin : `http://localhost:${port}`);
  const portalUrl = `${publicUrl.replace(/\/$/, '')}/?portal=online`;

  const copyText = async (key: string, value: string) => {
    try {
      await navigator.clipboard.writeText(value);
      setCopiedKey(key);
      setTimeout(() => setCopiedKey(null), 2000);
    } catch {
      // Clipboard blocked in restricted context
    }
  };

  return (
    <div className="space-y-4">
      {/* Header Banner */}
      <div className="p-4 sm:p-5 rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="flex items-start gap-3">
          <div className="w-9 h-9 rounded-lg bg-teal-700/10 dark:bg-teal-400/15 border border-teal-700/20 flex items-center justify-center shrink-0">
            <BookOpen className="w-4 h-4 text-teal-700 dark:text-teal-400" />
          </div>
          <div>
            <h2 className="font-display text-base font-bold text-slate-900 dark:text-white">
              Petunjuk Teknis Penggunaan &amp; Koneksi Server-Klien ({settings.clinicName})
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
              Panduan operasional harian klinik, arsitektur server-klien Wi-Fi/LAN, akses HP via data seluler, serta import/export Excel (.xlsx / .xls).
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2 no-print">
          {onOpenNetworkTab && (
            <button
              type="button"
              onClick={onOpenNetworkTab}
              className="vista-aero-button px-3 py-1.5 rounded-lg text-xs font-medium text-slate-800 dark:text-slate-100 inline-flex items-center gap-1.5 cursor-pointer"
            >
              <Network className="w-3.5 h-3.5 text-teal-700 dark:text-teal-400" />
              Atur Jaringan &amp; Akun
            </button>
          )}
          <button
            type="button"
            onClick={() => window.print()}
            className="vista-primary-button px-3 py-1.5 rounded-lg text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer"
          >
            <Printer className="w-3.5 h-3.5" />
            Cetak Panduan
          </button>
        </div>
      </div>

      {/* Sub-navigation Tabs */}
      <div className="p-1.5 rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 flex flex-wrap gap-1.5 no-print">
        {[
          { id: 'lan' as const, label: '1. Koneksi Server & Klien (Wi-Fi/LAN)', icon: Wifi },
          { id: 'cellular' as const, label: '2. Akses HP & Data Seluler (4G/5G)', icon: Smartphone },
          { id: 'workflow' as const, label: '3. Alur Penggunaan Aplikasi', icon: Laptop },
          { id: 'excel_backup' as const, label: '4. Excel (.xls/.xlsx), Backup & Update', icon: FileSpreadsheet },
        ].map((tab) => {
          const Icon = tab.icon;
          const active = section === tab.id;
          return (
            <button
              key={tab.id}
              type="button"
              onClick={() => setSection(tab.id)}
              className={`px-3 py-1.5 rounded-lg text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap ${
                active
                  ? 'vista-primary-button'
                  : 'vista-aero-button text-slate-800 dark:text-slate-100'
              }`}
            >
              <Icon className="w-3.5 h-3.5" />
              {tab.label}
            </button>
          );
        })}
      </div>

      {/* SECTION 1: KONEKSI SERVER & KLIEN (WI-FI / LAN) */}
      {section === 'lan' && (
        <div className="space-y-4">
          {/* Live Address Summary */}
          <div className="p-4 rounded-lg border border-teal-200 dark:border-teal-900/70 bg-teal-50/50 dark:bg-teal-950/25 grid grid-cols-1 md:grid-cols-2 gap-3 text-xs">
            <div className="space-y-1">
              <div className="font-semibold text-slate-900 dark:text-white flex items-center gap-1.5">
                <Server className="w-3.5 h-3.5 text-teal-700 dark:text-teal-400" />
                Alamat Server Lokal (Wi-Fi / Kabel LAN Klinik)
              </div>
              <div className="flex items-center gap-1.5">
                <code className="px-2.5 py-1.5 rounded bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 font-mono text-xs flex-1 truncate">
                  {lanUrl}
                </code>
                <button
                  type="button"
                  onClick={() => void copyText('guide-lan', lanUrl)}
                  className="vista-aero-button px-2.5 py-1.5 rounded text-xs inline-flex items-center gap-1 cursor-pointer"
                >
                  {copiedKey === 'guide-lan' ? <Check className="w-3.5 h-3.5 text-emerald-600" /> : <Copy className="w-3.5 h-3.5" />}
                  {copiedKey === 'guide-lan' ? 'Disalin' : 'Salin'}
                </button>
              </div>
              <p className="text-[11px] text-slate-600 dark:text-slate-400">
                Ketik alamat ini di browser (Chrome/Firefox/Edge) pada PC Loket, Ruang Poli Dokter, Farmasi, atau HP yang terhubung ke Wi-Fi yang sama.
              </p>
            </div>

            <div className="space-y-1">
              <div className="font-semibold text-slate-900 dark:text-white flex items-center gap-1.5">
                <Router className="w-3.5 h-3.5 text-sky-700 dark:text-sky-400" />
                Prinsip Kerja Server vs Klien
              </div>
              <ul className="text-[11px] text-slate-700 dark:text-slate-300 space-y-1 list-disc pl-4">
                <li>
                  <strong>Hanya 1 PC Server</strong> yang menjalankan server aplikasi dan menyimpan database tunggal (<code className="font-mono">port {port}</code>).
                </li>
                <li>
                  <strong>PC/Laptop/HP Klien tidak perlu instal database</strong>. Cukup buka alamat IP Server di browser lalu login menggunakan akun Klien (<code className="font-mono">dokter</code> / <code className="font-mono">perawat</code> / <code className="font-mono">loket</code>).
                </li>
                <li>
                  Semua perubahan antrean, SOAP, resep, stok obat, dan kasir tersinkron otomatis secara real-time (SSE).
                </li>
              </ul>
            </div>
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-2 gap-4 text-xs">
            {/* PC Server Setup */}
            <div className="p-4 rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 space-y-3">
              <h3 className="font-display text-sm font-bold text-slate-900 dark:text-white flex items-center gap-2">
                <Server className="w-4 h-4 text-teal-700 dark:text-teal-400" />
                Langkah A: Persiapan di Komputer Server
              </h3>
              <ol className="space-y-2.5 text-slate-700 dark:text-slate-300 list-decimal pl-4 leading-relaxed">
                <li>
                  <strong>Pastikan aplikasi Klinik Wijaya aktif di PC Server.</strong> Aplikasi otomatis mendengarkan semua antarmuka jaringan pada port <code className="font-mono font-semibold">{port}</code> (<code className="font-mono">0.0.0.0:{port}</code>).
                </li>
                <li>
                  <strong>Buka Firewall Port {port}:</strong>
                  <div className="mt-1.5 p-2.5 rounded bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 space-y-1.5">
                    <div className="font-semibold text-[11px] text-slate-900 dark:text-white">
                      Linux Mint (Terminal):
                    </div>
                    <code className="block font-mono text-[11px] text-teal-700 dark:text-teal-400">
                      sudo ufw allow {port}/tcp &amp;&amp; sudo ufw reload
                    </code>
                    <div className="font-semibold text-[11px] text-slate-900 dark:text-white pt-1">
                      Windows 10/11 (Command Prompt Run as Administrator):
                    </div>
                    <code className="block font-mono text-[11px] text-sky-700 dark:text-sky-400 break-all">
                      netsh advfirewall firewall add rule name=&quot;Klinik Wijaya&quot; dir=in action=allow protocol=TCP localport={port}
                    </code>
                  </div>
                </li>
                <li>
                  <strong>Kunci IP Server di Router Wi-Fi (DHCP Reservation):</strong> Masuk ke halaman admin router klinik, lalu ikat MAC Address PC Server ke IP tetap (contoh <code className="font-mono">192.168.1.10</code>) agar IP tidak berubah setelah mati listrik.
                </li>
                <li>
                  <strong>Matikan AP / Client Isolation di Router:</strong> Beberapa router Wi-Fi memiliki fitur <em>AP Isolation</em> atau <em>Guest Network</em> yang memblokir koneksi antar-perangkat. Pastikan PC Server &amp; Klien ada di Wi-Fi utama klinik (bukan jaringan Tamu).
                </li>
              </ol>
            </div>

            {/* Client PC & Phone Setup */}
            <div className="p-4 rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 space-y-3">
              <h3 className="font-display text-sm font-bold text-slate-900 dark:text-white flex items-center gap-2">
                <Laptop className="w-4 h-4 text-sky-700 dark:text-sky-400" />
                Langkah B: Menghubungkan PC / Laptop / HP Klien
              </h3>
              <ol className="space-y-2.5 text-slate-700 dark:text-slate-300 list-decimal pl-4 leading-relaxed">
                <li>
                  Pastikan PC/Laptop/HP Klien terhubung ke <strong>Wi-Fi Router atau switch LAN yang sama</strong> dengan PC Server.
                </li>
                <li>
                  <strong>Untuk Laptop/PC Klien:</strong> Buka Google Chrome / Microsoft Edge / Firefox, ketik alamat IP Server (<code className="font-mono font-semibold">{lanUrl}</code>), lalu tekan Enter.
                </li>
                <li>
                  <strong>Untuk HP / Tablet:</strong> Klik tombol <strong>HP &amp; Jaringan</strong> di pojok kanan atas layar Server, lalu scan QR Code menggunakan kamera HP atau Google Lens.
                </li>
                <li>
                  <strong>Buat Shortcut Aplikasi (PWA/Desktop):</strong> Di Chrome/Edge pada PC Klien atau HP, klik ikon menu <strong>⋮ → Simpan dan bagikan / Tambahkan ke Layar Utama</strong> agar bisa dibuka seperti aplikasi mandiri dalam 1 klik.
                </li>
                <li>
                  <strong>Login Sesuai Tugas:</strong> Buat akun klien terpisah di <em>Pengaturan → Multi-PC, HP &amp; Foto Akun</em> (misal akun khusus Dokter, Perawat Rawat Inap, Petugas Loket/Farmasi) agar riwayat pemeriksaan &amp; audit log tercatat akurat per petugas.
                </li>
              </ol>
            </div>
          </div>
        </div>
      )}

      {/* SECTION 2: AKSES HP & DATA SELULER (4G/5G) */}
      {section === 'cellular' && (
        <div className="space-y-4 text-xs">
          <div className="p-4 rounded-lg border border-sky-200 dark:border-sky-900/70 bg-sky-50/50 dark:bg-sky-950/25 grid grid-cols-1 md:grid-cols-2 gap-3">
            <div className="space-y-1">
              <div className="font-semibold text-slate-900 dark:text-white flex items-center gap-1.5">
                <Globe className="w-3.5 h-3.5 text-sky-700 dark:text-sky-400" />
                Alamat Akses Internet / Data Seluler Saat Ini
              </div>
              <div className="flex items-center gap-1.5">
                <code className="px-2.5 py-1.5 rounded bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 font-mono text-xs flex-1 truncate">
                  {publicUrl}
                </code>
                <button
                  type="button"
                  onClick={() => void copyText('guide-pub', publicUrl)}
                  className="vista-aero-button px-2.5 py-1.5 rounded text-xs inline-flex items-center gap-1 cursor-pointer"
                >
                  {copiedKey === 'guide-pub' ? <Check className="w-3.5 h-3.5 text-emerald-600" /> : <Copy className="w-3.5 h-3.5" />}
                  {copiedKey === 'guide-pub' ? 'Disalin' : 'Salin'}
                </button>
              </div>
            </div>

            <div className="space-y-1">
              <div className="font-semibold text-slate-900 dark:text-white flex items-center gap-1.5">
                <Smartphone className="w-3.5 h-3.5 text-emerald-700 dark:text-emerald-400" />
                Link Portal Pendaftaran Online Pasien (WA / QR Ruang Tunggu)
              </div>
              <div className="flex items-center gap-1.5">
                <code className="px-2.5 py-1.5 rounded bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 font-mono text-xs flex-1 truncate">
                  {portalUrl}
                </code>
                <button
                  type="button"
                  onClick={() => void copyText('guide-portal', portalUrl)}
                  className="vista-aero-button px-2.5 py-1.5 rounded text-xs inline-flex items-center gap-1 cursor-pointer"
                >
                  {copiedKey === 'guide-portal' ? <Check className="w-3.5 h-3.5 text-emerald-600" /> : <Copy className="w-3.5 h-3.5" />}
                  {copiedKey === 'guide-portal' ? 'Disalin' : 'Salin'}
                </button>
              </div>
            </div>
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
            <div className="p-4 rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 space-y-2.5">
              <div className="font-display text-sm font-bold text-slate-900 dark:text-white flex items-center gap-2">
                <Terminal className="w-4 h-4 text-teal-700 dark:text-teal-400" />
                Opsi 1: Cloudflare Tunnel (Paling Mudah &amp; Gratis HTTPS)
              </div>
              <p className="text-slate-600 dark:text-slate-300 leading-relaxed">
                Cocok jika router klinik memakai internet Indihome/Biznet/Orbit tanpa IP Publik statis. Aman karena memakai SSL HTTPS otomatis.
              </p>
              <ol className="list-decimal pl-4 space-y-1.5 text-slate-700 dark:text-slate-300">
                <li>Unduh &amp; pasang <code className="font-mono">cloudflared</code> di PC Server (Windows atau Linux Mint).</li>
                <li>
                  Jalankan perintah di Terminal PC Server:
                  <code className="mt-1 block p-2 rounded bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 font-mono text-[11px] text-teal-700 dark:text-teal-400">
                    cloudflared tunnel --url http://localhost:{port}
                  </code>
                </li>
                <li>Salin URL <code className="font-mono">https://....trycloudflare.com</code> (atau domain tetap Anda jika menggunakan Named Tunnel).</li>
                <li>Tempel URL tersebut ke <strong>Pengaturan → Jaringan / Faskes → Alamat Server Internet / Data Seluler</strong>, lalu Simpan.</li>
              </ol>
            </div>

            <div className="p-4 rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 space-y-2.5">
              <div className="font-display text-sm font-bold text-slate-900 dark:text-white flex items-center gap-2">
                <ShieldCheck className="w-4 h-4 text-indigo-700 dark:text-indigo-400" />
                Opsi 2: Tailscale VPN Privat (Khusus Internal Klinik)
              </div>
              <p className="text-slate-600 dark:text-slate-300 leading-relaxed">
                Direkomendasikan jika klinik ingin akses 4G/5G hanya untuk dokter dan staf terdaftar (tidak dibuka untuk internet umum).
              </p>
              <ol className="list-decimal pl-4 space-y-1.5 text-slate-700 dark:text-slate-300">
                <li>Instal aplikasi <strong>Tailscale</strong> di PC Server serta di HP/Laptop Dokter.</li>
                <li>Login dengan akun Tailscale tim klinik yang sama pada semua perangkat.</li>
                <li>Lihat IP Tailscale PC Server (contoh <code className="font-mono">100.84.12.5</code>).</li>
                <li>Dari HP berdata seluler 4G/5G, aktifkan Tailscale lalu buka <code className="font-mono">http://100.84.12.5:{port}</code> di browser HP.</li>
              </ol>
            </div>

            <div className="p-4 rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 space-y-2.5">
              <div className="font-display text-sm font-bold text-slate-900 dark:text-white flex items-center gap-2">
                <Smartphone className="w-4 h-4 text-emerald-700 dark:text-emerald-400" />
                Opsi 3: Hotspot HP Langsung (Darurat Saat Wi-Fi Mati)
              </div>
              <p className="text-slate-600 dark:text-slate-300 leading-relaxed">
                Jika router internet klinik gangguan, klinik tetap dapat beroperasi penuh tanpa kabel LAN.
              </p>
              <ol className="list-decimal pl-4 space-y-1.5 text-slate-700 dark:text-slate-300">
                <li>Aktifkan <strong>Hotspot Seluler</strong> dari HP utama klinik.</li>
                <li>Hubungkan PC Server dan laptop klien lain ke Wi-Fi Hotspot HP tersebut.</li>
                <li>Klik tombol <strong>HP &amp; Jaringan</strong> di pojok kanan atas untuk melihat alamat IP baru dari hotspot, lalu scan QR Code dari HP/tablet lain.</li>
                <li>Aplikasi tetap berjalan normal karena seluruh data tersimpan lokal di PC Server.</li>
              </ol>
            </div>
          </div>
        </div>
      )}

      {/* SECTION 3: ALUR PENGGUNAAN APLIKASI */}
      {section === 'workflow' && (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4 text-xs">
          <div className="p-4 rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 space-y-2.5">
            <h3 className="font-display text-sm font-bold text-slate-900 dark:text-white">
              Alur Pelayanan Rawat Jalan (Loket → Dokter → Farmasi → Kasir)
            </h3>
            <ol className="list-decimal pl-4 space-y-2 text-slate-700 dark:text-slate-300 leading-relaxed">
              <li>
                <strong>Antrean &amp; Pendaftaran:</strong> Petugas loket mendaftarkan pasien baru/lama di tab <em>Antrean &amp; Online</em> atau pasien mendaftar mandiri melalui QR <em>Portal Online</em> (<code className="font-mono">/?portal=online</code>). Klik <strong>Panggil Suara</strong> untuk pemanggilan antrean otomatis.
              </li>
              <li>
                <strong>Pemeriksaan &amp; SOAP:</strong> Dokter membuka <em>Pemeriksaan &amp; SOAP</em>. Tampilan dibagi <strong>berdampingan</strong>: panel kiri berisi <strong>5+ riwayat kunjungan terakhir</strong> beserta tombol <strong>Copy Resep</strong>; panel kanan untuk pengisian TTV, SOAP, diagnosis ICD-10, dan resep obat.
              </li>
              <li>
                <strong>Farmasi &amp; Pembelian Obat Bebas:</strong> Resep dokter masuk ke antrean <em>Farmasi &amp; Stok Obat</em> untuk diserahkan dan otomatis memotong stok. Untuk pasien yang beli obat/BMHP tanpa periksa dokter, gunakan tab <strong>Penjualan Obat &amp; BMHP Langsung (OTC)</strong>.
              </li>
              <li>
                <strong>Laboratorium &amp; Billing Kasir:</strong> Order lab, tindakan poli, resep, dan kamar rawat inap terakumulasi otomatis di <em>Billing &amp; Kasir</em> lengkap dengan cetak kwitansi dan sinkronisasi ke modul <em>Akuntansi &amp; Pajak</em>.
              </li>
            </ol>
          </div>

          <div className="p-4 rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 space-y-2.5">
            <h3 className="font-display text-sm font-bold text-slate-900 dark:text-white">
              Rawat Inap, Surat Medis, Karyawan &amp; Kustomisasi
            </h3>
            <ul className="list-disc pl-4 space-y-2 text-slate-700 dark:text-slate-300 leading-relaxed">
              <li>
                <strong>Rawat Inap &amp; Grafik TTV:</strong> Pantau perkembangan Tekanan Darah, Nadi, Suhu, dan SpO2 pasien rawat inap melalui <strong>Grafik Tren TTV</strong> interaktif serta tabel jadwal pemberian obat berulang (centang sekali klik saat jam pemberian tiba).
              </li>
              <li>
                <strong>Rekam Medis &amp; Sortir/Hapus:</strong> Di menu <em>Pasien &amp; RM → Daftar Rekam Medis</em>, gunakan filter poli/tanggal/kasus trauma, sortir per kolom, edit SOAP (khusus Dokter/Admin Server), atau hapus massal dengan konfirmasi.
              </li>
              <li>
                <strong>Foto Staf &amp; Status WA Promosi AI:</strong> Unggah foto dokter, perawat, dan admin di <em>Pengaturan → Multi-PC, HP &amp; Foto Akun</em>. Di menu <em>Karyawan &amp; Jasa</em>, pilih petugas jaga hari ini lalu gabungkan foto menjadi poster siap unggah ke Status WhatsApp klinik.
              </li>
              <li>
                <strong>Tampilan, 14 Font &amp; On/Off Fitur:</strong> Sesuaikan tema Windows Vista/Modern, pilih dari <strong>14 jenis font</strong>, atur transparansi kaca, serta aktif/nonaktifkan fitur spesifik klinik melalui tab <em>Pengaturan</em>.
              </li>
            </ul>
          </div>
        </div>
      )}

      {/* SECTION 4: EXCEL (.XLS/.XLSX), BACKUP & UPDATE */}
      {section === 'excel_backup' && (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4 text-xs">
          <div className="p-4 rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 space-y-2.5">
            <h3 className="font-display text-sm font-bold text-slate-900 dark:text-white flex items-center gap-2">
              <FileSpreadsheet className="w-4 h-4 text-emerald-700 dark:text-emerald-400" />
              Import &amp; Export Data Excel (.xlsx &amp; .xls)
            </h3>
            <ul className="list-disc pl-4 space-y-2 text-slate-700 dark:text-slate-300 leading-relaxed">
              <li>
                <strong>Import Data Pasien:</strong> Buka <em>Pasien &amp; RM → Import Excel Pasien</em>. Unduh template <code className="font-mono">.xlsx</code>, isi data pasien, lalu unggah (mendukung <code className="font-mono">.xlsx</code> dan <code className="font-mono">.csv</code>). Tersedia pratinjau sebelum simpan serta pilihan lewati atau perbarui duplikat.
              </li>
              <li>
                <strong>Import Data Obat, BMHP &amp; Harga:</strong> Buka <em>Farmasi &amp; Stok Obat → Import Excel Obat &amp; Harga</em> untuk memasukkan item baru sekaligus memperbarui harga satuan dan stok obat/BMHP lama berdasarkan Kode/Nama Obat.
              </li>
              <li>
                <strong>Import Tarif Lab, Tindakan &amp; Kamar:</strong> Buka <em>Pengaturan → Master Tarif &amp; Modul → Import Excel Tarif</em>.
              </li>
              <li>
                <strong>Export Rekam Medis &amp; Kasus Trauma (.xls):</strong> Buka <em>Pasien &amp; RM → Daftar Rekam Medis</em> lalu klik <strong>Export Excel (.xls)</strong> untuk seluruh/hasil filter RM, atau centang <em>Hanya Kasus Trauma / Cedera</em> / klik <strong>Export Trauma (.xls)</strong> (mendeteksi kode ICD-10 S/T maupun kata kunci cedera/fraktur/vulnus/kecelakaan). Tersedia juga di menu <em>SATUSEHAT &amp; Backup</em>.
              </li>
            </ul>
          </div>

          <div className="p-4 rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 space-y-2.5">
            <h3 className="font-display text-sm font-bold text-slate-900 dark:text-white flex items-center gap-2">
              <DatabaseBackup className="w-4 h-4 text-teal-700 dark:text-teal-400" />
              Backup Data, Lokasi Penyimpanan &amp; Update Aplikasi
            </h3>
            <ul className="list-disc pl-4 space-y-2 text-slate-700 dark:text-slate-300 leading-relaxed">
              <li>
                <strong>Backup &amp; Restore Berkala:</strong> Buka <em>Pengaturan → Update &amp; Backup Data</em> (atau menu <em>SATUSEHAT &amp; Backup</em>). Klik <strong>Buat Backup Sekarang</strong> untuk menyimpan snapshot JSON dengan verifikasi SHA-256, atau hubungkan ke Google Drive.
              </li>
              <li>
                <strong>Lokasi File Database di Komputer Server:</strong>
                <div className="mt-1 p-2 rounded bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 font-mono text-[11px] space-y-1">
                  <div>• Linux Mint (Script/Web): ./data/clinic-db.json</div>
                  <div>• Linux Mint (.deb/.AppImage): ~/.config/Klinik Wijaya/data/</div>
                  <div>• Windows (.exe): %APPDATA%\Klinik Wijaya\data\</div>
                </div>
              </li>
              <li>
                <strong>Update Aplikasi Aman:</strong> Masuk <em>Pengaturan → Update &amp; Backup Data → Cek Pembaharuan</em>. Sistem selalu membuat snapshot backup otomatis sebelum pembaruan diterapkan. Pada instalasi Linux Mint berbasis folder/git, Anda juga dapat menarik versi terbaru lalu menjalankan ulang <code className="font-mono">npm run build</code> sambil menyalin folder <code className="font-mono">data/</code> sebagai cadangan.
              </li>
            </ul>
          </div>
        </div>
      )}
    </div>
  );
};
