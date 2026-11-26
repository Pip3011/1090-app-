import React, { useMemo, useState } from 'react';
import {
  Database,
  Plus,
  Trash2,
  CheckCircle2,
  Search,
  Layers,
  Sparkles,
  ArrowRight,
  BookmarkPlus,
  Ruler,
  ShieldCheck,
} from 'lucide-react';
import {
  AccessPlatform3DInputs,
  CustomMaterialConfig,
  SavedCustomMaterial,
  SteelSection,
  StructuralInputs,
} from '../types';
import {
  STANDARD_SECTIONS,
  STEEL_GRADES,
  calculateSectionProperties,
} from '../data/steelSections';
import { CustomBeamBuilder } from './CustomBeamBuilder';
import { NumericInput } from './NumericInput';

interface MaterialLibraryProps {
  customSections: SteelSection[];
  onAddCustomSection: (section: SteelSection) => void;
  onDeleteCustomSection: (id: string) => void;
  savedMaterials: SavedCustomMaterial[];
  onAddSavedMaterial: (material: SavedCustomMaterial) => void;
  onDeleteSavedMaterial: (id: string) => void;
  structuralInputs: StructuralInputs;
  platform3dInputs: AccessPlatform3DInputs;
  onApplySectionToStructural: (sectionId: string) => void;
  onApplySectionToPlatform3D: (
    target: 'beam' | 'column' | 'z_support' | 'x_support' | 'stringer',
    sectionId: string
  ) => void;
  onApplyMaterialToPlatform3D: (mat: CustomMaterialConfig) => void;
  onNavigateToTab: (tab: 'structural' | 'platform3d') => void;
}

export const MaterialLibrary: React.FC<MaterialLibraryProps> = ({
  customSections,
  onAddCustomSection,
  onDeleteCustomSection,
  savedMaterials,
  onAddSavedMaterial,
  onDeleteSavedMaterial,
  structuralInputs,
  platform3dInputs,
  onApplySectionToStructural,
  onApplySectionToPlatform3D,
  onApplyMaterialToPlatform3D,
  onNavigateToTab,
}) => {
  const [searchQuery, setSearchQuery] = useState('');
  const [viewFilter, setViewFilter] = useState<'all_custom' | 'profiles' | 'materials' | 'standard'>('all_custom');
  const [isBuilderOpen, setIsBuilderOpen] = useState(false);
  const [isAddingMaterial, setIsAddingMaterial] = useState(false);
  const [feedbackMsg, setFeedbackMsg] = useState<string | null>(null);

  const [newMat, setNewMat] = useState<CustomMaterialConfig>({
    name: 'Stainless 316Ti (1.4571)',
    fyMpa: 220,
    fuMpa: 520,
    eModulusGpa: 200,
    densityKgPerM3: 8000,
    gammaM0: 1.10,
    gammaM1: 1.10,
    isStainlessOrAlloy: true,
  });

  const showToast = (msg: string) => {
    setFeedbackMsg(msg);
    setTimeout(() => setFeedbackMsg(null), 3000);
  };

  // Detect live custom inputs currently configured in calculators (even before manually saved)
  const liveCustomInputs = useMemo(() => {
    const items: {
      id: string;
      kind: 'material' | 'box_dim' | 'structural_custom' | 'stringer' | 'plate';
      title: string;
      source: string;
      summary: string;
      canSaveAsSection?: () => void;
      canSaveAsMaterial?: () => void;
      alreadySaved?: boolean;
    }[] = [];

    if (platform3dInputs.useCustomMaterial && platform3dInputs.customMaterial) {
      const cm = platform3dInputs.customMaterial;
      const exists = savedMaterials.some(
        (m) => m.name.trim().toLowerCase() === cm.name.trim().toLowerCase() && m.fyMpa === cm.fyMpa
      );
      items.push({
        id: 'live-p3d-mat',
        kind: 'material',
        title: cm.name || 'Custom 3D Platform Material',
        source: '3D Platform -> Material Override',
        summary: `fy = ${cm.fyMpa} MPa · fu = ${cm.fuMpa} MPa · E = ${cm.eModulusGpa} GPa · ${cm.densityKgPerM3} kg/m³ · γM0=${cm.gammaM0.toFixed(2)}`,
        alreadySaved: exists,
        canSaveAsMaterial: () => {
          onAddSavedMaterial({
            ...cm,
            id: `mat-${Date.now()}`,
            createdAt: new Date().toISOString().split('T')[0],
            source: '3D Platform',
          });
          showToast(`Saved "${cm.name}" to Material Library`);
        },
      });
    }

    const vSpec = platform3dInputs.verticalSupportSpec;
    if (vSpec?.useCustomSize) {
      const cat: 'SHS' | 'RHS' = Math.abs(vSpec.widthMm - vSpec.depthMm) < 0.5 ? 'SHS' : 'RHS';
      const desig = `${cat} ${vSpec.widthMm} × ${vSpec.depthMm} × ${vSpec.thicknessMm} (3D Legs)`;
      const exists = customSections.some((s) => s.designation === desig);
      items.push({
        id: 'live-p3d-leg',
        kind: 'box_dim',
        title: desig,
        source: '3D Platform -> Vertical Supports (Legs)',
        summary: `Width ${vSpec.widthMm} mm × Depth ${vSpec.depthMm} mm × Wall ${vSpec.thicknessMm} mm`,
        alreadySaved: exists,
        canSaveAsSection: () => {
          const sec = calculateSectionProperties({
            designation: desig,
            category: cat,
            depth: vSpec.depthMm,
            width: vSpec.widthMm,
            webThickness: vSpec.thicknessMm,
            flangeThickness: vSpec.thicknessMm,
          });
          onAddCustomSection(sec);
          showToast(`Saved "${desig}" to Custom Profiles`);
        },
      });
    }

    const zSpec = platform3dInputs.topFrameBoxSupports?.zSupports?.boxSpec;
    if (platform3dInputs.topFrameBoxSupports?.zSupports?.enabled && zSpec?.useCustomSize) {
      const cat: 'SHS' | 'RHS' = Math.abs(zSpec.widthMm - zSpec.depthMm) < 0.5 ? 'SHS' : 'RHS';
      const desig = `${cat} ${zSpec.widthMm} × ${zSpec.depthMm} × ${zSpec.thicknessMm} (Z-Support)`;
      const exists = customSections.some((s) => s.designation === desig);
      items.push({
        id: 'live-p3d-zbox',
        kind: 'box_dim',
        title: desig,
        source: '3D Platform -> Z Cross Supports',
        summary: `Width ${zSpec.widthMm} mm × Depth ${zSpec.depthMm} mm × Wall ${zSpec.thicknessMm} mm`,
        alreadySaved: exists,
        canSaveAsSection: () => {
          const sec = calculateSectionProperties({
            designation: desig,
            category: cat,
            depth: zSpec.depthMm,
            width: zSpec.widthMm,
            webThickness: zSpec.thicknessMm,
            flangeThickness: zSpec.thicknessMm,
          });
          onAddCustomSection(sec);
          showToast(`Saved "${desig}" to Custom Profiles`);
        },
      });
    }

    const xSpec = platform3dInputs.topFrameBoxSupports?.xSupports?.boxSpec;
    if (platform3dInputs.topFrameBoxSupports?.xSupports?.enabled && xSpec?.useCustomSize) {
      const cat: 'SHS' | 'RHS' = Math.abs(xSpec.widthMm - xSpec.depthMm) < 0.5 ? 'SHS' : 'RHS';
      const desig = `${cat} ${xSpec.widthMm} × ${xSpec.depthMm} × ${xSpec.thicknessMm} (X-Support)`;
      const exists = customSections.some((s) => s.designation === desig);
      items.push({
        id: 'live-p3d-xbox',
        kind: 'box_dim',
        title: desig,
        source: '3D Platform -> X Cross Supports',
        summary: `Width ${xSpec.widthMm} mm × Depth ${xSpec.depthMm} mm × Wall ${xSpec.thicknessMm} mm`,
        alreadySaved: exists,
        canSaveAsSection: () => {
          const sec = calculateSectionProperties({
            designation: desig,
            category: cat,
            depth: xSpec.depthMm,
            width: xSpec.widthMm,
            webThickness: xSpec.thicknessMm,
            flangeThickness: xSpec.thicknessMm,
          });
          onAddCustomSection(sec);
          showToast(`Saved "${desig}" to Custom Profiles`);
        },
      });
    }

    if (structuralInputs.sectionId === 'custom' && structuralInputs.customSection) {
      const cs = structuralInputs.customSection;
      const exists = customSections.some((s) => s.designation === cs.designation);
      items.push({
        id: 'live-struct-sec',
        kind: 'structural_custom',
        title: cs.designation || 'Custom Structural Section',
        source: 'Structural Calcs -> Custom Section',
        summary: `${cs.depth} × ${cs.width} mm · tw=${cs.webThickness} tf=${cs.flangeThickness} mm · ${cs.massPerMeter} kg/m`,
        alreadySaved: exists,
        canSaveAsSection: () => {
          onAddCustomSection({
            ...cs,
            id: `custom-${Date.now()}`,
          });
          showToast(`Saved "${cs.designation}" to Custom Profiles`);
        },
      });
    }

    if (platform3dInputs.floorStringerConfig?.enabled) {
      const fsc = platform3dInputs.floorStringerConfig;
      items.push({
        id: 'live-p3d-stringer',
        kind: 'stringer',
        title:
          fsc.stringerType === 'plate_thickness'
            ? `Stringer ${fsc.stringerDepthMm || 150}×${fsc.stringerThicknessMm || 6}mm Plate + ${fsc.treadPlateThicknessMm}mm Tread`
            : `Angled Tread Plate (${fsc.treadPlateThicknessMm}mm @ ${fsc.floorAngleDeg}°)`,
        source: '3D Platform -> Floor Stringers & Tread Plate',
        summary: `${fsc.floorAngleDeg}° slope (${fsc.slopeDirection.replace('_', ' ')}) · Pitch ${fsc.stringerSpacingMeters.toFixed(2)} m`,
      });
    }

    if (platform3dInputs.baseplateCapacityConfig?.useCalculatedCapacity) {
      const bp = platform3dInputs.baseplateCapacityConfig;
      items.push({
        id: 'live-p3d-baseplate',
        kind: 'plate',
        title: `Baseplate ${bp.plateWidthMm}×${bp.plateLengthMm}×${bp.plateThicknessMm}mm (${bp.plateGrade})`,
        source: '3D Platform -> Baseplate Capacity',
        summary: `Substrate: ${bp.substrateType.replace(/_/g, ' ')} · Slab ${bp.slabThicknessMm} mm`,
      });
    }

    return items;
  }, [platform3dInputs, structuralInputs, savedMaterials, customSections, onAddSavedMaterial, onAddCustomSection]);

  const q = searchQuery.toLowerCase().trim();
  const filteredCustomSections = useMemo(
    () =>
      customSections.filter(
        (s) =>
          !q ||
          s.designation.toLowerCase().includes(q) ||
          s.category.toLowerCase().includes(q) ||
          `${s.depth}x${s.width}`.includes(q)
      ),
    [customSections, q]
  );

  const filteredSavedMaterials = useMemo(
    () =>
      savedMaterials.filter(
        (m) =>
          !q ||
          m.name.toLowerCase().includes(q) ||
          String(m.fyMpa).includes(q) ||
          (m.source || '').toLowerCase().includes(q)
      ),
    [savedMaterials, q]
  );

  const filteredStandardSections = useMemo(
    () =>
      STANDARD_SECTIONS.filter(
        (s) =>
          !q ||
          s.designation.toLowerCase().includes(q) ||
          s.category.toLowerCase().includes(q)
      ),
    [q]
  );

  const handleSaveNewMaterial = (e: React.FormEvent) => {
    e.preventDefault();
    if (!newMat.name.trim()) return;
    onAddSavedMaterial({
      ...newMat,
      name: newMat.name.trim(),
      id: `mat-${Date.now()}`,
      createdAt: new Date().toISOString().split('T')[0],
      source: 'Material Library',
    });
    setIsAddingMaterial(false);
    showToast(`Saved "${newMat.name.trim()}" to Material Library`);
  };

  return (
    <div className="space-y-6">
      {/* Header Card */}
      <div className="bg-white border border-slate-200 rounded-2xl p-6 shadow-xs space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div>
            <div className="flex items-center gap-2 text-xs font-semibold text-syspal-red uppercase tracking-wider">
              <Database className="w-3.5 h-3.5" />
              <span>Persistent Custom &amp; Standard Catalog</span>
            </div>
            <h1 className="text-xl font-extrabold text-slate-900 mt-1">
              Material Library &amp; Custom Input Vault
            </h1>
            <p className="text-xs text-slate-500 mt-1">
              View, manage, and reuse all saved custom steel profiles, hollow box sizes, and custom alloy/material grades across Structural Calcs and 3D Platforms.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => setIsAddingMaterial((v) => !v)}
              className="px-3.5 py-2 text-xs font-bold text-syspal-charcoal bg-white hover:bg-syspal-tint border border-slate-300 hover:border-syspal-tint-border rounded-xl inline-flex items-center gap-1.5 transition-colors cursor-pointer"
            >
              <Plus className="w-3.5 h-3.5 text-syspal-red" />
              <span>New Custom Material</span>
            </button>
            <button
              type="button"
              onClick={() => setIsBuilderOpen(true)}
              className="px-3.5 py-2 text-xs font-bold text-white bg-syspal-red hover:bg-syspal-red-hover rounded-xl inline-flex items-center gap-1.5 transition-colors shadow-xs cursor-pointer"
            >
              <Ruler className="w-3.5 h-3.5 text-rose-100" />
              <span>New Custom Section / Box</span>
            </button>
          </div>
        </div>

        {feedbackMsg && (
          <div className="bg-emerald-50 border border-emerald-200 text-emerald-800 px-3.5 py-2 rounded-lg text-xs font-semibold flex items-center gap-2">
            <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
            <span>{feedbackMsg}</span>
          </div>
        )}

        {/* Search & Sub-tabs */}
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-3 pt-1">
          <div className="relative flex-1">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-2.5" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Filter saved materials, profiles (e.g. SHS, 304L, 6082, 200x200)..."
              className="w-full bg-slate-50 border border-slate-300 rounded-lg pl-9 pr-4 py-2 text-xs text-slate-900 placeholder-slate-400 focus:outline-none focus:ring-2 focus:ring-syspal-red focus:bg-white"
            />
          </div>

          <div className="flex flex-wrap items-center gap-1.5">
            {(
              [
                { id: 'all_custom', label: `All Custom (${customSections.length + savedMaterials.length})` },
                { id: 'profiles', label: `Saved Profiles (${customSections.length})` },
                { id: 'materials', label: `Custom Materials (${savedMaterials.length})` },
                { id: 'standard', label: 'Standard Eurocode Ref' },
              ] as const
            ).map((tab) => (
              <button
                key={tab.id}
                type="button"
                onClick={() => setViewFilter(tab.id)}
                className={`px-3 py-1.5 text-xs font-semibold rounded-lg transition-colors cursor-pointer ${
                  viewFilter === tab.id
                    ? 'bg-syspal-red text-white shadow-xs'
                    : 'bg-slate-100 text-slate-600 hover:bg-slate-200 hover:text-slate-900'
                }`}
              >
                {tab.label}
              </button>
            ))}
          </div>
        </div>
      </div>

      {/* Inline New Custom Material Form */}
      {isAddingMaterial && (
        <form
          onSubmit={handleSaveNewMaterial}
          className="bg-syspal-tint border border-syspal-tint-border rounded-2xl p-5 space-y-4 shadow-xs"
        >
          <div className="flex items-center justify-between flex-wrap gap-2">
            <div>
              <h2 className="text-sm font-bold text-slate-900">Add Custom Material Grade to Library</h2>
              <p className="text-[11px] text-slate-600">
                Saved automatically to your browser library for reuse across 3D Platforms.
              </p>
            </div>
            <div className="flex flex-wrap gap-1.5">
              <button
                type="button"
                onClick={() =>
                  setNewMat({
                    name: 'Aluminum 6082-T6 (EN AW-6082)',
                    fyMpa: 250,
                    fuMpa: 295,
                    eModulusGpa: 70,
                    densityKgPerM3: 2700,
                    gammaM0: 1.10,
                    gammaM1: 1.10,
                    isStainlessOrAlloy: true,
                  })
                }
                className="px-2.5 py-1 text-[11px] font-semibold bg-white hover:bg-rose-50 border border-syspal-tint-border rounded-md cursor-pointer"
              >
                Alu 6082-T6
              </button>
              <button
                type="button"
                onClick={() =>
                  setNewMat({
                    name: 'Duplex Stainless 2205 (1.4462)',
                    fyMpa: 460,
                    fuMpa: 640,
                    eModulusGpa: 200,
                    densityKgPerM3: 7800,
                    gammaM0: 1.10,
                    gammaM1: 1.10,
                    isStainlessOrAlloy: true,
                  })
                }
                className="px-2.5 py-1 text-[11px] font-semibold bg-white hover:bg-rose-50 border border-syspal-tint-border rounded-md cursor-pointer"
              >
                Duplex 2205
              </button>
              <button
                type="button"
                onClick={() =>
                  setNewMat({
                    name: 'High-Strength S690QL Steel',
                    fyMpa: 690,
                    fuMpa: 770,
                    eModulusGpa: 210,
                    densityKgPerM3: 7850,
                    gammaM0: 1.00,
                    gammaM1: 1.00,
                    isStainlessOrAlloy: false,
                  })
                }
                className="px-2.5 py-1 text-[11px] font-semibold bg-white hover:bg-rose-50 border border-syspal-tint-border rounded-md cursor-pointer"
              >
                S690QL
              </button>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
            <div className="sm:col-span-2">
              <label className="block text-[11px] font-semibold text-slate-700 mb-1">Material Name *</label>
              <input
                type="text"
                required
                value={newMat.name}
                onChange={(e) => setNewMat((p) => ({ ...p, name: e.target.value }))}
                className="w-full px-3 py-1.5 text-xs font-semibold bg-white border border-slate-300 rounded-lg"
              />
            </div>
            <div>
              <label className="block text-[11px] font-semibold text-slate-700 mb-1">Yield fy (MPa)</label>
              <NumericInput
                min={50}
                step={5}
                fallback={220}
                value={newMat.fyMpa}
                onChangeValue={(v) => setNewMat((p) => ({ ...p, fyMpa: v }))}
                className="w-full px-3 py-1.5 text-xs font-mono bg-white border border-slate-300 rounded-lg"
              />
            </div>
            <div>
              <label className="block text-[11px] font-semibold text-slate-700 mb-1">Ultimate fu (MPa)</label>
              <NumericInput
                min={100}
                step={5}
                fallback={400}
                value={newMat.fuMpa}
                onChangeValue={(v) => setNewMat((p) => ({ ...p, fuMpa: v }))}
                className="w-full px-3 py-1.5 text-xs font-mono bg-white border border-slate-300 rounded-lg"
              />
            </div>
            <div>
              <label className="block text-[11px] font-semibold text-slate-700 mb-1">Modulus E (GPa)</label>
              <NumericInput
                min={20}
                step={5}
                fallback={200}
                value={newMat.eModulusGpa}
                onChangeValue={(v) => setNewMat((p) => ({ ...p, eModulusGpa: v }))}
                className="w-full px-3 py-1.5 text-xs font-mono bg-white border border-slate-300 rounded-lg"
              />
            </div>
            <div>
              <label className="block text-[11px] font-semibold text-slate-700 mb-1">Density (kg/m³)</label>
              <NumericInput
                min={500}
                step={50}
                fallback={7850}
                value={newMat.densityKgPerM3}
                onChangeValue={(v) => setNewMat((p) => ({ ...p, densityKgPerM3: v }))}
                className="w-full px-3 py-1.5 text-xs font-mono bg-white border border-slate-300 rounded-lg"
              />
            </div>
            <div>
              <label className="block text-[11px] font-semibold text-slate-700 mb-1">γM0 / γM1</label>
              <div className="grid grid-cols-2 gap-1.5">
                <NumericInput
                  min={1.0}
                  step={0.05}
                  fallback={1.1}
                  value={newMat.gammaM0}
                  onChangeValue={(v) => setNewMat((p) => ({ ...p, gammaM0: v }))}
                  className="w-full px-2 py-1.5 text-xs font-mono bg-white border border-slate-300 rounded-lg"
                />
                <NumericInput
                  min={1.0}
                  step={0.05}
                  fallback={1.1}
                  value={newMat.gammaM1}
                  onChangeValue={(v) => setNewMat((p) => ({ ...p, gammaM1: v }))}
                  className="w-full px-2 py-1.5 text-xs font-mono bg-white border border-slate-300 rounded-lg"
                />
              </div>
            </div>
            <div className="flex items-end pb-1">
              <label className="inline-flex items-center gap-2 text-xs font-semibold text-slate-700 cursor-pointer">
                <input
                  type="checkbox"
                  checked={newMat.isStainlessOrAlloy}
                  onChange={(e) => setNewMat((p) => ({ ...p, isStainlessOrAlloy: e.target.checked }))}
                  className="w-4 h-4 rounded border-slate-300 text-syspal-red"
                />
                <span>Stainless / Alloy Finish</span>
              </label>
            </div>
          </div>

          <div className="flex items-center justify-end gap-2">
            <button
              type="button"
              onClick={() => setIsAddingMaterial(false)}
              className="px-3.5 py-1.5 text-xs font-semibold text-slate-700 bg-white border border-slate-300 rounded-lg cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="submit"
              className="px-4 py-1.5 text-xs font-bold text-white bg-syspal-red hover:bg-syspal-red-hover rounded-lg cursor-pointer"
            >
              Save to Material Library
            </button>
          </div>
        </form>
      )}

      {/* Live Active Custom Inputs Snapshot */}
      {viewFilter === 'all_custom' && liveCustomInputs.length > 0 && (
        <div className="bg-white border border-slate-200 rounded-2xl p-5 shadow-xs space-y-3">
          <div className="flex items-center justify-between flex-wrap gap-2 border-b border-slate-100 pb-3">
            <div className="flex items-center gap-2">
              <Sparkles className="w-4 h-4 text-syspal-red" />
              <h2 className="text-sm font-bold text-slate-900">
                Active Custom Inputs Currently Entered in Calculators
              </h2>
            </div>
            <span className="text-[11px] font-mono text-slate-500">
              {liveCustomInputs.length} active custom input{liveCustomInputs.length === 1 ? '' : 's'}
            </span>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
            {liveCustomInputs.map((item) => (
              <div
                key={item.id}
                className="bg-slate-50 border border-slate-200 rounded-xl p-3.5 flex items-start justify-between gap-3"
              >
                <div className="space-y-1 min-w-0">
                  <div className="text-[10px] font-bold uppercase tracking-wider text-syspal-red">
                    {item.source}
                  </div>
                  <div className="text-xs font-bold text-slate-900 truncate">{item.title}</div>
                  <div className="text-[11px] font-mono text-slate-600">{item.summary}</div>
                </div>
                <div className="shrink-0">
                  {(item.canSaveAsMaterial || item.canSaveAsSection) && (
                    <button
                      type="button"
                      disabled={item.alreadySaved}
                      onClick={item.canSaveAsMaterial || item.canSaveAsSection}
                      className={`px-2.5 py-1.5 text-[11px] font-bold rounded-lg inline-flex items-center gap-1 transition-colors ${
                        item.alreadySaved
                          ? 'bg-emerald-50 text-emerald-700 border border-emerald-200 cursor-default'
                          : 'bg-syspal-red hover:bg-syspal-red-hover text-white cursor-pointer'
                      }`}
                    >
                      {item.alreadySaved ? (
                        <>
                          <CheckCircle2 className="w-3 h-3" />
                          <span>Saved</span>
                        </>
                      ) : (
                        <>
                          <BookmarkPlus className="w-3 h-3" />
                          <span>Save</span>
                        </>
                      )}
                    </button>
                  )}
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Saved Custom Material Grades */}
      {(viewFilter === 'all_custom' || viewFilter === 'materials') && (
        <div className="bg-white border border-slate-200 rounded-2xl p-5 shadow-xs space-y-4">
          <div className="flex items-center justify-between border-b border-slate-100 pb-3">
            <div className="flex items-center gap-2">
              <ShieldCheck className="w-4 h-4 text-syspal-red" />
              <h2 className="text-sm font-bold text-slate-900">Saved Custom Material Grades</h2>
            </div>
            <span className="text-xs font-mono text-slate-500">
              {filteredSavedMaterials.length} saved grade{filteredSavedMaterials.length === 1 ? '' : 's'}
            </span>
          </div>

          {filteredSavedMaterials.length === 0 ? (
            <div className="text-center py-8 text-xs text-slate-500 space-y-2">
              <p>No saved custom materials match your filter yet.</p>
              <button
                type="button"
                onClick={() => setIsAddingMaterial(true)}
                className="px-3 py-1.5 text-xs font-bold text-syspal-red bg-syspal-tint border border-syspal-tint-border rounded-lg cursor-pointer"
              >
                + Add Custom Material Grade
              </button>
            </div>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-3.5">
              {filteredSavedMaterials.map((mat) => (
                <div
                  key={mat.id}
                  className="bg-slate-50 border border-slate-200 rounded-xl p-4 space-y-3 hover:border-slate-300 transition-colors"
                >
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <div className="flex items-center gap-2 flex-wrap">
                        <span className="text-sm font-bold text-slate-900">{mat.name}</span>
                        <span
                          className={`text-[10px] font-bold px-2 py-0.5 rounded border ${
                            mat.isStainlessOrAlloy
                              ? 'bg-sky-50 text-sky-800 border-sky-200'
                              : 'bg-slate-200 text-slate-700 border-slate-300'
                          }`}
                        >
                          {mat.isStainlessOrAlloy ? 'Stainless / Alloy' : 'Carbon Steel'}
                        </span>
                      </div>
                      <div className="text-[10px] text-slate-500 mt-0.5">
                        Saved {mat.createdAt} {mat.source ? `· Source: ${mat.source}` : ''}
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={() => onDeleteSavedMaterial(mat.id)}
                      className="p-1.5 text-slate-400 hover:text-rose-600 rounded-lg hover:bg-rose-50 transition-colors cursor-pointer"
                      title="Delete saved material"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </div>

                  <div className="grid grid-cols-4 gap-2 text-[11px] font-mono bg-white border border-slate-200 rounded-lg p-2.5">
                    <div>
                      <span className="text-slate-400 block text-[9px]">fy (MPa)</span>
                      <strong className="text-slate-900">{mat.fyMpa}</strong>
                    </div>
                    <div>
                      <span className="text-slate-400 block text-[9px]">fu (MPa)</span>
                      <strong className="text-slate-900">{mat.fuMpa}</strong>
                    </div>
                    <div>
                      <span className="text-slate-400 block text-[9px]">E (GPa)</span>
                      <strong className="text-slate-900">{mat.eModulusGpa}</strong>
                    </div>
                    <div>
                      <span className="text-slate-400 block text-[9px]">kg/m³</span>
                      <strong className="text-slate-900">{mat.densityKgPerM3}</strong>
                    </div>
                  </div>

                  <div className="flex items-center justify-between gap-2">
                    <span className="text-[11px] font-mono text-slate-500">
                      γM0 = {mat.gammaM0.toFixed(2)} · γM1 = {mat.gammaM1.toFixed(2)}
                    </span>
                    <button
                      type="button"
                      onClick={() => {
                        onApplyMaterialToPlatform3D(mat);
                        onNavigateToTab('platform3d');
                      }}
                      className="px-3 py-1.5 text-[11px] font-bold text-white bg-syspal-charcoal hover:bg-syspal-red rounded-lg inline-flex items-center gap-1 transition-colors cursor-pointer"
                    >
                      <span>Use on 3D Platform</span>
                      <ArrowRight className="w-3 h-3" />
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* Saved Custom Steel Sections & Box Profiles */}
      {(viewFilter === 'all_custom' || viewFilter === 'profiles') && (
        <div className="bg-white border border-slate-200 rounded-2xl p-5 shadow-xs space-y-4">
          <div className="flex items-center justify-between border-b border-slate-100 pb-3">
            <div className="flex items-center gap-2">
              <Layers className="w-4 h-4 text-syspal-red" />
              <h2 className="text-sm font-bold text-slate-900">Saved Custom Profiles &amp; Hollow Box Sizes</h2>
            </div>
            <span className="text-xs font-mono text-slate-500">
              {filteredCustomSections.length} saved profile{filteredCustomSections.length === 1 ? '' : 's'}
            </span>
          </div>

          {filteredCustomSections.length === 0 ? (
            <div className="text-center py-8 text-xs text-slate-500 space-y-2">
              <p>No custom sections saved yet.</p>
              <button
                type="button"
                onClick={() => setIsBuilderOpen(true)}
                className="px-3 py-1.5 text-xs font-bold text-syspal-red bg-syspal-tint border border-syspal-tint-border rounded-lg cursor-pointer"
              >
                + Create Custom Section
              </button>
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse text-xs">
                <thead>
                  <tr className="border-b border-slate-200 text-[10px] uppercase tracking-wider text-slate-500 bg-slate-50">
                    <th className="py-2.5 px-3 font-bold">Profile Designation</th>
                    <th className="py-2.5 px-3 font-bold">Dimensions (h×b×t)</th>
                    <th className="py-2.5 px-3 font-bold text-right">Mass (kg/m)</th>
                    <th className="py-2.5 px-3 font-bold text-right">Iy (cm⁴)</th>
                    <th className="py-2.5 px-3 font-bold text-right">Wpl,y (cm³)</th>
                    <th className="py-2.5 px-3 font-bold">Apply To</th>
                    <th className="py-2.5 px-3 font-bold text-right">Remove</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {filteredCustomSections.map((sec) => (
                    <tr key={sec.id} className="hover:bg-slate-50/70">
                      <td className="py-3 px-3">
                        <div className="font-bold text-slate-900">{sec.designation}</div>
                        <span className="inline-block text-[10px] font-mono bg-syspal-tint text-syspal-red px-1.5 py-0.5 rounded border border-syspal-tint-border mt-0.5">
                          {sec.category}
                        </span>
                      </td>
                      <td className="py-3 px-3 font-mono text-slate-700">
                        {sec.depth} × {sec.width} × {sec.webThickness}
                        {sec.flangeThickness !== sec.webThickness ? `/${sec.flangeThickness}` : ''} mm
                      </td>
                      <td className="py-3 px-3 font-mono text-right text-slate-800 font-semibold">
                        {sec.massPerMeter.toFixed(1)}
                      </td>
                      <td className="py-3 px-3 font-mono text-right text-slate-700">
                        {sec.secondMomentOfAreaY.toFixed(1)}
                      </td>
                      <td className="py-3 px-3 font-mono text-right text-slate-900 font-semibold">
                        {sec.plasticSectionModulusY.toFixed(1)}
                      </td>
                      <td className="py-3 px-3">
                        <div className="flex flex-wrap gap-1">
                          <button
                            type="button"
                            onClick={() => {
                              onApplySectionToStructural(sec.id);
                              onNavigateToTab('structural');
                            }}
                            className="px-2 py-1 text-[10px] font-bold bg-white hover:bg-syspal-tint border border-slate-300 rounded cursor-pointer"
                          >
                            Beam Calc
                          </button>
                          <button
                            type="button"
                            onClick={() => {
                              onApplySectionToPlatform3D('beam', sec.id);
                              showToast(`Applied "${sec.designation}" to 3D Perimeter Beams`);
                            }}
                            className="px-2 py-1 text-[10px] font-bold bg-white hover:bg-syspal-tint border border-slate-300 rounded cursor-pointer"
                          >
                            3D Beam
                          </button>
                          <button
                            type="button"
                            onClick={() => {
                              onApplySectionToPlatform3D('column', sec.id);
                              showToast(`Applied "${sec.designation}" to 3D Vertical Legs`);
                            }}
                            className="px-2 py-1 text-[10px] font-bold bg-white hover:bg-syspal-tint border border-slate-300 rounded cursor-pointer"
                          >
                            3D Legs
                          </button>
                          <button
                            type="button"
                            onClick={() => {
                              onApplySectionToPlatform3D('z_support', sec.id);
                              showToast(`Applied "${sec.designation}" to Z-Supports`);
                            }}
                            className="px-2 py-1 text-[10px] font-bold bg-white hover:bg-syspal-tint border border-slate-300 rounded cursor-pointer"
                          >
                            Z-Supp
                          </button>
                          <button
                            type="button"
                            onClick={() => {
                              onApplySectionToPlatform3D('x_support', sec.id);
                              showToast(`Applied "${sec.designation}" to X-Supports`);
                            }}
                            className="px-2 py-1 text-[10px] font-bold bg-white hover:bg-syspal-tint border border-slate-300 rounded cursor-pointer"
                          >
                            X-Supp
                          </button>
                        </div>
                      </td>
                      <td className="py-3 px-3 text-right">
                        <button
                          type="button"
                          onClick={() => onDeleteCustomSection(sec.id)}
                          className="p-1.5 text-slate-400 hover:text-rose-600 rounded-lg hover:bg-rose-50 cursor-pointer"
                          title="Delete custom profile"
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}

      {/* Standard Eurocode Material Grades & Steel Sections Catalog */}
      {viewFilter === 'standard' && (
        <div className="space-y-5">
          <div className="bg-white border border-slate-200 rounded-2xl p-5 shadow-xs space-y-3">
            <h2 className="text-sm font-bold text-slate-900 border-b border-slate-100 pb-2.5">
              Built-in Eurocode Carbon &amp; Stainless Material Grades
            </h2>
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse text-xs">
                <thead>
                  <tr className="border-b border-slate-200 text-[10px] uppercase tracking-wider text-slate-500 bg-slate-50">
                    <th className="py-2 px-3 font-bold">Grade</th>
                    <th className="py-2 px-3 font-bold">Specification</th>
                    <th className="py-2 px-3 font-bold">Standard</th>
                    <th className="py-2 px-3 font-bold text-right">fy (MPa)</th>
                    <th className="py-2 px-3 font-bold text-right">fu (MPa)</th>
                    <th className="py-2 px-3 font-bold text-right">E (GPa)</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {Object.entries(STEEL_GRADES).map(([key, g]) => (
                    <tr key={key} className="hover:bg-slate-50/70">
                      <td className="py-2.5 px-3 font-mono font-bold text-syspal-red">{key}</td>
                      <td className="py-2.5 px-3 font-semibold text-slate-800">{g.name}</td>
                      <td className="py-2.5 px-3 font-mono text-slate-600">{g.standard}</td>
                      <td className="py-2.5 px-3 font-mono text-right font-bold text-slate-900">{g.fy}</td>
                      <td className="py-2.5 px-3 font-mono text-right text-slate-700">{g.fu}</td>
                      <td className="py-2.5 px-3 font-mono text-right text-slate-700">{g.E / 1000}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>

          <div className="bg-white border border-slate-200 rounded-2xl p-5 shadow-xs space-y-3">
            <h2 className="text-sm font-bold text-slate-900 border-b border-slate-100 pb-2.5">
              Built-in Standard Eurocode &amp; 304L Sections ({filteredStandardSections.length})
            </h2>
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse text-xs">
                <thead>
                  <tr className="border-b border-slate-200 text-[10px] uppercase tracking-wider text-slate-500 bg-slate-50">
                    <th className="py-2 px-3 font-bold">Section</th>
                    <th className="py-2 px-3 font-bold">Category</th>
                    <th className="py-2 px-3 font-bold">h × b × tw/tf (mm)</th>
                    <th className="py-2 px-3 font-bold text-right">Mass (kg/m)</th>
                    <th className="py-2 px-3 font-bold text-right">Iy (cm⁴)</th>
                    <th className="py-2 px-3 font-bold text-right">Wpl,y (cm³)</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {filteredStandardSections.map((sec) => (
                    <tr key={sec.id} className="hover:bg-slate-50/70">
                      <td className="py-2 px-3 font-bold text-slate-900">{sec.designation}</td>
                      <td className="py-2 px-3 font-mono text-slate-600">{sec.category}</td>
                      <td className="py-2 px-3 font-mono text-slate-700">
                        {sec.depth} × {sec.width} × {sec.webThickness}/{sec.flangeThickness}
                      </td>
                      <td className="py-2 px-3 font-mono text-right">{sec.massPerMeter.toFixed(1)}</td>
                      <td className="py-2 px-3 font-mono text-right">{sec.secondMomentOfAreaY.toFixed(1)}</td>
                      <td className="py-2 px-3 font-mono text-right font-semibold">{sec.plasticSectionModulusY.toFixed(1)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {/* Custom Section Modal Builder */}
      <CustomBeamBuilder
        isOpen={isBuilderOpen}
        onClose={() => setIsBuilderOpen(false)}
        customSections={customSections}
        onDeleteSection={onDeleteCustomSection}
        onAddSection={(sec) => {
          onAddCustomSection(sec);
          showToast(`Saved "${sec.designation}" to Material Library`);
        }}
      />
    </div>
  );
};
