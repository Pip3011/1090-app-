import React, { useMemo, useState } from 'react';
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
  ChevronDown,
  Flame,
  Monitor,
  Sun,
  Moon
} from 'lucide-react';
import {
  ProjectMetadata,
  StructuralInputs,
  LiftingInputs,
  SteelSection,
  AttachedPhoto,
  AccessPlatform3DInputs,
  SavedCustomMaterial,
  SketchPlatformInputs,
} from './types';
import { STANDARD_SECTIONS } from './data/steelSections';
import {
  determineExecutionClass,
  calculateStructuralBeam,
  calculateSafeLifting
} from './utils/calculations';
import { calculateAccessPlatform3D } from './utils/platform3dCalculations';
import {
  applyDrawnTopFrameToPlatform3D,
  calculateSketchPlatform,
  convertPlatform3DToSketchInputs,
  createDefaultSketchPlatformInputs,
} from './utils/sketchFrameCalculations';
import { createDefaultWeldMappingConfig } from './utils/weldMappingHelpers';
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
import {
  exportPlatform3DWordReport,
  exportStructuralWordReport,
  exportLiftingWordReport,
  exportCompleteEngineeringWordReport,
} from './utils/wordReportExport';
import { WalkthroughGuide } from './components/WalkthroughGuide';
import { StructuralCalculator } from './components/StructuralCalculator';
import { LiftingCalculator } from './components/LiftingCalculator';
import { Platform3DCalculator } from './components/Platform3DCalculator';
import { FrameSketch3DCalculator } from './components/FrameSketch3DCalculator';
import { EN1090Documentation } from './components/EN1090Documentation';
import { EurocodeLibraryViewer } from './components/EurocodeLibraryViewer';
import { DownloadAppModal } from './components/DownloadAppModal';
import { SolidWorksIntegration } from './components/SolidWorksIntegration';
import { MaterialLibrary } from './components/MaterialLibrary';
import { useOnlineStatus } from './hooks/usePWAInstall';
import { useThemeMode, ThemeMode } from './hooks/useThemeMode';

const DEFAULT_CUSTOM_SECTIONS: SteelSection[] = [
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
];

const DEFAULT_SAVED_MATERIALS: SavedCustomMaterial[] = [
  {
    id: 'mat-alu-6082-t6',
    name: 'Aluminum 6082-T6 (EN AW-6082)',
    fyMpa: 250,
    fuMpa: 295,
    eModulusGpa: 70,
    densityKgPerM3: 2700,
    gammaM0: 1.10,
    gammaM1: 1.10,
    isStainlessOrAlloy: true,
    createdAt: '2026-10-15',
    source: 'Default Template',
  },
];

function loadStoredJson<T>(key: string, fallback: T): T {
  if (typeof window === 'undefined') return fallback;
  try {
    const raw = window.localStorage.getItem(key);
    if (!raw) return fallback;
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? (parsed as T) : fallback;
  } catch {
    return fallback;
  }
}

export default function App() {
  const [activeTab, setActiveTab] = useState<'walkthrough' | 'structural' | 'lifting' | 'platform3d' | 'sketch3d' | 'compliance' | 'solidworks' | 'materials' | 'library'>('walkthrough');
  const [isDownloadModalOpen, setIsDownloadModalOpen] = useState(false);
  const [isPdfMenuOpen, setIsPdfMenuOpen] = useState(false);
  const [isExportingPdf, setIsExportingPdf] = useState(false);
  const [isExportingWord, setIsExportingWord] = useState(false);
  const isOnline = useOnlineStatus();
  const { themeMode, setThemeMode, resolvedTheme } = useThemeMode();

  // Photo attachments for calculations and reports (USER REQUESTED FEATURE)
  const [structuralPhoto, setStructuralPhoto] = useState<AttachedPhoto | null>(null);
  const [liftingPhoto, setLiftingPhoto] = useState<AttachedPhoto | null>(null);
  const [compliancePhoto, setCompliancePhoto] = useState<AttachedPhoto | null>(null);

  // Project Metadata State
  const [metadata, setMetadata] = useState<ProjectMetadata>({
    projectName: 'SYSPAL Stainless Access Platform & Frame',
    projectNumber: 'PRJ-2026-1090',
    clientName: 'SYSPAL Process & Hygiene Solutions',
    fabricatorName: 'SYSPAL Ltd',
    responsibleWeldingCoordinator: 'Neil Biggs (IWE / RWC)',
    fpcCertificateNumber: '0086-CPR-654321',
    notifiedBodyNumber: '0086',
    consequenceClass: 'CC2',
    serviceCategory: 'SC1',
    productionCategory: 'PC2',
    executionClass: 'EXC2',
    executionStandard: 'EN 1090-2:2018',
    declarationDate: '2026-10-15',
    componentMark: 'SYS-PF-101',
    intendedUse: 'Load-bearing hygienic stainless & structural access steelwork',
    signatoryName: 'Neil Biggs',
    signatoryRole: 'Responsible Welding Coordinator (ISO 14731 / RWC)',
    signatoryCompany: 'SYSPAL Ltd',
    signatoryRegistrationNo: 'IWE-UK-4892',
    signatureDate: '2026-10-15',
    signatureDataUrl: '',
    isDocumentSigned: false,
  });

  // Custom User Beams & Material Library (persisted in localStorage)
  const [customSections, setCustomSections] = useState<SteelSection[]>(() =>
    loadStoredJson<SteelSection[]>('syspal_custom_sections_v1', DEFAULT_CUSTOM_SECTIONS)
  );
  const [savedMaterials, setSavedMaterials] = useState<SavedCustomMaterial[]>(() =>
    loadStoredJson<SavedCustomMaterial[]>('syspal_custom_materials_v1', DEFAULT_SAVED_MATERIALS)
  );

  React.useEffect(() => {
    try {
      window.localStorage.setItem('syspal_custom_sections_v1', JSON.stringify(customSections));
    } catch {
      // ignore storage errors
    }
  }, [customSections]);

  React.useEffect(() => {
    try {
      window.localStorage.setItem('syspal_custom_materials_v1', JSON.stringify(savedMaterials));
    } catch {
      // ignore storage errors
    }
  }, [savedMaterials]);

  const handleAddCustomSection = (newSec: SteelSection) => {
    setCustomSections(prev => [newSec, ...prev.filter(s => s.id !== newSec.id && s.designation !== newSec.designation)]);
  };

  const handleDeleteCustomSection = (id: string) => {
    setCustomSections(prev => prev.filter(s => s.id !== id));
  };

  const handleAddSavedMaterial = (mat: SavedCustomMaterial) => {
    setSavedMaterials(prev => [
      mat,
      ...prev.filter(m => m.id !== mat.id && !(m.name.trim().toLowerCase() === mat.name.trim().toLowerCase() && m.fyMpa === mat.fyMpa)),
    ]);
  };

  const handleDeleteSavedMaterial = (id: string) => {
    setSavedMaterials(prev => prev.filter(m => m.id !== id));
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
    numberOfStories: 1,
    legsQuantity: 4,
    supportSpacingMode: 'by_leg_quantity',
    supportDistanceMeters: 1.5,
    topFrameBoxSupports: {
      placementMode: 'auto_grid',
      orientation: 'transverse_z',
      boxSectionId: 'shs-60-60-5-304l',
      autoSpacingMeters: 0.75,
      customPositionsMeters: [1.5, 3.0],
      zSupports: {
        enabled: true,
        placementMode: 'auto_grid',
        sectionId: 'shs-60-60-5-304l',
        boxSpec: { useCustomSize: false, widthMm: 60, depthMm: 60, thicknessMm: 5 },
        autoSpacingMeters: 0.75,
        customPositionsMeters: [1.5, 3.0],
      },
      xSupports: {
        enabled: false,
        placementMode: 'auto_grid',
        sectionId: 'shs-60-60-5-304l',
        boxSpec: { useCustomSize: false, widthMm: 60, depthMm: 60, thicknessMm: 5 },
        autoSpacingMeters: 0.85,
        customPositionsMeters: [1.25],
      },
    },
    floorStringerConfig: {
      enabled: false,
      floorAngleDeg: 5,
      slopeDirection: 'up_right',
      stringerType: 'plate_thickness',
      stringerThicknessMm: 6,
      stringerDepthMm: 150,
      stringerFlangeMm: 0,
      stringerSectionId: 'rhs-200-100-6',
      stringerSpacingMeters: 0.5,
      treadPlateThicknessMm: 6,
    },
    perimeterBeamSectionId: 'shs-150-150-4.5-304l',
    columnSectionId: 'shs-150-150-4.5-304l',
    verticalSupportSpec: {
      useCustomSize: false,
      widthMm: 150,
      depthMm: 150,
      thicknessMm: 4.5,
    },
    steelGrade: '304L',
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
    topLandingWidthMeters: 1.4,
    landingSupportType: 'two_support_legs',
    stairFlightDirection: 'straight',
    stairWidthMeters: 1.0,
    stairAngleDeg: 38,
    handrailHeightMeters: 1.10,
    includeHandrails: true,
    deflectionLimitRatio: 360,
    baseSupportType: 'bolted_baseplates',
    cornerCapacityKg: 3500,
    baseplateCapacityConfig: {
      useCalculatedCapacity: true,
      plateWidthMm: 250,
      plateLengthMm: 250,
      plateThicknessMm: 12,
      plateGrade: '304L',
      substrateType: 'concrete_c25_30',
      slabThicknessMm: 150,
    },
    remoteMass: {
      id: 'rm-1',
      enabled: true,
      label: 'Pump & Valve Skid',
      massKg: 650,
      positionXMeters: 1.5,
      positionZMeters: 1.8,
      footprintXMeters: 0.9,
      footprintZMeters: 0.8,
      loadCategory: 'dead_gk',
      storyLevel: 1,
    },
    remoteMasses: [
      {
        id: 'rm-1',
        enabled: true,
        label: 'Pump & Valve Skid',
        massKg: 650,
        positionXMeters: 1.5,
        positionZMeters: 1.8,
        footprintXMeters: 0.9,
        footprintZMeters: 0.8,
        loadCategory: 'dead_gk',
        storyLevel: 1,
      },
    ],
    cutout: {
      id: 'cut-1',
      enabled: false,
      label: 'Process Silo #1',
      shape: 'circular',
      widthXMeters: 1.3,
      depthZMeters: 1.3,
      diameterMeters: 1.4,
      centerXMeters: 2.25,
      centerZMeters: 1.25,
      includeGuardrails: true,
      showEquipmentGhost: true,
      boxLegsAroundCutout: true,
      equipmentHeightMeters: 3.6,
      breachScope: 'all_stories',
      breachStoryLevel: 1,
    },
    cutouts: [
      {
        id: 'cut-1',
        enabled: false,
        label: 'Process Silo #1',
        shape: 'circular',
        widthXMeters: 1.3,
        depthZMeters: 1.3,
        diameterMeters: 1.4,
        centerXMeters: 2.25,
        centerZMeters: 1.25,
        includeGuardrails: true,
        showEquipmentGhost: true,
        boxLegsAroundCutout: true,
        equipmentHeightMeters: 3.6,
        breachScope: 'all_stories',
        breachStoryLevel: 1,
      },
    ],
    boltConnections: [
      {
        id: 'bp-1',
        enabled: true,
        label: 'Leg Floor Anchor Baseplate',
        forceSource: 'leg_baseplate',
        plateWidthMm: 250,
        plateHeightMm: 250,
        plateThicknessMm: 12,
        plateGrade: '304L',
        boltSize: 'M16',
        boltGrade: 'A4-70',
        holes: [
          { id: 'h1', xMm: -90, yMm: 90 },
          { id: 'h2', xMm: 90, yMm: 90 },
          { id: 'h3', xMm: -90, yMm: -90 },
          { id: 'h4', xMm: 90, yMm: -90 },
        ],
      },
      {
        id: 'bp-2',
        enabled: true,
        label: 'Beam-to-Leg End Plate',
        forceSource: 'beam_to_leg_endplate',
        plateWidthMm: 180,
        plateHeightMm: 180,
        plateThicknessMm: 12,
        plateGrade: '304L',
        boltSize: 'M12',
        boltGrade: 'A4-70',
        holes: [
          { id: 'h1', xMm: -55, yMm: 55 },
          { id: 'h2', xMm: 55, yMm: 55 },
          { id: 'h3', xMm: -55, yMm: -55 },
          { id: 'h4', xMm: 55, yMm: -55 },
        ],
      },
    ],
    modularSplitConfig: {
      enabled: false,
      splitCountAlongX: 2,
      splitCountAlongZ: 1,
      plateWidthMm: 200,
      plateHeightMm: 200,
      plateThicknessMm: 12,
      plateGrade: '304L',
      boltSize: 'M12',
      boltGrade: 'A4-70',
      boltsPerFlange: 4,
      weldThroatMm: 5,
    },
    weldMapping: createDefaultWeldMappingConfig('304L'),
  });

  // Top-Frame Rough Sketch to 3D Platform Inputs
  const [sketchInputs, setSketchInputs] = useState<SketchPlatformInputs>(() =>
    createDefaultSketchPlatformInputs('304L')
  );

  // Real-time calculations
  const structuralResults = calculateStructuralBeam(structuralInputs, customSections);
  const liftingResults = calculateSafeLifting(liftingInputs, {
    gammaM0: structuralInputs.partialSafetyFactors?.gammaM0,
    gammaM2: structuralInputs.partialSafetyFactors?.gammaM2
  });
  const platform3dResults = calculateAccessPlatform3D(platform3dInputs, customSections);
  const sketchResults = useMemo(
    () => calculateSketchPlatform(sketchInputs, customSections),
    [sketchInputs, customSections]
  );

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
      <header className="bg-white border-b border-slate-200 px-4 xl:px-6 py-4 flex items-center justify-between gap-4 xl:gap-6 no-print sticky top-0 z-40">
        {/* Zone 1: SYSPAL Corporate Crimson & White Wordmark */}
        <a
          href="#/"
          onClick={(e) => { e.preventDefault(); setActiveTab('walkthrough'); }}
          className="text-lg font-bold tracking-tight text-slate-900 whitespace-nowrap shrink-0 inline-flex items-center gap-2.5"
        >
          <span className="bg-syspal-red text-white px-2.5 py-1 rounded-sm font-extrabold text-sm tracking-[0.14em] leading-none shadow-xs">
            SYSPAL
          </span>
          <span className="text-xs text-slate-500 font-semibold hidden 2xl:inline">Structural &amp; Lifting</span>
        </a>

        {/* Zone 2: Single-line clean text navigation links */}
        <nav className="hidden lg:flex items-center gap-4 xl:gap-5 text-xs font-semibold text-slate-600 overflow-x-auto">
          <button
            type="button"
            onClick={() => setActiveTab('walkthrough')}
            className={`whitespace-nowrap shrink-0 transition-colors cursor-pointer ${
              activeTab === 'walkthrough' ? 'text-syspal-charcoal font-bold border-b-2 border-syspal-red pb-0.5' : 'hover:text-syspal-charcoal'
            }`}
          >
            Information Guide
          </button>
          <button
            type="button"
            onClick={() => setActiveTab('structural')}
            className={`whitespace-nowrap shrink-0 transition-colors cursor-pointer ${
              activeTab === 'structural' ? 'text-syspal-charcoal font-bold border-b-2 border-syspal-red pb-0.5' : 'hover:text-syspal-charcoal'
            }`}
          >
            Structural Calcs
          </button>
          <button
            type="button"
            onClick={() => setActiveTab('lifting')}
            className={`whitespace-nowrap shrink-0 transition-colors cursor-pointer ${
              activeTab === 'lifting' ? 'text-syspal-charcoal font-bold border-b-2 border-syspal-red pb-0.5' : 'hover:text-syspal-charcoal'
            }`}
          >
            Safe Lifting
          </button>
          <button
            type="button"
            onClick={() => setActiveTab('platform3d')}
            className={`whitespace-nowrap shrink-0 transition-colors cursor-pointer ${
              activeTab === 'platform3d' ? 'text-syspal-charcoal font-bold border-b-2 border-syspal-red pb-0.5' : 'hover:text-syspal-charcoal'
            }`}
          >
            3D Platform
          </button>
          <button
            type="button"
            onClick={() => setActiveTab('sketch3d')}
            className={`whitespace-nowrap shrink-0 transition-colors cursor-pointer inline-flex items-center gap-1 ${
              activeTab === 'sketch3d' ? 'text-syspal-red font-bold border-b-2 border-syspal-red pb-0.5' : 'hover:text-syspal-charcoal'
            }`}
          >
            <Flame className="w-3.5 h-3.5 text-syspal-red" />
            <span>Weld Tab</span>
          </button>
          <button
            type="button"
            onClick={() => setActiveTab('compliance')}
            className={`whitespace-nowrap shrink-0 transition-colors cursor-pointer ${
              activeTab === 'compliance' ? 'text-syspal-charcoal font-bold border-b-2 border-syspal-red pb-0.5' : 'hover:text-syspal-charcoal'
            }`}
          >
            1090 Documentation
          </button>
          <button
            type="button"
            onClick={() => setActiveTab('solidworks')}
            className={`whitespace-nowrap shrink-0 transition-colors cursor-pointer inline-flex items-center gap-1.5 ${
              activeTab === 'solidworks' ? 'text-syspal-red font-bold border-b-2 border-syspal-red pb-0.5' : 'hover:text-syspal-charcoal'
            }`}
          >
            <Box className="w-3.5 h-3.5 text-syspal-red" />
            <span>SolidWorks CAD</span>
          </button>
          <button
            type="button"
            onClick={() => setActiveTab('materials')}
            className={`whitespace-nowrap shrink-0 transition-colors cursor-pointer ${
              activeTab === 'materials' ? 'text-syspal-charcoal font-bold border-b-2 border-syspal-red pb-0.5' : 'hover:text-syspal-charcoal'
            }`}
          >
            Material Library ({customSections.length + savedMaterials.length})
          </button>
          <button
            type="button"
            onClick={() => setActiveTab('library')}
            className={`whitespace-nowrap shrink-0 transition-colors cursor-pointer ${
              activeTab === 'library' ? 'text-syspal-charcoal font-bold border-b-2 border-syspal-red pb-0.5' : 'hover:text-syspal-charcoal'
            }`}
          >
            Eurocode Library
          </button>
        </nav>

        {/* Zone 3: Actions */}
        <div className="flex items-center gap-2.5 shrink-0 relative">
          {/* One-Push Technical Word (.docx) Pass Report Button */}
          <button
            type="button"
            disabled={isExportingWord}
            onClick={async () => {
              setIsExportingWord(true);
              try {
                if (activeTab === 'platform3d') {
                  await exportPlatform3DWordReport({ inputs: platform3dInputs, results: platform3dResults, customSections, metadata });
                } else if (activeTab === 'structural') {
                  await exportStructuralWordReport({ inputs: structuralInputs, results: structuralResults, customSections, metadata });
                } else if (activeTab === 'lifting') {
                  await exportLiftingWordReport({ inputs: liftingInputs, results: liftingResults, metadata });
                } else {
                  await exportCompleteEngineeringWordReport({
                    metadata,
                    structuralInputs,
                    structuralResults,
                    liftingInputs,
                    liftingResults,
                    platform3dInputs,
                    platform3dResults,
                    customSections,
                  });
                }
              } finally {
                setIsExportingWord(false);
              }
            }}
            className="px-3.5 py-2 text-xs font-bold text-syspal-charcoal bg-white hover:bg-syspal-tint border border-slate-300 hover:border-syspal-tint-border rounded-lg transition-colors whitespace-nowrap shrink-0 inline-flex items-center gap-1.5 shadow-xs cursor-pointer disabled:opacity-50"
            title="One-push Microsoft Word (.docx) technical engineering report explaining how all calculations pass"
          >
            <FileText className="w-3.5 h-3.5 text-syspal-red" />
            <span>{isExportingWord ? 'Building Word...' : 'Word Report (.docx)'}</span>
          </button>

          {/* Global Export PDF Dropdown */}
          <div className="relative">
            <button
              type="button"
              onClick={() => setIsPdfMenuOpen(!isPdfMenuOpen)}
              disabled={isExportingPdf}
              className="px-3.5 py-2 text-xs font-bold text-white bg-syspal-red hover:bg-syspal-red-hover border border-syspal-red rounded-lg transition-colors whitespace-nowrap shrink-0 inline-flex items-center gap-1.5 shadow-xs cursor-pointer disabled:opacity-50"
              title="Export calculations, diagrams, and photos to certified PDF reports"
            >
              <FileDown className="w-3.5 h-3.5 text-rose-100" />
              <span>{isExportingPdf ? 'Exporting PDF...' : 'Export to PDF'}</span>
              <ChevronDown className={`w-3.5 h-3.5 text-rose-100 transition-transform ${isPdfMenuOpen ? 'rotate-180' : ''}`} />
            </button>

            {isPdfMenuOpen && (
              <div
                className="absolute right-0 mt-2 w-72 bg-white rounded-xl shadow-xl border border-slate-200 py-2 z-50 animate-in fade-in zoom-in-95 duration-100"
                onClick={(e) => e.stopPropagation()}
              >
                <div className="px-3 py-1.5 border-b border-slate-100">
                  <span className="text-[10px] font-bold uppercase tracking-wider text-slate-400 block">
                    SYSPAL Certified PDF Suite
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
                        } else if (activeTab === 'platform3d' || activeTab === 'sketch3d') {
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
                    className="w-full text-left px-3.5 py-2 hover:bg-syspal-tint text-syspal-charcoal font-bold flex items-center justify-between transition-colors"
                  >
                    <span className="flex items-center gap-2">
                      <FileDown className="w-4 h-4 text-syspal-red" />
                      <span>Export Current Page ({activeTab.toUpperCase()})</span>
                    </span>
                    <span className="text-[10px] bg-syspal-tint text-syspal-red border border-syspal-tint-border px-1.5 py-0.5 rounded font-mono">Active</span>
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
                    <Box className="w-4 h-4 text-syspal-red" />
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
                    <Box className="w-4 h-4 text-syspal-red" />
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
            className="px-3.5 py-2 text-xs font-bold text-white bg-syspal-charcoal hover:bg-zinc-900 border border-syspal-charcoal rounded-lg transition-colors whitespace-nowrap shrink-0 inline-flex items-center gap-1.5 shadow-xs cursor-pointer"
            title="Open on Any PC · Install as Desktop Application"
          >
            <Laptop className="w-3.5 h-3.5 text-rose-400" />
            <span className="hidden sm:inline">Open on Any PC</span>
          </button>
          {/* Theme Mode Selector: System / Light / Dark */}
          <div
            role="group"
            aria-label="Color theme mode"
            className="hidden sm:inline-flex items-center p-0.5 rounded-lg bg-slate-100 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 shrink-0"
          >
            {(
              [
                { id: 'system', label: 'Auto', title: `Follow system theme (currently ${resolvedTheme})`, Icon: Monitor },
                { id: 'light', label: 'Light', title: 'Light mode', Icon: Sun },
                { id: 'dark', label: 'Dark', title: 'Dark mode', Icon: Moon },
              ] as { id: ThemeMode; label: string; title: string; Icon: typeof Monitor }[]
            ).map(({ id, label, title, Icon }) => {
              const active = themeMode === id;
              return (
                <button
                  key={id}
                  type="button"
                  title={title}
                  aria-pressed={active}
                  onClick={() => setThemeMode(id)}
                  className={`px-2 py-1.5 text-[11px] font-semibold rounded-md transition-colors inline-flex items-center gap-1 cursor-pointer ${
                    active
                      ? 'bg-white dark:bg-slate-700 text-slate-900 dark:text-white shadow-2xs'
                      : 'text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white'
                  }`}
                >
                  <Icon className="w-3.5 h-3.5" />
                  <span className="hidden 2xl:inline">{label}</span>
                </button>
              );
            })}
          </div>

          <button
            type="button"
            onClick={() => {
              setActiveTab('compliance');
              setTimeout(() => window.print(), 100);
            }}
            className="px-3.5 py-2 text-xs font-semibold text-slate-700 bg-slate-100 hover:bg-slate-200 border border-slate-200 rounded-lg transition-colors whitespace-nowrap shrink-0 shadow-xs inline-flex items-center gap-1.5 cursor-pointer"
          >
            <Printer className="w-3.5 h-3.5 text-slate-600" />
            <span className="hidden sm:inline">Print</span>
          </button>
        </div>
      </header>

      {/* Offline Alert Strip if disconnected */}
      {!isOnline && (
        <div className="bg-amber-600 text-white text-xs font-semibold py-2 px-6 text-center no-print flex items-center justify-center gap-2 shadow-sm">
          <span className="preserve-light w-2 h-2 rounded-full bg-white animate-pulse"></span>
          <span>Offline Mode Active: All Eurocode structural calculations, beam libraries, and document generation continue to operate 100% offline.</span>
        </div>
      )}

      {/* Mobile Tab Navigation */}
      <div className="lg:hidden bg-white border-b border-slate-200 px-4 py-2 flex items-center justify-between overflow-x-auto gap-3 text-xs font-semibold no-print">
        <button
          type="button"
          onClick={() => setActiveTab('walkthrough')}
          className={`whitespace-nowrap py-1 ${activeTab === 'walkthrough' ? 'text-syspal-red font-bold' : 'text-slate-600'}`}
        >
          Guide
        </button>
        <button
          type="button"
          onClick={() => setActiveTab('structural')}
          className={`whitespace-nowrap py-1 ${activeTab === 'structural' ? 'text-syspal-red font-bold' : 'text-slate-600'}`}
        >
          Structural
        </button>
        <button
          type="button"
          onClick={() => setActiveTab('lifting')}
          className={`whitespace-nowrap py-1 ${activeTab === 'lifting' ? 'text-syspal-red font-bold' : 'text-slate-600'}`}
        >
          Lifting
        </button>
        <button
          type="button"
          onClick={() => setActiveTab('platform3d')}
          className={`whitespace-nowrap py-1 ${activeTab === 'platform3d' ? 'text-syspal-red font-bold' : 'text-slate-600'}`}
        >
          3D Platform
        </button>
        <button
          type="button"
          onClick={() => setActiveTab('sketch3d')}
          className={`whitespace-nowrap py-1 ${activeTab === 'sketch3d' ? 'text-syspal-red font-bold' : 'text-slate-600'}`}
        >
          Weld Tab
        </button>
        <button
          type="button"
          onClick={() => setActiveTab('compliance')}
          className={`whitespace-nowrap py-1 ${activeTab === 'compliance' ? 'text-syspal-red font-bold' : 'text-slate-600'}`}
        >
          1090 Dossier
        </button>
        <button
          type="button"
          onClick={() => setActiveTab('solidworks')}
          className={`whitespace-nowrap py-1 ${activeTab === 'solidworks' ? 'text-syspal-red font-bold' : 'text-slate-600'}`}
        >
          SolidWorks
        </button>
        <button
          type="button"
          onClick={() => setActiveTab('materials')}
          className={`whitespace-nowrap py-1 ${activeTab === 'materials' ? 'text-syspal-red font-bold' : 'text-slate-600'}`}
        >
          Material Library
        </button>
        <button
          type="button"
          onClick={() => setActiveTab('library')}
          className={`whitespace-nowrap py-1 ${activeTab === 'library' ? 'text-syspal-red font-bold' : 'text-slate-600'}`}
        >
          Library
        </button>
        <button
          type="button"
          onClick={() =>
            setThemeMode((prev) => (prev === 'system' ? 'light' : prev === 'light' ? 'dark' : 'system'))
          }
          className="sm:hidden whitespace-nowrap px-2 py-1 rounded-md bg-slate-100 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 inline-flex items-center gap-1 shrink-0"
          title={`Theme: ${themeMode}`}
        >
          {themeMode === 'system' ? (
            <Monitor className="w-3.5 h-3.5" />
          ) : themeMode === 'light' ? (
            <Sun className="w-3.5 h-3.5" />
          ) : (
            <Moon className="w-3.5 h-3.5" />
          )}
          <span className="capitalize">{themeMode === 'system' ? 'Auto' : themeMode}</span>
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
            savedMaterials={savedMaterials}
            onSaveCustomMaterial={handleAddSavedMaterial}
            metadata={metadata}
            onExportPdf={() => exportPlatform3DPdf({ inputs: platform3dInputs, results: platform3dResults, customSections, metadata })}
            onExportWord={() => exportPlatform3DWordReport({ inputs: platform3dInputs, results: platform3dResults, customSections, metadata })}
          />
        )}

        {activeTab === 'sketch3d' && (
          <FrameSketch3DCalculator
            inputs={sketchInputs}
            setInputs={setSketchInputs}
            results={sketchResults}
            customSections={customSections}
            onAddCustomSection={handleAddCustomSection}
            savedMaterials={savedMaterials}
            onSaveCustomMaterial={handleAddSavedMaterial}
            onImportFromPlatform3D={() =>
              setSketchInputs(convertPlatform3DToSketchInputs(platform3dInputs, platform3dResults))
            }
            onTransferToPlatform3D={(lengthM, depthM, heightM, steelGrade) => {
              setPlatform3dInputs((prev) => ({
                ...applyDrawnTopFrameToPlatform3D(sketchInputs, prev),
                platformLengthMeters: Math.max(0.8, Number(lengthM.toFixed(2))),
                platformDepthMeters: Math.max(0.8, Number(depthM.toFixed(2))),
                platformHeightMeters: heightM,
                steelGrade,
                weldMapping: sketchInputs.weldMapping
                  ? {
                      ...sketchInputs.weldMapping,
                      categorySpecs: { ...sketchInputs.weldMapping.categorySpecs },
                      jointOverrides: { ...sketchInputs.weldMapping.jointOverrides },
                    }
                  : prev.weldMapping,
              }));
              setActiveTab('platform3d');
            }}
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

        {activeTab === 'materials' && (
          <MaterialLibrary
            customSections={customSections}
            onAddCustomSection={handleAddCustomSection}
            onDeleteCustomSection={handleDeleteCustomSection}
            savedMaterials={savedMaterials}
            onAddSavedMaterial={handleAddSavedMaterial}
            onDeleteSavedMaterial={handleDeleteSavedMaterial}
            structuralInputs={structuralInputs}
            platform3dInputs={platform3dInputs}
            onApplySectionToStructural={(sectionId) =>
              setStructuralInputs(prev => ({ ...prev, sectionId }))
            }
            onApplySectionToPlatform3D={(target, sectionId) => {
              setPlatform3dInputs(prev => {
                if (target === 'beam') {
                  return { ...prev, perimeterBeamSectionId: sectionId };
                }
                if (target === 'column') {
                  return {
                    ...prev,
                    columnSectionId: sectionId,
                    verticalSupportSpec: {
                      ...(prev.verticalSupportSpec || { widthMm: 150, depthMm: 150, thicknessMm: 4.5 }),
                      useCustomSize: false,
                    },
                  };
                }
                if (target === 'stringer') {
                  return {
                    ...prev,
                    floorStringerConfig: {
                      ...(prev.floorStringerConfig || {
                        enabled: true,
                        floorAngleDeg: 5,
                        slopeDirection: 'up_right',
                        stringerSpacingMeters: 0.5,
                        treadPlateThicknessMm: 6,
                        stringerSectionId: sectionId,
                      }),
                      stringerType: 'standard_section',
                      stringerSectionId: sectionId,
                    },
                  };
                }
                const box = prev.topFrameBoxSupports || {
                  placementMode: 'auto_grid' as const,
                  orientation: 'transverse_z' as const,
                  boxSectionId: sectionId,
                  autoSpacingMeters: 0.75,
                  customPositionsMeters: [1.5, 3.0],
                };
                if (target === 'z_support') {
                  return {
                    ...prev,
                    topFrameBoxSupports: {
                      ...box,
                      boxSectionId: sectionId,
                      zSupports: {
                        ...(box.zSupports || {
                          enabled: true,
                          placementMode: 'auto_grid',
                          sectionId,
                          autoSpacingMeters: 0.75,
                          customPositionsMeters: [1.5],
                        }),
                        enabled: true,
                        sectionId,
                        boxSpec: {
                          ...(box.zSupports?.boxSpec || { widthMm: 60, depthMm: 60, thicknessMm: 5 }),
                          useCustomSize: false,
                        },
                      },
                    },
                  };
                }
                return {
                  ...prev,
                  topFrameBoxSupports: {
                    ...box,
                    xSupports: {
                      ...(box.xSupports || {
                        enabled: true,
                        placementMode: 'auto_grid',
                        sectionId,
                        autoSpacingMeters: 0.85,
                        customPositionsMeters: [1.25],
                      }),
                      enabled: true,
                      sectionId,
                      boxSpec: {
                        ...(box.xSupports?.boxSpec || { widthMm: 60, depthMm: 60, thicknessMm: 5 }),
                        useCustomSize: false,
                      },
                    },
                  },
                };
              });
            }}
            onApplyMaterialToPlatform3D={(mat) =>
              setPlatform3dInputs(prev => ({
                ...prev,
                useCustomMaterial: true,
                customMaterial: mat,
              }))
            }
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
            <span className="bg-syspal-red text-white px-2 py-0.5 rounded-sm font-extrabold tracking-[0.12em] text-[10px]">SYSPAL</span>
            <span aria-hidden="true">·</span>
            <span>Compliance with EN 1090-1, EN 1090-2, EN 1993-1-1, EN 1993-1-4 &amp; EN 13155</span>
          </div>
          <div className="text-slate-400">
            Stainless steel &amp; structural engineering calculation suite · Broseley, UK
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
