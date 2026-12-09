import React, { useState } from 'react';
import { MapPin, Plus, RotateCcw, Trash2 } from 'lucide-react';
import type { BodyFindingType, BodyRegionMarker } from '../types/clinic.ts';

interface BodyRegionDiagramProps {
  markers: BodyRegionMarker[];
  onChange?: (next: BodyRegionMarker[]) => void;
  onAppendSummaryToObjective?: (summary: string) => void;
  readOnly?: boolean;
}

const FINDING_META: Record<
  BodyFindingType,
  { label: string; pinBg: string; textCls: string }
> = {
  nyeri: {
    label: 'Nyeri / Tenderness',
    pinBg: '#dc2626',
    textCls: 'text-red-700 dark:text-red-400',
  },
  luka: {
    label: 'Luka / Laserasi',
    pinBg: '#e11d48',
    textCls: 'text-rose-700 dark:text-rose-400',
  },
  bengkak: {
    label: 'Bengkak / Edema',
    pinBg: '#d97706',
    textCls: 'text-amber-700 dark:text-amber-400',
  },
  ruam: {
    label: 'Ruam / Lesi Kulit',
    pinBg: '#9333ea',
    textCls: 'text-purple-700 dark:text-purple-400',
  },
  fraktur: {
    label: 'Curiga Fraktur / Deformitas',
    pinBg: '#0369a1',
    textCls: 'text-sky-700 dark:text-sky-400',
  },
  lainnya: {
    label: 'Temuan Klinis Lainnya',
    pinBg: '#0f766e',
    textCls: 'text-teal-700 dark:text-teal-400',
  },
};

function detectAnatomicalRegion(
  view: 'front' | 'back',
  xPercent: number,
  yPercent: number
): string {
  const sideLabel = (x: number, isBack: boolean): string => {
    if (x >= 42 && x <= 58) return 'Tengah';
    const isRight = isBack ? x > 58 : x < 42;
    return isRight ? 'Kanan' : 'Kiri';
  };

  if (yPercent < 13) {
    return view === 'front' ? 'Kepala / Wajah' : 'Kepala Belakang / Oksipital';
  }
  if (yPercent < 19) {
    return view === 'front' ? 'Leher Anterior / Tenggorokan' : 'Leher Belakang / Tengkuk';
  }
  if (yPercent < 30) {
    if (xPercent < 32 || xPercent > 68) {
      return `Bahu / Lengan Atas ${sideLabel(xPercent, view === 'back')}`;
    }
    return view === 'front'
      ? `Dada / Toraks (${sideLabel(xPercent, false)})`
      : `Punggung Atas / Skapula (${sideLabel(xPercent, true)})`;
  }
  if (yPercent < 43) {
    if (xPercent < 28 || xPercent > 72) {
      return `Lengan Bawah / Siku ${sideLabel(xPercent, view === 'back')}`;
    }
    if (view === 'front') {
      if (yPercent < 35 && xPercent >= 42 && xPercent <= 58) {
        return 'Epigastrium / Ulu Hati';
      }
      return `Abdomen (${sideLabel(xPercent, false)})`;
    }
    return `Pinggang / Lumbal (${sideLabel(xPercent, true)})`;
  }
  if (yPercent < 55) {
    if (xPercent < 26 || xPercent > 74) {
      return `Pergelangan / Tangan ${sideLabel(xPercent, view === 'back')}`;
    }
    return view === 'front'
      ? `Panggul / Inguinal (${sideLabel(xPercent, false)})`
      : `Bokong / Gluteus (${sideLabel(xPercent, true)})`;
  }
  if (yPercent < 72) {
    return `Paha ${sideLabel(xPercent, view === 'back')}`;
  }
  if (yPercent < 80) {
    return `Lutut ${sideLabel(xPercent, view === 'back')}`;
  }
  if (yPercent < 91) {
    return `Betis / Tungkai Bawah ${sideLabel(xPercent, view === 'back')}`;
  }
  return `Pergelangan / Kaki ${sideLabel(xPercent, view === 'back')}`;
}

export function formatBodyMarkersSummary(markers: BodyRegionMarker[]): string {
  if (!markers.length) return '';
  const items = markers.map((m, idx) => {
    const viewName = m.view === 'front' ? 'Depan' : 'Belakang';
    const finding = FINDING_META[m.findingType]?.label || m.findingType;
    const notePart = m.note ? `: ${m.note}` : '';
    return `[${idx + 1}] ${m.regionLabel} (${viewName} · ${finding}${notePart})`;
  });
  return `Lokasi Temuan Tubuh: ${items.join('; ')}`;
}

export const BodyRegionDiagram: React.FC<BodyRegionDiagramProps> = ({
  markers,
  onChange,
  onAppendSummaryToObjective,
  readOnly = false,
}) => {
  const [activeFinding, setActiveFinding] = useState<BodyFindingType>('nyeri');
  const [selectedId, setSelectedId] = useState<string | null>(null);

  const handleSvgClick = (view: 'front' | 'back', e: React.MouseEvent<SVGSVGElement>) => {
    if (readOnly || !onChange) return;
    const rect = e.currentTarget.getBoundingClientRect();
    if (!rect.width || !rect.height) return;
    const xPercent = Math.max(5, Math.min(95, Number((((e.clientX - rect.left) / rect.width) * 100).toFixed(1))));
    const yPercent = Math.max(3, Math.min(97, Number((((e.clientY - rect.top) / rect.height) * 100).toFixed(1))));
    const regionLabel = detectAnatomicalRegion(view, xPercent, yPercent);

    const nextMarker: BodyRegionMarker = {
      id: `bm-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      view,
      xPercent,
      yPercent,
      regionLabel,
      findingType: activeFinding,
      note: '',
    };
    const nextList = [...markers, nextMarker];
    onChange(nextList);
    setSelectedId(nextMarker.id);
  };

  const updateMarker = (id: string, patch: Partial<BodyRegionMarker>) => {
    if (!onChange || readOnly) return;
    onChange(markers.map((m) => (m.id === id ? { ...m, ...patch } : m)));
  };

  const removeMarker = (id: string) => {
    if (!onChange || readOnly) return;
    onChange(markers.filter((m) => m.id !== id));
    if (selectedId === id) setSelectedId(null);
  };

  const renderBodySilhouette = (view: 'front' | 'back') => {
    const viewMarkers = markers
      .map((m, idx) => ({ marker: m, num: idx + 1 }))
      .filter((item) => item.marker.view === view);

    return (
      <div className="flex flex-col items-center gap-1.5">
        <div className="text-[11px] font-semibold uppercase tracking-wider text-slate-600 dark:text-slate-300">
          {view === 'front' ? 'Tampak Depan (Anterior)' : 'Tampak Belakang (Posterior)'}
        </div>
        <div className="relative w-full max-w-[175px] rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50/90 dark:bg-slate-950/70 p-1.5">
          <svg
            viewBox="0 0 200 420"
            role="img"
            aria-label={view === 'front' ? 'Diagram Tubuh Tampak Depan' : 'Diagram Tubuh Tampak Belakang'}
            onClick={(e) => handleSvgClick(view, e)}
            className={`w-full h-auto select-none ${readOnly ? '' : 'cursor-crosshair'}`}
          >
            {/* Subtle anatomical reference grid lines */}
            <line x1="100" y1="12" x2="100" y2="405" stroke="currentColor" strokeOpacity="0.1" strokeDasharray="3 3" />
            <line x1="35" y1="125" x2="165" y2="125" stroke="currentColor" strokeOpacity="0.08" strokeDasharray="3 3" />
            <line x1="45" y1="195" x2="155" y2="195" stroke="currentColor" strokeOpacity="0.08" strokeDasharray="3 3" />
            <line x1="55" y1="315" x2="145" y2="315" stroke="currentColor" strokeOpacity="0.08" strokeDasharray="3 3" />

            {/* Head & Neck */}
            <ellipse
              cx="100"
              cy="34"
              rx="19"
              ry="23"
              className="fill-slate-200/90 dark:fill-slate-700/80 stroke-slate-500 dark:stroke-slate-400"
              strokeWidth="1.6"
            />
            <path
              d="M91,55 L91,71 L62,80 C52,84 48,93 45,112 L34,174 L25,216 C23,222 29,227 35,223 L48,184 L58,125 L62,188 L59,282 L64,376 L58,399 C57,406 72,408 76,401 L82,368 L90,262 L100,235 L110,262 L118,368 L124,401 C128,408 143,406 142,399 L136,376 L141,282 L138,188 L142,125 L152,184 L165,223 C171,227 177,222 175,216 L166,174 L155,112 C152,93 148,84 138,80 L109,71 L109,55 Z"
              className="fill-slate-200/90 dark:fill-slate-700/80 stroke-slate-500 dark:stroke-slate-400"
              strokeWidth="1.6"
              strokeLinejoin="round"
            />

            {/* View-specific landmarks */}
            {view === 'front' ? (
              <>
                <path d="M74,98 Q100,108 126,98" fill="none" stroke="currentColor" strokeOpacity="0.22" strokeWidth="1.2" />
                <circle cx="100" cy="162" r="1.8" fill="currentColor" fillOpacity="0.35" />
                <path d="M68,200 Q100,214 132,200" fill="none" stroke="currentColor" strokeOpacity="0.2" strokeWidth="1.2" />
              </>
            ) : (
              <>
                <line x1="100" y1="68" x2="100" y2="205" stroke="currentColor" strokeOpacity="0.25" strokeWidth="1.5" strokeDasharray="4 3" />
                <path d="M70,96 Q84,118 76,136 M130,96 Q116,118 124,136" fill="none" stroke="currentColor" strokeOpacity="0.2" strokeWidth="1.2" />
              </>
            )}

            {/* Placed Markers */}
            {viewMarkers.map(({ marker, num }) => {
              const cx = (marker.xPercent / 100) * 200;
              const cy = (marker.yPercent / 100) * 420;
              const meta = FINDING_META[marker.findingType] || FINDING_META.nyeri;
              const isSelected = selectedId === marker.id;
              return (
                <g
                  key={marker.id}
                  onClick={(ev) => {
                    ev.stopPropagation();
                    setSelectedId(marker.id);
                  }}
                  className="cursor-pointer"
                >
                  <circle
                    cx={cx}
                    cy={cy}
                    r={isSelected ? 12 : 9.5}
                    fill={meta.pinBg}
                    fillOpacity={isSelected ? 0.96 : 0.88}
                    stroke="#ffffff"
                    strokeWidth={isSelected ? 2.4 : 1.6}
                  />
                  <text
                    x={cx}
                    y={cy + 3.5}
                    textAnchor="middle"
                    fill="#ffffff"
                    fontSize="10"
                    fontWeight="700"
                  >
                    {num}
                  </text>
                </g>
              );
            })}
          </svg>
        </div>
      </div>
    );
  };

  return (
    <div className="space-y-3">
      {!readOnly && (
        <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
          <div className="flex flex-wrap items-center gap-1.5">
            <span className="font-medium text-slate-700 dark:text-slate-300">Jenis Penanda:</span>
            {(Object.keys(FINDING_META) as BodyFindingType[]).map((key) => {
              const meta = FINDING_META[key];
              const active = activeFinding === key;
              return (
                <button
                  key={key}
                  type="button"
                  onClick={() => setActiveFinding(key)}
                  className={`px-2 py-1 rounded text-[11px] font-medium border flex items-center gap-1 cursor-pointer ${
                    active
                      ? 'vista-primary-button'
                      : 'vista-aero-button text-slate-700 dark:text-slate-200'
                  }`}
                >
                  <span
                    className="w-2 h-2 rounded-full inline-block shrink-0"
                    style={{ backgroundColor: active ? '#ffffff' : meta.pinBg }}
                  />
                  {meta.label.split(' / ')[0]}
                </button>
              );
            })}
          </div>
          {markers.length > 0 && onChange && (
            <button
              type="button"
              onClick={() => {
                onChange([]);
                setSelectedId(null);
              }}
              className="text-[11px] text-red-600 dark:text-red-400 hover:underline inline-flex items-center gap-1 cursor-pointer"
            >
              <RotateCcw className="w-3 h-3" /> Bersihkan Pin
            </button>
          )}
        </div>
      )}

      <div className="grid grid-cols-1 md:grid-cols-12 gap-3 items-start">
        <div className="md:col-span-6 grid grid-cols-2 gap-2.5">
          {renderBodySilhouette('front')}
          {renderBodySilhouette('back')}
        </div>

        <div className="md:col-span-6 space-y-2 text-xs">
          <div className="flex items-center justify-between gap-2">
            <span className="font-semibold text-slate-800 dark:text-slate-200 flex items-center gap-1.5">
              <MapPin className="w-3.5 h-3.5 text-teal-700 dark:text-teal-400" />
              Titik Wilayah Ditandai ({markers.length})
            </span>
            {!readOnly && markers.length > 0 && onAppendSummaryToObjective && (
              <button
                type="button"
                onClick={() => onAppendSummaryToObjective(formatBodyMarkersSummary(markers))}
                className="vista-aero-button px-2 py-1 rounded text-[11px] font-medium text-teal-700 dark:text-teal-400 inline-flex items-center gap-1 cursor-pointer"
              >
                <Plus className="w-3 h-3" />
                Ringkas ke Objektif (O)
              </button>
            )}
          </div>

          {markers.length === 0 ? (
            <div className="p-3 rounded-lg border border-dashed border-slate-300 dark:border-slate-700 text-[11px] text-slate-500 dark:text-slate-400 leading-relaxed">
              {readOnly
                ? 'Tidak ada penandaan wilayah tubuh pada kunjungan ini.'
                : 'Klik bagian tubuh pada gambar Depan atau Belakang di sebelah kiri untuk menandai lokasi nyeri, luka, bengkak, ruam, atau kecurigaan fraktur.'}
            </div>
          ) : (
            <div className="space-y-2 max-h-64 overflow-y-auto pr-1">
              {markers.map((m, idx) => {
                const meta = FINDING_META[m.findingType] || FINDING_META.nyeri;
                const isSelected = selectedId === m.id;
                return (
                  <div
                    key={m.id}
                    onClick={() => setSelectedId(m.id)}
                    className={`p-2 rounded-lg border text-xs space-y-1.5 ${
                      isSelected
                        ? 'border-teal-600 dark:border-teal-400 bg-teal-50/50 dark:bg-teal-950/30'
                        : 'border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <div className="flex items-center gap-1.5 min-w-0">
                        <span
                          className="w-5 h-5 rounded-full text-white text-[10px] font-bold flex items-center justify-center shrink-0"
                          style={{ backgroundColor: meta.pinBg }}
                        >
                          {idx + 1}
                        </span>
                        {readOnly ? (
                          <span className="font-semibold text-slate-900 dark:text-white truncate">
                            {m.regionLabel}
                          </span>
                        ) : (
                          <input
                            type="text"
                            value={m.regionLabel}
                            onChange={(e) => updateMarker(m.id, { regionLabel: e.target.value })}
                            className="font-semibold text-slate-900 dark:text-white bg-transparent border-b border-transparent focus:border-teal-600 focus:outline-none min-w-0 flex-1"
                          />
                        )}
                      </div>
                      <span className="text-[10px] font-mono text-slate-500 dark:text-slate-400 shrink-0">
                        {m.view === 'front' ? 'Depan' : 'Belakang'}
                      </span>
                      {!readOnly && (
                        <button
                          type="button"
                          onClick={(ev) => {
                            ev.stopPropagation();
                            removeMarker(m.id);
                          }}
                          title="Hapus penanda"
                          className="text-red-600 dark:text-red-400 hover:bg-red-50 dark:hover:bg-red-950/40 p-1 rounded cursor-pointer"
                        >
                          <Trash2 className="w-3 h-3" />
                        </button>
                      )}
                    </div>

                    {readOnly ? (
                      <div className="text-[11px] text-slate-600 dark:text-slate-300">
                        <span className={`font-medium ${meta.textCls}`}>{meta.label}</span>
                        {m.note ? ` · ${m.note}` : ''}
                      </div>
                    ) : (
                      <div className="grid grid-cols-1 sm:grid-cols-12 gap-1.5">
                        <select
                          value={m.findingType}
                          onChange={(e) =>
                            updateMarker(m.id, { findingType: e.target.value as BodyFindingType })
                          }
                          className="sm:col-span-5 px-2 py-1 text-[11px] rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-white"
                        >
                          {(Object.keys(FINDING_META) as BodyFindingType[]).map((k) => (
                            <option key={k} value={k}>
                              {FINDING_META[k].label}
                            </option>
                          ))}
                        </select>
                        <input
                          type="text"
                          placeholder="Catatan ukuran / kedalaman / keterangan..."
                          value={m.note || ''}
                          onChange={(e) => updateMarker(m.id, { note: e.target.value })}
                          className="sm:col-span-7 px-2 py-1 text-[11px] rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-white"
                        />
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
