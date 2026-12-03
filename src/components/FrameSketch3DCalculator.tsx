import React, { useState } from 'react';
import {
  CheckCircle2,
  XCircle,
  Layers,
  Plus,
  BookmarkPlus,
  Flame,
  Box,
  ArrowRight,
  DownloadCloud,
  Trash2,
} from 'lucide-react';
import {
  CustomAdditionalWeld,
  CustomBoxDimSpec,
  MultiLevelStairStyle,
  ProjectMetadata,
  SavedCustomMaterial,
  SketchPlatformInputs,
  SketchPlatformResults,
  StairWrapDirection,
  SteelGrade,
  SteelSection,
} from '../types';
import { STANDARD_SECTIONS, STEEL_GRADES } from '../data/steelSections';
import { resolveServedStories } from '../utils/platform3dCalculations';
import { createDefaultWeldMappingConfig } from '../utils/weldMappingHelpers';
import { NumericInput } from './NumericInput';
import { TopFrameSketchCanvas } from './TopFrameSketchCanvas';
import { SketchFrame3DViewport } from './SketchFrame3DViewport';
import { WeldMappingPanel } from './WeldMappingPanel';
import { CustomBeamBuilder } from './CustomBeamBuilder';

interface FrameSketch3DCalculatorProps {
  inputs: SketchPlatformInputs;
  setInputs: React.Dispatch<React.SetStateAction<SketchPlatformInputs>>;
  results: SketchPlatformResults;
  customSections: SteelSection[];
  onAddCustomSection?: (section: SteelSection) => void;
  savedMaterials?: SavedCustomMaterial[];
  onSaveCustomMaterial?: (mat: SavedCustomMaterial) => void;
  onImportFromPlatform3D?: () => void;
  onTransferToPlatform3D?: (lengthM: number, depthM: number, heightM: number, steelGrade: SteelGrade) => void;
  metadata?: ProjectMetadata;
}

export const FrameSketch3DCalculator: React.FC<FrameSketch3DCalculatorProps> = ({
  inputs,
  setInputs,
  results,
  customSections,
  onAddCustomSection,
  savedMaterials = [],
  onSaveCustomMaterial,
  onImportFromPlatform3D,
  onTransferToPlatform3D,
}) => {
  const [selectedWeldId, setSelectedWeldId] = useState<string | null>(null);
  const [isPlacingWeld, setIsPlacingWeld] = useState(false);
  const [customModalTarget, setCustomModalTarget] = useState<'perim' | 'cross' | 'col' | null>(null);
  const [viewMode, setViewMode] = useState<'split' | 'sketch_only' | '3d_only'>('split');
  const [pulledNotice, setPulledNotice] = useState<string | null>(null);
  const viewportSectionRef = React.useRef<HTMLDivElement | null>(null);

  const allSections = [...STANDARD_SECTIONS, ...customSections];

  const updateField = <K extends keyof SketchPlatformInputs>(
    key: K,
    val: SketchPlatformInputs[K]
  ) => {
    setInputs((prev) => ({ ...prev, [key]: val }));
  };

  const updateVertSpec = (patch: Partial<CustomBoxDimSpec>) => {
    setInputs((prev) => ({
      ...prev,
      verticalSupportSpec: {
        useCustomSize: false,
        widthMm: 150,
        depthMm: 150,
        thicknessMm: 4.5,
        ...(prev.verticalSupportSpec || {}),
        ...patch,
      },
    }));
  };

  const handleGenerate3D = () => {
    setInputs((prev) => ({ ...prev, hasGenerated3D: true }));
    if (viewMode === 'sketch_only') {
      setViewMode('split');
    }
  };

  const handlePlaceWeldAtPoint = (pt: { x: number; y: number; z: number }) => {
    const newId = `custom-weld-${Date.now()}`;
    setInputs((prev) => {
      const cfg = prev.weldMapping || createDefaultWeldMappingConfig(prev.steelGrade);
      const item: CustomAdditionalWeld = {
        id: newId,
        label: `Custom Weld @ (${pt.x.toFixed(2)}, ${pt.z.toFixed(2)})`,
        category: pt.y < 0.25 ? 'baseplate_collar' : 'beam_to_leg',
        x: pt.x,
        y: pt.y,
        z: pt.z,
        weldLengthMm: 250,
        throatMm: 5,
        demandKn: 6.5,
        weldSymbol: cfg.defaultSymbol || 'fillet',
      };
      return {
        ...prev,
        weldMapping: {
          ...cfg,
          enabled: true,
          additionalWelds: [...(cfg.additionalWelds || []), item],
        },
      };
    });
    setSelectedWeldId(newId);
    setIsPlacingWeld(false);
  };

  const handleToggleShowWeldSymbols = (show: boolean) => {
    setInputs((prev) => {
      const cfg = prev.weldMapping || createDefaultWeldMappingConfig(prev.steelGrade);
      return {
        ...prev,
        weldMapping: {
          ...cfg,
          showWeldSymbols: show,
        },
      };
    });
  };

  const handleViewModel = () => {
    setInputs((prev) => ({ ...prev, hasGenerated3D: true }));
    if (viewMode === 'sketch_only') {
      setViewMode('split');
    }
    setTimeout(() => {
      viewportSectionRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }, 50);
  };

  const pct = (v: number) => `${(v * 100).toFixed(1)}%`;
  const isPass = results.overallStatus === 'PASS';

  return (
    <div className="space-y-6">
      {/* Top Interactive Sketch + Generated 3D Stage */}
      <div className="space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h1 className="text-lg font-bold text-slate-900">
              Weld Tab · Frame Weld Mapping, Joint Verification &amp; 3D Preview
            </h1>
            <p className="text-xs text-slate-500">
              Get your exact 3D Platform directly or draw a rough top-frame shape, then specify weld processes, throat sizes, patterns, NDT, and view the live 3D weld map &amp; heat map.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            {onImportFromPlatform3D && (
              <button
                type="button"
                onClick={() => {
                  onImportFromPlatform3D();
                  setPulledNotice('Pulled same platform from 3D Platform Tab.');
                  if (viewMode === 'sketch_only') setViewMode('split');
                }}
                className="px-3.5 py-1.5 text-xs font-bold text-white bg-syspal-red hover:bg-syspal-red-hover rounded-lg inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap shadow-xs"
                title="Pull the exact current platform (dimensions, drawn top frame, X/Z box supports, cutouts, sections, loads, and weld mapping) from the 3D Platform tab"
              >
                <DownloadCloud className="w-3.5 h-3.5" />
                <span>Pull Same Platform from 3D Platform Tab</span>
              </button>
            )}
            <div className="inline-flex rounded-lg bg-slate-200/80 p-0.5 border border-slate-300 text-xs font-semibold">
              {[
                { id: 'split', label: 'Split 2D + 3D' },
                { id: 'sketch_only', label: '2D Sketch Focus' },
                { id: '3d_only', label: '3D Preview Focus' },
              ].map((m) => (
                <button
                  key={m.id}
                  type="button"
                  onClick={() => setViewMode(m.id as 'split' | 'sketch_only' | '3d_only')}
                  className={`px-3 py-1 rounded-md transition-colors cursor-pointer whitespace-nowrap ${
                    viewMode === m.id
                      ? 'bg-white text-slate-900 shadow-xs'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  {m.label}
                </button>
              ))}
            </div>
          </div>
        </div>

        {pulledNotice && (
          <div className="bg-emerald-50 border border-emerald-200 text-emerald-900 rounded-xl px-3.5 py-2 text-xs flex items-center justify-between gap-2">
            <span className="font-semibold">
              {pulledNotice} Active frame: {results.boundingLengthX.toFixed(2)} m × {results.boundingDepthZ.toFixed(2)} m ·{' '}
              {results.storiesCount} {results.storiesCount > 1 ? 'Stories' : 'Story'} · {results.columns.length} Legs ·{' '}
              {results.weldHeatNodes.length} Weld Joints.
            </span>
            <button
              type="button"
              onClick={() => setPulledNotice(null)}
              className="text-[11px] font-bold text-emerald-700 hover:text-emerald-950 cursor-pointer"
            >
              Dismiss
            </button>
          </div>
        )}

        <div
          className={`grid gap-4 items-stretch ${
            viewMode === 'split' ? 'grid-cols-1 xl:grid-cols-2' : 'grid-cols-1'
          }`}
        >
          {viewMode !== '3d_only' && (
            <TopFrameSketchCanvas
              inputs={inputs}
              results={results}
              onChange={setInputs}
              onGenerate3D={handleGenerate3D}
            />
          )}

          {viewMode !== 'sketch_only' && (
            <div
              ref={viewportSectionRef}
              className="bg-white border border-slate-200 rounded-2xl p-4 sm:p-5 shadow-xs flex flex-col justify-between space-y-3"
            >
              <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 pb-3">
                <div>
                  <h2 className="text-sm font-bold text-slate-900">
                    2. 3D Weld Map &amp; Structural Preview
                  </h2>
                  <p className="text-[11px] text-slate-500">
                    {inputs.hasGenerated3D
                      ? 'Live 3D structural frame with polygon deck, cutouts, columns, handrails, stairs, ISO symbols & interactive weld map'
                      : 'Import from 3D Platform or finish your top-frame outline and click Generate Full 3D Preview'}
                  </p>
                </div>
                <div className="flex flex-wrap items-center gap-1.5">
                  {onImportFromPlatform3D && (
                    <button
                      type="button"
                      onClick={() => {
                        onImportFromPlatform3D();
                        setPulledNotice('Pulled same platform from 3D Platform Tab.');
                      }}
                      className="px-2.5 py-1.5 text-[11px] font-bold text-syspal-red bg-syspal-tint hover:bg-rose-100 border border-syspal-tint-border rounded-lg inline-flex items-center gap-1 cursor-pointer whitespace-nowrap"
                      title="Pull the exact same platform from the 3D Platform tab"
                    >
                      <DownloadCloud className="w-3 h-3" />
                      <span>Pull Same Platform from 3D Platform Tab</span>
                    </button>
                  )}
                  {onTransferToPlatform3D && results.isValidPolygon && (
                    <button
                      type="button"
                      onClick={() =>
                        onTransferToPlatform3D(
                          results.boundingLengthX,
                          results.boundingDepthZ,
                          inputs.platformHeightMeters,
                          inputs.steelGrade
                        )
                      }
                      className="px-2.5 py-1.5 text-[11px] font-semibold text-slate-700 bg-slate-100 hover:bg-slate-200 border border-slate-200 rounded-lg inline-flex items-center gap-1 cursor-pointer whitespace-nowrap"
                      title="Push frame & weld map back into the 3D Platform tab"
                    >
                      <span>Send to 3D Platform</span>
                      <ArrowRight className="w-3 h-3" />
                    </button>
                  )}
                </div>
              </div>

              {inputs.hasGenerated3D && results.isValidPolygon ? (
                <SketchFrame3DViewport
                  inputs={inputs}
                  results={results}
                  customSections={customSections}
                  selectedWeldId={selectedWeldId}
                  isPlacingWeld={isPlacingWeld}
                  onSelectWeldId={setSelectedWeldId}
                  onPlaceWeldAtPoint={handlePlaceWeldAtPoint}
                  onTogglePlaceWeld={() => setIsPlacingWeld((v) => !v)}
                  onToggleShowWeldSymbols={handleToggleShowWeldSymbols}
                />
              ) : (
                <div className="flex-1 min-h-[420px] rounded-xl bg-slate-950 border border-slate-800 flex flex-col items-center justify-center p-6 text-center space-y-3">
                  <Box className="w-10 h-10 text-slate-500" />
                  <div className="text-sm font-bold text-white">
                    {inputs.perimeterPoints.length < 3
                      ? 'Draw at least 3 corners on the 2D sketch grid first'
                      : 'Ready to Build Full 3D Preview'}
                  </div>
                  <p className="text-xs text-slate-400 max-w-sm">
                    Your 2D top frame outline defines the perimeter beams, cross supports, floor deck polygon, columns, handrails, and weld map joints.
                  </p>
                  <button
                    type="button"
                    disabled={inputs.perimeterPoints.length < 3}
                    onClick={handleGenerate3D}
                    className="px-4 py-2 text-xs font-bold text-white bg-syspal-red hover:bg-syspal-red-hover rounded-lg cursor-pointer disabled:opacity-40"
                  >
                    Generate Full 3D Preview &amp; Run Calcs
                  </button>
                </div>
              )}
            </div>
          )}
        </div>
      </div>

      {/* Main 2-Column Engineering Inputs & Calculations */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* LEFT COLUMN: FULL ENGINEERING & WELD MAPPING INPUTS */}
        <div className="lg:col-span-5 space-y-5">
          {/* 3. Elevation, Material & Sections */}
          <div className="bg-white border border-slate-200 rounded-2xl p-5 shadow-xs space-y-4">
            <div className="flex items-center gap-2 border-b border-slate-100 pb-3">
              <Layers className="w-4 h-4 text-syspal-red" />
              <div>
                <h2 className="text-sm font-bold text-slate-900">
                  3. Elevation, Material &amp; Member Profiles
                </h2>
                <p className="text-[11px] text-slate-500">
                  Assign deck elevation, steel grade, and structural section profiles
                </p>
              </div>
            </div>

            <div className="grid grid-cols-3 gap-2.5">
              <div>
                <label className="block text-[10px] font-semibold text-slate-600 mb-1">
                  Story Height Hy (m)
                </label>
                <NumericInput
                  step={0.1}
                  min={0.5}
                  max={4.5}
                  fallback={1.6}
                  value={inputs.platformHeightMeters}
                  onChangeValue={(v) => updateField('platformHeightMeters', v)}
                  className="w-full px-2.5 py-1.5 text-xs font-mono font-bold border border-slate-300 rounded-lg"
                />
              </div>
              <div>
                <label className="block text-[10px] font-semibold text-slate-600 mb-1">
                  Stories (1–4)
                </label>
                <NumericInput
                  integer
                  min={1}
                  max={4}
                  fallback={1}
                  value={inputs.numberOfStories}
                  onChangeValue={(v) => updateField('numberOfStories', v)}
                  className="w-full px-2.5 py-1.5 text-xs font-mono font-bold border border-slate-300 rounded-lg"
                />
              </div>
              <div>
                <label className="block text-[10px] font-semibold text-slate-600 mb-1">
                  Max Bay Span (m)
                </label>
                <NumericInput
                  step={0.25}
                  min={1.0}
                  max={8.0}
                  fallback={3.2}
                  value={inputs.maxBeamBayWithoutLegMeters}
                  onChangeValue={(v) => updateField('maxBeamBayWithoutLegMeters', v)}
                  className="w-full px-2.5 py-1.5 text-xs font-mono font-bold border border-slate-300 rounded-lg"
                />
              </div>
            </div>

            {/* Steel Grade & Custom Material */}
            <div className="space-y-2">
              <div className="flex items-center justify-between">
                <label className="text-[11px] font-semibold text-slate-700">
                  Structural Grade
                </label>
                <label className="inline-flex items-center gap-1.5 text-[11px] font-semibold text-slate-700 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={inputs.useCustomMaterial}
                    onChange={(e) => updateField('useCustomMaterial', e.target.checked)}
                    className="w-3.5 h-3.5 rounded text-syspal-red"
                  />
                  <span>Custom Material</span>
                </label>
              </div>
              {!inputs.useCustomMaterial ? (
                <select
                  value={inputs.steelGrade}
                  onChange={(e) => updateField('steelGrade', e.target.value as SteelGrade)}
                  className="w-full px-2.5 py-2 text-xs font-semibold bg-white border border-slate-300 rounded-lg"
                >
                  {Object.entries(STEEL_GRADES).map(([k, info]) => (
                    <option key={k} value={k}>
                      {info.name} (fy = {info.fy} MPa)
                    </option>
                  ))}
                </select>
              ) : (
                <div className="bg-slate-50 border border-slate-200 rounded-xl p-3 space-y-2">
                  <input
                    type="text"
                    value={inputs.customMaterial.name}
                    onChange={(e) =>
                      updateField('customMaterial', { ...inputs.customMaterial, name: e.target.value })
                    }
                    className="w-full px-2.5 py-1.5 text-xs font-semibold bg-white border border-slate-300 rounded-md"
                  />
                  <div className="grid grid-cols-4 gap-2">
                    <div>
                      <label className="block text-[9px] text-slate-500">fy (MPa)</label>
                      <NumericInput
                        step={5}
                        min={40}
                        fallback={220}
                        value={inputs.customMaterial.fyMpa}
                        onChangeValue={(v) =>
                          updateField('customMaterial', { ...inputs.customMaterial, fyMpa: v })
                        }
                        className="w-full px-2 py-1 text-xs font-mono bg-white border border-slate-300 rounded"
                      />
                    </div>
                    <div>
                      <label className="block text-[9px] text-slate-500">fu (MPa)</label>
                      <NumericInput
                        step={5}
                        min={100}
                        fallback={520}
                        value={inputs.customMaterial.fuMpa}
                        onChangeValue={(v) =>
                          updateField('customMaterial', { ...inputs.customMaterial, fuMpa: v })
                        }
                        className="w-full px-2 py-1 text-xs font-mono bg-white border border-slate-300 rounded"
                      />
                    </div>
                    <div>
                      <label className="block text-[9px] text-slate-500">E (GPa)</label>
                      <NumericInput
                        step={5}
                        min={40}
                        fallback={200}
                        value={inputs.customMaterial.eModulusGpa}
                        onChangeValue={(v) =>
                          updateField('customMaterial', { ...inputs.customMaterial, eModulusGpa: v })
                        }
                        className="w-full px-2 py-1 text-xs font-mono bg-white border border-slate-300 rounded"
                      />
                    </div>
                    <div>
                      <label className="block text-[9px] text-slate-500">Density</label>
                      <NumericInput
                        step={50}
                        min={1000}
                        fallback={7900}
                        value={inputs.customMaterial.densityKgPerM3}
                        onChangeValue={(v) =>
                          updateField('customMaterial', {
                            ...inputs.customMaterial,
                            densityKgPerM3: v,
                          })
                        }
                        className="w-full px-2 py-1 text-xs font-mono bg-white border border-slate-300 rounded"
                      />
                    </div>
                  </div>
                  {(savedMaterials.length > 0 || onSaveCustomMaterial) && (
                    <div className="flex items-center justify-between gap-2 pt-1">
                      {savedMaterials.length > 0 ? (
                        <select
                          value=""
                          onChange={(e) => {
                            const found = savedMaterials.find((m) => m.id === e.target.value);
                            if (found) {
                              updateField('customMaterial', {
                                name: found.name,
                                fyMpa: found.fyMpa,
                                fuMpa: found.fuMpa,
                                eModulusGpa: found.eModulusGpa,
                                densityKgPerM3: found.densityKgPerM3,
                                gammaM0: found.gammaM0,
                                gammaM1: found.gammaM1,
                                isStainlessOrAlloy: found.isStainlessOrAlloy,
                              });
                            }
                          }}
                          className="flex-1 px-2 py-1 text-[10px] font-semibold bg-white border border-slate-300 rounded"
                        >
                          <option value="">Load from Material Library...</option>
                          {savedMaterials.map((m) => (
                            <option key={m.id} value={m.id}>
                              {m.name} (fy={m.fyMpa} MPa)
                            </option>
                          ))}
                        </select>
                      ) : (
                        <span />
                      )}
                      {onSaveCustomMaterial && (
                        <button
                          type="button"
                          onClick={() =>
                            onSaveCustomMaterial({
                              ...inputs.customMaterial,
                              id: `mat-sk-${Date.now()}`,
                              createdAt: new Date().toISOString().split('T')[0],
                              source: 'Frame Sketch 3D',
                            })
                          }
                          className="px-2 py-1 text-[10px] font-bold bg-syspal-red text-white rounded inline-flex items-center gap-1 cursor-pointer"
                        >
                          <BookmarkPlus className="w-3 h-3" />
                          <span>Save Material</span>
                        </button>
                      )}
                    </div>
                  )}
                </div>
              )}
            </div>

            {/* Section Selectors */}
            <div className="space-y-2.5">
              <div>
                <div className="flex items-center justify-between mb-1">
                  <label className="text-[11px] font-semibold text-slate-600">
                    Perimeter Frame Beam Section
                  </label>
                  {onAddCustomSection && (
                    <button
                      type="button"
                      onClick={() => setCustomModalTarget('perim')}
                      className="text-[10px] font-bold text-syspal-red inline-flex items-center gap-0.5 cursor-pointer"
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
                  {allSections.map((s) => (
                    <option key={s.id} value={s.id}>
                      {s.designation} ({s.massPerMeter} kg/m)
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <div className="flex items-center justify-between mb-1">
                  <label className="text-[11px] font-semibold text-slate-600">
                    Internal Cross-Beam Section
                  </label>
                  {onAddCustomSection && (
                    <button
                      type="button"
                      onClick={() => setCustomModalTarget('cross')}
                      className="text-[10px] font-bold text-syspal-red inline-flex items-center gap-0.5 cursor-pointer"
                    >
                      <Plus className="w-3 h-3" />
                      <span>Custom</span>
                    </button>
                  )}
                </div>
                <select
                  value={inputs.crossBeamSectionId}
                  onChange={(e) => updateField('crossBeamSectionId', e.target.value)}
                  className="w-full px-2.5 py-2 text-xs bg-white border border-slate-300 rounded-lg"
                >
                  {allSections.map((s) => (
                    <option key={s.id} value={s.id}>
                      {s.designation} ({s.massPerMeter} kg/m)
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <div className="flex items-center justify-between mb-1">
                  <label className="text-[11px] font-semibold text-slate-600">
                    Vertical Leg / Column Section
                  </label>
                  <label className="inline-flex items-center gap-1 text-[10px] font-semibold text-slate-700 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={Boolean(inputs.verticalSupportSpec?.useCustomSize)}
                      onChange={(e) => updateVertSpec({ useCustomSize: e.target.checked })}
                      className="w-3 h-3 rounded text-syspal-red"
                    />
                    <span>Custom Box Size</span>
                  </label>
                </div>
                {!inputs.verticalSupportSpec?.useCustomSize ? (
                  <select
                    value={inputs.columnSectionId}
                    onChange={(e) => updateField('columnSectionId', e.target.value)}
                    className="w-full px-2.5 py-2 text-xs bg-white border border-slate-300 rounded-lg"
                  >
                    {allSections.map((s) => (
                      <option key={s.id} value={s.id}>
                        {s.designation} ({s.massPerMeter} kg/m)
                      </option>
                    ))}
                  </select>
                ) : (
                  <div className="grid grid-cols-3 gap-2 bg-slate-50 p-2 rounded-lg border border-slate-200">
                    <div>
                      <label className="block text-[9px] text-slate-500">Width (mm)</label>
                      <NumericInput
                        step={5}
                        min={40}
                        max={400}
                        fallback={150}
                        value={inputs.verticalSupportSpec.widthMm}
                        onChangeValue={(v) => updateVertSpec({ widthMm: v })}
                        className="w-full px-2 py-1 text-xs font-mono bg-white border border-slate-300 rounded"
                      />
                    </div>
                    <div>
                      <label className="block text-[9px] text-slate-500">Depth (mm)</label>
                      <NumericInput
                        step={5}
                        min={40}
                        max={400}
                        fallback={150}
                        value={inputs.verticalSupportSpec.depthMm}
                        onChangeValue={(v) => updateVertSpec({ depthMm: v })}
                        className="w-full px-2 py-1 text-xs font-mono bg-white border border-slate-300 rounded"
                      />
                    </div>
                    <div>
                      <label className="block text-[9px] text-slate-500">Wall t (mm)</label>
                      <NumericInput
                        step={0.5}
                        min={2}
                        max={25}
                        fallback={5}
                        value={inputs.verticalSupportSpec.thicknessMm}
                        onChangeValue={(v) => updateVertSpec({ thicknessMm: v })}
                        className="w-full px-2 py-1 text-xs font-mono bg-white border border-slate-300 rounded"
                      />
                    </div>
                  </div>
                )}
              </div>
            </div>
          </div>

          {/* 4. Loading, Stairway, Cutouts & Base Supports */}
          <div className="bg-white border border-slate-200 rounded-2xl p-5 shadow-xs space-y-4">
            <h2 className="text-sm font-bold text-slate-900 border-b border-slate-100 pb-2">
              4. Design Loads, Stairway &amp; Base Supports
            </h2>

            <div className="grid grid-cols-2 sm:grid-cols-3 gap-2.5">
              <div>
                <label className="block text-[10px] font-semibold text-slate-600 mb-0.5">
                  Deck Mass (kg/m²)
                </label>
                <NumericInput
                  step={5}
                  min={5}
                  max={250}
                  fallback={35}
                  value={inputs.deckPlateMassKgPerM2}
                  onChangeValue={(v) => updateField('deckPlateMassKgPerM2', v)}
                  className="w-full px-2 py-1.5 text-xs font-mono border border-slate-300 rounded-lg"
                />
              </div>
              <div>
                <label className="block text-[10px] font-semibold text-slate-600 mb-0.5">
                  People / Story
                </label>
                <NumericInput
                  integer
                  min={0}
                  max={100}
                  fallback={4}
                  value={inputs.numberOfPeople}
                  onChangeValue={(v) => updateField('numberOfPeople', v)}
                  className="w-full px-2 py-1.5 text-xs font-mono border border-slate-300 rounded-lg"
                />
              </div>
              <div>
                <label className="block text-[10px] font-semibold text-slate-600 mb-0.5">
                  Mass / Person (kg)
                </label>
                <NumericInput
                  step={5}
                  min={50}
                  max={200}
                  fallback={100}
                  value={inputs.massPerPersonKg}
                  onChangeValue={(v) => updateField('massPerPersonKg', v)}
                  className="w-full px-2 py-1.5 text-xs font-mono border border-slate-300 rounded-lg"
                />
              </div>
              <div>
                <label className="block text-[10px] font-semibold text-slate-600 mb-0.5">
                  Extra Live UDL (kN/m²)
                </label>
                <NumericInput
                  step={0.25}
                  min={0}
                  max={25}
                  fallback={0.75}
                  value={inputs.extraUniformLiveLoadKnPerM2}
                  onChangeValue={(v) => updateField('extraUniformLiveLoadKnPerM2', v)}
                  className="w-full px-2 py-1.5 text-xs font-mono border border-slate-300 rounded-lg"
                />
              </div>
              <div>
                <label className="block text-[10px] font-semibold text-slate-600 mb-0.5">
                  Equip Point Load (kg)
                </label>
                <NumericInput
                  step={50}
                  min={0}
                  max={15000}
                  fallback={0}
                  value={inputs.equipmentPointLoadKg}
                  onChangeValue={(v) => updateField('equipmentPointLoadKg', v)}
                  className="w-full px-2 py-1.5 text-xs font-mono font-bold text-syspal-red border border-rose-300 rounded-lg"
                />
              </div>
              <div>
                <label className="block text-[10px] font-semibold text-slate-600 mb-0.5">
                  Deflection Limit (L/)
                </label>
                <select
                  value={inputs.deflectionLimitRatio}
                  onChange={(e) =>
                    updateField('deflectionLimitRatio', parseInt(e.target.value, 10) || 360)
                  }
                  className="w-full px-2 py-1.5 text-xs font-mono border border-slate-300 rounded-lg bg-white"
                >
                  <option value={200}>L / 200</option>
                  <option value={250}>L / 250</option>
                  <option value={360}>L / 360</option>
                  <option value={500}>L / 500</option>
                </select>
              </div>
            </div>

            {inputs.equipmentPointLoadKg > 0 && (
              <div className="grid grid-cols-2 gap-2 bg-rose-50/60 border border-rose-200 rounded-xl p-2.5">
                <div>
                  <label className="block text-[10px] font-semibold text-rose-900 mb-0.5">
                    Equipment X Position (m)
                  </label>
                  <NumericInput
                    step={0.25}
                    min={0}
                    max={10}
                    fallback={2.5}
                    value={inputs.equipmentLoadPosition.x}
                    onChangeValue={(v) =>
                      updateField('equipmentLoadPosition', {
                        ...inputs.equipmentLoadPosition,
                        x: v,
                      })
                    }
                    className="w-full px-2 py-1 text-xs font-mono bg-white border border-rose-200 rounded"
                  />
                </div>
                <div>
                  <label className="block text-[10px] font-semibold text-rose-900 mb-0.5">
                    Equipment Z Position (m)
                  </label>
                  <NumericInput
                    step={0.25}
                    min={0}
                    max={7}
                    fallback={2.5}
                    value={inputs.equipmentLoadPosition.z}
                    onChangeValue={(v) =>
                      updateField('equipmentLoadPosition', {
                        ...inputs.equipmentLoadPosition,
                        z: v,
                      })
                    }
                    className="w-full px-2 py-1 text-xs font-mono bg-white border border-rose-200 rounded"
                  />
                </div>
              </div>
            )}

            {/* Stairway & Baseplates */}
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 pt-2 border-t border-slate-100">
              <div>
                <label className="block text-[10px] font-semibold text-slate-600 mb-0.5">
                  Stair Edge
                </label>
                <select
                  value={Math.min(
                    Math.max(0, inputs.perimeterPoints.length - 1),
                    inputs.stairEdgeIndex
                  )}
                  onChange={(e) =>
                    updateField('stairEdgeIndex', parseInt(e.target.value, 10) || 0)
                  }
                  className="w-full px-2 py-1.5 text-xs font-semibold bg-white border border-slate-300 rounded-lg"
                >
                  {inputs.perimeterPoints.map((_, idx) => (
                    <option key={idx} value={idx}>
                      Edge B{idx + 1}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block text-[10px] font-semibold text-slate-600 mb-0.5">
                  Stair Width (m)
                </label>
                <NumericInput
                  step={0.1}
                  min={0.6}
                  max={2.0}
                  fallback={1.0}
                  value={inputs.stairWidthMeters}
                  onChangeValue={(v) => updateField('stairWidthMeters', v)}
                  className="w-full px-2 py-1.5 text-xs font-mono border border-slate-300 rounded-lg"
                />
              </div>
              <div>
                <label className="block text-[10px] font-semibold text-slate-600 mb-0.5">
                  Stair Angle (°)
                </label>
                <NumericInput
                  step={1}
                  min={25}
                  max={55}
                  fallback={38}
                  value={inputs.stairAngleDeg}
                  onChangeValue={(v) => updateField('stairAngleDeg', v)}
                  className="w-full px-2 py-1.5 text-xs font-mono border border-slate-300 rounded-lg"
                />
              </div>
              <div>
                <label className="block text-[10px] font-semibold text-slate-600 mb-0.5">
                  Base Capacity (kg)
                </label>
                <NumericInput
                  step={100}
                  min={250}
                  max={50000}
                  fallback={3500}
                  value={inputs.cornerCapacityKg}
                  onChangeValue={(v) => updateField('cornerCapacityKg', v)}
                  className="w-full px-2 py-1.5 text-xs font-mono border border-slate-300 rounded-lg"
                />
              </div>
            </div>

            {(inputs.numberOfStories || 1) > 1 && (() => {
              const nStories = Math.max(1, Math.round(inputs.numberOfStories || 1));
              const stairMode: MultiLevelStairStyle = inputs.stairMultiLevelMode || 'wrap_around';
              const wrapDir: StairWrapDirection = inputs.stairWrapDirection || 'ccw';
              const activeServed = resolveServedStories(nStories, inputs.stairServedStories);
              const maxServed = activeServed[activeServed.length - 1] ?? nStories;

              const toggleServedStory = (story: number) => {
                setInputs((prev) => {
                  const total = Math.max(1, Math.round(prev.numberOfStories || 1));
                  const current = resolveServedStories(total, prev.stairServedStories);
                  const exists = current.includes(story);
                  let next: number[];
                  if (exists) {
                    if (current.length <= 1) return prev;
                    next = current.filter((s) => s !== story);
                  } else {
                    next = [...current, story].sort((a, b) => a - b);
                  }
                  return { ...prev, stairServedStories: next };
                });
              };

              return (
                <div className="bg-slate-50 border border-slate-200 rounded-xl p-3 space-y-2.5">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="text-[11px] font-bold text-slate-800">
                      Multi-Level Stair Layout &amp; Levels Served ({nStories} Stories)
                    </span>
                    <span className="text-[10px] font-mono font-bold px-2 py-0.5 rounded bg-slate-800 text-white">
                      Flights 1–{maxServed}
                    </span>
                  </div>

                  <div className="grid grid-cols-3 gap-1.5">
                    {(
                      [
                        { id: 'wrap_around', label: 'Wrap Around' },
                        { id: 'switchback_tower', label: '180° Switchback' },
                        { id: 'straight_continuous', label: 'Straight Inline' },
                      ] as { id: MultiLevelStairStyle; label: string }[]
                    ).map((opt) => (
                      <button
                        key={opt.id}
                        type="button"
                        onClick={() => updateField('stairMultiLevelMode', opt.id)}
                        className={`px-2 py-1.5 text-[11px] font-semibold rounded-lg border cursor-pointer ${
                          stairMode === opt.id
                            ? 'bg-syspal-red text-white border-syspal-red'
                            : 'bg-white text-slate-700 border-slate-300 hover:bg-syspal-tint'
                        }`}
                      >
                        {opt.label}
                      </button>
                    ))}
                  </div>

                  {stairMode === 'wrap_around' && (
                    <div className="grid grid-cols-2 gap-1.5">
                      <button
                        type="button"
                        onClick={() => updateField('stairWrapDirection', 'ccw')}
                        className={`px-2 py-1 text-[10px] font-semibold rounded-lg border cursor-pointer ${
                          wrapDir === 'ccw'
                            ? 'bg-syspal-charcoal text-white border-syspal-charcoal'
                            : 'bg-white text-slate-700 border-slate-300 hover:bg-slate-100'
                        }`}
                      >
                        Wrap Counter-Clockwise (CCW)
                      </button>
                      <button
                        type="button"
                        onClick={() => updateField('stairWrapDirection', 'cw')}
                        className={`px-2 py-1 text-[10px] font-semibold rounded-lg border cursor-pointer ${
                          wrapDir === 'cw'
                            ? 'bg-syspal-charcoal text-white border-syspal-charcoal'
                            : 'bg-white text-slate-700 border-slate-300 hover:bg-slate-100'
                        }`}
                      >
                        Wrap Clockwise (CW)
                      </button>
                    </div>
                  )}

                  <div className="space-y-1">
                    <div className="flex flex-wrap items-center justify-between gap-1.5">
                      <span className="text-[10px] font-semibold text-slate-600">
                        Levels Served (open gate vs closed rail)
                      </span>
                      <div className="flex items-center gap-1">
                        <button
                          type="button"
                          onClick={() =>
                            updateField(
                              'stairServedStories',
                              Array.from({ length: nStories }, (_, i) => i + 1)
                            )
                          }
                          className="px-1.5 py-0.5 text-[10px] font-semibold bg-white border border-slate-300 rounded hover:bg-syspal-tint cursor-pointer"
                        >
                          All Levels
                        </button>
                        <button
                          type="button"
                          onClick={() => updateField('stairServedStories', [nStories])}
                          className="px-1.5 py-0.5 text-[10px] font-semibold bg-white border border-slate-300 rounded hover:bg-syspal-tint cursor-pointer"
                        >
                          Top Only (L{nStories})
                        </button>
                      </div>
                    </div>
                    <div className="flex flex-wrap gap-1.5">
                      {Array.from({ length: nStories }, (_, idx) => idx + 1).map((story) => {
                        const isServed = activeServed.includes(story);
                        return (
                          <button
                            key={story}
                            type="button"
                            onClick={() => toggleServedStory(story)}
                            className={`px-2 py-1 text-[10px] font-bold rounded-md border cursor-pointer ${
                              isServed
                                ? 'bg-emerald-600 text-white border-emerald-700'
                                : 'bg-white text-slate-500 border-slate-300 hover:bg-slate-100'
                            }`}
                          >
                            L{story} {isServed ? '✓ Open' : '· Closed'}
                          </button>
                        );
                      })}
                    </div>
                  </div>
                </div>
              );
            })()}

            <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
              <label className="inline-flex items-center gap-2 text-xs font-semibold text-slate-700 cursor-pointer">
                <input
                  type="checkbox"
                  checked={inputs.includeHandrails}
                  onChange={(e) => updateField('includeHandrails', e.target.checked)}
                  className="w-4 h-4 rounded text-syspal-red"
                />
                <span>Include Perimeter Guardrails ({inputs.handrailHeightMeters.toFixed(2)}m)</span>
              </label>
              <select
                value={inputs.baseSupportType}
                onChange={(e) =>
                  updateField(
                    'baseSupportType',
                    e.target.value as 'bolted_baseplates' | 'heavy_duty_castors'
                  )
                }
                className="px-2 py-1 text-xs font-semibold bg-slate-50 border border-slate-300 rounded-lg"
              >
                <option value="bolted_baseplates">Bolted Baseplates</option>
                <option value="heavy_duty_castors">Heavy-Duty Castors</option>
              </select>
            </div>

            {/* Cutouts List Editor */}
            {inputs.cutouts.length > 0 && (
              <div className="space-y-2 pt-2 border-t border-slate-100">
                <div className="text-[11px] font-bold text-slate-700">
                  Placed Frame Cutouts ({inputs.cutouts.length})
                </div>
                {inputs.cutouts.map((c, idx) => (
                  <div
                    key={c.id}
                    className="bg-cyan-50/50 border border-cyan-200 rounded-lg p-2.5 grid grid-cols-2 sm:grid-cols-5 gap-2 items-end"
                  >
                    <div className="col-span-2 sm:col-span-1">
                      <label className="block text-[9px] text-slate-500">Shape</label>
                      <select
                        value={c.shape}
                        onChange={(e) =>
                          updateField(
                            'cutouts',
                            inputs.cutouts.map((item, i) =>
                              i === idx
                                ? { ...item, shape: e.target.value as 'circular' | 'rectangular' }
                                : item
                            )
                          )
                        }
                        className="w-full px-1.5 py-1 text-[11px] bg-white border border-slate-300 rounded"
                      >
                        <option value="circular">Circle</option>
                        <option value="rectangular">Rect</option>
                      </select>
                    </div>
                    <div>
                      <label className="block text-[9px] text-slate-500">
                        {c.shape === 'circular' ? 'Ø (m)' : 'W × D (m)'}
                      </label>
                      <NumericInput
                        step={0.1}
                        min={0.3}
                        max={4}
                        fallback={1.0}
                        value={c.shape === 'circular' ? c.diameter : c.widthX}
                        onChangeValue={(v) =>
                          updateField(
                            'cutouts',
                            inputs.cutouts.map((item, i) =>
                              i === idx
                                ? c.shape === 'circular'
                                  ? { ...item, diameter: v }
                                  : { ...item, widthX: v, depthZ: v }
                                : item
                            )
                          )
                        }
                        className="w-full px-1.5 py-1 text-xs font-mono bg-white border border-slate-300 rounded"
                      />
                    </div>
                    <div>
                      <label className="block text-[9px] text-slate-500">Center X</label>
                      <NumericInput
                        step={0.25}
                        min={0}
                        max={10}
                        fallback={c.cx}
                        value={c.cx}
                        onChangeValue={(v) =>
                          updateField(
                            'cutouts',
                            inputs.cutouts.map((item, i) => (i === idx ? { ...item, cx: v } : item))
                          )
                        }
                        className="w-full px-1.5 py-1 text-xs font-mono bg-white border border-slate-300 rounded"
                      />
                    </div>
                    <div>
                      <label className="block text-[9px] text-slate-500">Center Z</label>
                      <NumericInput
                        step={0.25}
                        min={0}
                        max={7}
                        fallback={c.cz}
                        value={c.cz}
                        onChangeValue={(v) =>
                          updateField(
                            'cutouts',
                            inputs.cutouts.map((item, i) => (i === idx ? { ...item, cz: v } : item))
                          )
                        }
                        className="w-full px-1.5 py-1 text-xs font-mono bg-white border border-slate-300 rounded"
                      />
                    </div>
                    <button
                      type="button"
                      onClick={() =>
                        updateField(
                          'cutouts',
                          inputs.cutouts.filter((_, i) => i !== idx)
                        )
                      }
                      className="px-2 py-1 text-[11px] font-semibold text-rose-700 bg-white border border-rose-200 hover:bg-rose-50 rounded inline-flex items-center justify-center gap-1 cursor-pointer"
                    >
                      <Trash2 className="w-3 h-3" />
                      <span>Remove</span>
                    </button>
                  </div>
                ))}
              </div>
            )}
          </div>

          {/* 5. Weld Mapping, Procurement & Symbols Panel */}
          <WeldMappingPanel
            sectionNumber="5"
            config={inputs.weldMapping}
            steelGrade={inputs.steelGrade}
            nodes={results.weldHeatNodes}
            weldResistanceMpa={results.weldResistanceMpa}
            selectedWeldId={selectedWeldId}
            onSelectWeldId={setSelectedWeldId}
            isPlacingWeld={isPlacingWeld}
            onTogglePlaceWeld={() => {
              setIsPlacingWeld((v) => !v);
              handleViewModel();
            }}
            onViewModel={handleViewModel}
            defaultCenterCoords={{
              x: Number(((results.minX + results.maxX) / 2).toFixed(2)),
              y: Number((inputs.platformHeightMeters || 1.6).toFixed(2)),
              z: Number(((results.minZ + results.maxZ) / 2).toFixed(2)),
            }}
            onChange={(next) => updateField('weldMapping', next)}
          />
        </div>

        {/* RIGHT COLUMN: FULL EUROCODE CALCULATION RESULTS */}
        <div className="lg:col-span-7 space-y-5">
          {/* Verdict Banner */}
          <div
            className={`rounded-2xl p-5 border shadow-xs flex items-center justify-between flex-wrap gap-3 ${
              isPass
                ? 'bg-emerald-50 border-emerald-200 text-emerald-950'
                : 'bg-rose-50 border-rose-200 text-rose-950'
            }`}
          >
            <div className="flex items-center gap-3">
              {isPass ? (
                <CheckCircle2 className="w-7 h-7 text-emerald-600 shrink-0" />
              ) : (
                <XCircle className="w-7 h-7 text-rose-600 shrink-0" />
              )}
              <div>
                <div className="text-base font-extrabold tracking-tight">
                  CUSTOM TOP-FRAME DESIGN: {results.overallStatus}
                </div>
                <div className="text-xs opacity-80">
                  {inputs.perimeterPoints.length}-sided polygon ({results.netWalkableAreaPerStoryM2.toFixed(2)} m²/tier) · {results.members.length} beams · {results.columns.length} columns · {results.weldHeatNodes.length} mapped welds
                </div>
              </div>
            </div>
            <div className="text-right font-mono text-xs">
              <div className="font-bold">{results.materialDisplayName}</div>
              <div>
                fy = {results.yieldStrengthFy} MPa · γM0 = {results.gammaM0.toFixed(2)}
              </div>
            </div>
          </div>

          {/* 4-Metric KPI Strip */}
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
            <div className="bg-white border border-slate-200 rounded-xl p-3.5 shadow-2xs">
              <div className="text-[11px] font-semibold text-slate-500">Total Steel + Deck</div>
              <div className="text-lg font-mono font-extrabold text-slate-900 tabular-nums">
                {results.totalDeadMassKg.toFixed(0)} kg
              </div>
              <div className="text-[10px] font-mono text-slate-500">
                Frame {results.steelFrameMassKg.toFixed(0)} kg
              </div>
            </div>
            <div className="bg-white border border-slate-200 rounded-xl p-3.5 shadow-2xs">
              <div className="text-[11px] font-semibold text-slate-500">Governing Beam</div>
              <div
                className={`text-lg font-mono font-extrabold tabular-nums ${
                  results.maxBeamUtilization <= 1 ? 'text-emerald-700' : 'text-rose-700'
                }`}
              >
                {pct(results.maxBeamUtilization)}
              </div>
              <div className="text-[10px] font-mono text-slate-500 truncate">
                {results.governingMember?.label || '—'}
              </div>
            </div>
            <div className="bg-white border border-slate-200 rounded-xl p-3.5 shadow-2xs">
              <div className="text-[11px] font-semibold text-slate-500">Peak Leg / Base</div>
              <div
                className={`text-lg font-mono font-extrabold tabular-nums ${
                  Math.max(results.maxColumnUtilization, results.maxBaseUtilization) <= 1
                    ? 'text-emerald-700'
                    : 'text-rose-700'
                }`}
              >
                {pct(Math.max(results.maxColumnUtilization, results.maxBaseUtilization))}
              </div>
              <div className="text-[10px] font-mono text-slate-500">
                Max {results.maxCornerReactionKg} kg / leg
              </div>
            </div>
            <div className="bg-white border border-slate-200 rounded-xl p-3.5 shadow-2xs">
              <div className="text-[11px] font-semibold text-slate-500 inline-flex items-center gap-1">
                <Flame className="w-3.5 h-3.5 text-orange-500" />
                <span>Peak Weld Map</span>
              </div>
              <div
                className={`text-lg font-mono font-extrabold tabular-nums ${
                  results.isWeldPass ? 'text-emerald-700' : 'text-rose-700'
                }`}
              >
                {pct(results.maxWeldUtilization)}
              </div>
              <div className="text-[10px] font-mono text-slate-500 truncate">
                f_vw,d = {results.weldResistanceMpa} MPa
              </div>
            </div>
          </div>

          {/* Member-by-Member Beam Verification Table */}
          <div className="bg-white border border-slate-200 rounded-2xl p-5 shadow-xs space-y-3">
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-bold text-slate-900">
                Beam Segment Eurocode 3 Verification (EN 1993-1-1 / EN 1993-1-4)
              </h3>
              <span className="text-[11px] font-mono text-slate-500">
                {results.members.length} members
              </span>
            </div>
            <div className="overflow-x-auto border border-slate-200 rounded-xl">
              <table className="w-full text-left border-collapse text-xs">
                <thead className="bg-slate-50 text-slate-600 border-b border-slate-200">
                  <tr>
                    <th className="py-2 px-3 font-bold">Member</th>
                    <th className="py-2 px-2.5 font-bold text-right">Span (Clear)</th>
                    <th className="py-2 px-2.5 font-bold text-right">M_Ed / M_c,Rd</th>
                    <th className="py-2 px-2.5 font-bold text-right">V_Ed / V_c,Rd</th>
                    <th className="py-2 px-2.5 font-bold text-right">Defl (mm)</th>
                    <th className="py-2 px-2.5 font-bold text-right">Max Util</th>
                    <th className="py-2 px-3 font-bold text-right">Status</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {results.members.map((m) => (
                    <tr key={m.id} className="hover:bg-slate-50">
                      <td className="py-2 px-3 font-semibold text-slate-800">
                        <div>{m.label}</div>
                        <div className="text-[10px] font-mono text-slate-500">
                          {m.kind === 'perimeter' ? 'Perimeter' : 'Cross Support'} · Trib {m.tributaryAreaM2} m²
                        </div>
                      </td>
                      <td className="py-2 px-2.5 font-mono text-right tabular-nums text-slate-700">
                        {m.spanMeters.toFixed(2)}m ({m.clearSubSpanMeters.toFixed(2)}m)
                      </td>
                      <td className="py-2 px-2.5 font-mono text-right tabular-nums text-slate-700">
                        {m.medKnM.toFixed(2)} / {m.mcRdKnM.toFixed(1)}
                      </td>
                      <td className="py-2 px-2.5 font-mono text-right tabular-nums text-slate-700">
                        {m.vedKn.toFixed(1)} / {m.vcRdKn.toFixed(1)}
                      </td>
                      <td className="py-2 px-2.5 font-mono text-right tabular-nums text-slate-700">
                        {m.deflectionMm.toFixed(1)} / {m.allowableDeflectionMm.toFixed(1)}
                      </td>
                      <td
                        className={`py-2 px-2.5 font-mono font-bold text-right tabular-nums ${
                          m.isPass ? 'text-emerald-700' : 'text-rose-700'
                        }`}
                      >
                        {pct(m.maxUtil)}
                      </td>
                      <td className="py-2 px-3 text-right font-bold">
                        <span className={m.isPass ? 'text-emerald-700' : 'text-rose-700'}>
                          {m.isPass ? 'PASS' : 'FAIL'}
                        </span>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>

          {/* Support Columns & Baseplate Verification Table */}
          <div className="bg-white border border-slate-200 rounded-2xl p-5 shadow-xs space-y-3">
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-bold text-slate-900">
                Support Columns &amp; Base Reactions (EN 1993-1-1 Cl. 6.3.3)
              </h3>
              <span className="text-[11px] font-mono text-slate-500">
                Limit: {inputs.cornerCapacityKg} kg / leg
              </span>
            </div>
            <div className="overflow-x-auto border border-slate-200 rounded-xl">
              <table className="w-full text-left border-collapse text-xs">
                <thead className="bg-slate-50 text-slate-600 border-b border-slate-200">
                  <tr>
                    <th className="py-2 px-3 font-bold">Column Leg</th>
                    <th className="py-2 px-2.5 font-bold text-right">Pos (x, z)</th>
                    <th className="py-2 px-2.5 font-bold text-right">N_Ed / N_b,Rd</th>
                    <th className="py-2 px-2.5 font-bold text-right">Service Load</th>
                    <th className="py-2 px-2.5 font-bold text-right">Col Util</th>
                    <th className="py-2 px-2.5 font-bold text-right">Base Util</th>
                    <th className="py-2 px-3 font-bold text-right">Status</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {results.columns.map((c) => (
                    <tr key={c.id} className="hover:bg-slate-50">
                      <td className="py-2 px-3 font-semibold text-slate-800">{c.label}</td>
                      <td className="py-2 px-2.5 font-mono text-right tabular-nums text-slate-600">
                        ({c.x.toFixed(2)}, {c.z.toFixed(2)})
                      </td>
                      <td className="py-2 px-2.5 font-mono text-right tabular-nums text-slate-700">
                        {c.axialUlsKn.toFixed(1)} / {c.nbRdKn.toFixed(1)} kN
                      </td>
                      <td className="py-2 px-2.5 font-mono text-right tabular-nums text-slate-700">
                        {c.serviceReactionKg} kg
                      </td>
                      <td
                        className={`py-2 px-2.5 font-mono font-bold text-right tabular-nums ${
                          c.combinedUtil <= 1 ? 'text-emerald-700' : 'text-rose-700'
                        }`}
                      >
                        {pct(c.combinedUtil)}
                      </td>
                      <td
                        className={`py-2 px-2.5 font-mono font-bold text-right tabular-nums ${
                          c.baseUtil <= 1 ? 'text-emerald-700' : 'text-rose-700'
                        }`}
                      >
                        {pct(c.baseUtil)}
                      </td>
                      <td className="py-2 px-3 text-right font-bold">
                        <span className={c.isPass ? 'text-emerald-700' : 'text-rose-700'}>
                          {c.isPass ? 'PASS' : 'FAIL'}
                        </span>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>

          {/* Summary Stair, Stability & Weld Compliance Matrix */}
          <div className="bg-white border border-slate-200 rounded-2xl p-5 shadow-xs space-y-3">
            <h3 className="text-sm font-bold text-slate-900">
              Global Stability, Stairway (EN ISO 14122-3) &amp; Weld Map Summary
            </h3>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 text-xs">
              <div className="p-3 bg-slate-50 rounded-xl border border-slate-200 space-y-1">
                <div className="font-bold text-slate-800">Stair Geometry</div>
                <div className="font-mono text-slate-600">
                  {results.stairNumberOfSteps} steps · R={results.stairStepRiseMm}mm · G={results.stairStepGoingMm}mm
                </div>
                <div
                  className={`font-bold ${
                    results.isStairGeometryCompliant ? 'text-emerald-700' : 'text-rose-700'
                  }`}
                >
                  {results.isStairGeometryCompliant ? 'PASS (EN ISO 14122-3)' : 'FAIL (Check 30°–45°)'}
                </div>
              </div>

              <div className="p-3 bg-slate-50 rounded-xl border border-slate-200 space-y-1">
                <div className="font-bold text-slate-800">Overturning Stability</div>
                <div className="font-mono text-slate-600">
                  FoS = {results.overturningSafetyFactor.toFixed(2)} (Min 1.50)
                </div>
                <div
                  className={`font-bold ${
                    results.isStabilityPass ? 'text-emerald-700' : 'text-rose-700'
                  }`}
                >
                  {results.isStabilityPass ? 'PASS (Stable)' : 'FAIL (Anchor Required)'}
                </div>
              </div>

              <div className="p-3 bg-slate-50 rounded-xl border border-slate-200 space-y-1">
                <div className="font-bold text-slate-800">Weld Map Compliance</div>
                <div className="font-mono text-slate-600 truncate" title={results.criticalWeldLabel}>
                  Peak {pct(results.maxWeldUtilization)} ({results.criticalWeldLabel})
                </div>
                <div
                  className={`font-bold ${
                    results.isWeldPass ? 'text-emerald-700' : 'text-rose-700'
                  }`}
                >
                  {results.isWeldPass ? 'PASS (EN 1993-1-8)' : 'FAIL (Increase Throat)'}
                </div>
              </div>
            </div>
          </div>
        </div>
      </div>

      {customModalTarget && onAddCustomSection && (
        <CustomBeamBuilder
          isOpen={true}
          onClose={() => setCustomModalTarget(null)}
          customSections={customSections}
          onAddSection={(sec: SteelSection) => {
            onAddCustomSection(sec);
            if (customModalTarget === 'perim') updateField('perimeterBeamSectionId', sec.id);
            else if (customModalTarget === 'cross') updateField('crossBeamSectionId', sec.id);
            else updateField('columnSectionId', sec.id);
            setCustomModalTarget(null);
          }}
        />
      )}
    </div>
  );
};
