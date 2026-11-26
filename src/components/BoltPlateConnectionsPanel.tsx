import React, { useState } from 'react';
import { Plus, Trash2, Copy, AlertTriangle, CheckCircle2, XCircle, Wrench } from 'lucide-react';
import {
  BoltForceSource,
  BoltGrade,
  BoltHoleCoord,
  BoltPlateCheckResult,
  BoltPlateConnectionConfig,
  BoltSizeM,
  StainlessPlateGrade,
} from '../types';
import {
  BOLT_GRADE_SPECS,
  BOLT_SIZES_ORDER,
  BOLT_SIZE_SPECS,
  PLATE_GRADE_SPECS,
} from '../utils/boltPlateCalculations';
import { NumericInput } from './NumericInput';

interface BoltPlateConnectionsPanelProps {
  connections: BoltPlateConnectionConfig[];
  results: BoltPlateCheckResult[];
  onChange: (next: BoltPlateConnectionConfig[]) => void;
}

const FORCE_SOURCE_LABELS: Record<BoltForceSource, string> = {
  leg_baseplate: 'Leg Floor Anchor Baseplate (Auto ULS)',
  beam_to_leg_endplate: 'Beam-to-Leg End Plate (Auto ULS)',
  box_support_bracket: 'Top-Frame Box Bracket (Auto ULS)',
  stair_landing_plate: 'Stair / Landing Plate (Auto ULS)',
  custom_manual: 'Custom Manual Forces (kN / kN·m)',
};

const STAINLESS_PLATE_GRADES: StainlessPlateGrade[] = [
  '304',
  '304L',
  '316',
  '316L',
  'Duplex2205',
  'S275',
  'S355',
];

export const BoltPlateConnectionsPanel: React.FC<BoltPlateConnectionsPanelProps> = ({
  connections,
  results,
  onChange,
}) => {
  const [selectedId, setSelectedId] = useState<string>(connections[0]?.id || '');

  const activeConn =
    connections.find((c) => c.id === selectedId) || connections[0] || null;
  const activeResult = activeConn
    ? results.find((r) => r.id === activeConn.id) || null
    : null;

  const updateConn = <K extends keyof BoltPlateConnectionConfig>(
    id: string,
    field: K,
    value: BoltPlateConnectionConfig[K]
  ) => {
    onChange(
      connections.map((c) => (c.id === id ? { ...c, [field]: value } : c))
    );
  };

  const handleAddConnection = () => {
    const newId = `bp-${Date.now().toString().slice(-5)}`;
    const nextConn: BoltPlateConnectionConfig = {
      id: newId,
      enabled: true,
      label: `Bolted Plate #${connections.length + 1}`,
      forceSource: 'box_support_bracket',
      plateWidthMm: 200,
      plateHeightMm: 200,
      plateThicknessMm: 10,
      plateGrade: '304L',
      boltSize: 'M12',
      boltGrade: 'A4-70',
      holes: [
        { id: 'h1', xMm: -65, yMm: 65 },
        { id: 'h2', xMm: 65, yMm: 65 },
        { id: 'h3', xMm: -65, yMm: -65 },
        { id: 'h4', xMm: 65, yMm: -65 },
      ],
    };
    onChange([...connections, nextConn]);
    setSelectedId(newId);
  };

  const handleDuplicateConnection = (conn: BoltPlateConnectionConfig) => {
    const newId = `bp-${Date.now().toString().slice(-5)}`;
    const clone: BoltPlateConnectionConfig = {
      ...conn,
      id: newId,
      label: `${conn.label} (Copy)`,
      holes: conn.holes.map((h, i) => ({ ...h, id: `h-${i + 1}-${Date.now().toString().slice(-3)}` })),
    };
    onChange([...connections, clone]);
    setSelectedId(newId);
  };

  const handleDeleteConnection = (id: string) => {
    const next = connections.filter((c) => c.id !== id);
    onChange(next);
    if (selectedId === id) {
      setSelectedId(next[0]?.id || '');
    }
  };

  const applyHolePattern = (conn: BoltPlateConnectionConfig, cols: number, rows: number) => {
    const margin = Math.max(25, Math.min(45, Math.round(1.6 * BOLT_SIZE_SPECS[conn.boltSize].d0Mm)));
    const spanX = Math.max(20, conn.plateWidthMm - 2 * margin);
    const spanY = Math.max(20, conn.plateHeightMm - 2 * margin);
    const holes: BoltHoleCoord[] = [];
    let idx = 1;
    for (let r = 0; r < rows; r++) {
      const y = rows === 1 ? 0 : Math.round(spanY / 2 - (r / (rows - 1)) * spanY);
      for (let c = 0; c < cols; c++) {
        const x = cols === 1 ? 0 : Math.round(-spanX / 2 + (c / (cols - 1)) * spanX);
        holes.push({ id: `h${idx++}`, xMm: x, yMm: y });
      }
    }
    updateConn(conn.id, 'holes', holes);
  };

  const handleAddSingleHole = (conn: BoltPlateConnectionConfig) => {
    const nextIdx = conn.holes.length + 1;
    const newHole: BoltHoleCoord = {
      id: `h-${Date.now().toString().slice(-4)}-${nextIdx}`,
      xMm: 0,
      yMm: 0,
    };
    updateConn(conn.id, 'holes', [...conn.holes, newHole]);
  };

  const handleUpdateHole = (
    conn: BoltPlateConnectionConfig,
    holeId: string,
    patch: Partial<BoltHoleCoord>
  ) => {
    updateConn(
      conn.id,
      'holes',
      conn.holes.map((h) => (h.id === holeId ? { ...h, ...patch } : h))
    );
  };

  const handleDeleteHole = (conn: BoltPlateConnectionConfig, holeId: string) => {
    updateConn(
      conn.id,
      'holes',
      conn.holes.filter((h) => h.id !== holeId)
    );
  };

  const enabledCount = connections.filter((c) => c.enabled).length;
  const allPass = results.every((r) => r.isPass);

  // SVG Drawing Helper Constants
  const renderPlateSvg = (conn: BoltPlateConnectionConfig, res: BoltPlateCheckResult | null) => {
    const vbW = 240;
    const vbH = 176;
    const pad = 22;
    const scale = Math.min(
      (vbW - 2 * pad) / Math.max(40, conn.plateWidthMm),
      (vbH - 2 * pad) / Math.max(40, conn.plateHeightMm)
    );
    const pw = conn.plateWidthMm * scale;
    const ph = conn.plateHeightMm * scale;
    const cx = vbW / 2;
    const cy = vbH / 2;
    const defaultD0 = BOLT_SIZE_SPECS[conn.boltSize].d0Mm;
    const minEdgePx = 1.2 * defaultD0 * scale;

    return (
      <svg
        viewBox={`0 0 ${vbW} ${vbH}`}
        className="w-full h-44 bg-slate-900 rounded-xl border border-slate-700"
        aria-label="Bolt plate hole layout diagram"
      >
        {/* Plate Body */}
        <rect
          x={cx - pw / 2}
          y={cy - ph / 2}
          width={pw}
          height={ph}
          rx={2}
          fill="#334155"
          stroke="#94a3b8"
          strokeWidth={1.5}
        />

        {/* Min Edge Distance Zone (1.2 * d0) */}
        {pw > 2 * minEdgePx + 4 && ph > 2 * minEdgePx + 4 && (
          <rect
            x={cx - pw / 2 + minEdgePx}
            y={cy - ph / 2 + minEdgePx}
            width={pw - 2 * minEdgePx}
            height={ph - 2 * minEdgePx}
            fill="none"
            stroke="#475569"
            strokeWidth={0.8}
            strokeDasharray="3 3"
          />
        )}

        {/* Centerlines */}
        <line x1={cx - pw / 2 - 6} y1={cy} x2={cx + pw / 2 + 6} y2={cy} stroke="#64748b" strokeWidth={0.6} strokeDasharray="4 2" />
        <line x1={cx} y1={cy - ph / 2 - 6} x2={cx} y2={cy + ph / 2 + 6} stroke="#64748b" strokeWidth={0.6} strokeDasharray="4 2" />

        {/* Applied Shear Force Arrow */}
        {res && res.appliedShearKn > 0.05 && (
          <g>
            <line x1={cx - pw / 2 - 14} y1={cy + 14} x2={cx - pw / 2 - 14} y2={cy - 14} stroke="#f59e0b" strokeWidth={1.8} />
            <polygon points={`${cx - pw / 2 - 14},${cy - 19} ${cx - pw / 2 - 17},${cy - 12} ${cx - pw / 2 - 11},${cy - 12}`} fill="#f59e0b" />
            <text x={cx - pw / 2 - 14} y={cy + 24} fontSize={7.5} fill="#fbbf24" textAnchor="middle" fontFamily="monospace">
              V={res.appliedShearKn}kN
            </text>
          </g>
        )}

        {/* Bolt Holes */}
        {conn.holes.map((h, idx) => {
          const detail = res?.boltDetails[idx];
          const hx = cx + h.xMm * scale;
          const hy = cy - h.yMm * scale; // +Y upward
          const d0 = detail?.holeDiameterMm ?? defaultD0;
          const rPx = Math.max(3.5, (d0 / 2) * scale);
          const color = !detail
            ? '#38bdf8'
            : !detail.isPass
            ? '#ef4444'
            : detail.combinedInteraction > 0.8 || detail.bearingUtilization > 0.8
            ? '#f59e0b'
            : '#10b981';

          return (
            <g key={h.id}>
              <circle cx={hx} cy={hy} r={rPx + 2.5} fill="none" stroke={color} strokeWidth={1.1} opacity={0.6} />
              <circle cx={hx} cy={hy} r={rPx} fill="#0f172a" stroke={color} strokeWidth={1.6} />
              <text
                x={hx}
                y={hy - rPx - 3.5}
                fontSize={7.5}
                fontWeight="bold"
                fill="#e2e8f0"
                textAnchor="middle"
                fontFamily="monospace"
              >
                H{idx + 1}
              </text>
            </g>
          );
        })}

        {/* Plate Dimension Labels */}
        <text x={cx} y={cy + ph / 2 + 12} fontSize={8} fill="#cbd5e1" textAnchor="middle" fontFamily="monospace">
          W = {conn.plateWidthMm} mm × H = {conn.plateHeightMm} mm × t = {conn.plateThicknessMm} mm
        </text>
      </svg>
    );
  };

  return (
    <div className="bg-white border border-slate-200 rounded-2xl p-5 shadow-xs space-y-4">
      <div className="flex items-center justify-between gap-2 flex-wrap border-b border-slate-100 pb-3">
        <div className="flex items-center gap-2">
          <div className="w-8 h-8 rounded-lg bg-slate-900 text-white flex items-center justify-center">
            <Wrench className="w-4 h-4" />
          </div>
          <div>
            <h2 className="text-sm font-bold text-slate-900">
              6. Bolted Plate &amp; Connection Force Verification
            </h2>
            <p className="text-[11px] text-slate-500">
              EN 1993-1-8 / EN 1993-1-4 Stainless Plates · Custom Bolt Coordinates &amp; Sizes
            </p>
          </div>
        </div>
        <div className="flex items-center gap-2">
          {enabledCount > 0 && (
            <span
              className={`px-2 py-0.5 text-[10px] font-mono font-bold rounded border ${
                allPass
                  ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                  : 'bg-rose-50 text-rose-700 border-rose-200'
              }`}
            >
              {enabledCount} Plate{enabledCount > 1 ? 's' : ''} · {allPass ? 'PASS' : 'FAIL'}
            </span>
          )}
          <button
            type="button"
            onClick={handleAddConnection}
            className="inline-flex items-center gap-1 px-2.5 py-1.5 text-[11px] font-bold bg-syspal-red hover:bg-syspal-charcoal text-white rounded-lg transition-colors cursor-pointer"
          >
            <Plus className="w-3.5 h-3.5" />
            <span>Add Bolt Plate</span>
          </button>
        </div>
      </div>

      {connections.length === 0 ? (
        <div className="bg-slate-50 border border-dashed border-slate-300 rounded-xl p-4 text-center space-y-2">
          <p className="text-xs text-slate-600">
            No bolted plate connections configured. Add a stainless baseplate, end-plate, or bracket plate to check bolt &amp; plate forces.
          </p>
          <button
            type="button"
            onClick={handleAddConnection}
            className="inline-flex items-center gap-1 px-3 py-1.5 text-xs font-bold bg-syspal-red text-white rounded-lg cursor-pointer"
          >
            <Plus className="w-3.5 h-3.5" />
            <span>Add First Bolt Plate</span>
          </button>
        </div>
      ) : (
        <>
          {/* Plate Connection Selector Tabs */}
          <div className="flex flex-wrap gap-1.5">
            {connections.map((conn, idx) => {
              const res = results.find((r) => r.id === conn.id);
              const isSel = activeConn?.id === conn.id;
              return (
                <button
                  key={conn.id}
                  type="button"
                  onClick={() => setSelectedId(conn.id)}
                  className={`flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg border text-left transition-colors cursor-pointer ${
                    isSel
                      ? 'bg-slate-900 text-white border-slate-900 shadow-xs'
                      : 'bg-slate-50 text-slate-700 border-slate-200 hover:bg-slate-100'
                  }`}
                >
                  {!conn.enabled ? (
                    <span className="w-2 h-2 rounded-full bg-slate-400" />
                  ) : res?.isPass ? (
                    <CheckCircle2 className="w-3.5 h-3.5 text-emerald-400 shrink-0" />
                  ) : (
                    <XCircle className="w-3.5 h-3.5 text-rose-400 shrink-0" />
                  )}
                  <span className="text-[11px] font-bold truncate max-w-[140px]">
                    #{idx + 1} {conn.label || 'Plate'}
                  </span>
                  <span className={`text-[10px] font-mono ${isSel ? 'text-slate-300' : 'text-slate-500'}`}>
                    {conn.boltSize}
                  </span>
                </button>
              );
            })}
          </div>

          {activeConn && (
            <div className="bg-slate-50 border border-slate-200 rounded-xl p-3.5 space-y-3.5">
              {/* Connection Header Row */}
              <div className="grid grid-cols-1 sm:grid-cols-12 gap-2.5 items-end">
                <div className="sm:col-span-5">
                  <label className="block text-[10px] font-semibold text-slate-600 mb-1">
                    Plate Connection Label
                  </label>
                  <input
                    type="text"
                    value={activeConn.label}
                    onChange={(e) => updateConn(activeConn.id, 'label', e.target.value)}
                    className="w-full px-2.5 py-1.5 text-xs font-semibold bg-white border border-slate-300 rounded-lg"
                  />
                </div>
                <div className="sm:col-span-5">
                  <label className="block text-[10px] font-semibold text-slate-600 mb-1">
                    Connection Force Source
                  </label>
                  <select
                    value={activeConn.forceSource}
                    onChange={(e) =>
                      updateConn(activeConn.id, 'forceSource', e.target.value as BoltForceSource)
                    }
                    className="w-full px-2 py-1.5 text-xs font-semibold bg-white border border-slate-300 rounded-lg"
                  >
                    {(Object.keys(FORCE_SOURCE_LABELS) as BoltForceSource[]).map((src) => (
                      <option key={src} value={src}>
                        {FORCE_SOURCE_LABELS[src]}
                      </option>
                    ))}
                  </select>
                </div>
                <div className="sm:col-span-2 flex items-center justify-end gap-1">
                  <button
                    type="button"
                    onClick={() => handleDuplicateConnection(activeConn)}
                    title="Duplicate plate connection"
                    className="p-1.5 text-slate-600 hover:text-slate-900 bg-white border border-slate-300 rounded-lg cursor-pointer"
                  >
                    <Copy className="w-3.5 h-3.5" />
                  </button>
                  <button
                    type="button"
                    onClick={() => handleDeleteConnection(activeConn.id)}
                    title="Delete plate connection"
                    className="p-1.5 text-rose-600 hover:text-rose-800 bg-white border border-rose-200 rounded-lg cursor-pointer"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>

              <div className="flex items-center justify-between flex-wrap gap-2">
                <label className="inline-flex items-center gap-1.5 text-xs font-semibold text-slate-700 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={activeConn.enabled}
                    onChange={(e) => updateConn(activeConn.id, 'enabled', e.target.checked)}
                    className="w-3.5 h-3.5 rounded border-slate-300 text-syspal-red"
                  />
                  <span>Include in Platform Pass/Fail Check</span>
                </label>

                {activeResult && (
                  <div className="text-[11px] font-mono bg-white border border-slate-200 rounded-md px-2.5 py-1 text-slate-700">
                    ULS Forces: Ned={activeResult.appliedAxialKn} kN · Ved={activeResult.appliedShearKn} kN · Med={activeResult.appliedMomentKnM} kN·m
                  </div>
                )}
              </div>

              {activeConn.forceSource === 'custom_manual' && (
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 bg-amber-50/70 border border-amber-200 rounded-lg p-2.5">
                  <div>
                    <label className="block text-[10px] font-semibold text-slate-600 mb-0.5">
                      Axial Ned (kN, +Tens)
                    </label>
                    <NumericInput
                      allowNegative
                      step={0.5}
                      fallback={0}
                      value={activeConn.customAxialKn ?? 0}
                      onChangeValue={(v) => updateConn(activeConn.id, 'customAxialKn', v)}
                      className="w-full px-2 py-1 text-xs font-mono bg-white border border-slate-300 rounded"
                    />
                  </div>
                  <div>
                    <label className="block text-[10px] font-semibold text-slate-600 mb-0.5">
                      Shear Ved (kN)
                    </label>
                    <NumericInput
                      step={0.5}
                      min={0}
                      fallback={0}
                      value={activeConn.customShearKn ?? 10}
                      onChangeValue={(v) => updateConn(activeConn.id, 'customShearKn', v)}
                      className="w-full px-2 py-1 text-xs font-mono bg-white border border-slate-300 rounded"
                    />
                  </div>
                  <div>
                    <label className="block text-[10px] font-semibold text-slate-600 mb-0.5">
                      Moment Med (kN·m)
                    </label>
                    <NumericInput
                      step={0.2}
                      min={0}
                      fallback={0}
                      value={activeConn.customMomentKnM ?? 1.5}
                      onChangeValue={(v) => updateConn(activeConn.id, 'customMomentKnM', v)}
                      className="w-full px-2 py-1 text-xs font-mono bg-white border border-slate-300 rounded"
                    />
                  </div>
                  <div>
                    <label className="block text-[10px] font-semibold text-slate-600 mb-0.5">
                      Torsion Ted (kN·m)
                    </label>
                    <NumericInput
                      step={0.2}
                      min={0}
                      fallback={0}
                      value={activeConn.customTorsionKnM ?? 0}
                      onChangeValue={(v) => updateConn(activeConn.id, 'customTorsionKnM', v)}
                      className="w-full px-2 py-1 text-xs font-mono bg-white border border-slate-300 rounded"
                    />
                  </div>
                </div>
              )}

              {/* Plate Dimensions & Stainless Plate Material */}
              <div className="grid grid-cols-3 sm:grid-cols-6 gap-2">
                <div>
                  <label className="block text-[10px] font-semibold text-slate-600 mb-1">
                    Width W (mm)
                  </label>
                  <NumericInput
                    step={10}
                    min={40}
                    max={1200}
                    fallback={100}
                    value={activeConn.plateWidthMm}
                    onChangeValue={(v) => updateConn(activeConn.id, 'plateWidthMm', v)}
                    className="w-full px-2 py-1.5 text-xs font-mono font-bold bg-white border border-slate-300 rounded-lg"
                  />
                </div>
                <div>
                  <label className="block text-[10px] font-semibold text-slate-600 mb-1">
                    Height H (mm)
                  </label>
                  <NumericInput
                    step={10}
                    min={40}
                    max={1200}
                    fallback={100}
                    value={activeConn.plateHeightMm}
                    onChangeValue={(v) => updateConn(activeConn.id, 'plateHeightMm', v)}
                    className="w-full px-2 py-1.5 text-xs font-mono font-bold bg-white border border-slate-300 rounded-lg"
                  />
                </div>
                <div>
                  <label className="block text-[10px] font-semibold text-slate-600 mb-1">
                    Thick t (mm)
                  </label>
                  <NumericInput
                    step={1}
                    min={3}
                    max={60}
                    fallback={6}
                    value={activeConn.plateThicknessMm}
                    onChangeValue={(v) => updateConn(activeConn.id, 'plateThicknessMm', v)}
                    className="w-full px-2 py-1.5 text-xs font-mono font-bold bg-white border border-slate-300 rounded-lg"
                  />
                </div>
                <div>
                  <label className="block text-[10px] font-semibold text-slate-600 mb-1">
                    Plate Grade
                  </label>
                  <select
                    value={activeConn.plateGrade}
                    onChange={(e) => updateConn(activeConn.id, 'plateGrade', e.target.value as StainlessPlateGrade)}
                    className="w-full px-1.5 py-1.5 text-xs font-semibold bg-white border border-slate-300 rounded-lg"
                  >
                    {STAINLESS_PLATE_GRADES.map((g) => (
                      <option key={g} value={g}>
                        {g} ({PLATE_GRADE_SPECS[g].fyMpa} MPa)
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-[10px] font-semibold text-slate-600 mb-1">
                    Bolt Size
                  </label>
                  <select
                    value={activeConn.boltSize}
                    onChange={(e) => updateConn(activeConn.id, 'boltSize', e.target.value as BoltSizeM)}
                    className="w-full px-1.5 py-1.5 text-xs font-mono font-bold bg-white border border-slate-300 rounded-lg"
                  >
                    {BOLT_SIZES_ORDER.map((sz) => (
                      <option key={sz} value={sz}>
                        {sz} (Ø{BOLT_SIZE_SPECS[sz].d0Mm} hole)
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-[10px] font-semibold text-slate-600 mb-1">
                    Bolt Grade
                  </label>
                  <select
                    value={activeConn.boltGrade}
                    onChange={(e) => updateConn(activeConn.id, 'boltGrade', e.target.value as BoltGrade)}
                    className="w-full px-1.5 py-1.5 text-xs font-semibold bg-white border border-slate-300 rounded-lg"
                  >
                    {(Object.keys(BOLT_GRADE_SPECS) as BoltGrade[]).map((bg) => (
                      <option key={bg} value={bg}>
                        {bg}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              {/* Compatibility Warning & Correct Bolt Check */}
              {activeResult && (
                <div className="space-y-1.5">
                  <div
                    className={`flex items-center justify-between gap-2 px-3 py-2 rounded-lg border text-[11px] ${
                      activeResult.isPass
                        ? 'bg-emerald-50 border-emerald-200 text-emerald-900'
                        : 'bg-rose-50 border-rose-200 text-rose-900'
                    }`}
                  >
                    <span>
                      <strong>Bolt Check:</strong> {activeConn.holes.length}× {activeConn.boltSize} {activeConn.boltGrade} on {activeConn.plateGrade} plate →{' '}
                      <strong>{activeResult.isPass ? 'CORRECT BOLT & PLATE PASS' : 'CAPACITY / EDGE FAIL'}</strong>
                    </span>
                    <span className="font-mono font-bold shrink-0">
                      Min Bolt: {activeResult.recommendedBoltLabel}
                    </span>
                  </div>

                  {activeResult.compatibilityWarning && (
                    <div className="flex items-start gap-2 px-3 py-1.5 rounded-lg bg-amber-50 border border-amber-300 text-[11px] text-amber-900">
                      <AlertTriangle className="w-3.5 h-3.5 text-amber-600 shrink-0 mt-0.5" />
                      <span>{activeResult.compatibilityWarning}</span>
                    </div>
                  )}
                </div>
              )}

              {/* Interactive SVG Diagram + Arbitrary Hole Pattern & Coordinates */}
              <div className="grid grid-cols-1 md:grid-cols-12 gap-3 items-start">
                <div className="md:col-span-5 space-y-2">
                  {renderPlateSvg(activeConn, activeResult)}
                  {activeResult && (
                    <div className="grid grid-cols-2 gap-1.5 text-[10px] font-mono">
                      <div className="bg-white border border-slate-200 rounded px-2 py-1">
                        <span className="text-slate-500 block">Bolt V+T</span>
                        <strong className={activeResult.boltCombinedUtilization <= 1 ? 'text-emerald-700' : 'text-rose-700'}>
                          {(activeResult.boltCombinedUtilization * 100).toFixed(1)}%
                        </strong>
                      </div>
                      <div className="bg-white border border-slate-200 rounded px-2 py-1">
                        <span className="text-slate-500 block">Plate Bearing</span>
                        <strong className={activeResult.plateBearingUtilization <= 1 ? 'text-emerald-700' : 'text-rose-700'}>
                          {(activeResult.plateBearingUtilization * 100).toFixed(1)}%
                        </strong>
                      </div>
                      <div className="bg-white border border-slate-200 rounded px-2 py-1">
                        <span className="text-slate-500 block">Plate Bending</span>
                        <strong className={activeResult.plateBendingUtilization <= 1 ? 'text-emerald-700' : 'text-rose-700'}>
                          {(activeResult.plateBendingUtilization * 100).toFixed(1)}%
                        </strong>
                      </div>
                      <div className="bg-white border border-slate-200 rounded px-2 py-1">
                        <span className="text-slate-500 block">Edge / Pitch</span>
                        <strong className={activeResult.isGeometryCompliant ? 'text-emerald-700' : 'text-rose-700'}>
                          {activeResult.minEdgeDistanceMm.toFixed(0)} / {activeResult.minBoltSpacingMm.toFixed(0)} mm
                        </strong>
                      </div>
                    </div>
                  )}
                </div>

                <div className="md:col-span-7 space-y-2">
                  <div className="flex items-center justify-between gap-1.5 flex-wrap">
                    <span className="text-[11px] font-bold text-slate-700">
                      Hole Positions from Center ({activeConn.holes.length} holes)
                    </span>
                    <div className="flex flex-wrap gap-1">
                      <button
                        type="button"
                        onClick={() => applyHolePattern(activeConn, 2, 2)}
                        className="px-2 py-0.5 text-[10px] font-semibold bg-white hover:bg-slate-100 border border-slate-300 rounded cursor-pointer"
                      >
                        4-Bolt
                      </button>
                      <button
                        type="button"
                        onClick={() => applyHolePattern(activeConn, 3, 2)}
                        className="px-2 py-0.5 text-[10px] font-semibold bg-white hover:bg-slate-100 border border-slate-300 rounded cursor-pointer"
                      >
                        6-Bolt
                      </button>
                      <button
                        type="button"
                        onClick={() => applyHolePattern(activeConn, 2, 4)}
                        className="px-2 py-0.5 text-[10px] font-semibold bg-white hover:bg-slate-100 border border-slate-300 rounded cursor-pointer"
                      >
                        8-Bolt
                      </button>
                      <button
                        type="button"
                        onClick={() => handleAddSingleHole(activeConn)}
                        className="px-2 py-0.5 text-[10px] font-bold bg-syspal-red text-white rounded cursor-pointer inline-flex items-center gap-0.5"
                      >
                        <Plus className="w-3 h-3" />
                        <span>Hole</span>
                      </button>
                    </div>
                  </div>

                  <div className="max-h-56 overflow-y-auto border border-slate-200 rounded-lg bg-white">
                    <table className="w-full text-[10px] font-mono">
                      <thead className="bg-slate-100 text-slate-600 sticky top-0">
                        <tr>
                          <th className="px-1.5 py-1 text-left">#</th>
                          <th className="px-1.5 py-1 text-left">X (mm)</th>
                          <th className="px-1.5 py-1 text-left">Y (mm)</th>
                          <th className="px-1.5 py-1 text-left">Bolt</th>
                          <th className="px-1.5 py-1 text-right">V / T kN</th>
                          <th className="px-1.5 py-1 text-right">Util</th>
                          <th className="px-1 py-1"></th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100">
                        {activeConn.holes.map((h, idx) => {
                          const detail = activeResult?.boltDetails[idx];
                          return (
                            <tr key={h.id} className={detail && !detail.isPass ? 'bg-rose-50/60' : ''}>
                              <td className="px-1.5 py-1 font-bold text-slate-700">H{idx + 1}</td>
                              <td className="px-1 py-1">
                                <NumericInput
                                  allowNegative
                                  step={5}
                                  fallback={0}
                                  value={h.xMm}
                                  onChangeValue={(v) => handleUpdateHole(activeConn, h.id, { xMm: v })}
                                  className="w-14 px-1 py-0.5 border border-slate-300 rounded text-[10px]"
                                />
                              </td>
                              <td className="px-1 py-1">
                                <NumericInput
                                  allowNegative
                                  step={5}
                                  fallback={0}
                                  value={h.yMm}
                                  onChangeValue={(v) => handleUpdateHole(activeConn, h.id, { yMm: v })}
                                  className="w-14 px-1 py-0.5 border border-slate-300 rounded text-[10px]"
                                />
                              </td>
                              <td className="px-1 py-1">
                                <select
                                  value={h.boltSizeOverride || ''}
                                  onChange={(e) =>
                                    handleUpdateHole(activeConn, h.id, {
                                      boltSizeOverride: (e.target.value || undefined) as BoltSizeM | undefined,
                                    })
                                  }
                                  className="px-1 py-0.5 border border-slate-300 rounded text-[10px] bg-white"
                                >
                                  <option value="">{activeConn.boltSize}</option>
                                  {BOLT_SIZES_ORDER.map((sz) => (
                                    <option key={sz} value={sz}>
                                      {sz}
                                    </option>
                                  ))}
                                </select>
                              </td>
                              <td className="px-1.5 py-1 text-right text-slate-600">
                                {detail ? `${detail.shearForceKn}/${detail.tensionForceKn}` : '-'}
                              </td>
                              <td className="px-1.5 py-1 text-right font-bold">
                                {detail ? (
                                  <span className={detail.isPass ? 'text-emerald-700' : 'text-rose-700'}>
                                    {!detail.isGeometryValid
                                      ? 'EDGE!'
                                      : `${Math.round(Math.max(detail.combinedInteraction, detail.bearingUtilization) * 100)}%`}
                                  </span>
                                ) : (
                                  '-'
                                )}
                              </td>
                              <td className="px-1 py-1 text-right">
                                <button
                                  type="button"
                                  onClick={() => handleDeleteHole(activeConn, h.id)}
                                  disabled={activeConn.holes.length <= 1}
                                  className="text-slate-400 hover:text-rose-600 disabled:opacity-30 cursor-pointer"
                                >
                                  <Trash2 className="w-3 h-3" />
                                </button>
                              </td>
                            </tr>
                          );
                        })}
                      </tbody>
                    </table>
                  </div>
                </div>
              </div>
            </div>
          )}
        </>
      )}
    </div>
  );
};
