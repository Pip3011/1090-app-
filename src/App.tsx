import React, { useState } from 'react';
import {
  FileText,
  Printer,
  Compass,
  Layers,
  Anchor,
  BookOpen,
  ShieldCheck,
  Download,
  Box,
  Laptop,
  FileDown,
  ChevronDown
} from 'lucide-react';
import {
  ProjectMetadata,
  StructuralInputs,
  LiftingInputs,
  SteelSection,
  AttachedPhoto,
  AccessPlatform3DInputs,
} from './types';
import { STANDARD_SECTIONS } from './data/steelSections';
import {
  determineExecutionClass,
  calculateStructuralBeam,
  calculateSafeLifting
} from './utils/calculations';
import { calculateAccessPlatform3D } from './utils/platform3dCalculations';
import {
  exportStructuralPdf,
  exportLiftingPdf,
  exportDocumentationPdf,
  exportCompleteDossierPdf,
  exportSolidWorksPdf,
  exportGuidePdf,
  exportEurocodeLibraryPdf,
  exportPlatform3DPdf
} from './utils/pdfExport';
import { WalkthroughGuide } from './components/WalkthroughGuide';
import { StructuralCalculator } from './components/StructuralCalculator';
import { LiftingCalculator } from './components/LiftingCalculator';
import { Platform3DCalculator } from './components/Platform3DCalculator';
import { EN1090Documentation } from './components/EN1090Documentation';
import { EurocodeLibraryViewer } from './components/EurocodeLibraryViewer';
import { DownloadAppModal } from './components/DownloadAppModal';
import { SolidWorksIntegration } from './components/SolidWorksIntegration';
import { useOnlineStatus } from './hooks/usePWAInstall';

export default function App() {
  const [activeTab, setActiveTab] = useState<'walkthrough' | 'structural' | 'lifting' | 'platform3d' | 'compliance' | 'solidworks' | 'library'>('walkthrough');
  const [isDownloadModalOpen, setIsDownloadModalOpen] = useState(false);
  const [isPdfMenuOpen, setIsPdfMenuOpen] = useState(false);
  const [isExportingPdf, setIsExportingPdf] = useState(false);
  const isOnline = useOnlineStatus();

  // Photo attachments for calculations and reports (USER REQUESTED FEATURE)
  const [structuralPhoto, setStructuralPhoto] = useState<AttachedPhoto | null>(null);
  const [liftingPhoto, setLiftingPhoto] = useState<AttachedPhoto | null>(null);
  const [compliancePhoto, setCompliancePhoto] = useState<AttachedPhoto | null>(null);

  // Project Metadata State
  const [metadata, setMetadata] = useState<ProjectMetadata>({
    projectName: 'Commercial Distribution Centre Frame',
    projectNumber: 'PRJ-2026-1090',
    clientName: 'Apex Logistics Infrastructure',
    fabricatorName: 'EuroSteel Engineering Works Ltd',
    responsibleWeldingCoordinator: 'John Davies (IWE / RWC)',
    fpcCertificateNumber: '0086-CPR-654321',
    notifiedBodyNumber: '0086',
    consequenceClass: 'CC2',
    serviceCategory: 'SC1',
    productionCategory: 'PC2',
    executionClass: 'EXC2',
    executionStandard: 'EN 1090-2:2018',
    declarationDate: '2026-10-15',
    componentMark: 'BM-101',
    intendedUse: 'Load-bearing roof and floor framing steelwork',
    signatoryName: 'John Davies',
    signatoryRole: 'Responsible Welding Coordinator (ISO 14731 / RWC)',
    signatoryCompany: 'EuroSteel Engineering Works Ltd',
    signatoryRegistrationNo: 'IWE-UK-4892',
    signatureDate: '2026-10-15',
    signatureDataUrl: '',
    isDocumentSigned: false,
  });

  // Custom User Beams Library (e.g. SHS 200 x 200 x 5)
  const [customSections, setCustomSections] = useState<SteelSection[]>([
    {
      id: 'custom-shs-200-200-5',
      designation: 'SHS 200 × 200 × 5.0 (User Profile)',
      category: 'SHS',
      depth: 200,
      width: 200,
      webThickness: 5.0,
      flangeThickness: 5.0,
      massPerMeter: 30.1,
      area: 38.4,
      secondMomentOfAreaY: 2473,
      plasticSectionModulusY: 285,
      elasticSectionModulusY: 247,
    },
  ]);

  const handleAddCustomSection = (newSec: SteelSection) => {
    setCustomSections(prev => [newSec, ...prev.filter(s => s.id !== newSec.id)]);
  };

  const handleDeleteCustomSection = (id: string) => {
    setCustomSections(prev => prev.filter(s => s.id !== id));
  };

  // Structural Calculation Inputs
  const [structuralInputs, setStructuralInputs] = useState<StructuralInputs>({
    sectionId: 'ub-406-178-54',
    customSection: STANDARD_SECTIONS[0],
    steelGrade: 'S355',
    spanMeters: 6.0,
    deadLoadGk: 4.5,
    liveLoadQk: 6.0,
    pointLoadFk: 0,
    includeSelfWeight: true,
    deflectionLimitRatio: 360,
    lateralRestraint: 'continuous',
    partialSafetyFactors: {
      gammaM0: 1.00,
      gammaM1: 1.00,
      gammaM2: 1.25,
      isCustomOverride: false,
      preset: 'eurocode_standard',
      customRationale: 'Standard Eurocode 3 recommended values per EN 1993-1-1 Cl. 6.1.',
    },
    platformLoadConfig: {
      loadInputMode: 'platform_people',
      platformWeightKg: 1500,
      numberOfPeople: 6,
      massPerPersonKg: 100,
      equipmentToolsAllowanceKg: 0,
      supportingBeamsCount: 1,
      peopleLoadDistribution: 'uniform_udl',
    },
  });

  // Lifting Calculation Inputs
  const [liftingInputs, setLiftingInputs] = useState<LiftingInputs>({
    riggingMethod: 'crane_slings_only',
    tareWeightKg: 2400,
    riggingAccessoryWeightKg: 120,
    dynamicAmplificationFactor: 1.20,
    centerOfGravityFactor: 1.15,
    consequenceFactor: 1.30,
    slingConfiguration: '2-leg',
    slingAngleToVerticalDeg: 30,
    slingMaterial: 'polyester_webbing',
    numberOfSlings: 2,
    userSlingWllTonnes: 5.0,
    slingLengthMeters: 3.0,
    pickupPointsSpacingMeters: 3.5,
    hitchType: 'choker',
    useLengthToDeriveAngle: true,
    // Lifting Beam with Wrapped Slings (USER REQUESTED FEATURE)
    liftingBeamConfig: {
      beamSpanMeters: 4.0,
      beamSectionId: 'ub-305-165-40',
      beamSectionDesignation: 'UB 305 × 165 × 40',
      beamSteelGrade: 'S355',
      beamSelfWeightKg: 161,
      topSuspensionType: 'central_hook',
      topBridleAngleDeg: 30,
      slingSpacingAcrossBeamMeters: 2.5,
      slingAngleToVerticalDeg: 25,
      slingDropHeightMeters: 1.8,
      slingSpacingOnItemMeters: 2.0,
      autoCalculateAngleFromGeometry: false,
      hitchOnBeam: 'choked_wrap',
      hitchOnItem: 'choked_wrap',
      itemType: 'structural_vessel',
      itemDiameterOrWidthMm: 500,
      itemLengthMeters: 4.5,
      edgeProtectionBeam: 'softeners_fitted',
      edgeProtectionItem: 'softeners_fitted',
    },
    forkliftRatedCapacityTonnes: 5.0,
    forkliftStandardLoadCenterMm: 500,
    actualLoadCenterMm: 750,
    forkliftAttachment: 'tines_slung',
    pickupLocationFromCoGMm: 0,
    fltGroundCondition: 'smooth_concrete',
    padEyeQuantity: 2,
    padEyeSteelGrade: 'S355',
    lugThicknessMm: 20,
    lugHoleDiameterMm: 28,
    lugHoleRadiusMm: 45,
    lugHeightFromBaseMm: 75,
    lugWeldLengthMm: 120,
    lugWeldThroatMm: 8,
    shackleWllTonnes: 4.75,
  });

  // Dynamically update Execution Class whenever CC, SC, or PC changes
  React.useEffect(() => {
    const { executionClass } = determineExecutionClass(
      metadata.consequenceClass,
      metadata.serviceCategory,
      metadata.productionCategory
    );
    if (metadata.executionClass !== executionClass) {
      setMetadata(prev => ({ ...prev, executionClass }));
    }
  }, [metadata.consequenceClass, metadata.serviceCategory, metadata.productionCategory, metadata.executionClass]);

  // 3D 4-Post Access Platform & Stairway Inputs
  const [platform3dInputs, setPlatform3dInputs] = useState<AccessPlatform3DInputs>({
    platformLengthMeters: 4.5,
    platformDepthMeters: 2.5,
    platformHeightMeters: 2.4,
    legsQuantity: 4,
    perimeterBeamSectionId: 'ub-254-146-31',
    columnSectionId: 'shs-150-150-6',
    steelGrade: 'S355',
    useCustomMaterial: false,
    customMaterial: {
      name: 'Aluminum 6082-T6 (EN AW-6082)',
      fyMpa: 250,
      fuMpa: 295,
      eModulusGpa: 70,
      densityKgPerM3: 2700,
      gammaM0: 1.10,
      gammaM1: 1.10,
      isStainlessOrAlloy: true,
    },
    deckPlateMassKgPerM2: 35,
    numberOfPeople: 4,
    massPerPersonKg: 100,
    extraUniformLiveLoadKnPerM2: 0.5,
    stairPlacement: 'right_end',
    stairEdgeAlignment: 'center',
    includeTopLanding: true,
    topLandingLengthMeters: 1.0,
    landingSupportType: 'two_support_legs',
    stairFlightDirection: 'straight',
    stairWidthMeters: 1.0,
    stairAngleDeg: 38,
    handrailHeightMeters: 1.10,
    includeHandrails: true,
    deflectionLimitRatio: 360,
    baseSupportType: 'bolted_baseplates',
    cornerCapacityKg: 3500,
    remoteMass: {
      enabled: true,
      label: 'Pump & Valve Skid',
      massKg: 650,
      positionXMeters: 1.5,
      positionZMeters: 1.8,
      footprintXMeters: 0.9,
      footprintZMeters: 0.8,
      loadCategory: 'dead_gk',
    },
  });

  // Real-time calculations
  const structuralResults = calculateStructuralBeam(structuralInputs, customSections);
  const liftingResults = calculateSafeLifting(liftingInputs, {
    gammaM0: structuralInputs.partialSafetyFactors?.gammaM0,
    gammaM2: structuralInputs.partialSafetyFactors?.gammaM2
  });
  const platform3dResults = calculateAccessPlatform3D(platform3dInputs, customSections);

  // Quick Preset Handler
  const handleApplyPreset = (presetKey: 'mezzanine' | 'crane_girder' | 'canopy') => {
    if (presetKey === 'mezzanine') {
      setMetadata(prev => ({
        ...prev,
        projectName: 'Heavy Industrial Mezzanine Platform',
        projectNumber: 'MEZZ-2026-08',
        consequenceClass: 'CC2',
        serviceCategory: 'SC1',
        productionCategory: 'PC2',
        componentMark: 'MB-01',
      }));
      setStructuralInputs({
        sectionId: 'ub-406-178-54',
        customSection: STANDARD_SECTIONS[0],
        steelGrade: 'S355',
        spanMeters: 6.5,
        deadLoadGk: 5.0,
        liveLoadQk: 7.5,
        pointLoadFk: 0,
        includeSelfWeight: true,
        deflectionLimitRatio: 360,
        lateralRestraint: 'continuous',
        platformLoadConfig: {
          loadInputMode: 'platform_people',
          platformWeightKg: 2500,
          numberOfPeople: 12,
          massPerPersonKg: 100,
          equipmentToolsAllowanceKg: 250,
          supportingBeamsCount: 1,
          peopleLoadDistribution: 'uniform_udl',
        },
      });
      setLiftingInputs(prev => ({
        ...prev,
        tareWeightKg: 2800,
        slingConfiguration: '2-leg',
        slingAngleToVerticalDeg: 30,
        lugThicknessMm: 20,
        lugHoleDiameterMm: 30,
        lugHoleRadiusMm: 50,
        lugWeldThroatMm: 8,
      }));
    } else if (presetKey === 'crane_girder') {
      setMetadata(prev => ({
        ...prev,
        projectName: 'Overhead Gantry Crane Runway Girder',
        projectNumber: 'CRN-2026-44',
        consequenceClass: 'CC2',
        serviceCategory: 'SC2',
        productionCategory: 'PC2',
        componentMark: 'CG-01',
      }));
      setStructuralInputs({
        sectionId: 'ub-457-191-67',
        customSection: STANDARD_SECTIONS[0],
        steelGrade: 'S355',
        spanMeters: 7.5,
        deadLoadGk: 6.0,
        liveLoadQk: 12.0,
        pointLoadFk: 35.0,
        includeSelfWeight: true,
        deflectionLimitRatio: 500,
        lateralRestraint: 'intermediate_halves',
        platformLoadConfig: {
          loadInputMode: 'manual_kn_m',
          platformWeightKg: 4500,
          numberOfPeople: 2,
          massPerPersonKg: 100,
          equipmentToolsAllowanceKg: 0,
          supportingBeamsCount: 1,
          peopleLoadDistribution: 'uniform_udl',
        },
      });
      setLiftingInputs(prev => ({
        ...prev,
        tareWeightKg: 4600,
        dynamicAmplificationFactor: 1.30,
        centerOfGravityFactor: 1.20,
        slingConfiguration: '4-leg',
        slingAngleToVerticalDeg: 35,
        lugThicknessMm: 25,
        lugHoleDiameterMm: 35,
        lugHoleRadiusMm: 60,
        lugWeldThroatMm: 10,
        shackleWllTonnes: 6.5,
      }));
    } else if (presetKey === 'canopy') {
      setMetadata(prev => ({
        ...prev,
        projectName: 'External Canopy Cantilever Roof',
        projectNumber: 'CNP-2026-02',
        consequenceClass: 'CC1',
        serviceCategory: 'SC1',
        productionCategory: 'PC1',
        componentMark: 'CP-12',
      }));
      setStructuralInputs({
        sectionId: 'ub-203-133-25',
        customSection: STANDARD_SECTIONS[0],
        steelGrade: 'S275',
        spanMeters: 4.0,
        deadLoadGk: 1.5,
        liveLoadQk: 1.8,
        pointLoadFk: 0,
        includeSelfWeight: true,
        deflectionLimitRatio: 250,
        lateralRestraint: 'ends_only',
        platformLoadConfig: {
          loadInputMode: 'platform_people',
          platformWeightKg: 600,
          numberOfPeople: 4,
          massPerPersonKg: 100,
          equipmentToolsAllowanceKg: 0,
          supportingBeamsCount: 1,
          peopleLoadDistribution: 'uniform_udl',
        },
      });
      setLiftingInputs(prev => ({
        ...prev,
        tareWeightKg: 850,
        slingConfiguration: '2-leg',
        slingAngleToVerticalDeg: 25,
        lugThicknessMm: 12,
        lugHoleDiameterMm: 22,
        lugHoleRadiusMm: 35,
        lugWeldThroatMm: 6,
        shackleWllTonnes: 3.25,
      }));
    }
  };

  return (
    <div className="min-h-screen bg-slate-50 text-slate-800 flex flex-col font-sans">
      {/* 3-ZONE TOP BAR CONTRACT */}
      <header className="bg-white border-b border-slate-200 px-6 py-4 flex items-center justify-between gap-8 no-print sticky top-0 z-40">
        {/* Zone 1: Single text element wordmark */}
        <a
          href="#/"
          onClick={(e) => { e.preventDefault(); setActiveTab('walkthrough'); }}
          className="text-lg font-bold tracking-tight text-slate-900 whitespace-nowrap shrink-0 inline-flex items-center gap-2"
        >
          <span className="text-indigo-900 font-extrabold">EuroStruct 1090</span>
          <span className="text-xs text-slate-500 font-normal hidden sm:inline">· Eurocode & Lifting Suite</span>
        </a>

        {/* Zone 2: 4–5 single-line clean text navigation links */}
        <nav className="hidden md:flex items-center gap-6 text-xs font-semibold text-slate-600">
          <button
            type="button"
            onClick={() => setActiveTab('walkthrough')}
            className={`whitespace-nowrap shrink-0 transition-colors ${
              activeTab === 'walkthrough' ? 'text-indigo-950 font-bold border-b-2 border-indigo-900 pb-0.5' : 'hover:text-slate-900'
            }`}
          >
            Information Guide
          </button>
          <button
            type="button"
            onClick={() => setActiveTab('structural')}
            className={`whitespace-nowrap shrink-0 transition-colors ${
              activeTab === 'structural' ? 'text-indigo-950 font-bold border-b-2 border-indigo-900 pb-0.5' : 'hover:text-slate-900'
            }`}
          >
            Structural Calcs
          </button>
          <button
            type="button"
            onClick={() => setActiveTab('lifting')}
            className={`whitespace-nowrap shrink-0 transition-colors ${
              activeTab === 'lifting' ? 'text-indigo-950 font-bold border-b-2 border-indigo-900 pb-0.5' : 'hover:text-slate-900'
            }`}
          >
            Safe Lifting
          </button>
          <button
            type="button"
            onClick={() => setActiveTab('platform3d')}
            className={`whitespace-nowrap shrink-0 transition-colors ${
              activeTab === 'platform3d' ? 'text-indigo-950 font-bold border-b-2 border-indigo-900 pb-0.5' : 'hover:text-slate-900'
            }`}
          >
            3D Platform
          </button>
          <button
            type="button"
            onClick={() => setActiveTab('compliance')}
            className={`whitespace-nowrap shrink-0 transition-colors ${
              activeTab === 'compliance' ? 'text-indigo-950 font-bold border-b-2 border-indigo-900 pb-0.5' : 'hover:text-slate-900'
            }`}
          >
            1090 Documentation
          </button>
          <button
            type="button"
            onClick={() => setActiveTab('solidworks')}
            className={`whitespace-nowrap shrink-0 transition-colors inline-flex items-center gap-1.5 ${
              activeTab === 'solidworks' ? 'text-rose-700 font-bold border-b-2 border-rose-600 pb-0.5' : 'hover:text-rose-700'
            }`}
          >
            <Box className="w-3.5 h-3.5 text-rose-600" />
            <span>SolidWorks CAD</span>
          </button>
          <button
            type="button"
            onClick={() => setActiveTab('library')}
            className={`whitespace-nowrap shrink-0 transition-colors ${
              activeTab === 'library' ? 'text-indigo-950 font-bold border-b-2 border-indigo-900 pb-0.5' : 'hover:text-slate-900'
            }`}
          >
            Eurocode Library
          </button>
        </nav>

        {/* Zone 3: Actions */}
        <div className="flex items-center gap-2.5 shrink-0 relative">
          {/* Global Export PDF Dropdown (USER REQUESTED FEATURE) */}
          <div className="relative">
            <button
              type="button"
              onClick={() => setIsPdfMenuOpen(!isPdfMenuOpen)}
              disabled={isExportingPdf}
              className="px-3.5 py-2 text-xs font-bold text-white bg-indigo-900 hover:bg-indigo-800 border border-indigo-700 rounded-lg transition-colors whitespace-nowrap shrink-0 inline-flex items-center gap-1.5 shadow-xs cursor-pointer disabled:opacity-50"
              title="Export calculations, diagrams, and photos to certified PDF reports"
            >
              <FileDown className="w-3.5 h-3.5 text-indigo-300" />
              <span>{isExportingPdf ? 'Exporting PDF...' : 'Export to PDF'}</span>
              <ChevronDown className={`w-3.5 h-3.5 text-indigo-300 transition-transform ${isPdfMenuOpen ? 'rotate-180' : ''}`} />
            </button>

            {isPdfMenuOpen && (
              <div
                className="absolute right-0 mt-2 w-72 bg-white rounded-xl shadow-xl border border-slate-200 py-2 z-50 animate-in fade-in zoom-in-95 duration-100"
                onClick={(e) => e.stopPropagation()}
              >
                <div className="px-3 py-1.5 border-b border-slate-100">
                  <span className="text-[10px] font-bold uppercase tracking-wider text-slate-400 block">
                    Certified PDF Export Suite
                  </span>
                  <span className="text-xs font-semibold text-slate-700">
                    Includes inputs, formulas, diagrams & photos
                  </span>
                </div>

                <div className="py-1 text-xs">
                  <button
                    type="button"
                    onClick={async () => {
                      setIsPdfMenuOpen(false);
                      setIsExportingPdf(true);
                      try {
                        if (activeTab === 'structural') {
                          await exportStructuralPdf({ inputs: structuralInputs, results: structuralResults, customSections, metadata, photo: structuralPhoto });
                        } else if (activeTab === 'lifting') {
                          await exportLiftingPdf({ inputs: liftingInputs, results: liftingResults, metadata, photo: liftingPhoto });
                        } else if (activeTab === 'platform3d') {
                          await exportPlatform3DPdf({ inputs: platform3dInputs, results: platform3dResults, customSections, metadata });
                        } else if (activeTab === 'compliance') {
                          await exportCompleteDossierPdf({ metadata, structuralInputs, structuralResults, liftingInputs, liftingResults, customSections, structuralPhoto, liftingPhoto, compliancePhoto });
                        } else if (activeTab === 'solidworks') {
                          await exportSolidWorksPdf({ structuralInputs, liftingInputs, metadata, structuralResults, liftingResults, customSections });
                        } else if (activeTab === 'library') {
                          await exportEurocodeLibraryPdf();
                        } else {
                          await exportGuidePdf(metadata);
                        }
                      } finally {
                        setIsExportingPdf(false);
                      }
                    }}
                    className="w-full text-left px-3.5 py-2 hover:bg-indigo-50 text-indigo-950 font-bold flex items-center justify-between transition-colors"
                  >
                    <span className="flex items-center gap-2">
                      <FileDown className="w-4 h-4 text-indigo-600" />
                      <span>Export Current Page ({activeTab.toUpperCase()})</span>
                    </span>
                    <span className="text-[10px] bg-indigo-100 text-indigo-800 px-1.5 py-0.5 rounded font-mono">Active</span>
                  </button>

                  <div className="h-px bg-slate-100 my-1" />

                  <button
                    type="button"
                    onClick={async () => {
                      setIsPdfMenuOpen(false);
                      setIsExportingPdf(true);
                      try {
                        await exportStructuralPdf({ inputs: structuralInputs, results: structuralResults, customSections, metadata, photo: structuralPhoto });
                      } finally {
                        setIsExportingPdf(false);
                      }
                    }}
                    className="w-full text-left px-3.5 py-2 hover:bg-slate-50 text-slate-800 flex items-center gap-2 transition-colors"
                  >
                    <Layers className="w-4 h-4 text-slate-500" />
                    <span>Structural Calculation Report (PDF)</span>
                  </button>

                  <button
                    type="button"
                    onClick={async () => {
                      setIsPdfMenuOpen(false);
                      setIsExportingPdf(true);
                      try {
                        await exportLiftingPdf({ inputs: liftingInputs, results: liftingResults, metadata, photo: liftingPhoto });
                      } finally {
                        setIsExportingPdf(false);
                      }
                    }}
                    className="w-full text-left px-3.5 py-2 hover:bg-slate-50 text-slate-800 flex items-center gap-2 transition-colors"
                  >
                    <Anchor className="w-4 h-4 text-slate-500" />
                    <span>Safe Lifting & Rigging Plan (PDF)</span>
                  </button>

                  <button
                    type="button"
                    onClick={async () => {
                      setIsPdfMenuOpen(false);
                      setIsExportingPdf(true);
                      try {
                        await exportPlatform3DPdf({ inputs: platform3dInputs, results: platform3dResults, customSections, metadata });
                      } finally {
                        setIsExportingPdf(false);
                      }
                    }}
                    className="w-full text-left px-3.5 py-2 hover:bg-slate-50 text-slate-800 flex items-center gap-2 transition-colors"
                  >
                    <Box className="w-4 h-4 text-indigo-600" />
                    <span>3D Access Platform Report (PDF)</span>
                  </button>

                  <button
                    type="button"
                    onClick={async () => {
                      setIsPdfMenuOpen(false);
                      setIsExportingPdf(true);
                      try {
                        await exportCompleteDossierPdf({ metadata, structuralInputs, structuralResults, liftingInputs, liftingResults, customSections, structuralPhoto, liftingPhoto, compliancePhoto });
                      } finally {
                        setIsExportingPdf(false);
                      }
                    }}
                    className="w-full text-left px-3.5 py-2 hover:bg-slate-50 text-slate-800 flex items-center gap-2 transition-colors"
                  >
                    <FileText className="w-4 h-4 text-slate-500" />
                    <span>Complete 5-Doc Compliance Dossier (PDF)</span>
                  </button>

                  <button
                    type="button"
                    onClick={async () => {
                      setIsPdfMenuOpen(false);
                      setIsExportingPdf(true);
                      try {
                        await exportSolidWorksPdf({ structuralInputs, liftingInputs, metadata, structuralResults, liftingResults, customSections });
                      } finally {
                        setIsExportingPdf(false);
                      }
                    }}
                    className="w-full text-left px-3.5 py-2 hover:bg-slate-50 text-slate-800 flex items-center gap-2 transition-colors"
                  >
                    <Box className="w-4 h-4 text-rose-500" />
                    <span>SolidWorks CAD & Equations Spec (PDF)</span>
                  </button>

                  <button
                    type="button"
                    onClick={async () => {
                      setIsPdfMenuOpen(false);
                      setIsExportingPdf(true);
                      try {
                        await exportEurocodeLibraryPdf();
                      } finally {
                        setIsExportingPdf(false);
                      }
                    }}
                    className="w-full text-left px-3.5 py-2 hover:bg-slate-50 text-slate-800 flex items-center gap-2 transition-colors"
                  >
                    <BookOpen className="w-4 h-4 text-slate-500" />
                    <span>Eurocode Reference Standards (PDF)</span>
                  </button>
                </div>
              </div>
            )}
          </div>

          <button
            type="button"
            onClick={() => setIsDownloadModalOpen(true)}
            className="px-3.5 py-2 text-xs font-bold text-white bg-indigo-950 hover:bg-indigo-900 border border-indigo-800 rounded-lg transition-colors whitespace-nowrap shrink-0 inline-flex items-center gap-1.5 shadow-xs"
            title="Open on Any PC · Install as Desktop Application"
          >
            <Laptop className="w-3.5 h-3.5 text-indigo-400" />
            <span className="hidden sm:inline">Open on Any PC</span>
          </button>
          <button
            type="button"
            onClick={() => {
              setActiveTab('compliance');
              setTimeout(() => window.print(), 100);
            }}
            className="px-3.5 py-2 text-xs font-semibold text-slate-700 bg-slate-100 hover:bg-slate-200 border border-slate-200 rounded-lg transition-colors whitespace-nowrap shrink-0 shadow-xs inline-flex items-center gap-1.5"
          >
            <Printer className="w-3.5 h-3.5 text-slate-600" />
            <span className="hidden sm:inline">Print</span>
          </button>
        </div>
      </header>

      {/* Offline Alert Strip if disconnected */}
      {!isOnline && (
        <div className="bg-amber-600 text-white text-xs font-semibold py-2 px-6 text-center no-print flex items-center justify-center gap-2 shadow-sm">
          <span className="w-2 h-2 rounded-full bg-white animate-pulse"></span>
          <span>Offline Mode Active: All Eurocode structural calculations, beam libraries, and document generation continue to operate 100% offline.</span>
        </div>
      )}

      {/* Mobile Tab Navigation */}
      <div className="md:hidden bg-white border-b border-slate-200 px-4 py-2 flex items-center justify-between overflow-x-auto gap-3 text-xs font-semibold no-print">
        <button
          type="button"
          onClick={() => setActiveTab('walkthrough')}
          className={`whitespace-nowrap py-1 ${activeTab === 'walkthrough' ? 'text-indigo-900 font-bold' : 'text-slate-600'}`}
        >
          Guide
        </button>
        <button
          type="button"
          onClick={() => setActiveTab('structural')}
          className={`whitespace-nowrap py-1 ${activeTab === 'structural' ? 'text-indigo-900 font-bold' : 'text-slate-600'}`}
        >
          Structural
        </button>
        <button
          type="button"
          onClick={() => setActiveTab('lifting')}
          className={`whitespace-nowrap py-1 ${activeTab === 'lifting' ? 'text-indigo-900 font-bold' : 'text-slate-600'}`}
        >
          Lifting
        </button>
        <button
          type="button"
          onClick={() => setActiveTab('platform3d')}
          className={`whitespace-nowrap py-1 ${activeTab === 'platform3d' ? 'text-indigo-900 font-bold' : 'text-slate-600'}`}
        >
          3D Platform
        </button>
        <button
          type="button"
          onClick={() => setActiveTab('compliance')}
          className={`whitespace-nowrap py-1 ${activeTab === 'compliance' ? 'text-indigo-900 font-bold' : 'text-slate-600'}`}
        >
          1090 Dossier
        </button>
        <button
          type="button"
          onClick={() => setActiveTab('solidworks')}
          className={`whitespace-nowrap py-1 ${activeTab === 'solidworks' ? 'text-rose-700 font-bold' : 'text-slate-600'}`}
        >
          SolidWorks
        </button>
        <button
          type="button"
          onClick={() => setActiveTab('library')}
          className={`whitespace-nowrap py-1 ${activeTab === 'library' ? 'text-indigo-900 font-bold' : 'text-slate-600'}`}
        >
          Library
        </button>
      </div>

      {/* Main Content Area */}
      <main className="flex-1 max-w-7xl w-full mx-auto p-4 sm:p-6 lg:p-8">
        {activeTab === 'walkthrough' && (
          <WalkthroughGuide
            metadata={metadata}
            setMetadata={setMetadata}
            structuralInputs={structuralInputs}
            setStructuralInputs={setStructuralInputs}
            liftingInputs={liftingInputs}
            setLiftingInputs={setLiftingInputs}
            onNavigateToTab={(tab) => setActiveTab(tab)}
            onApplyPreset={handleApplyPreset}
          />
        )}

        {activeTab === 'structural' && (
          <StructuralCalculator
            inputs={structuralInputs}
            setInputs={setStructuralInputs}
            results={structuralResults}
            customSections={customSections}
            onAddCustomSection={handleAddCustomSection}
            onDeleteCustomSection={handleDeleteCustomSection}
            metadata={metadata}
            photo={structuralPhoto}
            onPhotoChange={setStructuralPhoto}
          />
        )}

        {activeTab === 'lifting' && (
          <LiftingCalculator
            inputs={liftingInputs}
            setInputs={setLiftingInputs}
            results={liftingResults}
            onOpenSolidWorks={() => setActiveTab('solidworks')}
            metadata={metadata}
            photo={liftingPhoto}
            onPhotoChange={setLiftingPhoto}
          />
        )}

        {activeTab === 'platform3d' && (
          <Platform3DCalculator
            inputs={platform3dInputs}
            setInputs={setPlatform3dInputs}
            results={platform3dResults}
            customSections={customSections}
            onAddCustomSection={handleAddCustomSection}
            onDeleteCustomSection={handleDeleteCustomSection}
            metadata={metadata}
            onExportPdf={() => exportPlatform3DPdf({ inputs: platform3dInputs, results: platform3dResults, customSections, metadata })}
          />
        )}

        {activeTab === 'compliance' && (
          <EN1090Documentation
            metadata={metadata}
            setMetadata={setMetadata}
            structuralInputs={structuralInputs}
            structuralResults={structuralResults}
            liftingInputs={liftingInputs}
            liftingResults={liftingResults}
            photo={compliancePhoto}
            onPhotoChange={setCompliancePhoto}
          />
        )}

        {activeTab === 'solidworks' && (
          <SolidWorksIntegration
            structuralInputs={structuralInputs}
            liftingInputs={liftingInputs}
            metadata={metadata}
            structuralResults={structuralResults}
            liftingResults={liftingResults}
            customSections={customSections}
            onNavigateToTab={(tab) => setActiveTab(tab)}
          />
        )}

        {activeTab === 'library' && (
          <EurocodeLibraryViewer />
        )}
      </main>

      {/* Minimal Footer */}
      <footer className="bg-white border-t border-slate-200 py-6 px-6 text-center text-xs text-slate-500 no-print mt-12">
        <div className="max-w-7xl mx-auto flex flex-col sm:flex-row items-center justify-between gap-3">
          <div className="flex items-center gap-2">
            <span className="font-semibold text-slate-700">EuroStruct 1090</span>
            <span aria-hidden="true">·</span>
            <span>Compliance with EN 1090-1, EN 1090-2, EN 1993-1-1, and EN 13155</span>
          </div>
          <div className="text-slate-400">
            Certified calculation formulas for European & UK structural steel fabrication
          </div>
        </div>
      </footer>

      {/* Downloadable Interface Modal */}
      <DownloadAppModal
        isOpen={isDownloadModalOpen}
        onClose={() => setIsDownloadModalOpen(false)}
        metadata={metadata}
        structuralInputs={structuralInputs}
        structuralResults={structuralResults}
        liftingInputs={liftingInputs}
        liftingResults={liftingResults}
        customSections={customSections}
      />
    </div>
  );
}
