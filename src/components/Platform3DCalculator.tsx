import React, { useEffect, useState } from 'react';
import {
  AccessPlatform3DInputs,
  AccessPlatform3DResults,
  CustomMaterialConfig,
  LandingSupportType,
  ProjectMetadata,
  StairEdgeAlignment,
  StairFlightDirection,
  StairPlacement,
  SteelGrade,
  SteelSection,
} from '../types';
import { STANDARD_SECTIONS, STEEL_GRADES } from '../data/steelSections';
import { Platform3DViewport } from './Platform3DViewport';
import { CustomBeamBuilder } from './CustomBeamBuilder';
import {
  AlertTriangle,
  CheckCircle2,
  FileDown,
  Layers,
  Package,
  Plus,
  ShieldCheck,
  Users,
} from 'lucide-react';

interface Platform3DCalculatorProps {
  inputs: AccessPlatform3DInputs;
  setInputs: React.Dispatch<React.SetStateAction<AccessPlatform3DInputs>>;
  results: AccessPlatform3DResults;
  customSections: SteelSection[];
  onAddCustomSection?: (section: SteelSection) => void;
  onDeleteCustomSection?: (id: string) => void;
  metadata?: ProjectMetadata;
  onExportPdf?: () => Promise<void>;
}

export const Platform3DCalculator: React.FC<Platform3DCalculatorProps> = ({
  inputs,
  setInputs,
  results,
  customSections,
  onAddCustomSection,
  onDeleteCustomSection,
  metadata,
  onExportPdf,
}) => {
  const [customModalTarget, setCustomModalTarget] = useState<'beam' | 'column' | null>(null);
  const [legsDraft, setLegsDraft] = useState<string>(String(inputs.legsQuantity || 4));
  const allSections = [...STANDARD_SECTIONS, ...customSections];

  useEffect(() => {
    setLegsDraft(String(inputs.legsQuantity || 4));
  }, [inputs.legsQuantity]);

  const handleLegsInputChange = (raw: string) => {
    setLegsDraft(raw);
    const parsed = parseInt(raw, 10);
    if (!Number.isNaN(parsed) && parsed >= 4) {
      updateField('legsQuantity', Math.min(100, parsed));
    }
  };

  const handleLegsInputBlur = () => {
    const parsed = parseInt(legsDraft, 10);
    const normalized = Number.isNaN(parsed) ? 4 : Math.max(4, Math.min(100, parsed));
    updateField('legsQuantity', normalized);
    setLegsDraft(String(normalized));
  };
  const isOverallPass = results.overallPlatformStatus === 'PASS';
  const beamMaxUtil = Math.max(
    results.beamBendingUtilization,
    results.beamBucklingUtilization,
    results.beamShearUtilization,
    results.beamDeflectionUtilization
  );

  const updateCustomMaterial = <K extends keyof CustomMaterialConfig>(
    field: K,
    value: CustomMaterialConfig[K]
  ) => {
    setInputs((prev) => ({
      ...prev,
      customMaterial: {
        ...prev.customMaterial,
        [field]: value,
      },
    }));
  };

  const applyCustomMaterialPreset = (preset: 'alu6082' | 'duplex2205' | 's690ql') => {
    const configs: Record<'alu6082' | 'duplex2205' | 's690ql', CustomMaterialConfig> = {
      alu6082: {
        name: 'Aluminum 6082-T6 (EN AW-6082)',
        fyMpa: 250,
        fuMpa: 295,
        eModulusGpa: 70,
        densityKgPerM3: 2700,
        gammaM0: 1.10,
        gammaM1: 1.10,
        isStainlessOrAlloy: true,
      },
      duplex2205: {
        name: 'Duplex Stainless 2205 (1.4462)',
        fyMpa: 460,
        fuMpa: 640,
        eModulusGpa: 200,
        densityKgPerM3: 7800,
        gammaM0: 1.10,
        gammaM1: 1.10,
        isStainlessOrAlloy: true,
      },
      s690ql: {
        name: 'High-Strength Steel S690QL',
        fyMpa: 690,
        fuMpa: 770,
        eModulusGpa: 210,
        densityKgPerM3: 7850,
        gammaM0: 1.00,
        gammaM1: 1.00,
        isStainlessOrAlloy: false,
      },
    };
    setInputs((prev) => ({
      ...prev,
      useCustomMaterial: true,
      customMaterial: configs[preset],
    }));
  };

  const updateField = <K extends keyof AccessPlatform3DInputs>(
    field: K,
    value: AccessPlatform3DInputs[K]
  ) => {
    setInputs((prev) => ({ ...prev, [field]: value }));
  };

  const updateRemoteMass = <K extends keyof AccessPlatform3DInputs['remoteMass']>(
    field: K,
    value: AccessPlatform3DInputs['remoteMass'][K]
  ) => {
    setInputs((prev) => ({
      ...prev,
      remoteMass: {
        ...prev.remoteMass,
        [field]: value,
      },
    }));
  };

  const applyRemotePreset = (preset: 'center' | 'fl' | 'fr' | 'rl' | 'rr' | 'front_mid') => {
    const Lx = inputs.platformLengthMeters;
    const Dz = inputs.platformDepthMeters;
    const edgePadX = Math.min(0.45, Lx * 0.15);
    const edgePadZ = Math.min(0.4, Dz * 0.18);
    let x = Lx / 2;
    let z = Dz / 2;

    if (preset === 'fl') {
      x = edgePadX;
      z = Dz - edgePadZ;
    } else if (preset === 'fr') {
      x = Lx - edgePadX;
      z = Dz - edgePadZ;
    } else if (preset === 'rl') {
      x = edgePadX;
      z = edgePadZ;
    } else if (preset === 'rr') {
      x = Lx - edgePadX;
      z = edgePadZ;
    } else if (preset === 'front_mid') {
      x = Lx / 2;
      z = Dz - edgePadZ;
    }

    setInputs((prev) => ({
      ...prev,
      remoteMass: {
        ...prev.remoteMass,
        enabled: true,
        positionXMeters: Number(x.toFixed(2)),
        positionZMeters: Number(z.toFixed(2)),
      },
    }));
  };

  const zShareFrontPct =
    inputs.platformDepthMeters > 0
      ? Math.round((Math.min(inputs.platformDepthMeters, Math.max(0, inputs.remoteMass.positionZMeters)) / inputs.platformDepthMeters) * 100)
      : 50;
  const zShareRearPct = 100 - zShareFrontPct;

  const twoRPlusG = 2 * results.stairStepRiseMm + results.stairStepGoingMm;

  const renderUtilRow = (
    title: string,
    standardClause: string,
    detail: string,
    util: number,
    isPass: boolean
  ) => {
    const pct = Math.min(100, Math.max(0, util * 100));
    const barColor = !isPass
      ? 'bg-rose-600'
      : util > 0.85
      ? 'bg-amber-500'
      : 'bg-emerald-600';

    return (
      <tr className="border-b border-slate-100 last:border-none">
        <td className="py-3 pr-3 align-top">
          <div className="font-semibold text-slate-900 text-xs">{title}</div>
          <div className="text-[11px] text-slate-500">{standardClause}</div>
        </td>
        <td className="py-3 px-3 align-top font-mono text-[11px] text-slate-700">{detail}</td>
        <td className="py-3 px-3 align-top w-36">
          <div className="flex items-center justify-between text-[11px] font-mono mb-1">
            <span className={isPass ? 'text-slate-700 font-semibold' : 'text-rose-700 font-bold'}>
              {(util * 100).toFixed(1)}%
            </span>
          </div>
          <div className="w-full h-1.5 bg-slate-200 rounded-full overflow-hidden">
            <div className={`h-full ${barColor}`} style={{ width: `${pct}%` }} />
          </div>
        </td>
        <td className="py-3 pl-3 align-top text-right">
          <span
            className={`inline-flex items-center gap-1 px-2 py-0.5 rounded text-[11px] font-bold ${
              isPass
                ? 'bg-emerald-50 text-emerald-700 border border-emerald-200'
                : 'bg-rose-50 text-rose-700 border border-rose-200'
            }`}
          >
            {isPass ? <CheckCircle2 className="w-3 h-3" /> : <AlertTriangle className="w-3 h-3" />}
            {isPass ? 'PASS' : 'FAIL'}
          </span>
        </td>
      </tr>
    );
  };

  return (
    <div className="space-y-6">
      {/* Top Banner */}
      <div className="bg-white border border-slate-200 rounded-2xl p-5 shadow-xs flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div>
          <div className="flex items-center gap-2.5 flex-wrap">
            <h1 className="text-xl font-extrabold tracking-tight text-slate-900">
              3D {results.legsCount}-Leg Access Platform & Stairway Calculator
            </h1>
            <span
              className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md text-xs font-bold border ${
                isOverallPass
                  ? 'bg-emerald-50 text-emerald-800 border-emerald-200'
                  : 'bg-rose-50 text-rose-800 border-rose-200'
              }`}
            >
              {isOverallPass ? <CheckCircle2 className="w-3.5 h-3.5" /> : <AlertTriangle className="w-3.5 h-3.5" />}
              {isOverallPass ? 'CERTIFIED PASS' : 'DESIGN CHECK FAILED'}
            </span>
          </div>
          <p className="text-xs text-slate-600 mt-1">
            Structural verification of {results.legsCount}-leg access platforms with inclined access stairs, perimeter guardrails, and eccentric remote platform equipment mass per{' '}
            <span className="font-semibold text-slate-800">EN 1993-1-1 / EN 1993-1-4</span> &{' '}
            <span className="font-semibold text-slate-800">EN ISO 14122-2 / -3</span>.
            {metadata?.componentMark ? ` · Mark: ${metadata.componentMark}` : ''}
          </p>
        </div>

        {onExportPdf && (
          <button
            type="button"
            onClick={onExportPdf}
            className="px-4 py-2.5 bg-indigo-900 hover:bg-indigo-800 text-white rounded-xl text-xs font-bold inline-flex items-center gap-2 transition-colors cursor-pointer shrink-0 shadow-xs"
          >
            <FileDown className="w-4 h-4 text-indigo-300" />
            <span>Export 3D Platform Report (PDF)</span>
          </button>
        )}
      </div>

      {/* 3D Interactive Viewport */}
      <Platform3DViewport
        inputs={inputs}
        results={results}
        customSections={customSections}
        onLegsQuantityChange={(qty) => updateField('legsQuantity', qty)}
      />

      {/* 4-Column KPI Strip */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="bg-white border border-slate-200 rounded-xl p-4 shadow-xs">
          <div className="text-[11px] font-bold uppercase tracking-wider text-slate-500">
            Governing Beam ({results.governingBeamSide})
          </div>
          <div className="mt-1 flex items-baseline justify-between">
            <span className={`text-2xl font-extrabold font-mono ${results.isBeamPass ? 'text-slate-900' : 'text-rose-700'}`}>
              {(beamMaxUtil * 100).toFixed(1)}%
            </span>
            <span className="text-xs font-mono text-slate-600">
              {results.beamDesignMomentMedKnM} / {results.beamBucklingResistanceMbRdKnM} kNm
            </span>
          </div>
          <div className="text-[11px] text-slate-500 mt-1 font-mono">
            Defl: {results.beamDeflectionMm} mm (Lim {results.beamAllowableDeflectionMm} mm)
          </div>
        </div>

        <div className="bg-white border border-slate-200 rounded-xl p-4 shadow-xs">
          <div className="text-[11px] font-bold uppercase tracking-wider text-slate-500">
            {results.legsCount} Support Legs (Buckling)
          </div>
          <div className="mt-1 flex items-baseline justify-between">
            <span className={`text-2xl font-extrabold font-mono ${results.isColumnPass ? 'text-slate-900' : 'text-rose-700'}`}>
              {(results.columnCombinedUtilization * 100).toFixed(1)}%
            </span>
            <span className="text-xs font-mono text-slate-600">
              λ̄ = {results.columnSlendernessLambdaBar}
            </span>
          </div>
          <div className="text-[11px] text-slate-500 mt-1 font-mono">
            N_Ed = {results.maxColumnAxialNedKn} kN / N_b,Rd = {results.columnBucklingResistanceNbRdKn} kN
          </div>
        </div>

        <div className="bg-white border border-slate-200 rounded-xl p-4 shadow-xs">
          <div className="text-[11px] font-bold uppercase tracking-wider text-slate-500">
            Peak Leg Reaction (ULS)
          </div>
          <div className="mt-1 flex items-baseline justify-between">
            <span className={`text-2xl font-extrabold font-mono ${results.isBaseOrCastorPass ? 'text-slate-900' : 'text-rose-700'}`}>
              {results.maxCornerReactionKn} kN
            </span>
            <span className="text-xs font-mono text-slate-600">
              {results.maxCornerReactionKg} kg serv
            </span>
          </div>
          <div className="text-[11px] text-slate-500 mt-1 font-mono">
            Stair Foot: {results.stairFootReactionKn} kN · Foot Limit {inputs.cornerCapacityKg} kg
          </div>
        </div>

        <div className="bg-white border border-slate-200 rounded-xl p-4 shadow-xs">
          <div className="text-[11px] font-bold uppercase tracking-wider text-slate-500">
            Stability & EN ISO 14122-3 Stairs
          </div>
          <div className="mt-1 flex items-baseline justify-between">
            <span className={`text-2xl font-extrabold font-mono ${results.isStabilityPass ? 'text-slate-900' : 'text-rose-700'}`}>
              {results.overturningSafetyFactor.toFixed(2)}×
            </span>
            <span
              className={`text-xs font-bold ${
                results.isStairGeometryCompliant ? 'text-emerald-700' : 'text-rose-700'
              }`}
            >
              Stairs: {results.isStairGeometryCompliant ? 'Compliant' : 'Check Pitch'}
            </span>
          </div>
          <div className="text-[11px] text-slate-500 mt-1 font-mono">
            {results.stairNumberOfSteps} steps · R {results.stairStepRiseMm} × G {results.stairStepGoingMm} mm
          </div>
        </div>
      </div>

      {/* Main Two-Column Grid */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* LEFT COLUMN: Inputs & Remote Mass */}
        <div className="lg:col-span-5 space-y-5">
          {/* 1. Platform Envelope & Sections */}
          <div className="bg-white border border-slate-200 rounded-2xl p-5 shadow-xs space-y-4">
            <div className="flex items-center justify-between border-b border-slate-100 pb-3">
              <div className="flex items-center gap-2">
                <Layers className="w-4 h-4 text-indigo-700" />
                <h2 className="text-sm font-bold text-slate-900">1. Platform Dimensions & Steelwork</h2>
              </div>
              <span className="text-[11px] font-mono text-slate-500">
                Area: {results.platformAreaM2} m²
              </span>
            </div>

            <div className="grid grid-cols-3 gap-3">
              <div>
                <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                  Length Lx (m)
                </label>
                <input
                  type="number"
                  step="0.1"
                  min="1.2"
                  max="18"
                  value={inputs.platformLengthMeters}
                  onChange={(e) => updateField('platformLengthMeters', Math.max(1.2, parseFloat(e.target.value) || 1.2))}
                  className="w-full px-2.5 py-1.5 text-sm font-mono border border-slate-300 rounded-lg focus:ring-2 focus:ring-indigo-500 focus:border-indigo-500"
                />
              </div>
              <div>
                <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                  Depth Dz (m)
                </label>
                <input
                  type="number"
                  step="0.1"
                  min="0.8"
                  max="12"
                  value={inputs.platformDepthMeters}
                  onChange={(e) => updateField('platformDepthMeters', Math.max(0.8, parseFloat(e.target.value) || 0.8))}
                  className="w-full px-2.5 py-1.5 text-sm font-mono border border-slate-300 rounded-lg focus:ring-2 focus:ring-indigo-500 focus:border-indigo-500"
                />
              </div>
              <div>
                <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                  Deck Height Hy (m)
                </label>
                <input
                  type="number"
                  step="0.1"
                  min="0.5"
                  max="10"
                  value={inputs.platformHeightMeters}
                  onChange={(e) => updateField('platformHeightMeters', Math.max(0.5, parseFloat(e.target.value) || 0.5))}
                  className="w-full px-2.5 py-1.5 text-sm font-mono border border-slate-300 rounded-lg focus:ring-2 focus:ring-indigo-500 focus:border-indigo-500"
                />
              </div>
            </div>

            {/* Legs Quantity */}
            <div className="bg-slate-50 border border-slate-200 rounded-xl p-3 space-y-2">
              <div className="flex items-center justify-between gap-3">
                <div>
                  <label className="block text-[11px] font-bold text-slate-700">
                    Support Legs Quantity (Total Posts)
                  </label>
                  <div className="text-[11px] font-mono text-slate-500">
                    {results.baysAlongLength} span bay(s) · Eff. Beam Span = {results.effectiveBeamSpanMeters} m
                  </div>
                </div>
                <input
                  type="number"
                  step="1"
                  min="4"
                  max="100"
                  value={legsDraft}
                  onChange={(e) => handleLegsInputChange(e.target.value)}
                  onBlur={handleLegsInputBlur}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') handleLegsInputBlur();
                  }}
                  aria-label="Support Legs Quantity"
                  className="w-24 px-2.5 py-1.5 text-sm font-mono font-bold text-center bg-white border border-slate-300 rounded-lg focus:ring-2 focus:ring-indigo-500 focus:border-indigo-500"
                />
              </div>
              <div className="flex flex-wrap gap-1.5">
                {[4, 6, 8, 10, 12].map((qty) => (
                  <button
                    key={qty}
                    type="button"
                    onClick={() => updateField('legsQuantity', qty)}
                    className={`px-2.5 py-1 text-[11px] font-semibold rounded-md border transition-colors cursor-pointer ${
                      inputs.legsQuantity === qty
                        ? 'bg-indigo-900 text-white border-indigo-900'
                        : 'bg-white text-slate-700 border-slate-200 hover:bg-indigo-50'
                    }`}
                  >
                    {qty} Legs ({Math.ceil(qty / 2)}×2)
                  </button>
                ))}
              </div>
            </div>

            {/* Material Selection: Standard Grades OR Custom Material */}
            <div className="space-y-2.5">
              <div className="flex items-center justify-between">
                <label className="text-[11px] font-semibold text-slate-600">
                  Structural Material & Grade
                </label>
                <label className="inline-flex items-center gap-1.5 text-[11px] font-bold text-indigo-800 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={inputs.useCustomMaterial}
                    onChange={(e) => updateField('useCustomMaterial', e.target.checked)}
                    className="w-3.5 h-3.5 rounded border-indigo-300 text-indigo-700"
                  />
                  <span>Use Custom Material</span>
                </label>
              </div>

              {!inputs.useCustomMaterial ? (
                <select
                  value={inputs.steelGrade}
                  onChange={(e) => updateField('steelGrade', e.target.value as SteelGrade)}
                  className="w-full px-3 py-2 text-xs font-semibold bg-white border border-slate-300 rounded-lg focus:ring-2 focus:ring-indigo-500"
                >
                  {(Object.keys(STEEL_GRADES) as SteelGrade[]).map((grade) => (
                    <option key={grade} value={grade}>
                      {STEEL_GRADES[grade].name} — fy={STEEL_GRADES[grade].fy} MPa
                    </option>
                  ))}
                </select>
              ) : (
                <div className="bg-indigo-50/50 border border-indigo-200 rounded-xl p-3 space-y-2.5">
                  <div className="flex flex-wrap gap-1.5">
                    <button
                      type="button"
                      onClick={() => applyCustomMaterialPreset('alu6082')}
                      className="px-2 py-1 text-[10px] font-semibold bg-white hover:bg-indigo-100 border border-indigo-200 rounded cursor-pointer"
                    >
                      Aluminum 6082-T6
                    </button>
                    <button
                      type="button"
                      onClick={() => applyCustomMaterialPreset('duplex2205')}
                      className="px-2 py-1 text-[10px] font-semibold bg-white hover:bg-indigo-100 border border-indigo-200 rounded cursor-pointer"
                    >
                      Duplex 2205
                    </button>
                    <button
                      type="button"
                      onClick={() => applyCustomMaterialPreset('s690ql')}
                      className="px-2 py-1 text-[10px] font-semibold bg-white hover:bg-indigo-100 border border-indigo-200 rounded cursor-pointer"
                    >
                      S690QL Steel
                    </button>
                  </div>

                  <div>
                    <label className="block text-[10px] font-semibold text-slate-600 mb-0.5">
                      Custom Material Name
                    </label>
                    <input
                      type="text"
                      value={inputs.customMaterial.name}
                      onChange={(e) => updateCustomMaterial('name', e.target.value)}
                      placeholder="e.g. Aluminum 6082-T6 or Duplex 2205"
                      className="w-full px-2.5 py-1.5 text-xs font-semibold bg-white border border-slate-300 rounded-lg"
                    />
                  </div>

                  <div className="grid grid-cols-3 gap-2">
                    <div>
                      <label className="block text-[10px] font-semibold text-slate-600 mb-0.5">
                        Yield fy (MPa)
                      </label>
                      <input
                        type="number"
                        step="5"
                        min="50"
                        value={inputs.customMaterial.fyMpa}
                        onChange={(e) => updateCustomMaterial('fyMpa', Math.max(50, parseFloat(e.target.value) || 250))}
                        className="w-full px-2 py-1 text-xs font-mono bg-white border border-slate-300 rounded-md"
                      />
                    </div>
                    <div>
                      <label className="block text-[10px] font-semibold text-slate-600 mb-0.5">
                        Modulus E (GPa)
                      </label>
                      <input
                        type="number"
                        step="5"
                        min="20"
                        value={inputs.customMaterial.eModulusGpa}
                        onChange={(e) => updateCustomMaterial('eModulusGpa', Math.max(20, parseFloat(e.target.value) || 210))}
                        className="w-full px-2 py-1 text-xs font-mono bg-white border border-slate-300 rounded-md"
                      />
                    </div>
                    <div>
                      <label className="block text-[10px] font-semibold text-slate-600 mb-0.5">
                        Density (kg/m³)
                      </label>
                      <input
                        type="number"
                        step="50"
                        min="500"
                        value={inputs.customMaterial.densityKgPerM3}
                        onChange={(e) => updateCustomMaterial('densityKgPerM3', Math.max(500, parseFloat(e.target.value) || 7850))}
                        className="w-full px-2 py-1 text-xs font-mono bg-white border border-slate-300 rounded-md"
                      />
                    </div>
                  </div>

                  <div className="grid grid-cols-3 gap-2 items-center">
                    <div>
                      <label className="block text-[10px] font-semibold text-slate-600 mb-0.5">
                        γM0
                      </label>
                      <input
                        type="number"
                        step="0.05"
                        min="1.0"
                        value={inputs.customMaterial.gammaM0}
                        onChange={(e) => updateCustomMaterial('gammaM0', Math.max(1.0, parseFloat(e.target.value) || 1.05))}
                        className="w-full px-2 py-1 text-xs font-mono bg-white border border-slate-300 rounded-md"
                      />
                    </div>
                    <div>
                      <label className="block text-[10px] font-semibold text-slate-600 mb-0.5">
                        γM1
                      </label>
                      <input
                        type="number"
                        step="0.05"
                        min="1.0"
                        value={inputs.customMaterial.gammaM1}
                        onChange={(e) => updateCustomMaterial('gammaM1', Math.max(1.0, parseFloat(e.target.value) || 1.05))}
                        className="w-full px-2 py-1 text-xs font-mono bg-white border border-slate-300 rounded-md"
                      />
                    </div>
                    <label className="inline-flex items-center gap-1.5 text-[10px] font-semibold text-slate-700 pt-3 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={inputs.customMaterial.isStainlessOrAlloy}
                        onChange={(e) => updateCustomMaterial('isStainlessOrAlloy', e.target.checked)}
                        className="w-3.5 h-3.5 rounded border-slate-300 text-indigo-700"
                      />
                      <span>Alloy Finish</span>
                    </label>
                  </div>
                </div>
              )}

              <div className="text-[11px] text-slate-500 font-mono">
                Active: {results.materialDisplayName} · fy={results.yieldStrengthFy} MPa · E={(results.youngsModulusE / 1000).toFixed(0)} GPa · γM0={results.gammaM0.toFixed(2)}
              </div>
            </div>

            {/* Beam & Leg Profiles + Custom Profile Creator */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <div className="flex items-center justify-between mb-1">
                  <label className="text-[11px] font-semibold text-slate-600">
                    Perimeter Beam Profile
                  </label>
                  {onAddCustomSection && (
                    <button
                      type="button"
                      onClick={() => setCustomModalTarget('beam')}
                      className="text-[10px] font-bold text-indigo-700 hover:text-indigo-900 inline-flex items-center gap-0.5 cursor-pointer"
                    >
                      <Plus className="w-3 h-3" />
                      <span>Custom</span>
                    </button>
                  )}
                </div>
                <select
                  value={inputs.perimeterBeamSectionId}
                  onChange={(e) => updateField('perimeterBeamSectionId', e.target.value)}
                  className="w-full px-2.5 py-2 text-xs bg-white border border-slate-300 rounded-lg"
                >
                  {customSections.length > 0 && (
                    <optgroup label="Custom User Profiles">
                      {customSections.map((s) => (
                        <option key={s.id} value={s.id}>
                          {s.designation} ({s.massPerMeter} kg/m)
                        </option>
                      ))}
                    </optgroup>
                  )}
                  <optgroup label="Standard Eurocode Sections">
                    {STANDARD_SECTIONS.map((s) => (
                      <option key={s.id} value={s.id}>
                        {s.designation} ({s.massPerMeter} kg/m)
                      </option>
                    ))}
                  </optgroup>
                </select>
              </div>
              <div>
                <div className="flex items-center justify-between mb-1">
                  <label className="text-[11px] font-semibold text-slate-600">
                    {results.legsCount} Leg / Post Profile
                  </label>
                  {onAddCustomSection && (
                    <button
                      type="button"
                      onClick={() => setCustomModalTarget('column')}
                      className="text-[10px] font-bold text-indigo-700 hover:text-indigo-900 inline-flex items-center gap-0.5 cursor-pointer"
                    >
                      <Plus className="w-3 h-3" />
                      <span>Custom</span>
                    </button>
                  )}
                </div>
                <select
                  value={inputs.columnSectionId}
                  onChange={(e) => updateField('columnSectionId', e.target.value)}
                  className="w-full px-2.5 py-2 text-xs bg-white border border-slate-300 rounded-lg"
                >
                  {customSections.length > 0 && (
                    <optgroup label="Custom User Profiles">
                      {customSections.map((s) => (
                        <option key={s.id} value={s.id}>
                          {s.designation} ({s.massPerMeter} kg/m)
                        </option>
                      ))}
                    </optgroup>
                  )}
                  <optgroup label="Standard Eurocode Sections">
                    {STANDARD_SECTIONS.map((s) => (
                      <option key={s.id} value={s.id}>
                        {s.designation} ({s.massPerMeter} kg/m)
                      </option>
                    ))}
                  </optgroup>
                </select>
              </div>
            </div>

            <div className="grid grid-cols-3 gap-3">
              <div>
                <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                  Base Support
                </label>
                <select
                  value={inputs.baseSupportType}
                  onChange={(e) =>
                    updateField('baseSupportType', e.target.value as AccessPlatform3DInputs['baseSupportType'])
                  }
                  className="w-full px-2 py-2 text-xs bg-white border border-slate-300 rounded-lg"
                >
                  <option value="bolted_baseplates">Bolted Baseplates</option>
                  <option value="heavy_duty_castors">Lockable Castors</option>
                </select>
              </div>
              <div>
                <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                  {inputs.baseSupportType === 'bolted_baseplates'
                    ? 'Max Load / Baseplate (kg)'
                    : 'Max Load / Castor (kg)'}
                </label>
                <input
                  type="number"
                  step="100"
                  min="200"
                  value={inputs.cornerCapacityKg}
                  onChange={(e) => updateField('cornerCapacityKg', Math.max(100, parseFloat(e.target.value) || 1000))}
                  title="Maximum rated vertical load capacity for a single leg foot (baseplate anchor or castor wheel)"
                  className="w-full px-2.5 py-1.5 text-sm font-mono border border-slate-300 rounded-lg"
                />
                <div className="text-[10px] text-slate-400 mt-0.5">
                  Per-leg foot capacity
                </div>
              </div>
              <div>
                <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                  Deflection Limit
                </label>
                <select
                  value={inputs.deflectionLimitRatio}
                  onChange={(e) => updateField('deflectionLimitRatio', parseInt(e.target.value, 10))}
                  className="w-full px-2 py-2 text-xs bg-white border border-slate-300 rounded-lg"
                >
                  <option value={250}>L / 250</option>
                  <option value={360}>L / 360</option>
                  <option value={500}>L / 500</option>
                </select>
              </div>
            </div>
          </div>

          {/* 2. Step Location, Top Landing & Guardrails */}
          <div className="bg-white border border-slate-200 rounded-2xl p-5 shadow-xs space-y-4">
            <div className="flex items-center justify-between border-b border-slate-100 pb-3">
              <h2 className="text-sm font-bold text-slate-900">2. Step Location, Top Landing & Handrails</h2>
              <span
                className={`text-[11px] font-bold px-2 py-0.5 rounded border ${
                  results.isStairGeometryCompliant
                    ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                    : 'bg-rose-50 text-rose-700 border-rose-200'
                }`}
              >
                EN ISO 14122-3 {results.isStairGeometryCompliant ? 'OK' : 'Non-Compliant'}
              </span>
            </div>

            {/* Quick Step & Landing Presets */}
            <div>
              <div className="text-[11px] font-semibold text-slate-500 mb-1.5">
                Quick Step & Landing Presets
              </div>
              <div className="flex flex-wrap gap-1.5">
                <button
                  type="button"
                  onClick={() =>
                    setInputs((prev) => ({
                      ...prev,
                      stairPlacement: 'front_side',
                      stairEdgeAlignment: 'center',
                      includeTopLanding: false,
                      stairFlightDirection: 'straight',
                    }))
                  }
                  className="px-2 py-1 text-[11px] font-semibold bg-slate-100 hover:bg-indigo-50 hover:text-indigo-800 border border-slate-200 rounded-md cursor-pointer"
                >
                  Front Center (Direct)
                </button>
                <button
                  type="button"
                  onClick={() =>
                    setInputs((prev) => ({
                      ...prev,
                      stairPlacement: 'front_side',
                      stairEdgeAlignment: 'end',
                      includeTopLanding: true,
                      topLandingLengthMeters: Math.max(prev.topLandingLengthMeters || 1.0, prev.stairWidthMeters),
                      landingSupportType: 'two_support_legs',
                      stairFlightDirection: 'turn_neg',
                    }))
                  }
                  className={`px-2 py-1 text-[11px] font-semibold border rounded-md cursor-pointer ${
                    inputs.includeTopLanding &&
                    inputs.stairPlacement === 'front_side' &&
                    inputs.stairFlightDirection !== 'straight'
                      ? 'bg-indigo-900 text-white border-indigo-900'
                      : 'bg-indigo-50 text-indigo-800 hover:bg-indigo-100 border-indigo-200'
                  }`}
                >
                  90° Side-by-Side (Along Front)
                </button>
                <button
                  type="button"
                  onClick={() =>
                    setInputs((prev) => ({
                      ...prev,
                      stairPlacement: 'rear_side',
                      stairEdgeAlignment: 'end',
                      includeTopLanding: true,
                      topLandingLengthMeters: Math.max(prev.topLandingLengthMeters || 1.0, prev.stairWidthMeters),
                      landingSupportType: 'two_support_legs',
                      stairFlightDirection: 'turn_neg',
                    }))
                  }
                  className={`px-2 py-1 text-[11px] font-semibold border rounded-md cursor-pointer ${
                    inputs.includeTopLanding &&
                    inputs.stairPlacement === 'rear_side' &&
                    inputs.stairFlightDirection !== 'straight'
                      ? 'bg-indigo-900 text-white border-indigo-900'
                      : 'bg-indigo-50 text-indigo-800 hover:bg-indigo-100 border-indigo-200'
                  }`}
                >
                  90° Side-by-Side (Along Rear)
                </button>
                <button
                  type="button"
                  onClick={() =>
                    setInputs((prev) => ({
                      ...prev,
                      stairPlacement: 'right_end',
                      stairEdgeAlignment: 'end',
                      includeTopLanding: true,
                      topLandingLengthMeters: Math.max(prev.topLandingLengthMeters || 1.0, prev.stairWidthMeters),
                      landingSupportType: 'two_support_legs',
                      stairFlightDirection: 'turn_neg',
                    }))
                  }
                  className={`px-2 py-1 text-[11px] font-semibold border rounded-md cursor-pointer ${
                    inputs.includeTopLanding &&
                    inputs.stairPlacement === 'right_end' &&
                    inputs.stairFlightDirection !== 'straight'
                      ? 'bg-indigo-900 text-white border-indigo-900'
                      : 'bg-indigo-50 text-indigo-800 hover:bg-indigo-100 border-indigo-200'
                  }`}
                >
                  90° Side-by-Side (Along End)
                </button>
                <button
                  type="button"
                  onClick={() =>
                    setInputs((prev) => ({
                      ...prev,
                      stairPlacement: 'right_end',
                      stairEdgeAlignment: 'center',
                      includeTopLanding: true,
                      topLandingLengthMeters: Math.max(prev.topLandingLengthMeters || 1.0, 1.0),
                      landingSupportType: 'two_support_legs',
                      stairFlightDirection: 'straight',
                    }))
                  }
                  className="px-2 py-1 text-[11px] font-semibold bg-slate-100 hover:bg-indigo-50 hover:text-indigo-800 border border-slate-200 rounded-md cursor-pointer"
                >
                  Right End + Landing
                </button>
                <button
                  type="button"
                  onClick={() =>
                    setInputs((prev) => ({
                      ...prev,
                      stairPlacement: 'left_end',
                      stairEdgeAlignment: 'center',
                      includeTopLanding: true,
                      topLandingLengthMeters: Math.max(prev.topLandingLengthMeters || 1.0, 1.0),
                      landingSupportType: 'cantilever_brackets',
                      stairFlightDirection: 'straight',
                    }))
                  }
                  className="px-2 py-1 text-[11px] font-semibold bg-slate-100 hover:bg-indigo-50 hover:text-indigo-800 border border-slate-200 rounded-md cursor-pointer"
                >
                  Left End + Cantilever
                </button>
              </div>
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                  Step Edge Location
                </label>
                <select
                  value={inputs.stairPlacement}
                  onChange={(e) => updateField('stairPlacement', e.target.value as StairPlacement)}
                  className="w-full px-2.5 py-2 text-xs font-semibold bg-white border border-slate-300 rounded-lg"
                >
                  <option value="front_side">Front Side (+Z)</option>
                  <option value="rear_side">Rear Side (-Z)</option>
                  <option value="left_end">Left End (-X)</option>
                  <option value="right_end">Right End (+X)</option>
                </select>
              </div>
              <div>
                <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                  Position Along Edge
                </label>
                <select
                  value={inputs.stairEdgeAlignment}
                  onChange={(e) => updateField('stairEdgeAlignment', e.target.value as StairEdgeAlignment)}
                  className="w-full px-2.5 py-2 text-xs bg-white border border-slate-300 rounded-lg"
                >
                  <option value="center">Center of Edge</option>
                  <option value="start">
                    {inputs.stairPlacement === 'front_side' || inputs.stairPlacement === 'rear_side'
                      ? 'Left Corner (-X)'
                      : 'Rear Corner (-Z)'}
                  </option>
                  <option value="end">
                    {inputs.stairPlacement === 'front_side' || inputs.stairPlacement === 'rear_side'
                      ? 'Right Corner (+X)'
                      : 'Front Corner (+Z)'}
                  </option>
                </select>
              </div>
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                  Stair Width (m)
                </label>
                <input
                  type="number"
                  step="0.05"
                  min="0.6"
                  max="2.0"
                  value={inputs.stairWidthMeters}
                  onChange={(e) => updateField('stairWidthMeters', Math.max(0.6, parseFloat(e.target.value) || 0.8))}
                  className="w-full px-2.5 py-1.5 text-sm font-mono border border-slate-300 rounded-lg"
                />
              </div>
              <div>
                <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                  Pitch Angle (°)
                </label>
                <input
                  type="number"
                  step="1"
                  min="25"
                  max="55"
                  value={inputs.stairAngleDeg}
                  onChange={(e) => updateField('stairAngleDeg', Math.max(25, Math.min(55, parseFloat(e.target.value) || 38)))}
                  className="w-full px-2.5 py-1.5 text-sm font-mono border border-slate-300 rounded-lg"
                />
              </div>
            </div>

            {/* Top Landing & 90° Side-by-Side Orientation Sub-panel */}
            <div className="bg-indigo-50/60 border border-indigo-200 rounded-xl p-3.5 space-y-3">
              <div className="flex items-center justify-between gap-2 flex-wrap">
                <label className="inline-flex items-center gap-2 text-xs font-bold text-indigo-950 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={inputs.includeTopLanding}
                    onChange={(e) => updateField('includeTopLanding', e.target.checked)}
                    className="w-4 h-4 rounded border-indigo-300 text-indigo-700 focus:ring-indigo-500"
                  />
                  <span>Add Top Entry Landing Before Steps</span>
                </label>
                {inputs.includeTopLanding && inputs.stairFlightDirection !== 'straight' && (
                  <span className="text-[10px] font-bold px-2 py-0.5 rounded bg-indigo-900 text-white">
                    90° Side-by-Side Active
                  </span>
                )}
              </div>

              {/* 0° Straight vs 90° Off Landing (Side-by-Side) */}
              <div>
                <div className="text-[11px] font-semibold text-slate-700 mb-1">
                  Stair Angle to Landing (0° Straight or 90° Side-by-Side)
                </div>
                <div className="grid grid-cols-3 gap-1.5">
                  <button
                    type="button"
                    onClick={() => updateField('stairFlightDirection', 'straight')}
                    className={`px-2 py-1.5 text-[11px] font-semibold rounded-lg border transition-colors cursor-pointer ${
                      !inputs.includeTopLanding || inputs.stairFlightDirection === 'straight'
                        ? 'bg-indigo-900 text-white border-indigo-900'
                        : 'bg-white text-slate-700 border-slate-300 hover:bg-indigo-50'
                    }`}
                  >
                    0° Straight Out
                  </button>
                  <button
                    type="button"
                    onClick={() =>
                      setInputs((prev) => ({
                        ...prev,
                        includeTopLanding: true,
                        topLandingLengthMeters: Math.max(prev.topLandingLengthMeters || 1.0, prev.stairWidthMeters),
                        stairFlightDirection: 'turn_neg',
                      }))
                    }
                    className={`px-2 py-1.5 text-[11px] font-semibold rounded-lg border transition-colors cursor-pointer ${
                      inputs.includeTopLanding && inputs.stairFlightDirection === 'turn_neg'
                        ? 'bg-indigo-900 text-white border-indigo-900'
                        : 'bg-white text-slate-700 border-slate-300 hover:bg-indigo-50'
                    }`}
                  >
                    {inputs.stairPlacement === 'front_side' || inputs.stairPlacement === 'rear_side'
                      ? '90° Left (-X)'
                      : '90° Rear (-Z)'}
                  </button>
                  <button
                    type="button"
                    onClick={() =>
                      setInputs((prev) => ({
                        ...prev,
                        includeTopLanding: true,
                        topLandingLengthMeters: Math.max(prev.topLandingLengthMeters || 1.0, prev.stairWidthMeters),
                        stairFlightDirection: 'turn_pos',
                      }))
                    }
                    className={`px-2 py-1.5 text-[11px] font-semibold rounded-lg border transition-colors cursor-pointer ${
                      inputs.includeTopLanding && inputs.stairFlightDirection === 'turn_pos'
                        ? 'bg-indigo-900 text-white border-indigo-900'
                        : 'bg-white text-slate-700 border-slate-300 hover:bg-indigo-50'
                    }`}
                  >
                    {inputs.stairPlacement === 'front_side' || inputs.stairPlacement === 'rear_side'
                      ? '90° Right (+X)'
                      : '90° Front (+Z)'}
                  </button>
                </div>
              </div>

              {inputs.includeTopLanding && (
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5 pt-1">
                  <div>
                    <label className="block text-[11px] font-semibold text-slate-700 mb-1">
                      Landing Depth (m)
                    </label>
                    <input
                      type="number"
                      step="0.1"
                      min="0.6"
                      max="3.0"
                      value={inputs.topLandingLengthMeters}
                      onChange={(e) =>
                        updateField('topLandingLengthMeters', Math.max(0.6, parseFloat(e.target.value) || 1.0))
                      }
                      className="w-full px-2.5 py-1.5 text-xs font-mono bg-white border border-slate-300 rounded-lg"
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] font-semibold text-slate-700 mb-1">
                      Landing Support
                    </label>
                    <select
                      value={inputs.landingSupportType}
                      onChange={(e) =>
                        updateField('landingSupportType', e.target.value as LandingSupportType)
                      }
                      className="w-full px-2 py-1.5 text-xs bg-white border border-slate-300 rounded-lg"
                    >
                      <option value="two_support_legs">2 Support Legs</option>
                      <option value="cantilever_brackets">Cantilever Brackets</option>
                    </select>
                  </div>
                  <div>
                    <label className="block text-[11px] font-semibold text-slate-700 mb-1">
                      Flight Direction
                    </label>
                    <select
                      value={inputs.stairFlightDirection}
                      onChange={(e) =>
                        updateField('stairFlightDirection', e.target.value as StairFlightDirection)
                      }
                      className="w-full px-2 py-1.5 text-xs bg-white border border-slate-300 rounded-lg"
                    >
                      <option value="straight">Straight Out (0°)</option>
                      <option value="turn_neg">
                        {inputs.stairPlacement === 'front_side' || inputs.stairPlacement === 'rear_side'
                          ? '90° Turn Left (-X)'
                          : '90° Turn Rear (-Z)'}
                      </option>
                      <option value="turn_pos">
                        {inputs.stairPlacement === 'front_side' || inputs.stairPlacement === 'rear_side'
                          ? '90° Turn Right (+X)'
                          : '90° Turn Front (+Z)'}
                      </option>
                    </select>
                  </div>
                </div>
              )}
            </div>

            <div className="bg-slate-50 border border-slate-200 rounded-xl p-3 text-xs font-mono text-slate-700 grid grid-cols-2 gap-y-1.5">
              <div>Steps: <span className="font-bold text-slate-900">{results.stairNumberOfSteps}</span></div>
              <div>Rise R: <span className="font-bold text-slate-900">{results.stairStepRiseMm} mm</span></div>
              <div>Going G: <span className="font-bold text-slate-900">{results.stairStepGoingMm} mm</span></div>
              <div>Run: <span className="font-bold text-slate-900">{results.stairHorizontalRunMeters} m</span></div>
              <div className="col-span-2 text-[11px] text-slate-500 pt-1 border-t border-slate-200">
                Comfort Rule (540–700 mm): 2R + G = <span className="font-bold text-slate-800">{twoRPlusG.toFixed(0)} mm</span> · Pitch 30°–45°
                {inputs.includeTopLanding ? ` · Landing ${inputs.stairWidthMeters.toFixed(1)}m × ${results.effectiveLandingDepthMeters.toFixed(1)}m` : ''}
              </div>
            </div>

            <div className="flex items-center justify-between gap-4 pt-1">
              <label className="inline-flex items-center gap-2 text-xs font-semibold text-slate-800 cursor-pointer">
                <input
                  type="checkbox"
                  checked={inputs.includeHandrails}
                  onChange={(e) => updateField('includeHandrails', e.target.checked)}
                  className="w-4 h-4 rounded border-slate-300 text-indigo-700 focus:ring-indigo-500"
                />
                <span>Include 1.1m Guardrails, Knee-Rails & Toe-Boards</span>
              </label>
              {inputs.includeHandrails && (
                <div className="flex items-center gap-1.5 shrink-0">
                  <span className="text-[11px] text-slate-500">H(m)</span>
                  <input
                    type="number"
                    step="0.05"
                    min="1.0"
                    max="1.5"
                    value={inputs.handrailHeightMeters}
                    onChange={(e) => updateField('handrailHeightMeters', Math.max(0.9, parseFloat(e.target.value) || 1.1))}
                    className="w-16 px-2 py-1 text-xs font-mono border border-slate-300 rounded-md"
                  />
                </div>
              )}
            </div>
          </div>

          {/* 3. Deck & Personnel Loads */}
          <div className="bg-white border border-slate-200 rounded-2xl p-5 shadow-xs space-y-4">
            <div className="flex items-center gap-2 border-b border-slate-100 pb-3">
              <Users className="w-4 h-4 text-indigo-700" />
              <h2 className="text-sm font-bold text-slate-900">3. Deck Grating & Personnel Live Load</h2>
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
              <div>
                <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                  Deck (kg/m²)
                </label>
                <input
                  type="number"
                  step="1"
                  min="5"
                  value={inputs.deckPlateMassKgPerM2}
                  onChange={(e) => updateField('deckPlateMassKgPerM2', Math.max(5, parseFloat(e.target.value) || 35))}
                  className="w-full px-2.5 py-1.5 text-sm font-mono border border-slate-300 rounded-lg"
                />
              </div>
              <div>
                <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                  People Count
                </label>
                <input
                  type="number"
                  step="1"
                  min="0"
                  value={inputs.numberOfPeople}
                  onChange={(e) => updateField('numberOfPeople', Math.max(0, parseInt(e.target.value, 10) || 0))}
                  className="w-full px-2.5 py-1.5 text-sm font-mono border border-slate-300 rounded-lg"
                />
              </div>
              <div>
                <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                  kg / Person
                </label>
                <input
                  type="number"
                  step="5"
                  min="50"
                  value={inputs.massPerPersonKg}
                  onChange={(e) => updateField('massPerPersonKg', Math.max(50, parseFloat(e.target.value) || 100))}
                  className="w-full px-2.5 py-1.5 text-sm font-mono border border-slate-300 rounded-lg"
                />
              </div>
              <div>
                <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                  Extra (kN/m²)
                </label>
                <input
                  type="number"
                  step="0.25"
                  min="0"
                  value={inputs.extraUniformLiveLoadKnPerM2}
                  onChange={(e) => updateField('extraUniformLiveLoadKnPerM2', Math.max(0, parseFloat(e.target.value) || 0))}
                  className="w-full px-2.5 py-1.5 text-sm font-mono border border-slate-300 rounded-lg"
                />
              </div>
            </div>
          </div>

          {/* 4. REMOTE MASS ON PLATFORM (USER REQUESTED FEATURE) */}
          <div className="bg-white border-2 border-rose-200 rounded-2xl p-5 shadow-xs space-y-4">
            <div className="flex items-center justify-between border-b border-rose-100 pb-3">
              <div className="flex items-center gap-2">
                <Package className="w-4 h-4 text-rose-600" />
                <div>
                  <h2 className="text-sm font-bold text-slate-900">4. Remote Mass on Platform</h2>
                  <p className="text-[11px] text-slate-500">
                    Eccentric equipment, skid, or localized payload positioned anywhere on deck
                  </p>
                </div>
              </div>
              <label className="inline-flex items-center gap-1.5 text-xs font-bold text-rose-700 cursor-pointer">
                <input
                  type="checkbox"
                  checked={inputs.remoteMass.enabled}
                  onChange={(e) => updateRemoteMass('enabled', e.target.checked)}
                  className="w-4 h-4 rounded border-rose-300 text-rose-600 focus:ring-rose-500"
                />
                <span>Active</span>
              </label>
            </div>

            <div className={inputs.remoteMass.enabled ? 'space-y-3.5' : 'space-y-3.5 opacity-50 pointer-events-none'}>
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div className="sm:col-span-2">
                  <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                    Remote Mass Description / Tag
                  </label>
                  <input
                    type="text"
                    value={inputs.remoteMass.label}
                    onChange={(e) => updateRemoteMass('label', e.target.value)}
                    placeholder="e.g. Pump & Valve Skid"
                    className="w-full px-3 py-1.5 text-xs font-semibold border border-slate-300 rounded-lg"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                    Remote Mass (kg)
                  </label>
                  <input
                    type="number"
                    step="25"
                    min="0"
                    value={inputs.remoteMass.massKg}
                    onChange={(e) => updateRemoteMass('massKg', Math.max(0, parseFloat(e.target.value) || 0))}
                    className="w-full px-2.5 py-1.5 text-sm font-mono font-bold text-rose-800 border border-rose-300 rounded-lg bg-rose-50/40"
                  />
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                    X from Left Edge (0 – {inputs.platformLengthMeters.toFixed(1)} m)
                  </label>
                  <input
                    type="number"
                    step="0.1"
                    min="0"
                    max={inputs.platformLengthMeters}
                    value={inputs.remoteMass.positionXMeters}
                    onChange={(e) =>
                      updateRemoteMass(
                        'positionXMeters',
                        Math.max(0, Math.min(inputs.platformLengthMeters, parseFloat(e.target.value) || 0))
                      )
                    }
                    className="w-full px-2.5 py-1.5 text-sm font-mono border border-slate-300 rounded-lg"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                    Z from Rear Edge (0 – {inputs.platformDepthMeters.toFixed(1)} m)
                  </label>
                  <input
                    type="number"
                    step="0.1"
                    min="0"
                    max={inputs.platformDepthMeters}
                    value={inputs.remoteMass.positionZMeters}
                    onChange={(e) =>
                      updateRemoteMass(
                        'positionZMeters',
                        Math.max(0, Math.min(inputs.platformDepthMeters, parseFloat(e.target.value) || 0))
                      )
                    }
                    className="w-full px-2.5 py-1.5 text-sm font-mono border border-slate-300 rounded-lg"
                  />
                </div>
              </div>

              <div>
                <div className="text-[11px] font-semibold text-slate-500 mb-1.5">
                  Quick Placement on Deck
                </div>
                <div className="flex flex-wrap gap-1.5">
                  {[
                    { id: 'center', label: 'Center' },
                    { id: 'front_mid', label: 'Front Mid' },
                    { id: 'fl', label: 'Near FL' },
                    { id: 'fr', label: 'Near FR' },
                    { id: 'rl', label: 'Near RL' },
                    { id: 'rr', label: 'Near RR' },
                  ].map((btn) => (
                    <button
                      key={btn.id}
                      type="button"
                      onClick={() => applyRemotePreset(btn.id as 'center' | 'fl' | 'fr' | 'rl' | 'rr' | 'front_mid')}
                      className="px-2 py-1 text-[11px] font-semibold bg-slate-100 hover:bg-rose-50 hover:text-rose-800 border border-slate-200 rounded-md transition-colors cursor-pointer"
                    >
                      {btn.label}
                    </button>
                  ))}
                </div>
              </div>

              <div className="grid grid-cols-3 gap-3">
                <div>
                  <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                    Footprint X (m)
                  </label>
                  <input
                    type="number"
                    step="0.1"
                    min="0.1"
                    max={inputs.platformLengthMeters}
                    value={inputs.remoteMass.footprintXMeters}
                    onChange={(e) => updateRemoteMass('footprintXMeters', Math.max(0.1, parseFloat(e.target.value) || 0.5))}
                    className="w-full px-2.5 py-1.5 text-sm font-mono border border-slate-300 rounded-lg"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                    Footprint Z (m)
                  </label>
                  <input
                    type="number"
                    step="0.1"
                    min="0.1"
                    max={inputs.platformDepthMeters}
                    value={inputs.remoteMass.footprintZMeters}
                    onChange={(e) => updateRemoteMass('footprintZMeters', Math.max(0.1, parseFloat(e.target.value) || 0.5))}
                    className="w-full px-2.5 py-1.5 text-sm font-mono border border-slate-300 rounded-lg"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                    Eurocode Action
                  </label>
                  <select
                    value={inputs.remoteMass.loadCategory}
                    onChange={(e) =>
                      updateRemoteMass('loadCategory', e.target.value as 'dead_gk' | 'live_qk')
                    }
                    className="w-full px-2 py-2 text-xs bg-white border border-slate-300 rounded-lg"
                  >
                    <option value="dead_gk">Permanent Gk (1.35×)</option>
                    <option value="live_qk">Variable Qk (1.50×)</option>
                  </select>
                </div>
              </div>

              <div className="bg-rose-50/70 border border-rose-200 rounded-xl px-3 py-2 text-[11px] font-mono text-rose-900 flex flex-wrap justify-between gap-2">
                <span>Z-Lever Distribution: Front {zShareFrontPct}% / Rear {zShareRearPct}%</span>
                <span>Beam Share (ULS): {results.beamRemotePointLoadUlsKn} kN on {results.governingBeamSide}</span>
              </div>
            </div>
          </div>
        </div>

        {/* RIGHT COLUMN: Reactions, Mass Breakdown, Full Eurocode 3 Table */}
        <div className="lg:col-span-7 space-y-5">
          {/* 4-Corner Reactions Map */}
          <div className="bg-white border border-slate-200 rounded-2xl p-5 shadow-xs space-y-4">
            <div className="flex items-center justify-between border-b border-slate-100 pb-3 flex-wrap gap-2">
              <div>
                <h2 className="text-sm font-bold text-slate-900">
                  {results.legsCount}-Leg Support & Stair Foot Reactions (ULS)
                </h2>
                <p className="text-[11px] text-slate-500">
                  Includes 2D eccentric remote mass lever arm + stairway landing load transfer
                </p>
              </div>
              <div className="flex flex-wrap gap-2">
                {results.legsCount > 4 && (
                  <span className="text-xs font-mono font-bold text-amber-900 bg-amber-50 px-2.5 py-1 rounded-lg border border-amber-200">
                    Mid-Leg Max: {results.reactionIntermediateMaxKn} kN
                  </span>
                )}
                <span className="text-xs font-mono font-bold text-indigo-900 bg-indigo-50 px-2.5 py-1 rounded-lg border border-indigo-200">
                  Stair Foot: {results.stairFootReactionKn} kN
                </span>
                {inputs.includeTopLanding && inputs.landingSupportType === 'two_support_legs' && (
                  <span className="text-xs font-mono font-bold text-emerald-900 bg-emerald-50 px-2.5 py-1 rounded-lg border border-emerald-200">
                    Landing Leg: {results.landingLegReactionKn} kN ea
                  </span>
                )}
              </div>
            </div>

            <div className="grid grid-cols-2 gap-3">
              {[
                { key: 'RL', label: 'Rear-Left Post (x=0, z=0)', val: results.reactionRLKn },
                { key: 'RR', label: 'Rear-Right Post (x=Lx, z=0)', val: results.reactionRRKn },
                { key: 'FL', label: 'Front-Left Post (x=0, z=Dz)', val: results.reactionFLKn },
                { key: 'FR', label: 'Front-Right Post (x=Lx, z=Dz)', val: results.reactionFRKn },
              ].map((corner) => {
                const isPeak = corner.val === results.maxCornerReactionKn && corner.val > 0;
                return (
                  <div
                    key={corner.key}
                    className={`rounded-xl p-3.5 border ${
                      isPeak
                        ? 'bg-amber-50/70 border-amber-300'
                        : 'bg-slate-50 border-slate-200'
                    }`}
                  >
                    <div className="flex items-center justify-between">
                      <span className="text-xs font-bold text-slate-800">{corner.key} Corner</span>
                      {isPeak && (
                        <span className="text-[10px] font-bold uppercase px-1.5 py-0.5 bg-amber-200 text-amber-900 rounded">
                          Peak Corner
                        </span>
                      )}
                    </div>
                    <div className="text-xl font-extrabold font-mono text-slate-900 mt-1">
                      {corner.val.toFixed(2)} kN
                    </div>
                    <div className="text-[11px] text-slate-500 mt-0.5 font-mono">{corner.label}</div>
                  </div>
                );
              })}
            </div>
          </div>

          {/* Mass & Eurocode Load Summary */}
          <div className="bg-white border border-slate-200 rounded-2xl p-5 shadow-xs">
            <h2 className="text-sm font-bold text-slate-900 border-b border-slate-100 pb-3 mb-3">
              Platform Self-Weight & Eurocode Load Summary
            </h2>
            <div className="grid grid-cols-2 sm:grid-cols-3 gap-3 text-xs">
              <div className="bg-slate-50 rounded-xl p-3 border border-slate-200">
                <div className="text-slate-500 text-[11px]">Steel Frame (Beams+Posts)</div>
                <div className="font-mono font-bold text-slate-900 text-sm mt-0.5">{results.steelFrameMassKg} kg</div>
              </div>
              <div className="bg-slate-50 rounded-xl p-3 border border-slate-200">
                <div className="text-slate-500 text-[11px]">Deck Grating + Guardrails</div>
                <div className="font-mono font-bold text-slate-900 text-sm mt-0.5">{results.deckAndHandrailMassKg} kg</div>
              </div>
              <div className="bg-slate-50 rounded-xl p-3 border border-slate-200">
                <div className="text-slate-500 text-[11px]">Stairs + Top Landing</div>
                <div className="font-mono font-bold text-slate-900 text-sm mt-0.5">
                  {(results.stairAssemblyMassKg + results.landingMassKg).toFixed(1)} kg
                  {inputs.includeTopLanding ? ` (Land ${results.landingMassKg} kg)` : ''}
                </div>
              </div>
              <div className="bg-slate-50 rounded-xl p-3 border border-slate-200">
                <div className="text-slate-500 text-[11px]">Total Dead Mass (Gk)</div>
                <div className="font-mono font-bold text-indigo-900 text-sm mt-0.5">{results.totalDeadMassKg} kg</div>
              </div>
              <div className="bg-slate-50 rounded-xl p-3 border border-slate-200">
                <div className="text-slate-500 text-[11px]">Personnel Live Mass (Qk)</div>
                <div className="font-mono font-bold text-indigo-900 text-sm mt-0.5">{results.personnelLiveMassKg} kg</div>
              </div>
              <div className="bg-rose-50/70 rounded-xl p-3 border border-rose-200">
                <div className="text-rose-700 text-[11px] font-semibold">Remote Mass on Deck</div>
                <div className="font-mono font-bold text-rose-900 text-sm mt-0.5">
                  {results.remoteMassKg} kg ({inputs.remoteMass.loadCategory === 'dead_gk' ? 'Gk' : 'Qk'})
                </div>
              </div>
            </div>
          </div>

          {/* Detailed Verification Table */}
          <div className="bg-white border border-slate-200 rounded-2xl p-5 shadow-xs overflow-x-auto">
            <div className="flex items-center gap-2 border-b border-slate-100 pb-3 mb-2">
              <ShieldCheck className="w-4 h-4 text-indigo-700" />
              <h2 className="text-sm font-bold text-slate-900">
                Eurocode 3 & EN ISO 14122-3 Compliance Verification
              </h2>
            </div>

            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-slate-200 text-[11px] font-bold uppercase tracking-wider text-slate-500">
                  <th className="py-2 pr-3">Verification Check</th>
                  <th className="py-2 px-3">Action vs Resistance</th>
                  <th className="py-2 px-3">Utilization</th>
                  <th className="py-2 pl-3 text-right">Status</th>
                </tr>
              </thead>
              <tbody>
                {renderUtilRow(
                  `Main Beam Bending (${results.governingBeamSide})`,
                  'EN 1993-1-1 Cl. 6.2.5 (UDL + Remote Mass)',
                  `M_Ed ${results.beamDesignMomentMedKnM} / M_c,Rd ${results.beamMomentResistanceMcRdKnM} kNm`,
                  results.beamBendingUtilization,
                  results.beamBendingUtilization <= 1.0
                )}
                {renderUtilRow(
                  `Main Beam LTB Buckling (${results.governingBeamSide})`,
                  'EN 1993-1-1 Cl. 6.3.2 / EN 1993-1-4',
                  `M_Ed ${results.beamDesignMomentMedKnM} / M_b,Rd ${results.beamBucklingResistanceMbRdKnM} kNm`,
                  results.beamBucklingUtilization,
                  results.beamBucklingUtilization <= 1.0
                )}
                {renderUtilRow(
                  `Main Beam Shear (${results.governingBeamSide})`,
                  'EN 1993-1-1 Cl. 6.2.6',
                  `V_Ed ${results.beamDesignShearVedKn} / V_c,Rd ${results.beamShearResistanceVcRdKn} kN`,
                  results.beamShearUtilization,
                  results.beamShearUtilization <= 1.0
                )}
                {renderUtilRow(
                  'Main Beam Deflection (SLS)',
                  `EN 1993-1-1 Cl. 7.2.1 (Limit L/${inputs.deflectionLimitRatio})`,
                  `δ = ${results.beamDeflectionMm} mm / ${results.beamAllowableDeflectionMm} mm`,
                  results.beamDeflectionUtilization,
                  results.beamDeflectionUtilization <= 1.0
                )}
                {renderUtilRow(
                  `${results.legsCount} Support Columns Buckling + Handrail Sway`,
                  'EN 1993-1-1 Cl. 6.3.1 & 6.3.3',
                  `N_Ed ${results.maxColumnAxialNedKn} / N_b,Rd ${results.columnBucklingResistanceNbRdKn} kN (M_Ed ${results.columnMomentMedKnM} kNm)`,
                  results.columnCombinedUtilization,
                  results.isColumnPass
                )}
                {renderUtilRow(
                  inputs.baseSupportType === 'bolted_baseplates'
                    ? 'Bolted Baseplate Anchor Capacity'
                    : 'Lockable Castor Wheel Capacity',
                  'Worst Leg Foot Serviceability Check',
                  `Peak Leg ${results.maxCornerReactionKg} kg / ${inputs.cornerCapacityKg} kg limit`,
                  results.cornerCapacityUtilization,
                  results.isBaseOrCastorPass
                )}
                {renderUtilRow(
                  '3D Overturning Stability (EQU)',
                  `Restoring / Sway Moment (Min ${inputs.baseSupportType === 'bolted_baseplates' ? '1.20' : '1.50'}×)`,
                  `${results.restoringMomentKnM} / ${results.overturningMomentKnM} kNm = ${results.overturningSafetyFactor.toFixed(2)}×`,
                  inputs.baseSupportType === 'bolted_baseplates'
                    ? 1.2 / Math.max(0.01, results.overturningSafetyFactor)
                    : 1.5 / Math.max(0.01, results.overturningSafetyFactor),
                  results.isStabilityPass
                )}
                {renderUtilRow(
                  'Access Stairway Step Geometry',
                  'EN ISO 14122-3 (30°–45°, 2R+G 540–700 mm)',
                  `${results.stairNumberOfSteps} steps · R=${results.stairStepRiseMm}mm · G=${results.stairStepGoingMm}mm · 2R+G=${twoRPlusG.toFixed(0)}mm`,
                  results.isStairGeometryCompliant ? 0.65 : 1.15,
                  results.isStairGeometryCompliant
                )}
              </tbody>
            </table>
          </div>
        </div>
      </div>

      {/* Custom Profile Builder Modal */}
      {onAddCustomSection && (
        <CustomBeamBuilder
          isOpen={customModalTarget !== null}
          onClose={() => setCustomModalTarget(null)}
          customSections={customSections}
          onDeleteSection={onDeleteCustomSection}
          onAddSection={(newSection) => {
            onAddCustomSection(newSection);
            if (customModalTarget === 'beam') {
              updateField('perimeterBeamSectionId', newSection.id);
            } else if (customModalTarget === 'column') {
              updateField('columnSectionId', newSection.id);
            }
          }}
        />
      )}
    </div>
  );
};
