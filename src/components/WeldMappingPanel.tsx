import React, { useMemo, useState } from 'react';
import {
  Flame,
  Download,
  Sliders,
  RotateCcw,
  Edit3,
  Check,
  X,
  Plus,
  Crosshair,
  Trash2,
  Eye,
  Package,
} from 'lucide-react';
import {
  CustomAdditionalWeld,
  SteelGrade,
  WeldCategorySpec,
  WeldHeatNode,
  WeldJointCategory,
  WeldJointOverride,
  WeldMapColorMode,
  WeldMappingConfig,
  WeldNdtMethod,
  WeldPatternType,
  WeldProcessCode,
  WeldSymbolType,
} from '../types';
import { NumericInput } from './NumericInput';
import {
  buildWeldMapAndProcurementCsv,
  calculateWeldProcurementSummary,
  createDefaultWeldMappingConfig,
  FILLER_GRADE_OPTIONS,
  formatWeldSymbolCallout,
  getWeldMapColorHex,
  WELD_CATEGORY_META,
  WELD_NDT_OPTIONS,
  WELD_PATTERN_OPTIONS,
  WELD_PROCESS_OPTIONS,
  WELD_SYMBOL_OPTIONS,
} from '../utils/weldMappingHelpers';

interface WeldMappingPanelProps {
  config?: WeldMappingConfig;
  steelGrade: SteelGrade;
  nodes: WeldHeatNode[];
  weldResistanceMpa: number;
  selectedWeldId?: string | null;
  onSelectWeldId?: (id: string | null) => void;
  onChange: (next: WeldMappingConfig) => void;
  sectionNumber?: string;
  isPlacingWeld?: boolean;
  onTogglePlaceWeld?: () => void;
  onViewModel?: () => void;
  defaultCenterCoords?: { x: number; y: number; z: number };
}

export const WeldMappingPanel: React.FC<WeldMappingPanelProps> = ({
  config,
  steelGrade,
  nodes,
  weldResistanceMpa,
  selectedWeldId,
  onSelectWeldId,
  onChange,
  sectionNumber = '8',
  isPlacingWeld = false,
  onTogglePlaceWeld,
  onViewModel,
  defaultCenterCoords = { x: 1.5, y: 1.6, z: 1.0 },
}) => {
  const activeCfg: WeldMappingConfig = useMemo(
    () => config || createDefaultWeldMappingConfig(steelGrade),
    [config, steelGrade]
  );

  const showWeldSymbols = activeCfg.showWeldSymbols !== false;

  const [categoryFilter, setCategoryFilter] = useState<'all' | WeldJointCategory>('all');
  const [editingJointId, setEditingJointId] = useState<string | null>(null);
  const [showAllRows, setShowAllRows] = useState(false);
  const [showAddForm, setShowAddForm] = useState(false);

  const [newWeld, setNewWeld] = useState<{
    label: string;
    category: WeldJointCategory;
    x: number;
    y: number;
    z: number;
    weldLengthMm: number;
    throatMm: number;
    demandKn: number;
    weldSymbol: WeldSymbolType;
    note: string;
  }>({
    label: 'Custom Gusset / Bracket Weld',
    category: 'beam_to_leg',
    x: defaultCenterCoords.x,
    y: defaultCenterCoords.y,
    z: defaultCenterCoords.z,
    weldLengthMm: 250,
    throatMm: 5,
    demandKn: 6.5,
    weldSymbol: activeCfg.defaultSymbol || 'fillet',
    note: '',
  });

  const presentCategories = useMemo(() => {
    const seen = new Set<WeldJointCategory>();
    nodes.forEach((n) => seen.add(n.category));
    return Array.from(seen);
  }, [nodes]);

  const filteredNodes = useMemo(() => {
    if (categoryFilter === 'all') return nodes;
    return nodes.filter((n) => n.category === categoryFilter);
  }, [nodes, categoryFilter]);

  const selectedNode = useMemo(
    () => (selectedWeldId ? nodes.find((n) => n.id === selectedWeldId) || null : null),
    [nodes, selectedWeldId]
  );

  const visibleNodes = useMemo(() => {
    if (showAllRows) return filteredNodes;
    const base = filteredNodes.slice(0, 12);
    if (selectedNode && filteredNodes.some((n) => n.id === selectedNode.id) && !base.some((n) => n.id === selectedNode.id)) {
      return [selectedNode, ...base.slice(0, 11)];
    }
    return base;
  }, [filteredNodes, showAllRows, selectedNode]);

  const procurement = useMemo(
    () => calculateWeldProcurementSummary(nodes, steelGrade, activeCfg.fillerGrade),
    [nodes, steelGrade, activeCfg.fillerGrade]
  );

  const updateRoot = <K extends keyof WeldMappingConfig>(
    key: K,
    val: WeldMappingConfig[K]
  ) => {
    onChange({
      ...activeCfg,
      [key]: val,
    });
  };

  const updateCategorySpec = (
    cat: WeldJointCategory,
    patch: Partial<WeldCategorySpec>
  ) => {
    const existing: WeldCategorySpec = activeCfg.categorySpecs[cat] || {
      throatMm: WELD_CATEGORY_META[cat].defaultThroatMm,
      pattern: 'continuous_fillet',
      process: activeCfg.defaultProcess,
      ndt: activeCfg.defaultNdt,
      weldSymbol: activeCfg.defaultSymbol || 'fillet',
    };
    onChange({
      ...activeCfg,
      categorySpecs: {
        ...activeCfg.categorySpecs,
        [cat]: {
          ...existing,
          ...patch,
        },
      },
    });
  };

  const updateJointOverride = (
    nodeId: string,
    patch: Partial<WeldJointOverride> | null
  ) => {
    const nextOverrides = { ...(activeCfg.jointOverrides || {}) };
    if (patch === null) {
      delete nextOverrides[nodeId];
    } else {
      nextOverrides[nodeId] = {
        ...(nextOverrides[nodeId] || {}),
        ...patch,
      };
    }
    onChange({
      ...activeCfg,
      jointOverrides: nextOverrides,
    });
  };

  const handleAddCustomWeld = () => {
    const id = `custom-weld-${Date.now()}`;
    const item: CustomAdditionalWeld = {
      id,
      label: newWeld.label.trim() || 'Additional Custom Weld',
      category: newWeld.category,
      x: Number(newWeld.x.toFixed(2)),
      y: Number(Math.max(0, newWeld.y).toFixed(2)),
      z: Number(newWeld.z.toFixed(2)),
      weldLengthMm: Math.max(20, Math.round(newWeld.weldLengthMm)),
      throatMm: Math.max(2, Math.min(20, newWeld.throatMm)),
      demandKn: Math.max(0.5, newWeld.demandKn),
      weldSymbol: newWeld.weldSymbol,
      note: newWeld.note.trim() || undefined,
    };
    onChange({
      ...activeCfg,
      enabled: true,
      additionalWelds: [...(activeCfg.additionalWelds || []), item],
    });
    onSelectWeldId?.(id);
    setShowAddForm(false);
  };

  const handleRemoveCustomWeld = (id: string) => {
    const nextOverrides = { ...(activeCfg.jointOverrides || {}) };
    delete nextOverrides[id];
    onChange({
      ...activeCfg,
      additionalWelds: (activeCfg.additionalWelds || []).filter((w) => w.id !== id),
      jointOverrides: nextOverrides,
    });
    if (selectedWeldId === id) onSelectWeldId?.(null);
    if (editingJointId === id) setEditingJointId(null);
  };

  const handleExportCsv = () => {
    const csv = buildWeldMapAndProcurementCsv(
      nodes,
      procurement,
      steelGrade,
      activeCfg.fillerGrade
    );
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `Weld_Map_And_Procurement_${steelGrade}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  return (
    <div className="bg-white border border-slate-200 rounded-2xl p-5 shadow-xs space-y-4">
      <div className="flex items-center justify-between gap-2 flex-wrap border-b border-slate-100 pb-3">
        <div className="flex items-center gap-2">
          <Flame className="w-4 h-4 text-orange-600 shrink-0" />
          <div>
            <h2 className="text-sm font-bold text-slate-900">
              {sectionNumber}. Weld Mapping, Symbols &amp; Procurement Schedule (EN 1090-2 / EN 1993-1-8)
            </h2>
            <p className="text-[11px] text-slate-500">
              Assign process, ISO 2553 weld symbols, throat size, add welds on the 3D model &amp; export procurement BOM
            </p>
          </div>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {onViewModel && (
            <button
              type="button"
              onClick={onViewModel}
              className="px-2.5 py-1 text-[11px] font-bold bg-slate-900 hover:bg-slate-800 text-white rounded-lg inline-flex items-center gap-1 cursor-pointer"
              title="Scroll to and view welds & symbols on the 3D model"
            >
              <Eye className="w-3 h-3" />
              <span>View 3D Model</span>
            </button>
          )}
          <button
            type="button"
            onClick={handleExportCsv}
            disabled={nodes.length === 0}
            className="px-2.5 py-1 text-[11px] font-bold bg-emerald-50 hover:bg-emerald-100 text-emerald-900 border border-emerald-300 rounded-lg inline-flex items-center gap-1 cursor-pointer disabled:opacity-40"
          >
            <Download className="w-3 h-3" />
            <span>Export Weld Map &amp; Procurement CSV</span>
          </button>
          <label className="inline-flex items-center gap-1.5 text-xs font-bold text-slate-800 cursor-pointer">
            <input
              type="checkbox"
              checked={activeCfg.enabled}
              onChange={(e) => updateRoot('enabled', e.target.checked)}
              className="w-4 h-4 rounded border-slate-300 text-syspal-red focus:ring-syspal-red"
            />
            <span>{activeCfg.enabled ? 'Active' : 'Off'}</span>
          </label>
        </div>
      </div>

      {activeCfg.enabled && (
        <div className="space-y-4">
          {/* Global Welding Procedure, ISO Weld Symbols Toggle & Color Map Mode */}
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2.5">
            <div>
              <label className="block text-[10px] font-semibold text-slate-600 mb-0.5">
                Primary Process (ISO 4063)
              </label>
              <select
                value={activeCfg.defaultProcess}
                onChange={(e) => updateRoot('defaultProcess', e.target.value as WeldProcessCode)}
                className="w-full px-2 py-1.5 text-xs font-semibold bg-white border border-slate-300 rounded-lg"
              >
                {WELD_PROCESS_OPTIONS.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.label}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-[10px] font-semibold text-slate-600 mb-0.5">
                Filler Wire / Consumable
              </label>
              <select
                value={activeCfg.fillerGrade}
                onChange={(e) => updateRoot('fillerGrade', e.target.value)}
                className="w-full px-2 py-1.5 text-xs font-semibold bg-white border border-slate-300 rounded-lg"
              >
                {FILLER_GRADE_OPTIONS.map((f) => (
                  <option key={f.id} value={f.id}>
                    {f.id} ({f.compatibleGrades})
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-[10px] font-semibold text-slate-600 mb-0.5">
                Default NDT Inspection
              </label>
              <select
                value={activeCfg.defaultNdt}
                onChange={(e) => updateRoot('defaultNdt', e.target.value as WeldNdtMethod)}
                className="w-full px-2 py-1.5 text-xs font-semibold bg-white border border-slate-300 rounded-lg"
              >
                {WELD_NDT_OPTIONS.map((n) => (
                  <option key={n.id} value={n.id}>
                    {n.label}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-[10px] font-semibold text-slate-600 mb-0.5">
                3D Weld Map Coloring
              </label>
              <select
                value={activeCfg.colorMode}
                onChange={(e) => updateRoot('colorMode', e.target.value as WeldMapColorMode)}
                className="w-full px-2 py-1.5 text-xs font-semibold bg-orange-50/70 border border-orange-300 text-orange-950 rounded-lg"
              >
                <option value="utilization_heat">Stress Utilization Heat (%)</option>
                <option value="category">Joint Category Map</option>
                <option value="process">Welding Process (135 / 141)</option>
                <option value="throat_size">Throat Size a (mm)</option>
              </select>
            </div>
          </div>

          {/* ISO 2553 Weld Symbols Preference & Add Additional Weld Action Bar */}
          <div className="bg-sky-50/60 border border-sky-200 rounded-xl p-3 flex flex-wrap items-center justify-between gap-3">
            <div className="flex flex-wrap items-center gap-3">
              <label className="inline-flex items-center gap-2 text-xs font-bold text-slate-900 cursor-pointer">
                <input
                  type="checkbox"
                  checked={showWeldSymbols}
                  onChange={(e) => updateRoot('showWeldSymbols', e.target.checked)}
                  className="w-4 h-4 rounded border-slate-300 text-sky-600 focus:ring-sky-500"
                />
                <span>Use Weld Symbols (ISO 2553) on Map &amp; 3D Model</span>
              </label>

              {showWeldSymbols && (
                <div className="flex items-center gap-1.5">
                  <span className="text-[11px] font-semibold text-slate-600">Default Symbol:</span>
                  <select
                    value={activeCfg.defaultSymbol || 'fillet'}
                    onChange={(e) => updateRoot('defaultSymbol', e.target.value as WeldSymbolType)}
                    className="px-2 py-1 text-xs font-semibold bg-white border border-sky-300 rounded-lg text-slate-800"
                  >
                    {WELD_SYMBOL_OPTIONS.map((sym) => (
                      <option key={sym.id} value={sym.id}>
                        {sym.glyph} {sym.shortLabel} ({sym.isoRef})
                      </option>
                    ))}
                  </select>
                </div>
              )}
            </div>

            <div className="flex flex-wrap items-center gap-2">
              {onTogglePlaceWeld && (
                <button
                  type="button"
                  onClick={onTogglePlaceWeld}
                  className={`px-2.5 py-1.5 text-[11px] font-bold rounded-lg border inline-flex items-center gap-1.5 cursor-pointer transition-colors ${
                    isPlacingWeld
                      ? 'bg-syspal-red text-white border-syspal-red animate-pulse'
                      : 'bg-white hover:bg-slate-50 text-slate-800 border-slate-300'
                  }`}
                  title="Click directly on any beam, column, or baseplate in the 3D viewport to place an additional weld"
                >
                  <Crosshair className="w-3.5 h-3.5" />
                  <span>{isPlacingWeld ? 'Cancel 3D Weld Placement' : 'Place Weld on 3D Model'}</span>
                </button>
              )}
              <button
                type="button"
                onClick={() => setShowAddForm((v) => !v)}
                className="px-2.5 py-1.5 text-[11px] font-bold bg-syspal-charcoal hover:bg-zinc-800 text-white rounded-lg inline-flex items-center gap-1 cursor-pointer"
              >
                <Plus className="w-3.5 h-3.5" />
                <span>{showAddForm ? 'Close Weld Form' : 'Add Additional Weld'}</span>
              </button>
            </div>
          </div>

          {/* Inline Custom Additional Weld Creator */}
          {showAddForm && (
            <div className="bg-amber-50/50 border border-amber-300 rounded-xl p-3 space-y-2.5">
              <div className="flex items-center justify-between">
                <span className="text-xs font-bold text-slate-900">
                  Add Custom Weld Joint to Map &amp; Procurement Schedule
                </span>
                <span className="text-[10px] text-slate-500">
                  Tip: Or click &ldquo;Place Weld on 3D Model&rdquo; to pick coordinates directly on the frame
                </span>
              </div>
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                <div className="col-span-2">
                  <label className="block text-[9px] font-semibold text-slate-600 mb-0.5">
                    Weld Label / Location
                  </label>
                  <input
                    type="text"
                    value={newWeld.label}
                    onChange={(e) => setNewWeld({ ...newWeld, label: e.target.value })}
                    placeholder="e.g. Stiffener Plate Gusset Weld"
                    className="w-full px-2 py-1 text-xs bg-white border border-slate-300 rounded-lg"
                  />
                </div>
                <div>
                  <label className="block text-[9px] font-semibold text-slate-600 mb-0.5">
                    Category
                  </label>
                  <select
                    value={newWeld.category}
                    onChange={(e) =>
                      setNewWeld({ ...newWeld, category: e.target.value as WeldJointCategory })
                    }
                    className="w-full px-2 py-1 text-xs font-semibold bg-white border border-slate-300 rounded-lg"
                  >
                    {(Object.keys(WELD_CATEGORY_META) as WeldJointCategory[]).map((cat) => (
                      <option key={cat} value={cat}>
                        {WELD_CATEGORY_META[cat].label}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-[9px] font-semibold text-slate-600 mb-0.5">
                    ISO 2553 Symbol
                  </label>
                  <select
                    value={newWeld.weldSymbol}
                    onChange={(e) =>
                      setNewWeld({ ...newWeld, weldSymbol: e.target.value as WeldSymbolType })
                    }
                    className="w-full px-2 py-1 text-xs font-semibold bg-white border border-slate-300 rounded-lg"
                  >
                    {WELD_SYMBOL_OPTIONS.map((sym) => (
                      <option key={sym.id} value={sym.id}>
                        {sym.glyph} {sym.shortLabel}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div className="grid grid-cols-3 sm:grid-cols-6 gap-2">
                <div>
                  <label className="block text-[9px] font-semibold text-slate-600 mb-0.5">X (m)</label>
                  <NumericInput
                    step={0.1}
                    min={-10}
                    max={40}
                    fallback={defaultCenterCoords.x}
                    value={newWeld.x}
                    onChangeValue={(v) => setNewWeld({ ...newWeld, x: v })}
                    className="w-full px-2 py-1 text-xs font-mono bg-white border border-slate-300 rounded"
                  />
                </div>
                <div>
                  <label className="block text-[9px] font-semibold text-slate-600 mb-0.5">Elev Y (m)</label>
                  <NumericInput
                    step={0.1}
                    min={0}
                    max={25}
                    fallback={defaultCenterCoords.y}
                    value={newWeld.y}
                    onChangeValue={(v) => setNewWeld({ ...newWeld, y: v })}
                    className="w-full px-2 py-1 text-xs font-mono bg-white border border-slate-300 rounded"
                  />
                </div>
                <div>
                  <label className="block text-[9px] font-semibold text-slate-600 mb-0.5">Z (m)</label>
                  <NumericInput
                    step={0.1}
                    min={-10}
                    max={40}
                    fallback={defaultCenterCoords.z}
                    value={newWeld.z}
                    onChangeValue={(v) => setNewWeld({ ...newWeld, z: v })}
                    className="w-full px-2 py-1 text-xs font-mono bg-white border border-slate-300 rounded"
                  />
                </div>
                <div>
                  <label className="block text-[9px] font-semibold text-slate-600 mb-0.5">Length (mm)</label>
                  <NumericInput
                    step={25}
                    min={20}
                    max={10000}
                    fallback={250}
                    value={newWeld.weldLengthMm}
                    onChangeValue={(v) => setNewWeld({ ...newWeld, weldLengthMm: v })}
                    className="w-full px-2 py-1 text-xs font-mono bg-white border border-slate-300 rounded"
                  />
                </div>
                <div>
                  <label className="block text-[9px] font-semibold text-slate-600 mb-0.5">Throat a (mm)</label>
                  <NumericInput
                    step={0.5}
                    min={2}
                    max={20}
                    fallback={5}
                    value={newWeld.throatMm}
                    onChangeValue={(v) => setNewWeld({ ...newWeld, throatMm: v })}
                    className="w-full px-2 py-1 text-xs font-mono bg-white border border-slate-300 rounded"
                  />
                </div>
                <div>
                  <label className="block text-[9px] font-semibold text-slate-600 mb-0.5">Demand (kN)</label>
                  <NumericInput
                    step={0.5}
                    min={0.5}
                    max={500}
                    fallback={6.5}
                    value={newWeld.demandKn}
                    onChangeValue={(v) => setNewWeld({ ...newWeld, demandKn: v })}
                    className="w-full px-2 py-1 text-xs font-mono bg-white border border-slate-300 rounded"
                  />
                </div>
              </div>

              <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
                <input
                  type="text"
                  value={newWeld.note}
                  onChange={(e) => setNewWeld({ ...newWeld, note: e.target.value })}
                  placeholder="Optional WPS / shop instruction note..."
                  className="flex-1 min-w-[200px] px-2.5 py-1 text-xs bg-white border border-slate-300 rounded-lg"
                />
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => setShowAddForm(false)}
                    className="px-2.5 py-1 text-xs font-semibold text-slate-600 bg-white border border-slate-300 rounded-lg cursor-pointer"
                  >
                    Cancel
                  </button>
                  <button
                    type="button"
                    onClick={handleAddCustomWeld}
                    className="px-3 py-1 text-xs font-bold text-white bg-syspal-red hover:bg-syspal-red-hover rounded-lg inline-flex items-center gap-1 cursor-pointer"
                  >
                    <Plus className="w-3.5 h-3.5" />
                    <span>Add Weld to Map</span>
                  </button>
                </div>
              </div>
            </div>
          )}

          {/* Category-Level Throat, Symbol & Pattern Controls */}
          <div className="bg-slate-50 border border-slate-200 rounded-xl p-3 space-y-2">
            <div className="flex items-center justify-between flex-wrap gap-2">
              <div className="flex items-center gap-1.5 text-[11px] font-bold text-slate-800">
                <Sliders className="w-3.5 h-3.5 text-syspal-red" />
                <span>Category Throat Sizes, Weld Symbols &amp; Patterns</span>
              </div>
              <span className="text-[10px] font-mono text-slate-500">
                {nodes.length} mapped joints · {procurement.totalEffectiveLengthMeters.toFixed(1)} m eff. weld · f_vw,d = {weldResistanceMpa.toFixed(1)} MPa
              </span>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-2">
              {presentCategories.map((cat) => {
                const meta = WELD_CATEGORY_META[cat];
                const spec: WeldCategorySpec = activeCfg.categorySpecs[cat] || {
                  throatMm: meta.defaultThroatMm,
                  pattern: 'continuous_fillet',
                  process: activeCfg.defaultProcess,
                  ndt: activeCfg.defaultNdt,
                  weldSymbol: activeCfg.defaultSymbol || 'fillet',
                };
                return (
                  <div
                    key={cat}
                    className="bg-white border border-slate-200 rounded-lg p-2.5 space-y-1.5"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-[11px] font-bold text-slate-800 inline-flex items-center gap-1.5">
                        <span
                          className="w-2.5 h-2.5 rounded-xs shrink-0"
                          style={{ backgroundColor: meta.colorHex }}
                        />
                        <span>{meta.label}</span>
                      </span>
                      <span className="text-[10px] font-mono text-slate-500">
                        s = {(spec.throatMm * Math.SQRT2).toFixed(1)} mm leg
                      </span>
                    </div>
                    <div className={`grid gap-1.5 ${showWeldSymbols ? 'grid-cols-4' : 'grid-cols-3'}`}>
                      <div>
                        <label className="block text-[9px] font-semibold text-slate-500">
                          Throat a (mm)
                        </label>
                        <NumericInput
                          step={0.5}
                          min={2}
                          max={20}
                          fallback={meta.defaultThroatMm}
                          value={spec.throatMm}
                          onChangeValue={(v) => updateCategorySpec(cat, { throatMm: v })}
                          className="w-full px-1.5 py-1 text-[11px] font-mono font-bold bg-slate-50 border border-slate-300 rounded"
                        />
                      </div>
                      <div>
                        <label className="block text-[9px] font-semibold text-slate-500">
                          Pattern
                        </label>
                        <select
                          value={spec.pattern}
                          onChange={(e) =>
                            updateCategorySpec(cat, {
                              pattern: e.target.value as WeldPatternType,
                            })
                          }
                          className="w-full px-1 py-1 text-[10px] font-semibold bg-slate-50 border border-slate-300 rounded"
                        >
                          {WELD_PATTERN_OPTIONS.map((pt) => (
                            <option key={pt.id} value={pt.id}>
                              {pt.symbol}
                            </option>
                          ))}
                        </select>
                      </div>
                      {showWeldSymbols && (
                        <div>
                          <label className="block text-[9px] font-semibold text-slate-500">
                            Symbol
                          </label>
                          <select
                            value={spec.weldSymbol || activeCfg.defaultSymbol || 'fillet'}
                            onChange={(e) =>
                              updateCategorySpec(cat, {
                                weldSymbol: e.target.value as WeldSymbolType,
                              })
                            }
                            className="w-full px-1 py-1 text-[10px] font-semibold bg-sky-50 border border-sky-300 rounded"
                          >
                            {WELD_SYMBOL_OPTIONS.map((sym) => (
                              <option key={sym.id} value={sym.id}>
                                {sym.glyph} {sym.shortLabel}
                              </option>
                            ))}
                          </select>
                        </div>
                      )}
                      <div>
                        <label className="block text-[9px] font-semibold text-slate-500">
                          NDT
                        </label>
                        <select
                          value={spec.ndt}
                          onChange={(e) =>
                            updateCategorySpec(cat, {
                              ndt: e.target.value as WeldNdtMethod,
                            })
                          }
                          className="w-full px-1 py-1 text-[10px] font-semibold bg-slate-50 border border-slate-300 rounded"
                        >
                          {WELD_NDT_OPTIONS.map((nd) => (
                            <option key={nd.id} value={nd.id}>
                              {nd.shortLabel}
                            </option>
                          ))}
                        </select>
                      </div>
                    </div>
                    {spec.pattern === 'staggered_intermittent' && (
                      <div className="grid grid-cols-2 gap-1.5 pt-1 border-t border-slate-100">
                        <div>
                          <label className="block text-[9px] font-semibold text-slate-500">
                            Stitch Length (mm)
                          </label>
                          <NumericInput
                            step={10}
                            min={20}
                            max={300}
                            fallback={50}
                            value={spec.stitchLengthMm ?? 50}
                            onChangeValue={(v) => updateCategorySpec(cat, { stitchLengthMm: v })}
                            className="w-full px-1.5 py-0.5 text-[10px] font-mono bg-white border border-slate-300 rounded"
                          />
                        </div>
                        <div>
                          <label className="block text-[9px] font-semibold text-slate-500">
                            Center Pitch (mm)
                          </label>
                          <NumericInput
                            step={10}
                            min={40}
                            max={500}
                            fallback={150}
                            value={spec.pitchMm ?? 150}
                            onChangeValue={(v) => updateCategorySpec(cat, { pitchMm: v })}
                            className="w-full px-1.5 py-0.5 text-[10px] font-mono bg-white border border-slate-300 rounded"
                          />
                        </div>
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          </div>

          {/* Selected Joint Quick-Inspect Banner (when selected from 3D model or table) */}
          {selectedNode && (
            <div className="bg-orange-50 border border-orange-300 rounded-xl px-3.5 py-2.5 flex flex-wrap items-center justify-between gap-2 text-xs">
              <div className="space-y-0.5">
                <div className="font-bold text-slate-900 inline-flex items-center gap-1.5 flex-wrap">
                  <span className="font-mono px-1.5 py-0.5 rounded bg-slate-900 text-white text-[10px]">
                    {selectedNode.weldCode || selectedNode.id}
                  </span>
                  <span>{selectedNode.label}</span>
                  {selectedNode.isCustomAdded && (
                    <span className="px-1.5 py-0.5 rounded bg-amber-200 text-amber-950 text-[10px] font-bold">
                      Custom Added
                    </span>
                  )}
                </div>
                <div className="text-[11px] font-mono text-slate-700">
                  Pos ({selectedNode.x.toFixed(2)}, {selectedNode.y.toFixed(2)}, {selectedNode.z.toFixed(2)})m ·{' '}
                  {showWeldSymbols ? `${formatWeldSymbolCallout(selectedNode)} · ` : ''}
                  L = {selectedNode.weldLengthMm}mm · Vol = {(selectedNode.volumeCm3 ?? 0).toFixed(1)}cm³ · Util {(selectedNode.utilization * 100).toFixed(0)}%
                </div>
              </div>
              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  onClick={() =>
                    setEditingJointId(editingJointId === selectedNode.id ? null : selectedNode.id)
                  }
                  className="px-2.5 py-1 text-[11px] font-bold bg-white hover:bg-slate-100 text-slate-800 border border-orange-300 rounded-lg inline-flex items-center gap-1 cursor-pointer"
                >
                  <Edit3 className="w-3 h-3" />
                  <span>{editingJointId === selectedNode.id ? 'Close Editor' : 'Edit Selected Weld'}</span>
                </button>
                {onViewModel && (
                  <button
                    type="button"
                    onClick={onViewModel}
                    className="px-2.5 py-1 text-[11px] font-bold bg-slate-900 text-white rounded-lg inline-flex items-center gap-1 cursor-pointer"
                  >
                    <Eye className="w-3 h-3" />
                    <span>Focus 3D</span>
                  </button>
                )}
              </div>
            </div>
          )}

          {/* Material Procurement Summary Card */}
          {nodes.length > 0 && (
            <div className="bg-emerald-50/40 border border-emerald-200 rounded-xl p-3.5 space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-1.5">
                  <Package className="w-4 h-4 text-emerald-700 shrink-0" />
                  <div>
                    <h3 className="text-xs font-bold text-slate-900">
                      Material Procurement Summary (Length, Weld Volume &amp; Filler Estimate)
                    </h3>
                    <p className="text-[10px] text-slate-600">
                      Calculated from current platform frame dimensions, custom welds &amp; stitch patterns (incl. 15% stub/spatter allowance)
                    </p>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={handleExportCsv}
                  className="px-2.5 py-1 text-[10px] font-bold bg-white hover:bg-emerald-100 text-emerald-900 border border-emerald-300 rounded-lg inline-flex items-center gap-1 cursor-pointer"
                >
                  <Download className="w-3 h-3" />
                  <span>Export CSV</span>
                </button>
              </div>

              <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                <div className="bg-white border border-emerald-200/80 rounded-lg p-2.5">
                  <div className="text-[10px] font-semibold text-slate-500">Total Nominal Length</div>
                  <div className="text-sm font-mono font-extrabold text-slate-900 tabular-nums">
                    {procurement.totalNominalLengthMeters.toFixed(2)} m
                  </div>
                  <div className="text-[10px] font-mono text-slate-500">
                    {procurement.totalJoints} welded joints
                  </div>
                </div>
                <div className="bg-white border border-emerald-200/80 rounded-lg p-2.5">
                  <div className="text-[10px] font-semibold text-slate-500">Effective Weld Length</div>
                  <div className="text-sm font-mono font-extrabold text-slate-900 tabular-nums">
                    {procurement.totalEffectiveLengthMeters.toFixed(2)} m
                  </div>
                  <div className="text-[10px] font-mono text-slate-500">
                    Net deposited run
                  </div>
                </div>
                <div className="bg-white border border-emerald-200/80 rounded-lg p-2.5">
                  <div className="text-[10px] font-semibold text-slate-500">Estimated Weld Volume</div>
                  <div className="text-sm font-mono font-extrabold text-emerald-800 tabular-nums">
                    {procurement.totalVolumeCm3.toFixed(1)} cm³
                  </div>
                  <div className="text-[10px] font-mono text-slate-500">
                    {procurement.totalVolumeMm3.toLocaleString()} mm³
                  </div>
                </div>
                <div className="bg-white border border-emerald-200/80 rounded-lg p-2.5">
                  <div className="text-[10px] font-semibold text-slate-500">Filler ({activeCfg.fillerGrade})</div>
                  <div className="text-sm font-mono font-extrabold text-slate-900 tabular-nums">
                    {procurement.totalFillerMassKg.toFixed(2)} kg
                  </div>
                  <div className="text-[10px] font-mono text-emerald-700 font-semibold">
                    Order {procurement.recommendedSpoolCount15kg} × 15 kg spool
                  </div>
                </div>
              </div>

              <div className="border border-emerald-200 rounded-lg overflow-x-auto bg-white">
                <table className="w-full text-left border-collapse text-[10px]">
                  <thead className="bg-emerald-50/80 text-slate-700 border-b border-emerald-200">
                    <tr>
                      <th className="py-1.5 px-2 font-bold">Weld Category</th>
                      <th className="py-1.5 px-2 font-bold">Proc / Filler</th>
                      {showWeldSymbols && <th className="py-1.5 px-2 font-bold">ISO Symbol</th>}
                      <th className="py-1.5 px-2 font-bold text-right">Throat a</th>
                      <th className="py-1.5 px-2 font-bold text-right">Joints</th>
                      <th className="py-1.5 px-2 font-bold text-right">Nominal (m)</th>
                      <th className="py-1.5 px-2 font-bold text-right">Effective (m)</th>
                      <th className="py-1.5 px-2 font-bold text-right">Vol (cm³)</th>
                      <th className="py-1.5 px-2 font-bold text-right">Filler (kg)</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {procurement.rows.map((r) => (
                      <tr key={r.key} className="hover:bg-slate-50">
                        <td className="py-1.5 px-2 font-semibold text-slate-800">{r.categoryLabel}</td>
                        <td className="py-1.5 px-2 font-mono text-slate-600 whitespace-nowrap">
                          {r.processLabel} · {r.fillerGrade}
                        </td>
                        {showWeldSymbols && (
                          <td className="py-1.5 px-2 font-mono text-sky-800 whitespace-nowrap">
                            {r.symbolGlyph} ({r.patternLabel})
                          </td>
                        )}
                        <td className="py-1.5 px-2 font-mono text-right tabular-nums text-slate-700">
                          {r.throatMm.toFixed(1)} mm
                        </td>
                        <td className="py-1.5 px-2 font-mono text-right tabular-nums text-slate-700">
                          {r.jointCount}
                        </td>
                        <td className="py-1.5 px-2 font-mono text-right tabular-nums text-slate-700">
                          {r.nominalLengthMeters.toFixed(2)}
                        </td>
                        <td className="py-1.5 px-2 font-mono text-right tabular-nums text-slate-700">
                          {r.effectiveLengthMeters.toFixed(2)}
                        </td>
                        <td className="py-1.5 px-2 font-mono font-bold text-right tabular-nums text-emerald-800">
                          {r.volumeCm3.toFixed(1)}
                        </td>
                        <td className="py-1.5 px-2 font-mono font-bold text-right tabular-nums text-slate-900">
                          {r.fillerMassKg.toFixed(3)}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                  <tfoot className="bg-emerald-50/70 border-t border-emerald-200 font-bold text-slate-900">
                    <tr>
                      <td colSpan={showWeldSymbols ? 4 : 3} className="py-1.5 px-2">
                        Total Procurement Requirement
                      </td>
                      <td className="py-1.5 px-2 font-mono text-right tabular-nums">
                        {procurement.totalJoints}
                      </td>
                      <td className="py-1.5 px-2 font-mono text-right tabular-nums">
                        {procurement.totalNominalLengthMeters.toFixed(2)} m
                      </td>
                      <td className="py-1.5 px-2 font-mono text-right tabular-nums">
                        {procurement.totalEffectiveLengthMeters.toFixed(2)} m
                      </td>
                      <td className="py-1.5 px-2 font-mono text-right tabular-nums text-emerald-900">
                        {procurement.totalVolumeCm3.toFixed(1)} cm³
                      </td>
                      <td className="py-1.5 px-2 font-mono text-right tabular-nums">
                        {procurement.totalFillerMassKg.toFixed(3)} kg
                      </td>
                    </tr>
                  </tfoot>
                </table>
              </div>
            </div>
          )}

          {/* Interactive Weld Map Schedule Table */}
          {nodes.length > 0 && (
            <div className="space-y-2">
              <div className="flex items-center justify-between gap-2 flex-wrap">
                <div className="flex flex-wrap gap-1">
                  <button
                    type="button"
                    onClick={() => setCategoryFilter('all')}
                    className={`px-2 py-0.5 text-[10px] font-bold rounded border cursor-pointer ${
                      categoryFilter === 'all'
                        ? 'bg-syspal-charcoal text-white border-syspal-charcoal'
                        : 'bg-slate-50 text-slate-600 border-slate-200 hover:bg-slate-100'
                    }`}
                  >
                    All ({nodes.length})
                  </button>
                  {presentCategories.map((cat) => {
                    const count = nodes.filter((n) => n.category === cat).length;
                    const active = categoryFilter === cat;
                    return (
                      <button
                        key={cat}
                        type="button"
                        onClick={() => setCategoryFilter(cat)}
                        className={`px-2 py-0.5 text-[10px] font-semibold rounded border cursor-pointer ${
                          active
                            ? 'bg-syspal-red text-white border-syspal-red'
                            : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-50'
                        }`}
                      >
                        {WELD_CATEGORY_META[cat].shortLabel} ({count})
                      </button>
                    );
                  })}
                </div>
                {Object.keys(activeCfg.jointOverrides || {}).length > 0 && (
                  <button
                    type="button"
                    onClick={() => updateRoot('jointOverrides', {})}
                    className="text-[10px] font-semibold text-slate-500 hover:text-syspal-red inline-flex items-center gap-1 cursor-pointer"
                  >
                    <RotateCcw className="w-3 h-3" />
                    <span>Clear Joint Overrides</span>
                  </button>
                )}
              </div>

              <div className="border border-slate-200 rounded-xl overflow-x-auto">
                <table className="w-full text-left border-collapse text-[11px]">
                  <thead className="bg-slate-50 text-slate-600 border-b border-slate-200">
                    <tr>
                      <th className="py-2 px-2.5 font-bold">ID</th>
                      <th className="py-2 px-2.5 font-bold">Joint Location</th>
                      <th className="py-2 px-2 font-bold">Proc / Type</th>
                      {showWeldSymbols && <th className="py-2 px-2 font-bold">Symbol</th>}
                      <th className="py-2 px-2 font-bold text-right">Throat a</th>
                      <th className="py-2 px-2 font-bold text-right">Len / Vol</th>
                      <th className="py-2 px-2 font-bold text-right">Util</th>
                      <th className="py-2 px-2 font-bold">NDT</th>
                      <th className="py-2 px-2 font-bold text-right">Edit</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {visibleNodes.map((n) => {
                      const isSel = selectedWeldId === n.id;
                      const isEditing = editingJointId === n.id;
                      const dotColor = getWeldMapColorHex(n, activeCfg.colorMode);
                      const procShort =
                        WELD_PROCESS_OPTIONS.find((p) => p.id === n.process)?.code || '141';
                      const patShort =
                        WELD_PATTERN_OPTIONS.find((p) => p.id === n.pattern)?.symbol || 'FW';
                      const ndtShort =
                        WELD_NDT_OPTIONS.find((x) => x.id === n.ndt)?.shortLabel || 'VT 100%';
                      const ovr = activeCfg.jointOverrides?.[n.id];

                      return (
                        <React.Fragment key={n.id}>
                          <tr
                            onClick={() => onSelectWeldId?.(isSel ? null : n.id)}
                            className={`transition-colors cursor-pointer ${
                              isSel ? 'bg-orange-50' : 'hover:bg-slate-50'
                            }`}
                          >
                            <td className="py-1.5 px-2.5 font-mono font-bold text-slate-900 whitespace-nowrap">
                              <span className="inline-flex items-center gap-1.5">
                                <span
                                  className="w-2.5 h-2.5 rounded-xs shrink-0"
                                  style={{ backgroundColor: dotColor }}
                                />
                                <span>{n.weldCode || n.id}</span>
                              </span>
                            </td>
                            <td className="py-1.5 px-2.5 font-medium text-slate-800">
                              <div className="flex items-center gap-1.5 flex-wrap">
                                <span>{n.label}</span>
                                {n.isCustomAdded && (
                                  <span className="px-1.5 py-0.2 rounded bg-amber-100 text-amber-900 text-[9px] font-bold">
                                    Added
                                  </span>
                                )}
                              </div>
                              {n.note && (
                                <div className="text-[10px] text-slate-500 italic">
                                  Note: {n.note}
                                </div>
                              )}
                            </td>
                            <td className="py-1.5 px-2 font-mono text-slate-600 whitespace-nowrap">
                              {procShort} · {patShort}
                            </td>
                            {showWeldSymbols && (
                              <td className="py-1.5 px-2 font-mono font-semibold text-sky-800 whitespace-nowrap">
                                {formatWeldSymbolCallout(n)}
                              </td>
                            )}
                            <td className="py-1.5 px-2 font-mono font-bold text-slate-800 text-right tabular-nums whitespace-nowrap">
                              {n.throatMm.toFixed(1)} mm
                              {n.isOverridden ? '*' : ''}
                            </td>
                            <td className="py-1.5 px-2 font-mono text-slate-600 text-right tabular-nums whitespace-nowrap">
                              {n.weldLengthMm}mm / {(n.volumeCm3 ?? 0).toFixed(1)}cm³
                            </td>
                            <td
                              className={`py-1.5 px-2 font-mono font-bold text-right tabular-nums whitespace-nowrap ${
                                n.utilization <= 0.75
                                  ? 'text-emerald-700'
                                  : n.utilization <= 1.0
                                  ? 'text-amber-700'
                                  : 'text-rose-700'
                              }`}
                            >
                              {(n.utilization * 100).toFixed(0)}%
                            </td>
                            <td className="py-1.5 px-2 font-mono text-slate-600 whitespace-nowrap">
                              {ndtShort}
                            </td>
                            <td
                              className="py-1.5 px-2 text-right whitespace-nowrap"
                              onClick={(e) => e.stopPropagation()}
                            >
                              <div className="inline-flex items-center gap-0.5">
                                <button
                                  type="button"
                                  onClick={() => setEditingJointId(isEditing ? null : n.id)}
                                  className="p-1 text-slate-500 hover:text-syspal-red cursor-pointer"
                                  title="Customize this weld joint"
                                >
                                  {isEditing ? <X className="w-3.5 h-3.5" /> : <Edit3 className="w-3.5 h-3.5" />}
                                </button>
                                {n.isCustomAdded && (
                                  <button
                                    type="button"
                                    onClick={() => handleRemoveCustomWeld(n.id)}
                                    className="p-1 text-slate-400 hover:text-rose-600 cursor-pointer"
                                    title="Remove added weld"
                                  >
                                    <Trash2 className="w-3.5 h-3.5" />
                                  </button>
                                )}
                              </div>
                            </td>
                          </tr>

                          {isEditing && (
                            <tr className="bg-slate-50">
                              <td colSpan={showWeldSymbols ? 9 : 8} className="p-2.5 border-t border-slate-200">
                                <div className="grid grid-cols-2 sm:grid-cols-6 gap-2 items-end">
                                  <div>
                                    <label className="block text-[9px] font-semibold text-slate-600 mb-0.5">
                                      Joint Throat a (mm)
                                    </label>
                                    <NumericInput
                                      step={0.5}
                                      min={2}
                                      max={20}
                                      fallback={n.throatMm}
                                      value={ovr?.throatMm ?? n.throatMm}
                                      onChangeValue={(v) =>
                                        updateJointOverride(n.id, { throatMm: v })
                                      }
                                      className="w-full px-2 py-1 text-[11px] font-mono font-bold bg-white border border-slate-300 rounded"
                                    />
                                  </div>
                                  <div>
                                    <label className="block text-[9px] font-semibold text-slate-600 mb-0.5">
                                      Length (mm)
                                    </label>
                                    <NumericInput
                                      step={25}
                                      min={20}
                                      max={10000}
                                      fallback={n.weldLengthMm}
                                      value={ovr?.weldLengthMm ?? n.weldLengthMm}
                                      onChangeValue={(v) =>
                                        updateJointOverride(n.id, { weldLengthMm: v })
                                      }
                                      className="w-full px-2 py-1 text-[11px] font-mono font-bold bg-white border border-slate-300 rounded"
                                    />
                                  </div>
                                  <div>
                                    <label className="block text-[9px] font-semibold text-slate-600 mb-0.5">
                                      Pattern
                                    </label>
                                    <select
                                      value={ovr?.pattern ?? n.pattern ?? 'continuous_fillet'}
                                      onChange={(e) =>
                                        updateJointOverride(n.id, {
                                          pattern: e.target.value as WeldPatternType,
                                        })
                                      }
                                      className="w-full px-1.5 py-1 text-[10px] font-semibold bg-white border border-slate-300 rounded"
                                    >
                                      {WELD_PATTERN_OPTIONS.map((pt) => (
                                        <option key={pt.id} value={pt.id}>
                                          {pt.label}
                                        </option>
                                      ))}
                                    </select>
                                  </div>
                                  <div>
                                    <label className="block text-[9px] font-semibold text-slate-600 mb-0.5">
                                      ISO 2553 Symbol
                                    </label>
                                    <select
                                      value={ovr?.weldSymbol ?? n.weldSymbol ?? activeCfg.defaultSymbol ?? 'fillet'}
                                      onChange={(e) =>
                                        updateJointOverride(n.id, {
                                          weldSymbol: e.target.value as WeldSymbolType,
                                        })
                                      }
                                      className="w-full px-1.5 py-1 text-[10px] font-semibold bg-sky-50 border border-sky-300 rounded"
                                    >
                                      {WELD_SYMBOL_OPTIONS.map((sym) => (
                                        <option key={sym.id} value={sym.id}>
                                          {sym.glyph} {sym.shortLabel}
                                        </option>
                                      ))}
                                    </select>
                                  </div>
                                  <div>
                                    <label className="block text-[9px] font-semibold text-slate-600 mb-0.5">
                                      Process / NDT
                                    </label>
                                    <div className="grid grid-cols-2 gap-1">
                                      <select
                                        value={ovr?.process ?? n.process ?? activeCfg.defaultProcess}
                                        onChange={(e) =>
                                          updateJointOverride(n.id, {
                                            process: e.target.value as WeldProcessCode,
                                          })
                                        }
                                        className="w-full px-1 py-1 text-[10px] font-semibold bg-white border border-slate-300 rounded"
                                      >
                                        {WELD_PROCESS_OPTIONS.map((pr) => (
                                          <option key={pr.id} value={pr.id}>
                                            {pr.code}
                                          </option>
                                        ))}
                                      </select>
                                      <select
                                        value={ovr?.ndt ?? n.ndt ?? activeCfg.defaultNdt}
                                        onChange={(e) =>
                                          updateJointOverride(n.id, {
                                            ndt: e.target.value as WeldNdtMethod,
                                          })
                                        }
                                        className="w-full px-1 py-1 text-[10px] font-semibold bg-white border border-slate-300 rounded"
                                      >
                                        {WELD_NDT_OPTIONS.map((nd) => (
                                          <option key={nd.id} value={nd.id}>
                                            {nd.shortLabel}
                                          </option>
                                        ))}
                                      </select>
                                    </div>
                                  </div>
                                  <div className="flex items-center gap-1 justify-end">
                                    <button
                                      type="button"
                                      onClick={() => updateJointOverride(n.id, null)}
                                      className="px-2 py-1 text-[10px] font-semibold bg-white hover:bg-slate-100 text-slate-700 border border-slate-300 rounded cursor-pointer"
                                    >
                                      Reset
                                    </button>
                                    <button
                                      type="button"
                                      onClick={() => setEditingJointId(null)}
                                      className="px-2 py-1 text-[10px] font-bold bg-syspal-red text-white rounded inline-flex items-center gap-0.5 cursor-pointer"
                                    >
                                      <Check className="w-3 h-3" />
                                      <span>Done</span>
                                    </button>
                                  </div>
                                  <div className="col-span-2 sm:col-span-6">
                                    <input
                                      type="text"
                                      value={ovr?.note ?? n.note ?? ''}
                                      onChange={(e) =>
                                        updateJointOverride(n.id, { note: e.target.value })
                                      }
                                      placeholder="Fabrication / WPS note for this joint (e.g. Pre-heat 100°C, grind flush)"
                                      className="w-full px-2 py-1 text-[11px] bg-white border border-slate-300 rounded"
                                    />
                                  </div>
                                </div>
                              </td>
                            </tr>
                          )}
                        </React.Fragment>
                      );
                    })}
                  </tbody>
                </table>
              </div>

              {filteredNodes.length > 12 && (
                <div className="flex justify-center">
                  <button
                    type="button"
                    onClick={() => setShowAllRows(!showAllRows)}
                    className="px-3 py-1 text-[11px] font-semibold text-syspal-red hover:bg-syspal-tint rounded-lg border border-syspal-tint-border cursor-pointer"
                  >
                    {showAllRows
                      ? 'Show Top 12 Joints'
                      : `Show All ${filteredNodes.length} Mapped Welds`}
                  </button>
                </div>
              )}
            </div>
          )}
        </div>
      )}
    </div>
  );
};
