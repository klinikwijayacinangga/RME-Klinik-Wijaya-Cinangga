import React from 'react';
import { Activity, AlertTriangle, ArrowUpRight, ShieldAlert } from 'lucide-react';
import type { ClinicAnalytics } from '../types/clinic.ts';

interface AnalyticsDashboardProps {
  analytics: ClinicAnalytics;
  onOpenPatientEmr: (patientId: string) => void;
}

export const AnalyticsDashboard: React.FC<AnalyticsDashboardProps> = ({
  analytics,
  onOpenPatientEmr,
}) => {
  const maxTrend = Math.max(
    1,
    ...analytics.dailyTrend.map((d) => Math.max(d.total, d.online + d.walkIn))
  );
  const maxDiag = Math.max(1, ...analytics.topDiagnoses.map((d) => d.count));
  const maxAge = Math.max(1, ...analytics.ageDistribution.map((a) => a.count));

  return (
    <div className="space-y-5">
      {/* 4 KPI Strip */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3.5">
        <div className="p-4 rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900">
          <div className="text-xs text-slate-500 dark:text-slate-400">Kunjungan Hari Ini</div>
          <div className="font-mono text-2xl font-bold text-slate-900 dark:text-white tabular-nums mt-1">
            {analytics.summary.visitsToday}
          </div>
          <div className="text-xs text-slate-500 dark:text-slate-400 mt-1">
            Antrean aktif saat ini: <span className="font-mono tabular-nums">{analytics.summary.activeQueue}</span>
          </div>
        </div>

        <div className="p-4 rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900">
          <div className="text-xs text-slate-500 dark:text-slate-400">Rasio Daftar Online</div>
          <div className="font-mono text-2xl font-bold text-teal-700 dark:text-teal-400 tabular-nums mt-1">
            {analytics.summary.onlineRatioPercent}%
          </div>
          <div className="text-xs text-slate-500 dark:text-slate-400 mt-1">
            Pasien mendaftar via portal online
          </div>
        </div>

        <div className="p-4 rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900">
          <div className="text-xs text-slate-500 dark:text-slate-400">Kepatuhan SATUSEHAT</div>
          <div className="font-mono text-2xl font-bold text-sky-700 dark:text-sky-400 tabular-nums mt-1">
            {analytics.summary.satusehatSyncedPercent}%
          </div>
          <div className="text-xs text-slate-500 dark:text-slate-400 mt-1">
            Rekam medis terkirim FHIR R4
          </div>
        </div>

        <div className="p-4 rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900">
          <div className="text-xs text-slate-500 dark:text-slate-400">Pasien Perlu Pemantauan</div>
          <div className="font-mono text-2xl font-bold text-red-600 dark:text-red-400 tabular-nums mt-1">
            {analytics.summary.highRiskCount}
          </div>
          <div className="text-xs text-slate-500 dark:text-slate-400 mt-1">
            TD &ge; 140/90 atau febris &ge; 38°C
          </div>
        </div>
      </div>

      {/* Charts Row */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
        {/* 7-Day Visit Trend SVG Bar Chart */}
        <div className="lg:col-span-7 p-5 rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 space-y-4">
          <div className="flex items-center justify-between gap-2">
            <div>
              <h3 className="font-display text-sm font-semibold text-slate-900 dark:text-white">
                Tren Kunjungan Pasien 7 Hari Terakhir
              </h3>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Perbandingan sumber antrean Daftar Online vs Loket Walk-In
              </p>
            </div>
            <div className="flex items-center gap-3 text-xs text-slate-600 dark:text-slate-300">
              <span className="flex items-center gap-1.5">
                <span className="w-2.5 h-2.5 rounded-xs bg-teal-600 inline-block" /> Online
              </span>
              <span className="flex items-center gap-1.5">
                <span className="w-2.5 h-2.5 rounded-xs bg-sky-500 inline-block" /> Walk-In
              </span>
            </div>
          </div>

          <div className="w-full overflow-x-auto">
            <svg
              viewBox="0 0 560 210"
              className="w-full h-52 select-none"
              role="img"
              aria-label="Grafik tren kunjungan 7 hari"
            >
              {[0, 0.25, 0.5, 0.75, 1].map((step) => {
                const y = 170 - step * 140;
                return (
                  <g key={step}>
                    <line
                      x1="34"
                      y1={y}
                      x2="545"
                      y2={y}
                      stroke="currentColor"
                      className="text-slate-200 dark:text-slate-800"
                      strokeWidth="1"
                    />
                    <text
                      x="26"
                      y={y + 4}
                      textAnchor="end"
                      className="fill-slate-400 text-[10px] font-mono"
                    >
                      {Math.round(step * maxTrend)}
                    </text>
                  </g>
                );
              })}

              {analytics.dailyTrend.map((day, idx) => {
                const groupX = 52 + idx * 72;
                const onlineH = (day.online / maxTrend) * 140;
                const walkInH = (day.walkIn / maxTrend) * 140;
                return (
                  <g key={day.date}>
                    <rect
                      x={groupX}
                      y={170 - onlineH}
                      width="20"
                      height={Math.max(2, onlineH)}
                      rx="3"
                      className="fill-teal-600 dark:fill-teal-500"
                    />
                    <rect
                      x={groupX + 24}
                      y={170 - walkInH}
                      width="20"
                      height={Math.max(2, walkInH)}
                      rx="3"
                      className="fill-sky-500 dark:fill-sky-400"
                    />
                    <text
                      x={groupX + 22}
                      y="190"
                      textAnchor="middle"
                      className="fill-slate-500 dark:fill-slate-400 text-[10px]"
                    >
                      {day.label}
                    </text>
                  </g>
                );
              })}
            </svg>
          </div>
        </div>

        {/* Top ICD-10 Diagnoses */}
        <div className="lg:col-span-5 p-5 rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 space-y-4">
          <div>
            <h3 className="font-display text-sm font-semibold text-slate-900 dark:text-white">
              Pola Diagnosis ICD-10 Terbanyak
            </h3>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Dasar perencanaan stok obat dan kewaspadaan epidemiologi klinik
            </p>
          </div>

          <div className="space-y-3">
            {analytics.topDiagnoses.length === 0 ? (
              <p className="text-xs text-slate-500 dark:text-slate-400 py-8 text-center">
                Belum ada data diagnosis terekam.
              </p>
            ) : (
              analytics.topDiagnoses.map((diag) => (
                <div key={diag.code} className="space-y-1">
                  <div className="flex items-center justify-between text-xs gap-2">
                    <span className="truncate text-slate-800 dark:text-slate-200">
                      <span className="font-mono font-semibold text-teal-700 dark:text-teal-400">
                        {diag.code}
                      </span>{' '}
                      · {diag.name}
                    </span>
                    <span className="font-mono font-semibold text-slate-900 dark:text-white tabular-nums shrink-0">
                      {diag.count} kasus
                    </span>
                  </div>
                  <div className="h-2 rounded-full bg-slate-100 dark:bg-slate-800 overflow-hidden">
                    <div
                      className="h-full bg-teal-600 dark:bg-teal-500 rounded-full"
                      style={{ width: `${Math.max(8, (diag.count / maxDiag) * 100)}%` }}
                    />
                  </div>
                </div>
              ))
            )}
          </div>
        </div>
      </div>

      {/* Clinical Decision Support Alerts + Age Distribution */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
        <div className="lg:col-span-8 rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 overflow-hidden">
          <div className="px-5 py-3.5 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between">
            <div className="flex items-center gap-2">
              <ShieldAlert className="w-4 h-4 text-red-600 dark:text-red-400" />
              <h3 className="font-display text-sm font-semibold text-slate-900 dark:text-white">
                Peringatan Keputusan Klinis Real-Time (Clinical Decision Support)
              </h3>
            </div>
            <span className="text-xs text-slate-500 dark:text-slate-400">
              Dipindai otomatis dari tanda vital terbaru
            </span>
          </div>

          {analytics.clinicalAlerts.length === 0 ? (
            <div className="p-8 text-center text-xs text-slate-500 dark:text-slate-400">
              Seluruh tanda vital pasien tercatat dalam batas normal.
            </div>
          ) : (
            <div className="divide-y divide-slate-100 dark:divide-slate-800">
              {analytics.clinicalAlerts.map((alert) => (
                <div
                  key={alert.id}
                  className="px-5 py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
                >
                  <div className="space-y-0.5 min-w-0">
                    <div className="flex items-center gap-2 text-xs">
                      <AlertTriangle
                        className={`w-3.5 h-3.5 shrink-0 ${
                          alert.severity === 'kritis'
                            ? 'text-red-600 dark:text-red-400'
                            : alert.severity === 'perhatian'
                            ? 'text-amber-600 dark:text-amber-400'
                            : 'text-sky-600 dark:text-sky-400'
                        }`}
                      />
                      <span className="font-semibold text-slate-900 dark:text-white">
                        {alert.patientName}
                      </span>
                      <span className="font-mono text-slate-500 dark:text-slate-400 tabular-nums">
                        {alert.noRm}
                      </span>
                      <span aria-hidden="true">·</span>
                      <span className="font-medium text-slate-700 dark:text-slate-300">
                        {alert.title}
                      </span>
                    </div>
                    <p className="text-xs text-slate-600 dark:text-slate-400">
                      {alert.detail}
                    </p>
                  </div>

                  <div className="flex items-center gap-3 shrink-0">
                    <span className="font-mono text-xs font-semibold text-slate-900 dark:text-white tabular-nums">
                      {alert.metricLabel}
                    </span>
                    <button
                      type="button"
                      onClick={() => onOpenPatientEmr(alert.patientId)}
                      className="vista-aero-button px-2.5 py-1.5 rounded-md text-xs font-medium text-slate-800 dark:text-slate-100 flex items-center gap-1 cursor-pointer whitespace-nowrap"
                    >
                      Buka EMR <ArrowUpRight className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>

        <div className="lg:col-span-4 p-5 rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 space-y-4">
          <div className="flex items-center gap-2">
            <Activity className="w-4 h-4 text-teal-700 dark:text-teal-400" />
            <h3 className="font-display text-sm font-semibold text-slate-900 dark:text-white">
              Demografi Usia Pasien
            </h3>
          </div>
          <div className="space-y-3">
            {analytics.ageDistribution.map((age) => (
              <div key={age.bracket} className="space-y-1">
                <div className="flex justify-between text-xs">
                  <span className="text-slate-700 dark:text-slate-300">{age.bracket}</span>
                  <span className="font-mono font-semibold text-slate-900 dark:text-white tabular-nums">
                    {age.count} pasien
                  </span>
                </div>
                <div className="h-2 rounded-full bg-slate-100 dark:bg-slate-800 overflow-hidden">
                  <div
                    className="h-full bg-sky-600 dark:bg-sky-500 rounded-full"
                    style={{ width: `${Math.max(6, (age.count / maxAge) * 100)}%` }}
                  />
                </div>
              </div>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
};
