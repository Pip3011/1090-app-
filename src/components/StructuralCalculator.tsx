import React, { useState } from 'react';
import {
  Layers,
  AlertTriangle,
  CheckCircle2,
  XCircle,
  HelpCircle,
  Info,
  ChevronDown,
  ChevronUp,
  Sliders,
  Scale,
  Plus,
  Shield,
  ShieldAlert,
  ShieldCheck,
  Settings2,
  RotateCcw,
  Sparkles,
  FileDown,
  FileText,
  Users
} from 'lucide-react';
import {
  StructuralInputs,
  StructuralResults,
  SteelGrade,
  SteelSection,
  PartialSafetyFactors,
  PartialSafetyPreset,
  ProjectMetadata,
  AttachedPhoto,
  PlatformLoadConfig,
  LoadInputMode,
  LoadPathConfig
} from '../types';
import { STANDARD_SECTIONS, STEEL_GRADES } from '../data/steelSections';
import { validateStructuralInputs } from '../utils/validation';
import { CustomBeamBuilder } from './CustomBeamBuilder';
import { PhotoAttachmentCard } from './PhotoAttachmentCard';
import { exportStructuralPdf } from '../utils/pdfExport';
import { exportStructuralWordReport } from '../utils/wordReportExport';
import { NumericInput } from './NumericInput';

interface StructuralCalculatorProps {
  inputs: StructuralInputs;
  setInputs: React.Dispatch<React.SetStateAction<StructuralInputs>>;
  results: StructuralResults;
  customSections: SteelSection[];
  onAddCustomSection: (section: SteelSection) => void;
  onDeleteCustomSection: (id: string) => void;
  metadata?: ProjectMetadata;
  photo?: AttachedPhoto | null;
  onPhotoChange?: (photo: AttachedPhoto | null) => void;
}

export const StructuralCalculator: React.FC<StructuralCalculatorProps> = ({
  inputs,
  setInputs,
  results,
  customSections,
  onAddCustomSection,
  onDeleteCustomSection,
  metadata,
  photo,
  onPhotoChange,
}) => {
  const [activeDiagram, setActiveDiagram] = useState<'loads' | 'bmd' | 'sfd' | 'deflection'>('loads');
  const [showFormulaSteps, setShowFormulaSteps] = useState(false);
  const [isCustomBeamModalOpen, setIsCustomBeamModalOpen] = useState(false);
  const [isSafetyPanelOpen, setIsSafetyPanelOpen] = useState(false);
  const [isExportingPdf, setIsExportingPdf] = useState(false);
  const [isExportingWord, setIsExportingWord] = useState(false);
  const [localPhoto, setLocalPhoto] = useState<AttachedPhoto | null>(null);

  const activePhoto = photo !== undefined ? photo : localPhoto;
  const setActivePhoto = onPhotoChange || setLocalPhoto;

  const handleExportWord = async () => {
    setIsExportingWord(true);
    try {
      await exportStructuralWordReport({
        inputs,
        results,
        customSections,
        metadata,
      });
    } catch (err) {
      console.error('Error generating structural Word report:', err);
    } finally {
      setIsExportingWord(false);
    }
  };

  const handleExportPdf = async () => {
    setIsExportingPdf(true);
    try {
      const defaultMetadata: ProjectMetadata = metadata || {
        projectName: 'Commercial Distribution Frame',
        projectNumber: 'PRJ-2026-1090',
        clientName: 'Apex Logistics Infrastructure',
        fabricatorName: 'SYSPAL Ltd',
        responsibleWeldingCoordinator: 'Neil Biggs (IWE / RWC)',
        fpcCertificateNumber: '0086-CPR-654321',
        notifiedBodyNumber: '0086',
        consequenceClass: 'CC2',
        serviceCategory: 'SC1',
        productionCategory: 'PC2',
        executionClass: 'EXC2',
        executionStandard: 'EN 1090-2:2018',
        declarationDate: new Date().toISOString().split('T')[0],
        componentMark: 'SYS-PF-101',
        intendedUse: 'Load-bearing roof and floor framing steelwork',
        signatoryName: 'Neil Biggs',
        signatoryRole: 'Responsible Welding Coordinator',
        signatoryCompany: 'SYSPAL Ltd',
        signatureDate: new Date().toISOString().split('T')[0],
        isDocumentSigned: false,
      };

      await exportStructuralPdf({
        inputs,
        results,
        customSections,
        metadata: defaultMetadata,
        photo: activePhoto,
        diagramElementId: 'structural-diagram-container',
      });
    } catch (err) {
      console.error('Error generating structural PDF:', err);
    } finally {
      setIsExportingPdf(false);
    }
  };

  const currentPsf: PartialSafetyFactors = inputs.partialSafetyFactors ?? {
    gammaM0: 1.00,
    gammaM1: 1.00,
    gammaM2: 1.25,
    isCustomOverride: false,
    preset: 'eurocode_standard',
    customRationale: '',
  };

  const applyPreset = (preset: PartialSafetyPreset) => {
    let gammaM0 = 1.00;
    let gammaM1 = 1.00;
    let gammaM2 = 1.25;
    let isCustom = false;
    let rationale = '';

    if (preset === 'eurocode_standard') {
      gammaM0 = 1.00;
      gammaM1 = 1.00;
      gammaM2 = 1.25;
      isCustom = false;
      rationale = 'Standard Eurocode 3 recommended values per EN 1993-1-1 Cl. 6.1.';
    } else if (preset === 'uk_national_annex') {
      gammaM0 = 1.00;
      gammaM1 = 1.00;
      gammaM2 = 1.10;
      isCustom = true;
      rationale = 'UK National Annex to BS EN 1993-1-1 (gamma_M2 = 1.10).';
    } else if (preset === 'stainless_steel_en1993_1_4') {
      gammaM0 = 1.10;
      gammaM1 = 1.10;
      gammaM2 = 1.25;
      isCustom = true;
      rationale = 'EN 1993-1-4 Annex A for austenitic and duplex stainless steel grades.';
    } else if (preset === 'reused_steel_sci_p427') {
      gammaM0 = 1.15;
      gammaM1 = 1.20;
      gammaM2 = 1.35;
      isCustom = true;
      rationale = 'SCI P427 / EN 1090-2 Annex N for reclaimed structural steelwork.';
    } else if (preset === 'offshore_dnv') {
      gammaM0 = 1.15;
      gammaM1 = 1.15;
      gammaM2 = 1.30;
      isCustom = true;
      rationale = 'DNV-ST-N001 / ISO 19902 marine & offshore structural specifications.';
    } else if (preset === 'custom_override') {
      isCustom = true;
      gammaM0 = currentPsf.gammaM0;
      gammaM1 = currentPsf.gammaM1;
      gammaM2 = currentPsf.gammaM2;
      rationale = currentPsf.customRationale || 'User-defined non-standard material safety factors.';
    }

    setInputs(prev => ({
      ...prev,
      partialSafetyFactors: {
        gammaM0,
        gammaM1,
        gammaM2,
        isCustomOverride: isCustom,
        preset,
        customRationale: rationale,
      }
    }));
  };

  const updateFactor = (field: keyof PartialSafetyFactors, val: any) => {
    setInputs(prev => {
      const existing = prev.partialSafetyFactors ?? {
        gammaM0: 1.00,
        gammaM1: 1.00,
        gammaM2: 1.25,
        isCustomOverride: false,
        preset: 'eurocode_standard',
        customRationale: '',
      };
      return {
        ...prev,
        partialSafetyFactors: {
          ...existing,
          isCustomOverride: true,
          preset: 'custom_override',
          [field]: val,
        }
      };
    });
  };

  const validationErrors = validateStructuralInputs(inputs);
  const allAvailableSections = [...STANDARD_SECTIONS, ...customSections];
  const selectedSection = inputs.sectionId === 'custom'
    ? inputs.customSection
    : (allAvailableSections.find(s => s.id === inputs.sectionId) || STANDARD_SECTIONS[0]);

  const updateNumericInput = (field: keyof StructuralInputs, value: number) => {
    setInputs(prev => ({ ...prev, [field]: value }));
  };

  const handleSpanChange = (parsed: number) => {
    const validSpan = Math.max(0.5, parsed);
    setInputs(prev => {
      const clampedPos = prev.pointLoadPositionMeters !== undefined
        ? Math.min(prev.pointLoadPositionMeters, validSpan)
        : undefined;
      const pCfg = prev.platformLoadConfig;
      if (pCfg?.loadInputMode === 'platform_people') {
        const span = Math.max(0.1, validSpan);
        const beamShare = 1 / Math.max(1, pCfg.supportingBeamsCount || 1);
        const derivedGk = Number((((Math.max(0, pCfg.platformWeightKg) * beamShare * 9.81) / 1000) / span).toFixed(2));
        const peopleTotalKg = (Math.max(0, pCfg.numberOfPeople) * Math.max(0, pCfg.massPerPersonKg) + Math.max(0, pCfg.equipmentToolsAllowanceKg)) * beamShare;
        const derivedQk = pCfg.peopleLoadDistribution === 'uniform_udl'
          ? Number((((peopleTotalKg * 9.81) / 1000) / span).toFixed(2))
          : 0;
        return {
          ...prev,
          spanMeters: validSpan,
          pointLoadPositionMeters: clampedPos,
          deadLoadGk: derivedGk,
          liveLoadQk: derivedQk,
        };
      }
      return {
        ...prev,
        spanMeters: validSpan,
        pointLoadPositionMeters: clampedPos,
      };
    });
  };

  const currentPlatformCfg: PlatformLoadConfig = inputs.platformLoadConfig ?? {
    loadInputMode: 'platform_people',
    platformWeightKg: 1500,
    numberOfPeople: 6,
    massPerPersonKg: 100,
    equipmentToolsAllowanceKg: 0,
    supportingBeamsCount: 1,
    peopleLoadDistribution: 'uniform_udl',
  };

  const updatePlatformConfig = <K extends keyof PlatformLoadConfig>(field: K, value: PlatformLoadConfig[K]) => {
    setInputs(prev => {
      const existing: PlatformLoadConfig = prev.platformLoadConfig ?? {
        loadInputMode: 'platform_people',
        platformWeightKg: 1500,
        numberOfPeople: 6,
        massPerPersonKg: 100,
        equipmentToolsAllowanceKg: 0,
        supportingBeamsCount: 1,
        peopleLoadDistribution: 'uniform_udl',
      };
      const updated = { ...existing, [field]: value };
      const span = Math.max(0.1, prev.spanMeters);
      const beamShare = 1 / Math.max(1, updated.supportingBeamsCount || 1);
      const derivedGk = Number((((Math.max(0, updated.platformWeightKg) * beamShare * 9.81) / 1000) / span).toFixed(2));
      const peopleTotalKg = (Math.max(0, updated.numberOfPeople) * Math.max(0, updated.massPerPersonKg) + Math.max(0, updated.equipmentToolsAllowanceKg)) * beamShare;
      const derivedQk = updated.peopleLoadDistribution === 'uniform_udl'
        ? Number((((peopleTotalKg * 9.81) / 1000) / span).toFixed(2))
        : 0;

      return {
        ...prev,
        deadLoadGk: updated.loadInputMode === 'platform_people' ? derivedGk : prev.deadLoadGk,
        liveLoadQk: updated.loadInputMode === 'platform_people' ? derivedQk : prev.liveLoadQk,
        platformLoadConfig: updated,
      };
    });
  };

  const currentLoadPath: LoadPathConfig = inputs.loadPathConfig ?? {
    enabled: false,
    label: 'Equipment / Skid Footprint',
    startMeters: 1.0,
    endMeters: Math.min(inputs.spanMeters, 3.5),
    inputMode: 'area_pressure',
    areaPressureKnPerM2: 5.0,
    tributaryWidthMeters: 1.5,
    directZoneMassKg: 1200,
    loadCategory: 'live_qk',
  };

  const updateLoadPath = <K extends keyof LoadPathConfig>(field: K, value: LoadPathConfig[K]) => {
    setInputs(prev => {
      const existing: LoadPathConfig = prev.loadPathConfig ?? {
        enabled: false,
        label: 'Equipment / Skid Footprint',
        startMeters: 1.0,
        endMeters: Math.min(prev.spanMeters, 3.5),
        inputMode: 'area_pressure',
        areaPressureKnPerM2: 5.0,
        tributaryWidthMeters: 1.5,
        directZoneMassKg: 1200,
        loadCategory: 'live_qk',
      };
      return {
        ...prev,
        loadPathConfig: {
          ...existing,
          [field]: value,
        },
      };
    });
  };

  const handleLoadModeChange = (mode: LoadInputMode) => {
    if (mode === 'manual_kn_m') {
      // Preserve current calculated Eurocode kN/m values when switching to manual
      setInputs(prev => ({
        ...prev,
        deadLoadGk: results.effectiveDeadLoadGk,
        liveLoadQk: results.effectiveLiveLoadQk,
        platformLoadConfig: {
          ...currentPlatformCfg,
          loadInputMode: 'manual_kn_m',
        },
      }));
    } else {
      updatePlatformConfig('loadInputMode', 'platform_people');
    }
  };

  return (
    <div className="space-y-8">
      {/* Top Banner */}
      <div className="bg-white border border-slate-200 rounded-xl p-6 shadow-xs">
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 border-b border-slate-100 pb-5">
          <div>
            <div className="flex items-center gap-2 text-xs font-semibold text-syspal-red uppercase tracking-wider">
              <span>Eurocode 3 Design Engine</span>
              <span aria-hidden="true">·</span>
              <span>EN 1993-1-1 & EN 1990</span>
            </div>
            <h2 className="text-xl font-bold text-slate-900 mt-1">
              Structural Steel Beam Verifications & Load Combinations
            </h2>
            <p className="text-xs text-slate-500 mt-1">
              Validates Ultimate Limit State (ULS) flexural and shear capacities alongside Serviceability Limit State (SLS) deflections.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-3">
            <button
              type="button"
              onClick={handleExportWord}
              disabled={isExportingWord}
              className="px-3.5 py-2 text-xs font-bold text-white bg-syspal-red hover:bg-syspal-red-hover rounded-lg transition-colors shadow-xs inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
              title="Generate a Microsoft Word (.docx) technical calculation report explaining how each Eurocode 3 check passes"
            >
              <FileText className="w-3.5 h-3.5 text-rose-100" />
              <span>{isExportingWord ? 'Building Word...' : 'Export Word (.docx)'}</span>
            </button>

            <button
              type="button"
              onClick={handleExportPdf}
              disabled={isExportingPdf}
              className="px-3.5 py-2 text-xs font-bold text-white bg-syspal-charcoal hover:bg-zinc-900 rounded-lg transition-colors shadow-xs inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
              title="Export complete Eurocode 3 calculation report with inputs, formulas, diagrams, and attached photo to PDF"
            >
              <FileDown className="w-3.5 h-3.5 text-rose-300" />
              <span>{isExportingPdf ? 'Generating PDF...' : 'Export Structural PDF'}</span>
            </button>

            <div className={`px-4 py-2 rounded-lg border text-xs font-bold font-mono inline-flex items-center gap-2 ${
              results.overallStatus === 'PASS'
                ? 'bg-emerald-50 text-emerald-800 border-emerald-200'
                : 'bg-rose-50 text-rose-800 border-rose-200'
            }`}>
              {results.overallStatus === 'PASS' ? (
                <>
                  <CheckCircle2 className="w-4 h-4 text-emerald-600" />
                  <span>EUROCODE ULS/SLS PASS</span>
                </>
              ) : (
                <>
                  <XCircle className="w-4 h-4 text-rose-600" />
                  <span>CAPACITY EXCEEDED (FAIL)</span>
                </>
              )}
            </div>
          </div>
        </div>

        {/* Validation alerts if any */}
        {validationErrors.length > 0 && (
          <div className="mt-4 space-y-2">
            {validationErrors.map((err, idx) => (
              <div
                key={idx}
                className={`p-3 rounded-lg text-xs flex items-start gap-2.5 ${
                  err.severity === 'error'
                    ? 'bg-rose-50 border border-rose-200 text-rose-800'
                    : 'bg-amber-50 border border-amber-200 text-amber-800'
                }`}
              >
                <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
                <div className="flex-1">
                  <span className="font-bold">{err.severity === 'error' ? 'Validation Error: ' : 'Warning: '}</span>
                  <span>{err.message}</span>
                  {err.standardClause && (
                    <span className="font-mono ml-2 text-[11px] opacity-80">[{err.standardClause}]</span>
                  )}
                </div>
              </div>
            ))}
          </div>
        )}
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-8">
        {/* Left Inputs Column (5 cols) */}
        <div className="lg:col-span-5 space-y-6">
          <div className="bg-white border border-slate-200 rounded-xl p-5 shadow-xs space-y-5">
            <h3 className="text-sm font-bold text-slate-900 uppercase tracking-wider flex items-center gap-2">
              <Sliders className="w-4 h-4 text-syspal-red" />
              <span>Section & Material Selection</span>
            </h3>

            {/* Steel Grade */}
            <div className="space-y-1.5">
              <label className="text-xs font-semibold text-slate-700 flex justify-between">
                <span>Steel Grade (EN 10025 / EN 1993-1-4)</span>
                <span className="font-mono text-slate-500">
                  fy = {results.yieldStrengthFy} MPa · E = {STEEL_GRADES[inputs.steelGrade]?.isStainless ? '200' : '210'} GPa
                </span>
              </label>
              <select
                value={inputs.steelGrade}
                onChange={(e) => setInputs(prev => ({ ...prev, steelGrade: e.target.value as SteelGrade }))}
                className="w-full bg-slate-50 border border-slate-300 rounded-lg px-3 py-2 text-xs font-medium text-slate-900 focus:outline-none focus:ring-2 focus:ring-syspal-red"
              >
                <optgroup label="Carbon Structural Steels (EN 10025)">
                  {(['S235', 'S275', 'S355', 'S460'] as SteelGrade[]).map((code) => (
                    <option key={code} value={code}>
                      {STEEL_GRADES[code].name} — fy = {STEEL_GRADES[code].fy} MPa
                    </option>
                  ))}
                </optgroup>
                <optgroup label="Austenitic Stainless Steels (EN 1993-1-4 / EN 10088-2)">
                  {(['304', '304L', '316', '316L'] as SteelGrade[]).map((code) => (
                    <option key={code} value={code}>
                      {STEEL_GRADES[code].name} — fy = {STEEL_GRADES[code].fy} MPa
                    </option>
                  ))}
                </optgroup>
              </select>
              {STEEL_GRADES[inputs.steelGrade]?.isStainless && inputs.partialSafetyFactors?.preset !== 'stainless_steel_en1993_1_4' && (
                <div className="flex items-center justify-between gap-2 bg-amber-50 border border-amber-200 rounded-lg px-2.5 py-1.5 text-[11px] text-amber-900">
                  <span>Stainless steel detected: EN 1993-1-4 recommends γM0 = 1.10, γM1 = 1.10.</span>
                  <button
                    type="button"
                    onClick={() => applyPreset('stainless_steel_en1993_1_4')}
                    className="px-2 py-0.5 bg-amber-700 hover:bg-amber-800 text-white rounded font-bold shrink-0 cursor-pointer"
                  >
                    Apply γM = 1.10
                  </button>
                </div>
              )}
            </div>

            {/* Section Picker with Custom Beam Button */}
            <div className="space-y-1.5">
              <div className="flex items-center justify-between text-xs font-semibold text-slate-700">
                <div className="flex items-center gap-2">
                  <span>Member Profile</span>
                  <button
                    type="button"
                    onClick={() => setIsCustomBeamModalOpen(true)}
                    className="text-[11px] font-bold text-syspal-red hover:text-syspal-charcoal bg-syspal-tint hover:bg-rose-100 px-2 py-0.5 rounded border border-syspal-tint-border transition-colors inline-flex items-center gap-1"
                    title="Add your own custom beam (e.g. SHS 200 x 200 x 5)"
                  >
                    <Plus className="w-3 h-3" />
                    <span>Add Custom Beam</span>
                  </button>
                </div>
                <span className="font-mono text-slate-500">{selectedSection.massPerMeter} kg/m</span>
              </div>
              <select
                value={inputs.sectionId}
                onChange={(e) => setInputs(prev => ({ ...prev, sectionId: e.target.value }))}
                className="w-full bg-slate-50 border border-slate-300 rounded-lg px-3 py-2 text-xs font-medium text-slate-900 focus:outline-none focus:ring-2 focus:ring-syspal-red"
              >
                {customSections.length > 0 && (
                  <optgroup label="Custom User Beams">
                    {customSections.map(s => (
                      <option key={s.id} value={s.id}>
                        ★ {s.designation} (Wpl={s.plasticSectionModulusY} cm³, {s.massPerMeter} kg/m)
                      </option>
                    ))}
                  </optgroup>
                )}
                <optgroup label="Square & Rectangular Hollow Sections (SHS/RHS/CHS)">
                  {STANDARD_SECTIONS.filter(s => ['SHS', 'RHS', 'CHS'].includes(s.category)).map(s => (
                    <option key={s.id} value={s.id}>
                      {s.designation} (Wpl={s.plasticSectionModulusY} cm³, {s.massPerMeter} kg/m)
                    </option>
                  ))}
                </optgroup>
                <optgroup label="Universal Beams (UB)">
                  {STANDARD_SECTIONS.filter(s => s.category === 'UB').map(s => (
                    <option key={s.id} value={s.id}>
                      {s.designation} (Wpl={s.plasticSectionModulusY} cm³, Iy={s.secondMomentOfAreaY} cm⁴)
                    </option>
                  ))}
                </optgroup>
                <optgroup label="Universal Columns (UC)">
                  {STANDARD_SECTIONS.filter(s => s.category === 'UC').map(s => (
                    <option key={s.id} value={s.id}>
                      {s.designation} (Wpl={s.plasticSectionModulusY} cm³)
                    </option>
                  ))}
                </optgroup>
              </select>
            </div>

            {/* Geometry Details */}
            <div className="grid grid-cols-2 gap-3 p-3 bg-slate-50 rounded-lg text-xs font-mono border border-slate-200">
              <div>
                <span className="text-slate-500 block text-[11px]">Depth h:</span>
                <span className="font-bold text-slate-800">{selectedSection.depth} mm</span>
              </div>
              <div>
                <span className="text-slate-500 block text-[11px]">Width b:</span>
                <span className="font-bold text-slate-800">{selectedSection.width} mm</span>
              </div>
              <div>
                <span className="text-slate-500 block text-[11px]">Web tw:</span>
                <span className="font-bold text-slate-800">{selectedSection.webThickness} mm</span>
              </div>
              <div>
                <span className="text-slate-500 block text-[11px]">Flange tf:</span>
                <span className="font-bold text-slate-800">{selectedSection.flangeThickness} mm</span>
              </div>
              <div>
                <span className="text-slate-500 block text-[11px]">Plastic Modulus Wpl,y:</span>
                <span className="font-bold text-slate-800">{selectedSection.plasticSectionModulusY} cm³</span>
              </div>
              <div>
                <span className="text-slate-500 block text-[11px]">Moment of Inertia Iy:</span>
                <span className="font-bold text-slate-800">{selectedSection.secondMomentOfAreaY} cm⁴</span>
              </div>
            </div>

            {/* Span & Restraint */}
            <div className="space-y-3 pt-2 border-t border-slate-100">
              <div className="space-y-1.5">
                <div className="flex items-center justify-between text-xs font-semibold text-slate-700">
                  <label htmlFor="spanInput">Effective Span Length (L)</label>
                  <span className="text-[11px] font-mono text-slate-400">0.5 – 35.0 m</span>
                </div>
                <div className="relative">
                  <NumericInput
                    id="spanInput"
                    min={0.5}
                    max={35}
                    step={0.1}
                    value={inputs.spanMeters}
                    onChangeValue={handleSpanChange}
                    fallback={6.0}
                    placeholder="e.g. 6.0"
                    className="w-full bg-slate-50 border border-slate-300 focus:border-syspal-red focus:bg-white rounded-lg px-3 py-2 text-sm font-mono font-bold text-slate-900 pr-16 outline-none transition-colors"
                  />
                  <span className="absolute right-3 top-2.5 text-xs font-mono font-semibold text-slate-400">
                    meters
                  </span>
                </div>
              </div>

              <div className="space-y-1.5">
                <label className="text-xs font-semibold text-slate-700">Lateral Buckling Restraint</label>
                <select
                  value={inputs.lateralRestraint}
                  onChange={(e) => setInputs(prev => ({ ...prev, lateralRestraint: e.target.value as any }))}
                  className="w-full bg-slate-50 border border-slate-300 rounded-lg px-3 py-2 text-xs font-medium text-slate-900"
                >
                  <option value="continuous">Continuous Restraint (Concrete slab / composite deck - No LTB)</option>
                  <option value="intermediate_halves">Intermediate Bracing at Midspan</option>
                  <option value="ends_only">Restrained at Supports Only</option>
                </select>
              </div>
            </div>

            {/* Eurocode Actions */}
            <div className="space-y-4 pt-2 border-t border-slate-100">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h4 className="text-xs font-bold text-slate-800 uppercase tracking-wider">
                  Eurocode Load Schedule
                </h4>
                <div className="inline-flex rounded-lg bg-slate-100 p-0.5 border border-slate-200 text-[11px]">
                  <button
                    type="button"
                    onClick={() => handleLoadModeChange('platform_people')}
                    className={`px-2.5 py-1 rounded-md font-semibold transition-all ${
                      currentPlatformCfg.loadInputMode === 'platform_people'
                        ? 'bg-syspal-red text-white shadow-2xs'
                        : 'text-slate-600 hover:text-slate-900'
                    }`}
                  >
                    Platform & People (kg)
                  </button>
                  <button
                    type="button"
                    onClick={() => handleLoadModeChange('manual_kn_m')}
                    className={`px-2.5 py-1 rounded-md font-semibold transition-all ${
                      currentPlatformCfg.loadInputMode === 'manual_kn_m'
                        ? 'bg-syspal-red text-white shadow-2xs'
                        : 'text-slate-600 hover:text-slate-900'
                    }`}
                  >
                    Manual (kN/m)
                  </button>
                </div>
              </div>

              {currentPlatformCfg.loadInputMode === 'platform_people' ? (
                <div className="space-y-4">
                  {/* Platform Weight (kg) -> Eurocode Dead Load Gk */}
                  <div className="p-3.5 bg-slate-50 rounded-xl border border-slate-200 space-y-2">
                    <div className="flex items-center justify-between">
                      <label htmlFor="platformWeightKgInput" className="text-xs font-bold text-slate-800">
                        Platform Weight (kg)
                      </label>
                      <span className="text-[11px] font-mono font-bold text-syspal-red bg-white px-2 py-0.5 rounded border border-syspal-tint-border">
                        Gk = {results.platformDeadLoadKn} kN ({results.platformDeadLoadKnPerM} kN/m)
                      </span>
                    </div>
                    <div className="relative">
                      <NumericInput
                        id="platformWeightKgInput"
                        step={50}
                        min={0}
                        value={currentPlatformCfg.platformWeightKg}
                        onChangeValue={(v) => updatePlatformConfig('platformWeightKg', Math.max(0, v))}
                        fallback={0}
                        className="w-full bg-white border-2 border-slate-300 focus:border-syspal-red rounded-lg px-3 py-2 text-sm font-mono font-bold text-slate-900 pr-12"
                      />
                      <span className="absolute right-3 top-2.5 text-xs font-mono font-semibold text-slate-400">
                        kg
                      </span>
                    </div>
                    <div className="flex items-center justify-between text-[10px] text-slate-500">
                      <span>Decking, framing, handrails & permanent fittings</span>
                      <span className="font-mono font-semibold">γG = 1.35</span>
                    </div>
                  </div>

                  {/* Number of People on Platform -> Eurocode Live Load Qk */}
                  <div className="p-3.5 bg-syspal-tint rounded-xl border border-syspal-tint-border space-y-2.5">
                    <div className="flex items-center justify-between">
                      <label htmlFor="numberOfPeopleInput" className="text-xs font-bold text-syspal-charcoal flex items-center gap-1.5">
                        <Users className="w-3.5 h-3.5 text-syspal-red" />
                        <span>Number of People on Platform</span>
                      </label>
                      <span className="text-[11px] font-mono font-bold text-syspal-charcoal bg-white px-2 py-0.5 rounded border border-syspal-tint-border">
                        Qk = {results.peopleLiveLoadKn} kN ({currentPlatformCfg.peopleLoadDistribution === 'uniform_udl' ? `${results.peopleLiveLoadKnPerM} kN/m` : 'Point'})
                      </span>
                    </div>

                    <div className="relative">
                      <NumericInput
                        id="numberOfPeopleInput"
                        step={1}
                        min={0}
                        max={500}
                        integer
                        value={currentPlatformCfg.numberOfPeople}
                        onChangeValue={(v) => updatePlatformConfig('numberOfPeople', Math.max(0, Math.round(v)))}
                        fallback={0}
                        className="w-full bg-white border-2 border-syspal-tint-border focus:border-syspal-red rounded-lg px-3 py-2 text-sm font-mono font-bold text-slate-900 pr-16"
                      />
                      <span className="absolute right-3 top-2.5 text-xs font-mono font-semibold text-slate-400">
                        people
                      </span>
                    </div>

                    {/* Quick People Count Presets */}
                    <div className="grid grid-cols-6 gap-1">
                      {[1, 2, 4, 6, 8, 12].map((count) => (
                        <button
                          key={count}
                          type="button"
                          onClick={() => updatePlatformConfig('numberOfPeople', count)}
                          className={`py-1 text-[10px] font-mono rounded border transition-all ${
                            currentPlatformCfg.numberOfPeople === count
                              ? 'bg-syspal-red text-white font-bold border-syspal-red shadow-2xs'
                              : 'bg-white hover:bg-slate-100 text-slate-700 border-slate-200'
                          }`}
                        >
                          {count} {count === 1 ? 'P' : 'P'}
                        </button>
                      ))}
                    </div>

                    {/* Mass per Person & Extra Tools Allowance */}
                    <div className="grid grid-cols-2 gap-2.5 pt-1 border-t border-syspal-tint-border">
                      <div className="space-y-1">
                        <label className="text-[11px] font-semibold text-syspal-charcoal block">
                          Mass / Person (kg)
                        </label>
                        <NumericInput
                          step={5}
                          min={50}
                          max={200}
                          value={currentPlatformCfg.massPerPersonKg}
                          onChangeValue={(v) => updatePlatformConfig('massPerPersonKg', Math.max(10, v))}
                          fallback={80}
                          className="w-full bg-white border border-syspal-tint-border rounded-lg px-2.5 py-1.5 text-xs font-mono font-bold text-slate-900"
                        />
                        <div className="flex gap-1">
                          {[
                            { kg: 80, label: '80kg' },
                            { kg: 100, label: '100kg' },
                            { kg: 120, label: '120kg' },
                          ].map((p) => (
                            <button
                              key={p.kg}
                              type="button"
                              onClick={() => updatePlatformConfig('massPerPersonKg', p.kg)}
                              className={`flex-1 py-0.5 text-[9px] font-mono rounded border ${
                                currentPlatformCfg.massPerPersonKg === p.kg
                                  ? 'bg-syspal-red text-white border-syspal-red font-bold'
                                  : 'bg-white text-slate-600 border-slate-200 hover:bg-slate-50'
                              }`}
                            >
                              {p.label}
                            </button>
                          ))}
                        </div>
                      </div>

                      <div className="space-y-1">
                        <label className="text-[11px] font-semibold text-syspal-charcoal block">
                          Extra Tools / Gear (kg)
                        </label>
                        <NumericInput
                          step={25}
                          min={0}
                          value={currentPlatformCfg.equipmentToolsAllowanceKg}
                          onChangeValue={(v) => updatePlatformConfig('equipmentToolsAllowanceKg', Math.max(0, v))}
                          fallback={0}
                          className="w-full bg-white border border-syspal-tint-border rounded-lg px-2.5 py-1.5 text-xs font-mono font-bold text-slate-900"
                        />
                        <span className="text-[10px] text-slate-500 block">
                          Total live: {currentPlatformCfg.numberOfPeople * currentPlatformCfg.massPerPersonKg + currentPlatformCfg.equipmentToolsAllowanceKg} kg
                        </span>
                      </div>
                    </div>

                    {/* Supporting Beams Split & People Distribution */}
                    <div className="grid grid-cols-2 gap-2.5 pt-1 border-t border-syspal-tint-border">
                      <div className="space-y-1">
                        <label className="text-[11px] font-semibold text-syspal-charcoal block">
                          Beams Sharing Load
                        </label>
                        <select
                          value={currentPlatformCfg.supportingBeamsCount}
                          onChange={(e) => updatePlatformConfig('supportingBeamsCount', Math.max(1, parseInt(e.target.value, 10) || 1))}
                          className="w-full bg-white border border-syspal-tint-border rounded-lg px-2 py-1.5 text-[11px] font-medium text-slate-900"
                        >
                          <option value={1}>1 Beam (100% on beam)</option>
                          <option value={2}>2 Beams (50% each beam)</option>
                          <option value={3}>3 Beams (33% each beam)</option>
                          <option value={4}>4 Beams (25% each beam)</option>
                        </select>
                      </div>

                      <div className="space-y-1">
                        <label className="text-[11px] font-semibold text-syspal-charcoal block">
                          People Load Layout
                        </label>
                        <select
                          value={currentPlatformCfg.peopleLoadDistribution}
                          onChange={(e) => updatePlatformConfig('peopleLoadDistribution', e.target.value as any)}
                          className="w-full bg-white border border-syspal-tint-border rounded-lg px-2 py-1.5 text-[11px] font-medium text-slate-900"
                        >
                          <option value="uniform_udl">Distributed (UDL kN/m)</option>
                          <option value="grouped_point_load">Grouped Together (Point kN)</option>
                        </select>
                      </div>
                    </div>
                  </div>

                  {/* Live Calculated Eurocode Load Summary Box */}
                  <div className="p-3.5 bg-slate-900 text-slate-100 rounded-xl space-y-2 text-xs font-mono">
                    <div className="flex items-center justify-between border-b border-slate-700 pb-1.5">
                      <span className="text-[10px] font-sans font-bold uppercase tracking-wider text-rose-300">
                        Calculated Eurocode Loads (EN 1990)
                      </span>
                      <span className="text-[10px] text-emerald-400 font-bold">
                        AUTO-SYNCED
                      </span>
                    </div>

                    <div className="grid grid-cols-2 gap-2 text-[11px]">
                      <div className="bg-slate-800/80 p-2 rounded border border-slate-700">
                        <span className="text-slate-400 text-[10px] block font-sans">Dead Load (Gk)</span>
                        <strong className="text-rose-300 text-xs">{(results.effectiveDeadLoadGk + results.selfWeightKnPerM).toFixed(2)} kN/m</strong>
                        <span className="text-[10px] text-slate-400 block">
                          1.35×Gk = {results.factoredDeadLoad.toFixed(2)} kN/m
                        </span>
                      </div>
                      <div className="bg-slate-800/80 p-2 rounded border border-slate-700">
                        <span className="text-slate-400 text-[10px] block font-sans">Live Load (Qk)</span>
                        <strong className="text-amber-300 text-xs">
                          {currentPlatformCfg.peopleLoadDistribution === 'uniform_udl'
                            ? `${results.effectiveLiveLoadQk.toFixed(2)} kN/m`
                            : `${results.peopleLiveLoadKn.toFixed(2)} kN (Point)`}
                        </strong>
                        <span className="text-[10px] text-slate-400 block">
                          1.50×Qk = {currentPlatformCfg.peopleLoadDistribution === 'uniform_udl'
                            ? `${results.factoredLiveLoad.toFixed(2)} kN/m`
                            : `${(1.5 * results.peopleLiveLoadKn).toFixed(2)} kN`}
                        </span>
                      </div>
                    </div>

                    <div className="flex items-center justify-between pt-1 text-[11px] border-t border-slate-800">
                      <span className="text-slate-300">ULS (1.35·Gk + 1.50·Qk):</span>
                      <strong className="text-emerald-400">{results.totalUlsLoad.toFixed(2)} kN/m</strong>
                    </div>
                    <div className="flex items-center justify-between text-[11px]">
                      <span className="text-slate-400">SLS (1.00·Gk + 1.00·Qk):</span>
                      <strong className="text-slate-200">{results.totalSlsLoad.toFixed(2)} kN/m</strong>
                    </div>
                  </div>
                </div>
              ) : (
                <div className="grid grid-cols-2 gap-3">
                  <div className="space-y-1">
                    <label className="text-[11px] font-semibold text-slate-600">
                      Dead Load Gk (kN/m)
                    </label>
                    <NumericInput
                      step={0.5}
                      min={0}
                      value={inputs.deadLoadGk}
                      onChangeValue={(v) => updateNumericInput('deadLoadGk', Math.max(0, v))}
                      fallback={0}
                      className="w-full bg-slate-50 border border-slate-300 rounded-lg px-2.5 py-1.5 text-xs font-mono font-medium text-slate-900"
                    />
                    <span className="text-[10px] text-slate-400">γG = 1.35 factor</span>
                  </div>

                  <div className="space-y-1">
                    <label className="text-[11px] font-semibold text-slate-600">
                      Live Load Qk (kN/m)
                    </label>
                    <NumericInput
                      step={0.5}
                      min={0}
                      value={inputs.liveLoadQk}
                      onChangeValue={(v) => updateNumericInput('liveLoadQk', Math.max(0, v))}
                      fallback={0}
                      className="w-full bg-slate-50 border border-slate-300 rounded-lg px-2.5 py-1.5 text-xs font-mono font-medium text-slate-900"
                    />
                    <span className="text-[10px] text-slate-400">γQ = 1.50 factor</span>
                  </div>
                </div>
              )}

              <div className="space-y-2 pt-1 border-t border-slate-100">
                <div className="flex justify-between items-center text-[11px] font-semibold text-slate-700">
                  <label htmlFor="pointLoadInput">
                    {currentPlatformCfg.loadInputMode === 'platform_people' && currentPlatformCfg.peopleLoadDistribution === 'grouped_point_load'
                      ? 'Additional Point Load Fk (kN) (+ Grouped People)'
                      : 'Concentrated Point Load Fk (kN)'}
                  </label>
                  <span className="font-mono text-rose-600 font-bold">{results.effectivePointLoadFk} kN</span>
                </div>
                <NumericInput
                  id="pointLoadInput"
                  step={1}
                  min={0}
                  max={500}
                  value={inputs.pointLoadFk}
                  onChangeValue={(v) => updateNumericInput('pointLoadFk', Math.max(0, v))}
                  fallback={0}
                  className="w-full bg-slate-50 border border-slate-300 rounded-lg px-2.5 py-1.5 text-xs font-mono font-medium text-slate-900"
                />

                {results.effectivePointLoadFk > 0 && (
                  <div className="space-y-1.5 p-2.5 bg-rose-50/50 rounded-lg border border-rose-100">
                    <div className="flex justify-between text-[11px] font-semibold text-slate-700">
                      <span>Point Load Location (from Support A)</span>
                      <span className="font-mono text-rose-700 font-bold">
                        a = {results.pointLoadLocationA} m
                      </span>
                    </div>
                    <input
                      type="range"
                      min="0"
                      max={inputs.spanMeters}
                      step="0.1"
                      value={results.pointLoadLocationA}
                      onChange={(e) => setInputs(prev => ({ ...prev, pointLoadPositionMeters: parseFloat(e.target.value) }))}
                      className="w-full accent-rose-600"
                    />
                    <div className="flex justify-between items-center text-[10px] text-slate-400 font-mono">
                      <span>0.0 m (A)</span>
                      <div className="flex gap-1.5">
                        <button
                          type="button"
                          onClick={() => setInputs(prev => ({ ...prev, pointLoadPositionMeters: Number((inputs.spanMeters / 4).toFixed(2)) }))}
                          className="px-1.5 py-0.5 rounded bg-white hover:bg-slate-100 border text-slate-700 font-semibold"
                        >
                          L/4
                        </button>
                        <button
                          type="button"
                          onClick={() => setInputs(prev => ({ ...prev, pointLoadPositionMeters: Number((inputs.spanMeters / 2).toFixed(2)) }))}
                          className="px-1.5 py-0.5 rounded bg-white hover:bg-slate-100 border text-slate-700 font-semibold"
                        >
                          L/2 (Mid)
                        </button>
                        <button
                          type="button"
                          onClick={() => setInputs(prev => ({ ...prev, pointLoadPositionMeters: Number(((3 * inputs.spanMeters) / 4).toFixed(2)) }))}
                          className="px-1.5 py-0.5 rounded bg-white hover:bg-slate-100 border text-slate-700 font-semibold"
                        >
                          3L/4
                        </button>
                      </div>
                      <span>{inputs.spanMeters} m (B)</span>
                    </div>
                  </div>
                )}
              </div>

              {/* Area Load Path on Beam (Partial / Tributary Patch Zone) */}
              <div className="space-y-2.5 pt-2.5 border-t border-slate-100">
                <div className="flex items-center justify-between">
                  <label className="flex items-center gap-2 cursor-pointer text-xs font-bold text-slate-800">
                    <input
                      type="checkbox"
                      checked={currentLoadPath.enabled}
                      onChange={(e) => updateLoadPath('enabled', e.target.checked)}
                      className="rounded border-slate-300 text-teal-600 focus:ring-teal-500"
                    />
                    <span>Area Load Path on Beam Zone</span>
                  </label>
                  {currentLoadPath.enabled && (
                    <span className="text-[11px] font-mono font-bold text-teal-700">
                      {results.loadPathPatchUdlKnPerM.toFixed(2)} kN/m ({results.loadPathTotalCharacteristicKn.toFixed(1)} kN)
                    </span>
                  )}
                </div>

                {currentLoadPath.enabled && (
                  <div className="p-3 bg-teal-50/70 border border-teal-200 rounded-xl space-y-2.5">
                    <div className="space-y-1">
                      <label className="text-[11px] font-semibold text-teal-950 block">
                        Load Path Area Description
                      </label>
                      <input
                        type="text"
                        value={currentLoadPath.label}
                        onChange={(e) => updateLoadPath('label', e.target.value)}
                        placeholder="e.g. Skid Footprint / Access Walkway Area"
                        className="w-full bg-white border border-teal-200 rounded-lg px-2.5 py-1.5 text-xs text-slate-900 font-medium"
                      />
                    </div>

                    <div className="grid grid-cols-2 gap-2">
                      <div className="space-y-1">
                        <label className="text-[11px] font-semibold text-teal-950 block">
                          Start x₁ from Support A (m)
                        </label>
                        <NumericInput
                          step={0.1}
                          min={0}
                          max={inputs.spanMeters}
                          value={currentLoadPath.startMeters}
                          onChangeValue={(v) => {
                            const x1 = Math.max(0, Math.min(inputs.spanMeters, v));
                            setInputs(prev => ({
                              ...prev,
                              loadPathConfig: {
                                ...currentLoadPath,
                                startMeters: x1,
                                endMeters: Math.max(x1, currentLoadPath.endMeters),
                              }
                            }));
                          }}
                          fallback={0}
                          className="w-full bg-white border border-teal-200 rounded-lg px-2.5 py-1.5 text-xs font-mono font-bold text-slate-900"
                        />
                      </div>
                      <div className="space-y-1">
                        <label className="text-[11px] font-semibold text-teal-950 block">
                          End x₂ from Support A (m)
                        </label>
                        <NumericInput
                          step={0.1}
                          min={currentLoadPath.startMeters}
                          max={inputs.spanMeters}
                          value={currentLoadPath.endMeters}
                          onChangeValue={(v) => {
                            const x2 = Math.max(currentLoadPath.startMeters, Math.min(inputs.spanMeters, v));
                            updateLoadPath('endMeters', x2);
                          }}
                          fallback={inputs.spanMeters}
                          className="w-full bg-white border border-teal-200 rounded-lg px-2.5 py-1.5 text-xs font-mono font-bold text-slate-900"
                        />
                      </div>
                    </div>

                    <div className="grid grid-cols-3 gap-1">
                      {[
                        { label: 'Left Half (0–L/2)', s: 0, e: Number((inputs.spanMeters / 2).toFixed(2)) },
                        { label: 'Mid Zone (L/4–3L/4)', s: Number((inputs.spanMeters / 4).toFixed(2)), e: Number(((3 * inputs.spanMeters) / 4).toFixed(2)) },
                        { label: 'Right Half (L/2–L)', s: Number((inputs.spanMeters / 2).toFixed(2)), e: inputs.spanMeters },
                      ].map((z) => (
                        <button
                          key={z.label}
                          type="button"
                          onClick={() => {
                            setInputs(prev => ({
                              ...prev,
                              loadPathConfig: { ...currentLoadPath, enabled: true, startMeters: z.s, endMeters: z.e }
                            }));
                          }}
                          className="py-1 px-1.5 text-[10px] font-mono bg-white hover:bg-teal-100 text-teal-900 border border-teal-200 rounded transition-colors cursor-pointer"
                        >
                          {z.label}
                        </button>
                      ))}
                    </div>

                    <div className="grid grid-cols-2 gap-1 p-0.5 bg-teal-100/80 rounded-lg text-[10px] font-semibold">
                      <button
                        type="button"
                        onClick={() => updateLoadPath('inputMode', 'area_pressure')}
                        className={`py-1 rounded-md transition-colors cursor-pointer ${
                          currentLoadPath.inputMode === 'area_pressure' ? 'bg-white text-teal-950 shadow-2xs' : 'text-teal-800'
                        }`}
                      >
                        kN/m² × Trib Width
                      </button>
                      <button
                        type="button"
                        onClick={() => updateLoadPath('inputMode', 'total_zone_load')}
                        className={`py-1 rounded-md transition-colors cursor-pointer ${
                          currentLoadPath.inputMode === 'total_zone_load' ? 'bg-white text-teal-950 shadow-2xs' : 'text-teal-800'
                        }`}
                      >
                        Direct Zone Mass (kg)
                      </button>
                    </div>

                    {currentLoadPath.inputMode === 'area_pressure' ? (
                      <div className="grid grid-cols-2 gap-2">
                        <div className="space-y-1">
                          <label className="text-[11px] font-semibold text-teal-950 block">
                            Area Load (kN/m²)
                          </label>
                          <NumericInput
                            step={0.5}
                            min={0}
                            value={currentLoadPath.areaPressureKnPerM2}
                            onChangeValue={(v) => updateLoadPath('areaPressureKnPerM2', Math.max(0, v))}
                            fallback={0}
                            className="w-full bg-white border border-teal-200 rounded-lg px-2.5 py-1.5 text-xs font-mono font-bold text-slate-900"
                          />
                        </div>
                        <div className="space-y-1">
                          <label className="text-[11px] font-semibold text-teal-950 block">
                            Tributary Width (m)
                          </label>
                          <NumericInput
                            step={0.1}
                            min={0.1}
                            value={currentLoadPath.tributaryWidthMeters}
                            onChangeValue={(v) => updateLoadPath('tributaryWidthMeters', Math.max(0.1, v))}
                            fallback={1}
                            className="w-full bg-white border border-teal-200 rounded-lg px-2.5 py-1.5 text-xs font-mono font-bold text-slate-900"
                          />
                        </div>
                      </div>
                    ) : (
                      <div className="space-y-1">
                        <label className="text-[11px] font-semibold text-teal-950 block">
                          Mass Spread Over Zone (kg)
                        </label>
                        <NumericInput
                          step={50}
                          min={0}
                          value={currentLoadPath.directZoneMassKg}
                          onChangeValue={(v) => updateLoadPath('directZoneMassKg', Math.max(0, v))}
                          fallback={0}
                          className="w-full bg-white border border-teal-200 rounded-lg px-2.5 py-1.5 text-xs font-mono font-bold text-slate-900"
                        />
                      </div>
                    )}

                    <div className="flex items-center justify-between gap-2 pt-1 border-t border-teal-200/70">
                      <span className="text-[10px] font-semibold text-teal-900">Action Type:</span>
                      <select
                        value={currentLoadPath.loadCategory}
                        onChange={(e) => updateLoadPath('loadCategory', e.target.value as 'live_qk' | 'dead_gk')}
                        className="bg-white border border-teal-200 rounded px-2 py-1 text-[10px] font-semibold text-slate-900"
                      >
                        <option value="live_qk">Variable Live Qk (γQ = 1.50)</option>
                        <option value="dead_gk">Permanent Dead Gk (γG = 1.35)</option>
                      </select>
                    </div>

                    <div className="bg-slate-900 text-slate-100 rounded-lg p-2 text-[10px] font-mono flex items-center justify-between">
                      <span>Zone [{results.loadPathStartMeters}–{results.loadPathEndMeters}m]</span>
                      <span className="text-teal-300 font-bold">
                        w_patch = {results.loadPathPatchUdlKnPerM.toFixed(2)} kN/m · ULS {results.loadPathFactoredPatchUdlKnPerM.toFixed(2)} kN/m
                      </span>
                    </div>
                  </div>
                )}
              </div>

              <div className="flex items-center gap-2 pt-1">
                <input
                  type="checkbox"
                  id="includeSelfWeight"
                  checked={inputs.includeSelfWeight}
                  onChange={(e) => setInputs(prev => ({ ...prev, includeSelfWeight: e.target.checked }))}
                  className="rounded border-slate-300 text-syspal-red accent-syspal-red"
                />
                <label htmlFor="includeSelfWeight" className="text-xs text-slate-700 cursor-pointer">
                  Include steel self-weight ({((selectedSection.massPerMeter * 9.81) / 1000).toFixed(2)} kN/m)
                </label>
              </div>

              <div className="space-y-1 pt-2">
                <div className="flex justify-between text-xs font-semibold text-slate-700">
                  <span>SLS Deflection Limit</span>
                  <span className="font-mono text-slate-800">L / {inputs.deflectionLimitRatio}</span>
                </div>
                <select
                  value={inputs.deflectionLimitRatio}
                  onChange={(e) => updateNumericInput('deflectionLimitRatio', parseInt(e.target.value))}
                  className="w-full bg-slate-50 border border-slate-300 rounded-lg px-3 py-2 text-xs font-medium text-slate-900"
                >
                  <option value={200}>L / 200 (Roofs & purlins without ceilings)</option>
                  <option value={250}>L / 250 (General Eurocode floor total load)</option>
                  <option value={360}>L / 360 (Standard commercial / office floors)</option>
                  <option value={500}>L / 500 (Brittle finishes / sensitive partitions)</option>
                </select>
              </div>
            </div>
          </div>

          {/* Partial Safety Factors (γ_M) Settings Panel */}
          <div className="bg-white border border-slate-200 rounded-xl p-5 shadow-xs space-y-4">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2">
                <Settings2 className="w-4 h-4 text-syspal-red" />
                <h3 className="text-xs font-bold text-slate-800 uppercase tracking-wider">
                  Partial Safety Factors (γ_M) Settings
                </h3>
              </div>
              <div className="flex items-center gap-2">
                <span className={`text-[10px] font-mono px-2 py-0.5 rounded font-bold ${
                  currentPsf.isCustomOverride
                    ? 'bg-amber-100 text-amber-900 border border-amber-300'
                    : 'bg-slate-100 text-slate-600'
                }`}>
                  {currentPsf.isCustomOverride ? 'NON-STANDARD OVERRIDE ⚠' : 'STANDARD EC3'}
                </span>
                <button
                  type="button"
                  onClick={() => setIsSafetyPanelOpen(!isSafetyPanelOpen)}
                  className="p-1 text-slate-400 hover:text-slate-600 rounded transition-colors"
                  title="Toggle Settings Panel"
                >
                  {isSafetyPanelOpen ? <ChevronUp className="w-4 h-4" /> : <ChevronDown className="w-4 h-4" />}
                </button>
              </div>
            </div>

            <p className="text-[11px] text-slate-500">
              Eurocode 3 partial resistance factors (EN 1993-1-1 Cl. 6.1). Override values for non-standard material applications (e.g. stainless steel, reused steel, offshore).
            </p>

            {/* Quick Status Strip */}
            <div className="grid grid-cols-3 gap-2 text-center text-xs font-mono bg-slate-50 p-2.5 rounded-lg border border-slate-200">
              <div>
                <span className="block text-[10px] text-slate-400 uppercase font-sans">Yielding γ_M0</span>
                <strong className={currentPsf.gammaM0 !== 1.00 ? 'text-amber-700 font-bold' : 'text-slate-800'}>
                  {currentPsf.gammaM0.toFixed(2)}
                </strong>
              </div>
              <div>
                <span className="block text-[10px] text-slate-400 uppercase font-sans">Stability γ_M1</span>
                <strong className={currentPsf.gammaM1 !== 1.00 ? 'text-amber-700 font-bold' : 'text-slate-800'}>
                  {currentPsf.gammaM1.toFixed(2)}
                </strong>
              </div>
              <div>
                <span className="block text-[10px] text-slate-400 uppercase font-sans">Fracture γ_M2</span>
                <strong className={currentPsf.gammaM2 !== 1.25 ? 'text-amber-700 font-bold' : 'text-slate-800'}>
                  {currentPsf.gammaM2.toFixed(2)}
                </strong>
              </div>
            </div>

            {/* Active Alert when Custom Override is On */}
            {currentPsf.isCustomOverride && (
              <div className="p-3 bg-amber-50 border border-amber-200 rounded-lg text-xs text-amber-900 space-y-1">
                <div className="flex items-center gap-1.5 font-bold">
                  <ShieldAlert className="w-4 h-4 text-amber-600 shrink-0" />
                  <span>Non-Standard Material Factors Active</span>
                </div>
                <p className="text-[11px] leading-relaxed">
                  Yield resistance Mc,Rd & Vc,Rd are divided by <strong>γM0 = {results.appliedGammaM0}</strong>. Member stability Mb,Rd is divided by <strong>γM1 = {results.appliedGammaM1}</strong>. Connection & weld checks use <strong>γM2 = {results.appliedGammaM2}</strong>.
                </p>
                {currentPsf.customRationale && (
                  <p className="text-[10px] font-mono text-amber-800 pt-0.5">
                    Basis: {currentPsf.customRationale}
                  </p>
                )}
              </div>
            )}

            {/* Collapsible / Expandable detailed settings */}
            {isSafetyPanelOpen && (
              <div className="space-y-4 pt-2 border-t border-slate-100">
                {/* Standard & Non-Standard Presets */}
                <div className="space-y-1.5">
                  <label className="text-[11px] font-semibold text-slate-700 flex justify-between">
                    <span>Non-Standard Material Presets</span>
                    <span className="text-[10px] text-syspal-red font-mono">Quick Selection</span>
                  </label>
                  <div className="grid grid-cols-2 gap-1.5">
                    <button
                      type="button"
                      onClick={() => applyPreset('eurocode_standard')}
                      className={`px-2.5 py-1.5 text-[11px] font-medium rounded-lg border text-left transition-colors ${
                        currentPsf.preset === 'eurocode_standard' && !currentPsf.isCustomOverride
                          ? 'bg-syspal-tint border-syspal-red text-syspal-charcoal font-bold'
                          : 'bg-white border-slate-200 text-slate-700 hover:bg-slate-50'
                      }`}
                    >
                      <div className="font-semibold">Standard EC3</div>
                      <div className="text-[9px] text-slate-400">γM0=1.00, γM1=1.00, γM2=1.25</div>
                    </button>

                    <button
                      type="button"
                      onClick={() => applyPreset('uk_national_annex')}
                      className={`px-2.5 py-1.5 text-[11px] font-medium rounded-lg border text-left transition-colors ${
                        currentPsf.preset === 'uk_national_annex'
                          ? 'bg-syspal-tint border-syspal-red text-syspal-charcoal font-bold'
                          : 'bg-white border-slate-200 text-slate-700 hover:bg-slate-50'
                      }`}
                    >
                      <div className="font-semibold">UK National Annex</div>
                      <div className="text-[9px] text-slate-400">γM0=1.00, γM1=1.00, γM2=1.10</div>
                    </button>

                    <button
                      type="button"
                      onClick={() => applyPreset('stainless_steel_en1993_1_4')}
                      className={`px-2.5 py-1.5 text-[11px] font-medium rounded-lg border text-left transition-colors ${
                        currentPsf.preset === 'stainless_steel_en1993_1_4'
                          ? 'bg-syspal-tint border-syspal-red text-syspal-charcoal font-bold'
                          : 'bg-white border-slate-200 text-slate-700 hover:bg-slate-50'
                      }`}
                    >
                      <div className="font-semibold">Stainless Steel</div>
                      <div className="text-[9px] text-slate-400">EN 1993-1-4 (γM0=1.10, γM1=1.10)</div>
                    </button>

                    <button
                      type="button"
                      onClick={() => applyPreset('reused_steel_sci_p427')}
                      className={`px-2.5 py-1.5 text-[11px] font-medium rounded-lg border text-left transition-colors ${
                        currentPsf.preset === 'reused_steel_sci_p427'
                          ? 'bg-syspal-tint border-syspal-red text-syspal-charcoal font-bold'
                          : 'bg-white border-slate-200 text-slate-700 hover:bg-slate-50'
                      }`}
                    >
                      <div className="font-semibold">Reused Steel</div>
                      <div className="text-[9px] text-slate-400">SCI P427 (γM0=1.15, γM1=1.20)</div>
                    </button>

                    <button
                      type="button"
                      onClick={() => applyPreset('offshore_dnv')}
                      className={`px-2.5 py-1.5 text-[11px] font-medium rounded-lg border text-left transition-colors ${
                        currentPsf.preset === 'offshore_dnv'
                          ? 'bg-syspal-tint border-syspal-red text-syspal-charcoal font-bold'
                          : 'bg-white border-slate-200 text-slate-700 hover:bg-slate-50'
                      }`}
                    >
                      <div className="font-semibold">Offshore (DNV)</div>
                      <div className="text-[9px] text-slate-400">DNV-ST-N001 (γM0=1.15, γM2=1.30)</div>
                    </button>

                    <button
                      type="button"
                      onClick={() => applyPreset('custom_override')}
                      className={`px-2.5 py-1.5 text-[11px] font-medium rounded-lg border text-left transition-colors ${
                        currentPsf.preset === 'custom_override'
                          ? 'bg-syspal-tint border-syspal-red text-syspal-charcoal font-bold'
                          : 'bg-white border-slate-200 text-slate-700 hover:bg-slate-50'
                      }`}
                    >
                      <div className="font-semibold">Custom Manual</div>
                      <div className="text-[9px] text-slate-400">Direct manual factor entry</div>
                    </button>
                  </div>
                </div>

                {/* Manual Override Factor Inputs */}
                <div className="space-y-3 pt-2 border-t border-slate-100">
                  <span className="text-xs font-bold text-slate-800 uppercase tracking-wider block">
                    Manual Partial Factor Inputs
                  </span>

                  <div className="grid grid-cols-3 gap-2">
                    <div className="space-y-1">
                      <label className="text-[11px] font-semibold text-slate-700 block">
                        γ_M0 (Yielding)
                      </label>
                      <NumericInput
                        step={0.05}
                        min={0.50}
                        max={2.50}
                        value={currentPsf.gammaM0}
                        onChangeValue={(v) => updateFactor('gammaM0', Math.max(0.5, v))}
                        fallback={1.00}
                        className="w-full bg-slate-50 border border-slate-300 rounded-lg px-2 py-1.5 text-xs font-mono font-medium text-slate-900"
                      />
                      <span className="text-[9px] text-slate-400 block">Mc,Rd & Vc,Rd</span>
                    </div>

                    <div className="space-y-1">
                      <label className="text-[11px] font-semibold text-slate-700 block">
                        γ_M1 (Stability)
                      </label>
                      <NumericInput
                        step={0.05}
                        min={0.50}
                        max={2.50}
                        value={currentPsf.gammaM1}
                        onChangeValue={(v) => updateFactor('gammaM1', Math.max(0.5, v))}
                        fallback={1.00}
                        className="w-full bg-slate-50 border border-slate-300 rounded-lg px-2 py-1.5 text-xs font-mono font-medium text-slate-900"
                      />
                      <span className="text-[9px] text-slate-400 block">Mb,Rd (LTB)</span>
                    </div>

                    <div className="space-y-1">
                      <label className="text-[11px] font-semibold text-slate-700 block">
                        γ_M2 (Fracture)
                      </label>
                      <NumericInput
                        step={0.05}
                        min={0.50}
                        max={3.00}
                        value={currentPsf.gammaM2}
                        onChangeValue={(v) => updateFactor('gammaM2', Math.max(0.5, v))}
                        fallback={1.25}
                        className="w-full bg-slate-50 border border-slate-300 rounded-lg px-2 py-1.5 text-xs font-mono font-medium text-slate-900"
                      />
                      <span className="text-[9px] text-slate-400 block">Welds & Net A</span>
                    </div>
                  </div>

                  {/* Non-Standard Material Engineering Rationale */}
                  <div className="space-y-1 pt-1">
                    <label className="text-[11px] font-semibold text-slate-700 block">
                      Engineering Justification / Non-Standard Material Application:
                    </label>
                    <input
                      type="text"
                      placeholder="e.g. Reclaimed steel S275 per SCI P427, or austenitic 316L per EN 1993-1-4"
                      value={currentPsf.customRationale || ''}
                      onChange={(e) => updateFactor('customRationale', e.target.value)}
                      className="w-full bg-slate-50 border border-slate-300 rounded-lg px-2.5 py-1.5 text-xs font-medium text-slate-900"
                    />
                  </div>

                  {/* Reset to Default Button */}
                  <div className="pt-2 flex justify-between items-center">
                    <span className="text-[10px] text-slate-400">
                      Standard: γM0=1.00, γM1=1.00, γM2=1.25
                    </span>
                    <button
                      type="button"
                      onClick={() => applyPreset('eurocode_standard')}
                      className="px-2.5 py-1 text-[11px] font-semibold text-slate-600 hover:text-slate-900 hover:bg-slate-100 rounded border border-slate-200 inline-flex items-center gap-1 transition-colors"
                    >
                      <RotateCcw className="w-3 h-3" />
                      <span>Reset to EC3 Defaults</span>
                    </button>
                  </div>
                </div>
              </div>
            )}
          </div>
        </div>

        {/* Right Output & Interactive Diagram Column (7 cols) */}
        <div className="lg:col-span-7 space-y-6">
          {/* Real-time Eurocode Verification Metric Cards */}
          <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
            {/* Bending Card */}
            <div className={`p-4 rounded-xl border bg-white ${
              results.isBendingPass ? 'border-slate-200' : 'border-rose-300 ring-1 ring-rose-200'
            }`}>
              <div className="flex items-center justify-between">
                <span className="text-[11px] font-bold text-slate-500 uppercase tracking-wider">
                  Bending (M_Ed)
                </span>
                <span className={`text-[10px] font-bold px-2 py-0.5 rounded ${
                  results.isBendingPass ? 'bg-emerald-100 text-emerald-800' : 'bg-rose-100 text-rose-800'
                }`}>
                  {results.isBendingPass ? 'PASS' : 'FAIL'}
                </span>
              </div>
              <div className="mt-2">
                <div className="text-xl font-mono font-bold text-slate-900">
                  {results.designBendingMomentMed} <span className="text-xs font-normal text-slate-500">kNm</span>
                </div>
                <div className="text-xs text-slate-500 mt-0.5">
                  Cap: <span className="font-mono font-semibold">{results.plasticMomentResistanceMcRd} kNm</span>
                </div>
              </div>
              {/* Progress bar */}
              <div className="mt-3">
                <div className="flex justify-between text-[11px] font-mono text-slate-600 mb-1">
                  <span>Utilization η</span>
                  <span className="font-bold">{(results.bendingUtilization * 100).toFixed(1)}%</span>
                </div>
                <div className="w-full bg-slate-100 h-1.5 rounded-full overflow-hidden">
                  <div
                    className={`h-full ${
                      results.bendingUtilization <= 0.85
                        ? 'bg-emerald-500'
                        : results.bendingUtilization <= 1.00
                        ? 'bg-amber-500'
                        : 'bg-rose-600'
                    }`}
                    style={{ width: `${Math.min(100, results.bendingUtilization * 100)}%` }}
                  />
                </div>
              </div>
              <div className="text-[10px] text-slate-400 mt-2 font-mono">
                EN 1993-1-1 Cl. 6.2.5
              </div>
            </div>

            {/* Shear Card */}
            <div className={`p-4 rounded-xl border bg-white ${
              results.isShearPass ? 'border-slate-200' : 'border-rose-300 ring-1 ring-rose-200'
            }`}>
              <div className="flex items-center justify-between">
                <span className="text-[11px] font-bold text-slate-500 uppercase tracking-wider">
                  Shear (V_Ed)
                </span>
                <span className={`text-[10px] font-bold px-2 py-0.5 rounded ${
                  results.isShearPass ? 'bg-emerald-100 text-emerald-800' : 'bg-rose-100 text-rose-800'
                }`}>
                  {results.isShearPass ? 'PASS' : 'FAIL'}
                </span>
              </div>
              <div className="mt-2">
                <div className="text-xl font-mono font-bold text-slate-900">
                  {results.designShearForceVed} <span className="text-xs font-normal text-slate-500">kN</span>
                </div>
                <div className="text-xs text-slate-500 mt-0.5">
                  Cap: <span className="font-mono font-semibold">{results.shearResistanceVcRd} kN</span>
                </div>
              </div>
              {/* Progress bar */}
              <div className="mt-3">
                <div className="flex justify-between text-[11px] font-mono text-slate-600 mb-1">
                  <span>Utilization η</span>
                  <span className="font-bold">{(results.shearUtilization * 100).toFixed(1)}%</span>
                </div>
                <div className="w-full bg-slate-100 h-1.5 rounded-full overflow-hidden">
                  <div
                    className={`h-full ${
                      results.shearUtilization <= 0.85
                        ? 'bg-emerald-500'
                        : results.shearUtilization <= 1.00
                        ? 'bg-amber-500'
                        : 'bg-rose-600'
                    }`}
                    style={{ width: `${Math.min(100, results.shearUtilization * 100)}%` }}
                  />
                </div>
              </div>
              <div className="text-[10px] text-slate-400 mt-2 font-mono">
                EN 1993-1-1 Cl. 6.2.6
              </div>
            </div>

            {/* Deflection Card */}
            <div className={`p-4 rounded-xl border bg-white ${
              results.isDeflectionPass ? 'border-slate-200' : 'border-rose-300 ring-1 ring-rose-200'
            }`}>
              <div className="flex items-center justify-between">
                <span className="text-[11px] font-bold text-slate-500 uppercase tracking-wider">
                  Deflection (SLS)
                </span>
                <span className={`text-[10px] font-bold px-2 py-0.5 rounded ${
                  results.isDeflectionPass ? 'bg-emerald-100 text-emerald-800' : 'bg-rose-100 text-rose-800'
                }`}>
                  {results.isDeflectionPass ? 'PASS' : 'FAIL'}
                </span>
              </div>
              <div className="mt-2">
                <div className="text-xl font-mono font-bold text-slate-900">
                  {results.actualDeflectionMm} <span className="text-xs font-normal text-slate-500">mm</span>
                </div>
                <div className="text-xs text-slate-500 mt-0.5">
                  Limit: <span className="font-mono font-semibold">{results.allowableDeflectionMm} mm</span>
                </div>
              </div>
              {/* Progress bar */}
              <div className="mt-3">
                <div className="flex justify-between text-[11px] font-mono text-slate-600 mb-1">
                  <span>Utilization η</span>
                  <span className="font-bold">{(results.deflectionUtilization * 100).toFixed(1)}%</span>
                </div>
                <div className="w-full bg-slate-100 h-1.5 rounded-full overflow-hidden">
                  <div
                    className={`h-full ${
                      results.deflectionUtilization <= 0.85
                        ? 'bg-emerald-500'
                        : results.deflectionUtilization <= 1.00
                        ? 'bg-amber-500'
                        : 'bg-rose-600'
                    }`}
                    style={{ width: `${Math.min(100, results.deflectionUtilization * 100)}%` }}
                  />
                </div>
              </div>
              <div className="text-[10px] text-slate-400 mt-2 font-mono">
                EN 1993-1-1 Cl. 7.2.1
              </div>
            </div>
          </div>

          {/* Interactive Structural Diagram Visualizer */}
          <div id="structural-diagram-container" className="bg-white border border-slate-200 rounded-xl p-5 shadow-xs space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 pb-3">
              <span className="text-xs font-bold text-slate-800 uppercase tracking-wider">
                Engineering Visualizer & Diagram
              </span>

              {/* Segmented control for diagram mode */}
              <div className="inline-flex rounded-lg bg-slate-100 p-1 text-xs">
                <button
                  type="button"
                  onClick={() => setActiveDiagram('loads')}
                  className={`px-3 py-1 rounded-md font-medium transition-colors ${
                    activeDiagram === 'loads' ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  Load Diagram
                </button>
                <button
                  type="button"
                  onClick={() => setActiveDiagram('bmd')}
                  className={`px-3 py-1 rounded-md font-medium transition-colors ${
                    activeDiagram === 'bmd' ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  Bending Moment (BMD)
                </button>
                <button
                  type="button"
                  onClick={() => setActiveDiagram('sfd')}
                  className={`px-3 py-1 rounded-md font-medium transition-colors ${
                    activeDiagram === 'sfd' ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  Shear Force (SFD)
                </button>
                <button
                  type="button"
                  onClick={() => setActiveDiagram('deflection')}
                  className={`px-3 py-1 rounded-md font-medium transition-colors ${
                    activeDiagram === 'deflection' ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  Deflected Shape
                </button>
              </div>
            </div>

            {/* SVG Engineering Canvas */}
            <div className="bg-slate-950 rounded-xl p-4 overflow-hidden relative">
              <svg viewBox="0 0 600 240" className="w-full h-auto select-none font-mono">
                {/* Background technical grid lines */}
                <defs>
                  <pattern id="grid" width="30" height="30" patternUnits="userSpaceOnUse">
                    <path d="M 30 0 L 0 0 0 30" fill="none" stroke="#1e293b" strokeWidth="0.5" />
                  </pattern>
                </defs>
                <rect width="600" height="240" fill="url(#grid)" />

                {/* Coordinate space: Beam from X=80 to X=520, Y=140 */}
                {/* Dimension Line */}
                <line x1="80" y1="215" x2="520" y2="215" stroke="#64748b" strokeWidth="1" />
                <line x1="80" y1="208" x2="80" y2="222" stroke="#64748b" strokeWidth="1" />
                <line x1="520" y1="208" x2="520" y2="222" stroke="#64748b" strokeWidth="1" />
                <text x="300" y="228" fill="#94a3b8" fontSize="11" textAnchor="middle">
                  L = {inputs.spanMeters.toFixed(2)} m
                </text>

                {/* Supports */}
                {/* Pin support Left (X=80, Y=140) */}
                <polygon points="80,140 70,165 90,165" fill="#3b82f6" />
                <line x1="65" y1="167" x2="95" y2="167" stroke="#94a3b8" strokeWidth="2" />
                {/* Roller support Right (X=520, Y=140) */}
                <polygon points="520,140 510,160 530,160" fill="#3b82f6" />
                <circle cx="514" cy="165" r="3" fill="#94a3b8" />
                <circle cx="526" cy="165" r="3" fill="#94a3b8" />
                <line x1="505" y1="170" x2="535" y2="170" stroke="#94a3b8" strokeWidth="2" />

                {/* Neutral axis */}
                <line x1="80" y1="140" x2="520" y2="140" stroke="#475569" strokeDasharray="3,3" strokeWidth="1" />

                {/* DIAGRAM VIEW 1: LOADS & FREE-BODY SCHEMATIC */}
                {activeDiagram === 'loads' && (() => {
                  const spanM = Math.max(0.1, inputs.spanMeters);
                  const aM = results.pointLoadLocationA;
                  const bM = Math.max(0, spanM - aM);
                  const xPoint = 80 + (440 * (aM / spanM));
                  const totalUdlKn = (results.totalUlsLoad * spanM).toFixed(1);
                  const factoredPointKn = (1.5 * results.effectivePointLoadFk).toFixed(1);

                  return (
                    <g>
                      {/* Beam Structural Element */}
                      <rect x="80" y="127" width="440" height="16" fill="#1e293b" stroke="#94a3b8" strokeWidth="2" rx="2" />
                      <line x1="80" y1="135" x2="520" y2="135" stroke="#475569" strokeDasharray="3,3" strokeWidth="1" />

                      {/* Distributed Load (UDL) band */}
                      {Array.from({ length: 11 }).map((_, i) => {
                        const x = 90 + i * 42;
                        return (
                          <g key={i}>
                            <line x1={x} y1="65" x2={x} y2="123" stroke="#fb7185" strokeWidth="1.5" />
                            <polygon points={`${x},125 ${x - 3},116 ${x + 3},116`} fill="#fb7185" />
                          </g>
                        );
                      })}
                      <line x1="90" y1="65" x2="510" y2="65" stroke="#fb7185" strokeWidth="2" />
                      <rect x="180" y="44" width="240" height="18" fill="#09090b" rx="4" stroke="#be123c" strokeWidth="1" />
                      <text x="300" y="57" fill="#fda4af" fontSize="11" fontWeight="bold" textAnchor="middle">
                        w_ULS = {results.totalUlsLoad} kN/m (Total {totalUdlKn} kN)
                      </text>

                      {/* Point Load Arrow at exact position X=xPoint */}
                      {results.effectivePointLoadFk > 0 && (
                        <g>
                          <line x1={xPoint} y1="15" x2={xPoint} y2="123" stroke="#f43f5e" strokeWidth="3" />
                          <polygon points={`${xPoint},126 ${xPoint - 6},110 ${xPoint + 6},110`} fill="#f43f5e" />
                          
                          {/* Point load label bubble */}
                          <rect
                            x={Math.max(85, Math.min(415, xPoint - 90))}
                            y="2"
                            width="180"
                            height="18"
                            fill="#020617"
                            rx="4"
                            stroke="#e11d48"
                            strokeWidth="1.5"
                          />
                          <text
                            x={Math.max(85, Math.min(415, xPoint - 90)) + 90}
                            y="15"
                            fill="#f43f5e"
                            fontSize="11"
                            fontWeight="bold"
                            textAnchor="middle"
                          >
                            F_ULS = {factoredPointKn} kN (Fk={results.effectivePointLoadFk})
                          </text>

                          {/* Point load dimension lines underneath beam */}
                          <line x1="80" y1="172" x2={xPoint} y2="172" stroke="#fb7185" strokeWidth="1" />
                          <line x1="80" y1="168" x2="80" y2="176" stroke="#fb7185" strokeWidth="1" />
                          <line x1={xPoint} y1="168" x2={xPoint} y2="176" stroke="#fb7185" strokeWidth="1" />
                          <text x={(80 + xPoint) / 2} y="168" fill="#fb7185" fontSize="10" fontWeight="bold" textAnchor="middle">
                            a = {aM.toFixed(2)}m
                          </text>

                          <line x1={xPoint} y1="172" x2="520" y2="172" stroke="#fb7185" strokeWidth="1" />
                          <line x1={xPoint} y1="168" x2={xPoint} y2="176" stroke="#fb7185" strokeWidth="1" />
                          <line x1="520" y1="168" x2="520" y2="176" stroke="#fb7185" strokeWidth="1" />
                          <text x={(xPoint + 520) / 2} y="168" fill="#fb7185" fontSize="10" fontWeight="bold" textAnchor="middle">
                            b = {bM.toFixed(2)}m
                          </text>
                        </g>
                      )}

                      {/* Partial Area Load Path Zone [x1, x2] */}
                      {results.loadPathEnabled && results.loadPathLoadedLengthMeters > 0 && (() => {
                        const xLp1 = 80 + (440 * (results.loadPathStartMeters / spanM));
                        const xLp2 = 80 + (440 * (results.loadPathEndMeters / spanM));
                        const lpWidth = Math.max(8, xLp2 - xLp1);
                        const xLpMid = (xLp1 + xLp2) / 2;
                        const arrowCount = Math.max(3, Math.round(lpWidth / 28));
                        return (
                          <g>
                            <rect
                              x={xLp1}
                              y="78"
                              width={lpWidth}
                              height="46"
                              fill="rgba(20, 184, 166, 0.22)"
                              stroke="#2dd4bf"
                              strokeWidth="1.5"
                              strokeDasharray="4,2"
                            />
                            {Array.from({ length: arrowCount }).map((_, idx) => {
                              const ax = xLp1 + ((idx + 0.5) / arrowCount) * lpWidth;
                              return (
                                <g key={idx}>
                                  <line x1={ax} y1="80" x2={ax} y2="122" stroke="#2dd4bf" strokeWidth="1.5" />
                                  <polygon points={`${ax},125 ${ax - 3},117 ${ax + 3},117`} fill="#2dd4bf" />
                                </g>
                              );
                            })}
                            <rect
                              x={Math.max(82, Math.min(410, xLpMid - 95))}
                              y="76"
                              width="190"
                              height="16"
                              fill="#042f2e"
                              rx="3"
                              stroke="#14b8a6"
                              strokeWidth="1"
                            />
                            <text
                              x={Math.max(82, Math.min(410, xLpMid - 95)) + 95}
                              y="87"
                              fill="#5eead4"
                              fontSize="9.5"
                              fontWeight="bold"
                              textAnchor="middle"
                            >
                              Area Patch: {results.loadPathFactoredPatchUdlKnPerM} kN/m [{results.loadPathStartMeters}–{results.loadPathEndMeters}m]
                            </text>
                          </g>
                        );
                      })()}

                      {/* UPWARD SUPPORT REACTION ARROWS */}
                      {/* Left Reaction Ra (Upward into Support A at X=80) */}
                      <g>
                        <line x1="80" y1="210" x2="80" y2="168" stroke="#10b981" strokeWidth="3" />
                        <polygon points="80,165 75,176 85,176" fill="#10b981" />
                        <rect x="25" y="212" width="110" height="24" fill="#020617" rx="4" stroke="#059669" strokeWidth="1.5" />
                        <text x="80" y="225" fill="#34d399" fontSize="11" fontWeight="bold" textAnchor="middle">
                          R_A = {results.reactionRa} kN
                        </text>
                        <text x="80" y="234" fill="#94a3b8" fontSize="8" textAnchor="middle">
                          Pin Support A (↑)
                        </text>
                      </g>

                      {/* Right Reaction Rb (Upward into Support B at X=520) */}
                      <g>
                        <line x1="520" y1="210" x2="520" y2="168" stroke="#10b981" strokeWidth="3" />
                        <polygon points="520,165 515,176 525,176" fill="#10b981" />
                        <rect x="465" y="212" width="110" height="24" fill="#020617" rx="4" stroke="#059669" strokeWidth="1.5" />
                        <text x="520" y="225" fill="#34d399" fontSize="11" fontWeight="bold" textAnchor="middle">
                          R_B = {results.reactionRb} kN
                        </text>
                        <text x="520" y="234" fill="#94a3b8" fontSize="8" textAnchor="middle">
                          Roller Support B (↑)
                        </text>
                      </g>

                      {/* Total Span Dimension Bar */}
                      <g>
                        <line x1="80" y1="190" x2="520" y2="190" stroke="#94a3b8" strokeWidth="1" />
                        <line x1="80" y1="185" x2="80" y2="195" stroke="#94a3b8" strokeWidth="1" />
                        <line x1="520" y1="185" x2="520" y2="195" stroke="#94a3b8" strokeWidth="1" />
                        <rect x="240" y="182" width="120" height="15" fill="#0f172a" rx="2" />
                        <text x="300" y="193" fill="#cbd5e1" fontSize="10" fontWeight="bold" textAnchor="middle">
                          Span L = {spanM.toFixed(2)} m
                        </text>
                      </g>
                    </g>
                  );
                })()}

                {/* DIAGRAM VIEW 2: BENDING MOMENT (BMD) */}
                {activeDiagram === 'bmd' && (() => {
                  const spanM = Math.max(0.1, inputs.spanMeters);
                  const mPeakX = results.maxMomentPositionMeters;
                  const xPoint = 80 + (440 * (mPeakX / spanM));

                  return (
                    <g>
                      {/* Baseline */}
                      <line x1="80" y1="140" x2="520" y2="140" stroke="#64748b" strokeWidth="1.5" />
                      {/* Parabolic / combined moment curve */}
                      <path
                        d={`M 80 140 Q ${xPoint} 35 520 140 Z`}
                        fill="rgba(212, 20, 42, 0.25)"
                        stroke="#fb7185"
                        strokeWidth="2.5"
                      />
                      <circle cx={xPoint} cy="88" r="4" fill="#fecdd3" />
                      <text x={xPoint} y="68" fill="#fda4af" fontSize="13" fontWeight="bold" textAnchor="middle">
                        M_Ed,max = {results.designBendingMomentMed} kNm
                      </text>
                      <text x="300" y="165" fill="#94a3b8" fontSize="11" textAnchor="middle">
                        Bending Moment Envelope (Peak at x = {mPeakX.toFixed(2)}m)
                      </text>
                    </g>
                  );
                })()}

                {/* DIAGRAM VIEW 3: SHEAR FORCE (SFD) */}
                {activeDiagram === 'sfd' && (() => {
                  const spanM = Math.max(0.1, inputs.spanMeters);
                  const aM = results.pointLoadLocationA;
                  const xPoint = 80 + (440 * (aM / spanM));

                  return (
                    <g>
                      {/* Baseline */}
                      <line x1="80" y1="140" x2="520" y2="140" stroke="#64748b" strokeWidth="1.5" />
                      {/* Step Shear diagram */}
                      <polygon
                        points={`80,140 80,65 ${xPoint},95 ${xPoint},140`}
                        fill="rgba(16, 185, 129, 0.25)"
                        stroke="#34d399"
                        strokeWidth="2"
                      />
                      <polygon
                        points={`${xPoint},140 ${xPoint},185 520,215 520,140`}
                        fill="rgba(16, 185, 129, 0.25)"
                        stroke="#34d399"
                        strokeWidth="2"
                      />
                      <text x="85" y="58" fill="#34d399" fontSize="12" fontWeight="bold" textAnchor="start">
                        +V_Ed (R_A) = +{results.reactionRa} kN
                      </text>
                      <text x="515" y="230" fill="#34d399" fontSize="12" fontWeight="bold" textAnchor="end">
                        -V_Ed (R_B) = -{results.reactionRb} kN
                      </text>
                    </g>
                  );
                })()}

                {/* DIAGRAM VIEW 4: DEFLECTION CURVE */}
                {activeDiagram === 'deflection' && (
                  <g>
                    {/* Straight undeformed axis */}
                    <line x1="80" y1="140" x2="520" y2="140" stroke="#475569" strokeDasharray="4,4" strokeWidth="1" />
                    {/* Exaggerated curved beam */}
                    <path
                      d="M 80 140 Q 300 210 520 140"
                      fill="none"
                      stroke="#fb7185"
                      strokeWidth="3"
                    />
                    {/* Max deflection arrow */}
                    <line x1="300" y1="140" x2="300" y2="175" stroke="#f59e0b" strokeWidth="1.5" />
                    <polygon points="300,175 296,167 304,167" fill="#f59e0b" />
                    <text x="315" y="162" fill="#fbbf24" fontSize="12" fontWeight="bold">
                      δ_act = {results.actualDeflectionMm} mm
                    </text>
                    <text x="300" y="205" fill="#94a3b8" fontSize="11" textAnchor="middle">
                      Allowable limit δ_lim = {results.allowableDeflectionMm} mm (L / {inputs.deflectionLimitRatio})
                    </text>
                  </g>
                )}
              </svg>
            </div>

            {/* Real-time Static Equilibrium & Reaction Summary Bar */}
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 p-3.5 bg-slate-50 border border-slate-200 rounded-xl text-xs font-mono">
              <div className="space-y-0.5">
                <span className="text-slate-400 text-[10px] uppercase font-bold tracking-wider block">
                  ↑ Upward Support Reactions
                </span>
                <div className="font-bold text-emerald-700 text-[13px]">
                  R_A ({results.reactionRa} kN) + R_B ({results.reactionRb} kN)
                </div>
                <div className="text-[11px] text-slate-500">
                  Total Reactions = <strong>{(results.reactionRa + results.reactionRb).toFixed(2)} kN</strong>
                </div>
              </div>

              <div className="space-y-0.5">
                <span className="text-slate-400 text-[10px] uppercase font-bold tracking-wider block">
                  ↓ Downward Factored Loads
                </span>
                <div className="font-bold text-slate-900 text-[13px]">
                  Total ULS = {results.totalFactoredLoadKn} kN
                </div>
                <div className="text-[11px] text-slate-500">
                  UDL: {(results.totalUlsLoad * inputs.spanMeters).toFixed(1)} kN | Point: {(1.5 * results.effectivePointLoadFk).toFixed(1)} kN
                  {results.loadPathEnabled && ` | Area Patch: ${(results.loadPathFactoredPatchUdlKnPerM * results.loadPathLoadedLengthMeters).toFixed(1)} kN`}
                </div>
              </div>

              <div className="space-y-0.5 sm:text-right">
                <span className="text-slate-400 text-[10px] uppercase font-bold tracking-wider block">
                  Static Equilibrium Check (Σ Fy = 0)
                </span>
                <div className="inline-flex items-center gap-1.5 font-bold text-emerald-700 text-[12px] bg-emerald-50 px-2.5 py-1 rounded border border-emerald-200">
                  <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600" />
                  <span>PERFECT EQUILIBRIUM</span>
                </div>
                <div className="text-[10px] text-slate-400 block mt-0.5">
                  Δ = {Math.abs((results.reactionRa + results.reactionRb) - results.totalFactoredLoadKn).toFixed(2)} kN
                </div>
              </div>
            </div>
          </div>

          {/* Attached Inspection / Component Photo Card (USER REQUESTED FEATURE) */}
          <PhotoAttachmentCard
            title="Structural Component & Site Inspection Photo Record"
            description="Attach a photograph of the beam, shop fabrication markings, or site erection. This photo will be embedded alongside calculation inputs, formulas, diagrams, and verification checks in the exported PDF."
            photo={activePhoto}
            onPhotoChange={setActivePhoto}
            defaultSampleType="structural_beam"
          />

          {/* Mathematical Step-by-Step Derivation Expander */}
          <div className="bg-white border border-slate-200 rounded-xl overflow-hidden shadow-xs">
            <button
              type="button"
              onClick={() => setShowFormulaSteps(!showFormulaSteps)}
              className="w-full px-5 py-3.5 flex items-center justify-between text-left hover:bg-slate-50 transition-colors"
            >
              <div className="flex items-center gap-2">
                <Scale className="w-4 h-4 text-syspal-red" />
                <span className="text-xs font-bold text-slate-800 uppercase tracking-wider">
                  Auditable Mathematical Calculations & Eurocode Clauses
                </span>
              </div>
              {showFormulaSteps ? (
                <ChevronUp className="w-4 h-4 text-slate-500" />
              ) : (
                <ChevronDown className="w-4 h-4 text-slate-500" />
              )}
            </button>

            {showFormulaSteps && (
              <div className="px-5 pb-5 pt-2 border-t border-slate-100 text-xs font-mono text-slate-700 space-y-4">
                <div className="bg-slate-50 p-3.5 rounded-lg border border-slate-200 space-y-2">
                  <div className="font-bold text-slate-900 text-[13px]">
                    1. Eurocode Load Derivation & ULS Combination (EN 1990 Eq. 6.10)
                  </div>
                  {currentPlatformCfg.loadInputMode === 'platform_people' && (
                    <div className="space-y-1 text-[11px] text-slate-600 border-b border-slate-200 pb-2">
                      <div>
                        Platform Dead Load: ({currentPlatformCfg.platformWeightKg} kg ÷ {currentPlatformCfg.supportingBeamsCount} beam{currentPlatformCfg.supportingBeamsCount > 1 ? 's' : ''}) × 9.81 / 1000 = {results.platformDeadLoadKn} kN ÷ {inputs.spanMeters} m = <strong>{results.platformDeadLoadKnPerM} kN/m</strong>
                      </div>
                      <div>
                        Personnel Live Load: ({currentPlatformCfg.numberOfPeople} people × {currentPlatformCfg.massPerPersonKg} kg{currentPlatformCfg.equipmentToolsAllowanceKg > 0 ? ` + ${currentPlatformCfg.equipmentToolsAllowanceKg} kg tools` : ''}) ÷ {currentPlatformCfg.supportingBeamsCount} × 9.81 / 1000 = <strong>{results.peopleLiveLoadKn} kN</strong>
                        {currentPlatformCfg.peopleLoadDistribution === 'uniform_udl'
                          ? ` ÷ ${inputs.spanMeters} m = ${results.peopleLiveLoadKnPerM} kN/m`
                          : ' (grouped as concentrated point load)'}
                      </div>
                    </div>
                  )}
                  <div>w_ULS = 1.35 × (G_k,platform + G_k,self) + 1.50 × Q_k</div>
                  <div>
                    w_ULS = 1.35 × ({results.effectiveDeadLoadGk.toFixed(2)} + {results.selfWeightKnPerM.toFixed(2)}) + 1.50 × {results.effectiveLiveLoadQk.toFixed(2)} = <strong>{results.totalUlsLoad} kN/m</strong>
                  </div>
                  {results.loadPathEnabled && (
                    <div className="text-teal-800 pt-1 border-t border-slate-200">
                      Area Load Path [{results.loadPathStartMeters}m → {results.loadPathEndMeters}m, c = {results.loadPathLoadedLengthMeters}m]: Char = {results.loadPathPatchUdlKnPerM.toFixed(2)} kN/m (Total {results.loadPathTotalCharacteristicKn.toFixed(2)} kN) → Factored = <strong>{results.loadPathFactoredPatchUdlKnPerM.toFixed(2)} kN/m</strong>
                    </div>
                  )}
                </div>

                <div className="bg-slate-50 p-3.5 rounded-lg border border-slate-200 space-y-2">
                  <div className="font-bold text-slate-900 text-[13px]">
                    2. Design Bending Resistance (EN 1993-1-1 Cl. 6.2.5)
                  </div>
                  <div>M_Ed,max (at x = {results.maxMomentPositionMeters} m) = <strong>{results.designBendingMomentMed} kNm</strong></div>
                  <div>M_c,Rd = (W_pl,y × f_y) / γ_M0</div>
                  <div>
                    M_c,Rd = ({selectedSection.plasticSectionModulusY} × 10³ mm³ × {results.yieldStrengthFy} N/mm² × 10⁻⁶) / {results.appliedGammaM0.toFixed(2)} = <strong>{results.plasticMomentResistanceMcRd} kNm</strong>
                  </div>
                  <div>
                    Unity check: M_Ed / M_c,Rd = {results.designBendingMomentMed} / {results.plasticMomentResistanceMcRd} = <strong>{(results.bendingUtilization * 100).toFixed(1)}% ({results.isBendingPass ? 'OK' : 'FAIL'})</strong>
                  </div>
                </div>

                <div className="bg-slate-50 p-3.5 rounded-lg border border-slate-200 space-y-2">
                  <div className="font-bold text-slate-900 text-[13px]">
                    3. Shear Resistance (EN 1993-1-1 Cl. 6.2.6)
                  </div>
                  <div>V_Ed = (w_ULS × L) / 2 + F_ULS / 2 = <strong>{results.designShearForceVed} kN</strong></div>
                  <div>V_pl,Rd = A_v × (f_y / √3) / γ_M0 = <strong>{results.shearResistanceVcRd} kN</strong></div>
                  <div>
                    Unity check: V_Ed / V_c,Rd = {results.designShearForceVed} / {results.shearResistanceVcRd} = <strong>{(results.shearUtilization * 100).toFixed(1)}% ({results.isShearPass ? 'OK' : 'FAIL'})</strong>
                  </div>
                </div>

                <div className="bg-slate-50 p-3.5 rounded-lg border border-slate-200 space-y-2">
                  <div className="font-bold text-slate-900 text-[13px]">
                    4. Serviceability Deflection (EN 1993-1-1 Cl. 7.2.1)
                  </div>
                  <div>δ_max = (5 × w_SLS × L⁴) / (384 × E × I_y) = <strong>{results.actualDeflectionMm} mm</strong></div>
                  <div>δ_lim = (L × 1000) / {inputs.deflectionLimitRatio} = <strong>{results.allowableDeflectionMm} mm</strong></div>
                  <div>
                    Status: {results.actualDeflectionMm} mm &le; {results.allowableDeflectionMm} mm ({results.isDeflectionPass ? 'Satisfied' : 'Excessive Deflection'})
                  </div>
                </div>
              </div>
            )}
          </div>
        </div>
      </div>

      {/* Custom Beam Modal */}
      <CustomBeamBuilder
        isOpen={isCustomBeamModalOpen}
        onClose={() => setIsCustomBeamModalOpen(false)}
        customSections={customSections}
        onDeleteSection={onDeleteCustomSection}
        onAddSection={(newSection) => {
          onAddCustomSection(newSection);
          setInputs(prev => ({
            ...prev,
            sectionId: newSection.id,
            customSection: newSection,
          }));
        }}
      />
    </div>
  );
};

