import React, { useState } from 'react';
import {
  AccessPlatform3DInputs,
  AccessPlatform3DResults,
  AxisBoxSupportConfig,
  BaseplateCapacityConfig,
  BaseplateSubstrateType,
  BoltGrade,
  BoltSizeM,
  BoxSupportPlacementMode,
  CustomAdditionalWeld,
  CustomBoxDimSpec,
  CustomMaterialConfig,
  CutoutBreachScope,
  CutoutShape,
  FloorSlopeDirection,
  FloorStringerConfig,
  LandingSupportType,
  ModularSplitConfig,
  MultiLevelStairStyle,
  PlatformCutoutConfig,
  ProjectMetadata,
  RemoteLegShape,
  RemoteMassConfig,
  RemoteMassFrameConfig,
  SavedCustomMaterial,
  SketchPlatformInputs,
  StairEdgeAlignment,
  StairFlightDirection,
  StairPlacement,
  StairWrapDirection,
  StainlessPlateGrade,
  SteelGrade,
  SteelSection,
  StringerProfileType,
  SupportSpacingMode,
} from '../types';
import { STANDARD_SECTIONS, STEEL_GRADES, calculateSectionProperties } from '../data/steelSections';
import {
  BOLT_GRADE_SPECS,
  BOLT_SIZES_ORDER,
  PLATE_GRADE_SPECS,
  SUBSTRATE_SPECS,
} from '../utils/boltPlateCalculations';
import { resolveServedStories } from '../utils/platform3dCalculations';
import {
  applyDrawnTopFrameToPlatform3D,
  calculateSketchPlatform,
  convertPlatform3DToSketchInputs,
} from '../utils/sketchFrameCalculations';
import { createDefaultWeldMappingConfig } from '../utils/weldMappingHelpers';
import { Platform3DViewport } from './Platform3DViewport';
import { CustomBeamBuilder } from './CustomBeamBuilder';
import { BoltPlateConnectionsPanel } from './BoltPlateConnectionsPanel';
import { WeldMappingPanel } from './WeldMappingPanel';
import { TopFrameSketchCanvas } from './TopFrameSketchCanvas';
import { NumericInput } from './NumericInput';
import {
  AlertTriangle,
  BookmarkPlus,
  CheckCircle2,
  Copy,
  FileDown,
  FileText,
  Flame,
  Layers,
  Package,
  PenTool,
  Plus,
  RotateCcw,
  Scissors,
  ShieldCheck,
  Trash2,
  Users,
} from 'lucide-react';

interface Platform3DCalculatorProps {
  inputs: AccessPlatform3DInputs;
  setInputs: React.Dispatch<React.SetStateAction<AccessPlatform3DInputs>>;
  results: AccessPlatform3DResults;
  customSections: SteelSection[];
  onAddCustomSection?: (section: SteelSection) => void;
  onDeleteCustomSection?: (id: string) => void;
  savedMaterials?: SavedCustomMaterial[];
  onSaveCustomMaterial?: (mat: SavedCustomMaterial) => void;
  metadata?: ProjectMetadata;
  onExportPdf?: () => Promise<void>;
  onExportWord?: () => Promise<void>;
}

export const Platform3DCalculator: React.FC<Platform3DCalculatorProps> = ({
  inputs,
  setInputs,
  results,
  customSections,
  onAddCustomSection,
  onDeleteCustomSection,
  savedMaterials = [],
  onSaveCustomMaterial,
  metadata,
  onExportPdf,
  onExportWord,
}) => {
  const [customModalTarget, setCustomModalTarget] = useState<'beam' | 'column' | 'stringer' | 'box_support' | 'box_x' | 'box_z' | null>(null);
  const [selectedWeldId, setSelectedWeldId] = useState<string | null>(null);
  const [isPlacingWeld, setIsPlacingWeld] = useState(false);
  const [showDrawTopFrame, setShowDrawTopFrame] = useState(false);
  const viewportWrapRef = React.useRef<HTMLDivElement | null>(null);
  const [topFrameDraft, setTopFrameDraft] = useState<SketchPlatformInputs>(() =>
    convertPlatform3DToSketchInputs(inputs, results)
  );
  const [isExportingWord, setIsExportingWord] = useState(false);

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

  const handleViewWeldModel = () => {
    viewportWrapRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  };
  const topFrameDraftResults = React.useMemo(
    () => calculateSketchPlatform(topFrameDraft, customSections),
    [topFrameDraft, customSections]
  );

  const handleToggleDrawTopFrame = () => {
    if (!showDrawTopFrame) {
      setTopFrameDraft(convertPlatform3DToSketchInputs(inputs, results));
    }
    setShowDrawTopFrame((prev) => !prev);
  };

  const handleApplyDrawnTopFrame = () => {
    setInputs((prev) => applyDrawnTopFrameToPlatform3D(topFrameDraft, prev));
    setShowDrawTopFrame(false);
  };
  const allSections = [...STANDARD_SECTIONS, ...customSections];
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

  const floorStringerCfg: FloorStringerConfig = {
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
    ...(inputs.floorStringerConfig || {}),
  };

  const updateFloorStringer = <K extends keyof FloorStringerConfig>(
    field: K,
    value: FloorStringerConfig[K]
  ) => {
    setInputs((prev) => ({
      ...prev,
      floorStringerConfig: {
        ...floorStringerCfg,
        ...(prev.floorStringerConfig || {}),
        [field]: value,
      },
    }));
  };

  const activeColCatalogSec =
    allSections.find((s) => s.id === inputs.columnSectionId) ||
    STANDARD_SECTIONS.find((s) => s.id === 'shs-150-150-4.5-304l') ||
    STANDARD_SECTIONS[8];

  const verticalSpec: CustomBoxDimSpec = {
    useCustomSize: false,
    widthMm: activeColCatalogSec.width || 150,
    depthMm: activeColCatalogSec.depth || 150,
    thicknessMm: activeColCatalogSec.webThickness || 4.5,
    ...(inputs.verticalSupportSpec || {}),
  };

  const updateVerticalSpec = (patch: Partial<CustomBoxDimSpec>) => {
    setInputs((prev) => ({
      ...prev,
      verticalSupportSpec: {
        ...verticalSpec,
        ...(prev.verticalSupportSpec || {}),
        ...patch,
      },
    }));
  };

  const legacyBox = inputs.topFrameBoxSupports || {
    placementMode: 'auto_grid' as const,
    orientation: 'transverse_z' as const,
    boxSectionId: 'shs-60-60-5-304l',
    autoSpacingMeters: 0.75,
    customPositionsMeters: [Number((inputs.platformLengthMeters / 2).toFixed(2))],
  };
  const legacyIsX = legacyBox.orientation === 'longitudinal_x';

  const zSupportsCfg: AxisBoxSupportConfig = legacyBox.zSupports
    ? {
        placementMode: legacyBox.zSupports.placementMode || 'auto_grid',
        sectionId: legacyBox.zSupports.sectionId || 'shs-60-60-5-304l',
        boxSpec: legacyBox.zSupports.boxSpec || { useCustomSize: false, widthMm: 60, depthMm: 60, thicknessMm: 5 },
        autoSpacingMeters: legacyBox.zSupports.autoSpacingMeters || 0.75,
        customPositionsMeters: legacyBox.zSupports.customPositionsMeters || [Number((inputs.platformLengthMeters / 2).toFixed(2))],
        enabled: legacyBox.zSupports.enabled,
      }
    : {
        enabled: !legacyIsX,
        placementMode: !legacyIsX ? legacyBox.placementMode : 'auto_grid',
        sectionId: !legacyIsX ? legacyBox.boxSectionId : 'shs-60-60-5-304l',
        boxSpec: { useCustomSize: false, widthMm: 60, depthMm: 60, thicknessMm: 5 },
        autoSpacingMeters: !legacyIsX ? legacyBox.autoSpacingMeters || 0.75 : 0.75,
        customPositionsMeters: !legacyIsX ? legacyBox.customPositionsMeters || [Number((inputs.platformLengthMeters / 2).toFixed(2))] : [Number((inputs.platformLengthMeters / 2).toFixed(2))],
      };

  const xSupportsCfg: AxisBoxSupportConfig = legacyBox.xSupports
    ? {
        placementMode: legacyBox.xSupports.placementMode || 'auto_grid',
        sectionId: legacyBox.xSupports.sectionId || 'shs-60-60-5-304l',
        boxSpec: legacyBox.xSupports.boxSpec || { useCustomSize: false, widthMm: 60, depthMm: 60, thicknessMm: 5 },
        autoSpacingMeters: legacyBox.xSupports.autoSpacingMeters || 0.85,
        customPositionsMeters: legacyBox.xSupports.customPositionsMeters || [Number((inputs.platformDepthMeters / 2).toFixed(2))],
        enabled: legacyBox.xSupports.enabled,
      }
    : {
        enabled: legacyIsX,
        placementMode: legacyIsX ? legacyBox.placementMode : 'auto_grid',
        sectionId: legacyIsX ? legacyBox.boxSectionId : 'shs-60-60-5-304l',
        boxSpec: { useCustomSize: false, widthMm: 60, depthMm: 60, thicknessMm: 5 },
        autoSpacingMeters: legacyIsX ? legacyBox.autoSpacingMeters || 0.85 : 0.85,
        customPositionsMeters: legacyIsX ? legacyBox.customPositionsMeters || [Number((inputs.platformDepthMeters / 2).toFixed(2))] : [Number((inputs.platformDepthMeters / 2).toFixed(2))],
      };

  const baseplateCapCfg: BaseplateCapacityConfig = {
    useCalculatedCapacity: false,
    plateWidthMm: 250,
    plateLengthMm: 250,
    plateThicknessMm: 12,
    plateGrade: '304L',
    substrateType: 'concrete_c25_30',
    slabThicknessMm: 150,
    ...(inputs.baseplateCapacityConfig || {}),
  };

  const updateBaseplateCap = <K extends keyof BaseplateCapacityConfig>(
    field: K,
    value: BaseplateCapacityConfig[K]
  ) => {
    setInputs((prev) => ({
      ...prev,
      baseplateCapacityConfig: {
        ...baseplateCapCfg,
        ...(prev.baseplateCapacityConfig || {}),
        [field]: value,
      },
    }));
  };

  const modularCfg: ModularSplitConfig = {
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
    ...(inputs.modularSplitConfig || {}),
  };

  const updateModularSplit = <K extends keyof ModularSplitConfig>(
    field: K,
    value: ModularSplitConfig[K]
  ) => {
    setInputs((prev) => ({
      ...prev,
      modularSplitConfig: {
        ...modularCfg,
        ...(prev.modularSplitConfig || {}),
        [field]: value,
      },
    }));
  };

  const updateAxisSupports = (axis: 'x' | 'z', patch: Partial<AxisBoxSupportConfig>) => {
    setInputs((prev) => {
      const curZ = prev.topFrameBoxSupports?.zSupports || zSupportsCfg;
      const curX = prev.topFrameBoxSupports?.xSupports || xSupportsCfg;
      const nextZ = axis === 'z' ? { ...curZ, ...patch } : curZ;
      const nextX = axis === 'x' ? { ...curX, ...patch } : curX;
      return {
        ...prev,
        topFrameBoxSupports: {
          ...legacyBox,
          ...(prev.topFrameBoxSupports || {}),
          placementMode: nextZ.enabled ? nextZ.placementMode : nextX.placementMode,
          orientation: nextZ.enabled ? 'transverse_z' : 'longitudinal_x',
          boxSectionId: nextZ.enabled ? nextZ.sectionId : nextX.sectionId,
          autoSpacingMeters: nextZ.enabled ? nextZ.autoSpacingMeters : nextX.autoSpacingMeters,
          customPositionsMeters: nextZ.enabled ? nextZ.customPositionsMeters : nextX.customPositionsMeters,
          zSupports: nextZ,
          xSupports: nextX,
        },
      };
    });
  };

  const updateAxisBoxSpec = (axis: 'x' | 'z', patch: Partial<CustomBoxDimSpec>) => {
    const cfg = axis === 'z' ? zSupportsCfg : xSupportsCfg;
    const catSec =
      allSections.find((s) => s.id === cfg.sectionId) ||
      STANDARD_SECTIONS.find((s) => s.id === 'shs-60-60-5-304l') ||
      STANDARD_SECTIONS[4];
    const baseSpec: CustomBoxDimSpec = {
      useCustomSize: false,
      widthMm: catSec.width || 60,
      depthMm: catSec.depth || 60,
      thicknessMm: catSec.webThickness || 5,
      ...(cfg.boxSpec || {}),
    };
    updateAxisSupports(axis, { boxSpec: { ...baseSpec, ...patch } });
  };

  const handleSwitchAxisPlacementMode = (axis: 'x' | 'z', mode: BoxSupportPlacementMode) => {
    const cfg = axis === 'z' ? zSupportsCfg : xSupportsCfg;
    const axisLimitM = axis === 'z' ? inputs.platformLengthMeters : inputs.platformDepthMeters;
    const resolvedPos =
      axis === 'z'
        ? results.resolvedZSupportPositionsMeters || []
        : results.resolvedXSupportPositionsMeters || [];
    if (mode === 'custom_positions') {
      const seeded =
        cfg.customPositionsMeters && cfg.customPositionsMeters.length > 0
          ? cfg.customPositionsMeters
          : resolvedPos.length > 0
          ? resolvedPos
          : [Number((axisLimitM / 2).toFixed(2))];
      updateAxisSupports(axis, { placementMode: 'custom_positions', customPositionsMeters: seeded });
    } else {
      updateAxisSupports(axis, { placementMode: mode });
    }
  };

  const handleSpaceEquallyAxis = (axis: 'x' | 'z', count: number) => {
    const axisLimitM = axis === 'z' ? inputs.platformLengthMeters : inputs.platformDepthMeters;
    const pts = Array.from({ length: count }, (_, i) =>
      Number((((i + 1) / (count + 1)) * axisLimitM).toFixed(2))
    );
    updateAxisSupports(axis, { placementMode: 'custom_positions', customPositionsMeters: pts });
  };

  const handleSyncZSupportsToLegs = () => {
    const Lx = inputs.platformLengthMeters;
    const legs = results.legsCount || 4;
    const rearCount = Math.floor(legs / 2);
    const pts: number[] = [];
    const overhang = results.endCantileverOverhangMeters || 0;
    const step =
      (inputs.supportSpacingMode || 'by_leg_quantity') === 'by_support_distance'
        ? results.effectiveBeamSpanMeters
        : rearCount > 1
        ? Lx / (rearCount - 1)
        : Lx;
    for (let i = 0; i < rearCount; i++) {
      const x = overhang + i * step;
      if (x > 0.05 && x < Lx - 0.05) pts.push(Number(x.toFixed(2)));
    }
    if (pts.length === 0) pts.push(Number((Lx / 2).toFixed(2)));
    updateAxisSupports('z', { placementMode: 'custom_positions', customPositionsMeters: pts });
  };

  const handleAddAxisPos = (axis: 'x' | 'z') => {
    const cfg = axis === 'z' ? zSupportsCfg : xSupportsCfg;
    const axisLimitM = axis === 'z' ? inputs.platformLengthMeters : inputs.platformDepthMeters;
    const cur = cfg.customPositionsMeters || [];
    const midCandidate = Number((axisLimitM * 0.5).toFixed(2));
    const nextVal =
      cur.length === 0
        ? midCandidate
        : Number(
            Math.min(
              axisLimitM - 0.1,
              Math.max(0.1, cur[cur.length - 1] + 0.6 > axisLimitM - 0.1 ? cur[cur.length - 1] * 0.5 : cur[cur.length - 1] + 0.6)
            ).toFixed(2)
          );
    updateAxisSupports(axis, { customPositionsMeters: [...cur, nextVal] });
  };

  const handleUpdateAxisPos = (axis: 'x' | 'z', index: number, val: number) => {
    const cfg = axis === 'z' ? zSupportsCfg : xSupportsCfg;
    const axisLimitM = axis === 'z' ? inputs.platformLengthMeters : inputs.platformDepthMeters;
    const clamped = Number(Math.max(0.05, Math.min(Math.max(0.05, axisLimitM - 0.05), val)).toFixed(2));
    const next = (cfg.customPositionsMeters || []).map((v, i) => (i === index ? clamped : v));
    updateAxisSupports(axis, { customPositionsMeters: next });
  };

  const handleRemoveAxisPos = (axis: 'x' | 'z', index: number) => {
    const cfg = axis === 'z' ? zSupportsCfg : xSupportsCfg;
    const next = (cfg.customPositionsMeters || []).filter((_, i) => i !== index);
    updateAxisSupports(axis, { customPositionsMeters: next });
  };

  const remoteMassList: RemoteMassConfig[] =
    inputs.remoteMasses !== undefined
      ? inputs.remoteMasses
      : inputs.remoteMass
      ? [{ ...inputs.remoteMass, id: inputs.remoteMass.id || 'rm-1', storyLevel: inputs.remoteMass.storyLevel || 1 }]
      : [];

  const setRemoteMassList = (nextList: RemoteMassConfig[]) => {
    const primaryFallback: RemoteMassConfig =
      nextList[0] || {
        id: 'rm-empty',
        enabled: false,
        label: 'None',
        massKg: 0,
        positionXMeters: Number((inputs.platformLengthMeters / 2).toFixed(2)),
        positionZMeters: Number((inputs.platformDepthMeters / 2).toFixed(2)),
        footprintXMeters: 0.8,
        footprintZMeters: 0.8,
        loadCategory: 'dead_gk',
        storyLevel: 1,
      };
    setInputs((prev) => ({
      ...prev,
      remoteMasses: nextList,
      remoteMass: primaryFallback,
    }));
  };

  const DEFAULT_FRAME_CONFIG: RemoteMassFrameConfig = {
    enabled: false,
    frameHeightMeters: 0.65,
    legWidthMm: 70,
    legShapes: ['spring_isolator', 'spring_isolator', 'spring_isolator', 'spring_isolator'],
    dynamicVibrationFactor: 1.25,
    longitudinalBiasPct: 55,
    includeConveyorTrough: true,
  };

  const updateRemoteMassItem = <K extends keyof RemoteMassConfig>(
    index: number,
    field: K,
    value: RemoteMassConfig[K]
  ) => {
    const next = remoteMassList.map((item, idx) =>
      idx === index ? { ...item, [field]: value } : item
    );
    setRemoteMassList(next);
  };

  const updateRemoteMassFrame = <K extends keyof RemoteMassFrameConfig>(
    index: number,
    field: K,
    value: RemoteMassFrameConfig[K]
  ) => {
    const next = remoteMassList.map((item, idx) => {
      if (idx !== index) return item;
      const baseFrame = item.frameConfig || DEFAULT_FRAME_CONFIG;
      return {
        ...item,
        frameConfig: {
          ...baseFrame,
          [field]: value,
        },
      };
    });
    setRemoteMassList(next);
  };

  const updateRemoteMassSingleLegShape = (
    index: number,
    legIdx: 0 | 1 | 2 | 3,
    shape: RemoteLegShape
  ) => {
    const next = remoteMassList.map((item, idx) => {
      if (idx !== index) return item;
      const baseFrame = item.frameConfig || DEFAULT_FRAME_CONFIG;
      const nextShapes: [RemoteLegShape, RemoteLegShape, RemoteLegShape, RemoteLegShape] = [
        ...baseFrame.legShapes,
      ] as [RemoteLegShape, RemoteLegShape, RemoteLegShape, RemoteLegShape];
      nextShapes[legIdx] = shape;
      return {
        ...item,
        frameConfig: {
          ...baseFrame,
          enabled: true,
          legShapes: nextShapes,
        },
      };
    });
    setRemoteMassList(next);
  };

  const addVibratoryConveyorPreset = () => {
    const Lx = inputs.platformLengthMeters;
    const Dz = inputs.platformDepthMeters;
    const topStory = Math.max(1, results.storiesCount);
    const convItem: RemoteMassConfig = {
      id: `rm-vib-${Date.now()}`,
      enabled: true,
      label: 'Vibratory Conveyor (4-Leg Frame)',
      massKg: 850,
      positionXMeters: Number((Lx * 0.5).toFixed(2)),
      positionZMeters: Number((Dz * 0.5).toFixed(2)),
      footprintXMeters: Number(Math.min(Lx * 0.75, 2.4).toFixed(2)),
      footprintZMeters: Number(Math.min(Dz * 0.65, 0.95).toFixed(2)),
      loadCategory: 'live_qk',
      storyLevel: topStory,
      frameConfig: {
        enabled: true,
        frameHeightMeters: 0.65,
        legWidthMm: 70,
        legShapes: ['spring_isolator', 'spring_isolator', 'spring_isolator', 'spring_isolator'],
        dynamicVibrationFactor: 1.25,
        longitudinalBiasPct: 55,
        includeConveyorTrough: true,
      },
    };
    setRemoteMassList([...remoteMassList, convItem]);
  };

  const handleAddRemoteMass = () => {
    const Lx = inputs.platformLengthMeters;
    const Dz = inputs.platformDepthMeters;
    const n = remoteMassList.length + 1;
    const defaultX = Number(Math.min(Lx - 0.3, Math.max(0.3, (Lx / (n + 1)) * n)).toFixed(2));
    const defaultZ = Number((Dz / 2).toFixed(2));
    const newItem: RemoteMassConfig = {
      id: `rm-${Date.now()}-${n}`,
      enabled: true,
      label: `Equipment Skid #${n}`,
      massKg: 450,
      positionXMeters: defaultX,
      positionZMeters: defaultZ,
      footprintXMeters: 0.8,
      footprintZMeters: 0.8,
      loadCategory: 'dead_gk',
      storyLevel: Math.max(1, results.storiesCount),
    };
    setRemoteMassList([...remoteMassList, newItem]);
  };

  const handleDuplicateRemoteMass = (index: number) => {
    const src = remoteMassList[index];
    if (!src) return;
    const Lx = inputs.platformLengthMeters;
    const shiftedX = Number(Math.min(Lx, src.positionXMeters + 0.6 > Lx ? Math.max(0.2, src.positionXMeters - 0.6) : src.positionXMeters + 0.6).toFixed(2));
    const copyItem: RemoteMassConfig = {
      ...src,
      id: `rm-${Date.now()}-copy`,
      label: `${src.label || 'Skid'} (Copy)`,
      positionXMeters: shiftedX,
    };
    const next = [...remoteMassList];
    next.splice(index + 1, 0, copyItem);
    setRemoteMassList(next);
  };

  const handleRemoveRemoteMass = (index: number) => {
    const next = remoteMassList.filter((_, idx) => idx !== index);
    setRemoteMassList(next);
  };

  const applySingleRemotePlacement = (
    index: number,
    preset: 'center' | 'fl' | 'fr' | 'rl' | 'rr' | 'front_mid'
  ) => {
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

    const next = remoteMassList.map((item, idx) =>
      idx === index
        ? {
            ...item,
            enabled: true,
            positionXMeters: Number(x.toFixed(2)),
            positionZMeters: Number(z.toFixed(2)),
          }
        : item
    );
    setRemoteMassList(next);
  };

  const applyMultiRemotePreset = (preset: 'twin_skids' | 'three_line' | 'quad_corners' | 'clear_all') => {
    const Lx = inputs.platformLengthMeters;
    const Dz = inputs.platformDepthMeters;
    const topStory = Math.max(1, results.storiesCount);
    const padX = Math.min(0.65, Lx * 0.18);
    const padZ = Math.min(0.5, Dz * 0.22);

    if (preset === 'clear_all') {
      setRemoteMassList([]);
      return;
    }

    if (preset === 'twin_skids') {
      setRemoteMassList([
        {
          id: 'rm-twin-1',
          enabled: true,
          label: 'Process Skid A (Left)',
          massKg: 600,
          positionXMeters: Number((Lx * 0.28).toFixed(2)),
          positionZMeters: Number((Dz * 0.52).toFixed(2)),
          footprintXMeters: 0.9,
          footprintZMeters: 0.8,
          loadCategory: 'dead_gk',
          storyLevel: topStory,
        },
        {
          id: 'rm-twin-2',
          enabled: true,
          label: 'Control Cabinet B (Right)',
          massKg: 450,
          positionXMeters: Number((Lx * 0.72).toFixed(2)),
          positionZMeters: Number((Dz * 0.52).toFixed(2)),
          footprintXMeters: 0.8,
          footprintZMeters: 0.7,
          loadCategory: 'dead_gk',
          storyLevel: topStory,
        },
      ]);
      return;
    }

    if (preset === 'three_line') {
      setRemoteMassList([
        {
          id: 'rm-line-1',
          enabled: true,
          label: 'Hopper Feed #1',
          massKg: 400,
          positionXMeters: Number((Lx * 0.2).toFixed(2)),
          positionZMeters: Number((Dz * 0.5).toFixed(2)),
          footprintXMeters: 0.75,
          footprintZMeters: 0.75,
          loadCategory: 'dead_gk',
          storyLevel: topStory,
        },
        {
          id: 'rm-line-2',
          enabled: true,
          label: 'Dosing Unit #2',
          massKg: 550,
          positionXMeters: Number((Lx * 0.5).toFixed(2)),
          positionZMeters: Number((Dz * 0.5).toFixed(2)),
          footprintXMeters: 0.85,
          footprintZMeters: 0.85,
          loadCategory: 'dead_gk',
          storyLevel: topStory,
        },
        {
          id: 'rm-line-3',
          enabled: true,
          label: 'CIP Pump Skid #3',
          massKg: 400,
          positionXMeters: Number((Lx * 0.8).toFixed(2)),
          positionZMeters: Number((Dz * 0.5).toFixed(2)),
          footprintXMeters: 0.75,
          footprintZMeters: 0.75,
          loadCategory: 'live_qk',
          storyLevel: topStory,
        },
      ]);
      return;
    }

    // quad_corners
    setRemoteMassList([
      {
        id: 'rm-q-fl',
        enabled: true,
        label: 'Corner Unit FL',
        massKg: 350,
        positionXMeters: Number(padX.toFixed(2)),
        positionZMeters: Number((Dz - padZ).toFixed(2)),
        footprintXMeters: 0.65,
        footprintZMeters: 0.65,
        loadCategory: 'dead_gk',
        storyLevel: topStory,
      },
      {
        id: 'rm-q-fr',
        enabled: true,
        label: 'Corner Unit FR',
        massKg: 350,
        positionXMeters: Number((Lx - padX).toFixed(2)),
        positionZMeters: Number((Dz - padZ).toFixed(2)),
        footprintXMeters: 0.65,
        footprintZMeters: 0.65,
        loadCategory: 'dead_gk',
        storyLevel: topStory,
      },
      {
        id: 'rm-q-rl',
        enabled: true,
        label: 'Corner Unit RL',
        massKg: 350,
        positionXMeters: Number(padX.toFixed(2)),
        positionZMeters: Number(padZ.toFixed(2)),
        footprintXMeters: 0.65,
        footprintZMeters: 0.65,
        loadCategory: 'dead_gk',
        storyLevel: topStory,
      },
      {
        id: 'rm-q-rr',
        enabled: true,
        label: 'Corner Unit RR',
        massKg: 350,
        positionXMeters: Number((Lx - padX).toFixed(2)),
        positionZMeters: Number(padZ.toFixed(2)),
        footprintXMeters: 0.65,
        footprintZMeters: 0.65,
        loadCategory: 'dead_gk',
        storyLevel: topStory,
      },
    ]);
  };

  const defaultSingleCutout = (): PlatformCutoutConfig => ({
    id: `cut-${Date.now()}`,
    enabled: true,
    label: 'Process Silo',
    shape: 'circular',
    widthXMeters: 1.2,
    depthZMeters: 1.2,
    diameterMeters: Number(Math.min(1.5, Math.max(0.7, Math.min(inputs.platformLengthMeters, inputs.platformDepthMeters) * 0.48)).toFixed(2)),
    centerXMeters: Number((inputs.platformLengthMeters * 0.5).toFixed(2)),
    centerZMeters: Number((inputs.platformDepthMeters * 0.5).toFixed(2)),
    includeGuardrails: true,
    showEquipmentGhost: true,
    boxLegsAroundCutout: true,
    equipmentHeightMeters: Number((inputs.platformHeightMeters * Math.max(1, inputs.numberOfStories) + 1.1).toFixed(1)),
    breachScope: 'all_stories',
    breachStoryLevel: 1,
  });

  const cutoutList: PlatformCutoutConfig[] =
    inputs.cutouts && inputs.cutouts.length > 0
      ? inputs.cutouts.map((c, idx) => ({
          ...defaultSingleCutout(),
          ...c,
          id: c.id || `cut-${idx + 1}`,
          equipmentHeightMeters:
            c.equipmentHeightMeters ?? Number((inputs.platformHeightMeters * Math.max(1, inputs.numberOfStories) + 1.1).toFixed(1)),
          breachScope: c.breachScope || 'all_stories',
          breachStoryLevel: c.breachStoryLevel || 1,
        }))
      : inputs.cutout
      ? [
          {
            ...defaultSingleCutout(),
            ...inputs.cutout,
            id: inputs.cutout.id || 'cut-1',
            equipmentHeightMeters:
              inputs.cutout.equipmentHeightMeters ??
              Number((inputs.platformHeightMeters * Math.max(1, inputs.numberOfStories) + 1.1).toFixed(1)),
            breachScope: inputs.cutout.breachScope || 'all_stories',
            breachStoryLevel: inputs.cutout.breachStoryLevel || 1,
          },
        ]
      : [defaultSingleCutout()];

  const [selectedCutoutIdx, setSelectedCutoutIdx] = useState<number>(0);
  const safeCutIdx = Math.max(0, Math.min(cutoutList.length - 1, selectedCutoutIdx));
  const activeCutout = cutoutList[safeCutIdx];

  const setCutoutList = (nextList: PlatformCutoutConfig[]) => {
    const primaryFallback: PlatformCutoutConfig = nextList[0] || {
      ...defaultSingleCutout(),
      enabled: false,
    };
    setInputs((prev) => ({
      ...prev,
      cutouts: nextList,
      cutout: primaryFallback,
    }));
  };

  const updateCutoutAt = <K extends keyof PlatformCutoutConfig>(
    idx: number,
    field: K,
    value: PlatformCutoutConfig[K]
  ) => {
    const next = cutoutList.map((item, i) => (i === idx ? { ...item, [field]: value } : item));
    setCutoutList(next);
  };

  const handleAddCutout = (preset?: 'silo_center' | 'weigher_center' | 'front_notch' | 'right_notch') => {
    const Lx = inputs.platformLengthMeters;
    const Dz = inputs.platformDepthMeters;
    const Hy = inputs.platformHeightMeters;
    const n = cutoutList.length + 1;
    // Offset new cutout along X so it doesn't sit directly on top of #1
    const defaultCx = Number(Math.min(Lx - 0.7, Math.max(0.7, n % 2 === 0 ? Lx * 0.72 : Lx * 0.28)).toFixed(2));
    const defaultCz = Number((Dz * 0.5).toFixed(2));

    let created: PlatformCutoutConfig = {
      ...defaultSingleCutout(),
      id: `cut-${Date.now()}-${n}`,
      enabled: true,
      label: `Weigher / Silo #${n}`,
      centerXMeters: defaultCx,
      centerZMeters: defaultCz,
    };

    if (preset === 'weigher_center') {
      const w = Number(Math.min(1.4, Math.max(0.7, Lx * 0.30)).toFixed(2));
      const d = Number(Math.min(1.3, Math.max(0.7, Dz * 0.48)).toFixed(2));
      created = {
        ...created,
        label: `Multi-Head Weigher #${n}`,
        shape: 'rectangular',
        widthXMeters: w,
        depthZMeters: d,
        equipmentHeightMeters: 2.1,
        breachScope: inputs.numberOfStories > 1 ? 'single_layer' : 'all_stories',
        breachStoryLevel: inputs.numberOfStories,
      };
    } else if (preset === 'silo_center') {
      created = {
        ...created,
        label: `Process Silo #${n}`,
        shape: 'circular',
        diameterMeters: Number(Math.min(1.5, Math.max(0.7, Math.min(Lx, Dz) * 0.44)).toFixed(2)),
        equipmentHeightMeters: Number((Hy * 1.15).toFixed(1)),
        breachScope: inputs.numberOfStories > 1 ? 'single_layer' : 'all_stories',
        breachStoryLevel: 1,
      };
    } else if (preset === 'front_notch') {
      const w = Number(Math.min(1.6, Math.max(0.75, Lx * 0.34)).toFixed(2));
      const d = Number(Math.min(1.2, Math.max(0.55, Dz * 0.44)).toFixed(2));
      created = {
        ...created,
        label: `Front Edge U-Wrap #${n}`,
        shape: 'rectangular',
        widthXMeters: w,
        depthZMeters: d,
        centerZMeters: Number((Dz - d / 2).toFixed(2)),
      };
    } else if (preset === 'right_notch') {
      const w = Number(Math.min(1.4, Math.max(0.6, Lx * 0.30)).toFixed(2));
      const d = Number(Math.min(1.4, Math.max(0.65, Dz * 0.52)).toFixed(2));
      created = {
        ...created,
        label: `Right Edge U-Wrap #${n}`,
        shape: 'rectangular',
        widthXMeters: w,
        depthZMeters: d,
        centerXMeters: Number((Lx - w / 2).toFixed(2)),
        centerZMeters: Number((Dz / 2).toFixed(2)),
      };
    }

    const next = [...cutoutList, created];
    setCutoutList(next);
    setSelectedCutoutIdx(next.length - 1);
  };

  const handleDuplicateCutout = (idx: number) => {
    const src = cutoutList[idx];
    if (!src) return;
    const Lx = inputs.platformLengthMeters;
    const shiftedX = Number(
      (src.centerXMeters + 1.4 <= Lx - 0.5 ? src.centerXMeters + 1.4 : Math.max(0.5, src.centerXMeters - 1.4)).toFixed(2)
    );
    const clone: PlatformCutoutConfig = {
      ...src,
      id: `cut-${Date.now()}`,
      enabled: true,
      label: `${src.label} (Copy)`,
      centerXMeters: shiftedX,
    };
    const next = [...cutoutList, clone];
    setCutoutList(next);
    setSelectedCutoutIdx(next.length - 1);
  };

  const handleRemoveCutout = (idx: number) => {
    if (cutoutList.length <= 1) {
      setCutoutList([{ ...cutoutList[0], enabled: false }]);
      return;
    }
    const next = cutoutList.filter((_, i) => i !== idx);
    setCutoutList(next);
    setSelectedCutoutIdx(Math.max(0, Math.min(next.length - 1, idx - 1)));
  };

  const applyCutoutPreset = (preset: 'silo_center' | 'weigher_center' | 'front_notch' | 'right_notch') => {
    const Lx = inputs.platformLengthMeters;
    const Dz = inputs.platformDepthMeters;
    const cur = activeCutout;
    if (preset === 'silo_center') {
      const nextItem: PlatformCutoutConfig = {
        ...cur,
        enabled: true,
        label: 'Process Silo / Vessel',
        shape: 'circular',
        diameterMeters: Number(Math.min(1.8, Math.max(0.7, Math.min(Lx, Dz) * 0.50)).toFixed(2)),
        centerXMeters: Number((Lx / 2).toFixed(2)),
        centerZMeters: Number((Dz / 2).toFixed(2)),
        showEquipmentGhost: true,
      };
      setCutoutList(cutoutList.map((c, i) => (i === safeCutIdx ? nextItem : c)));
    } else if (preset === 'weigher_center') {
      const w = Number(Math.min(1.6, Math.max(0.7, Lx * 0.34)).toFixed(2));
      const d = Number(Math.min(1.5, Math.max(0.7, Dz * 0.50)).toFixed(2));
      const nextItem: PlatformCutoutConfig = {
        ...cur,
        enabled: true,
        label: 'Multi-Head Weigher',
        shape: 'rectangular',
        widthXMeters: w,
        depthZMeters: d,
        centerXMeters: Number((Lx / 2).toFixed(2)),
        centerZMeters: Number((Dz / 2).toFixed(2)),
        showEquipmentGhost: true,
      };
      setCutoutList(cutoutList.map((c, i) => (i === safeCutIdx ? nextItem : c)));
    } else if (preset === 'front_notch') {
      const w = Number(Math.min(1.8, Math.max(0.8, Lx * 0.36)).toFixed(2));
      const d = Number(Math.min(1.4, Math.max(0.6, Dz * 0.46)).toFixed(2));
      const nextItem: PlatformCutoutConfig = {
        ...cur,
        enabled: true,
        label: 'Front Edge U-Wrap',
        shape: 'rectangular',
        widthXMeters: w,
        depthZMeters: d,
        centerXMeters: Number((Lx / 2).toFixed(2)),
        centerZMeters: Number((Dz - d / 2).toFixed(2)),
        showEquipmentGhost: true,
      };
      setCutoutList(cutoutList.map((c, i) => (i === safeCutIdx ? nextItem : c)));
    } else {
      const w = Number(Math.min(1.5, Math.max(0.6, Lx * 0.32)).toFixed(2));
      const d = Number(Math.min(1.6, Math.max(0.7, Dz * 0.54)).toFixed(2));
      const nextItem: PlatformCutoutConfig = {
        ...cur,
        enabled: true,
        label: 'Right Edge U-Wrap',
        shape: 'rectangular',
        widthXMeters: w,
        depthZMeters: d,
        centerXMeters: Number((Lx - w / 2).toFixed(2)),
        centerZMeters: Number((Dz / 2).toFixed(2)),
        showEquipmentGhost: true,
      };
      setCutoutList(cutoutList.map((c, i) => (i === safeCutIdx ? nextItem : c)));
    }
  };

  const twoRPlusG = 2 * results.stairStepRiseMm + results.stairStepGoingMm;

  const renderUtilRow = (
    title: string,
    standardClause: string,
    detail: string,
    util: number,
    isPass: boolean,
    rowKey?: string
  ) => {
    const pct = Math.min(100, Math.max(0, util * 100));
    const barColor = !isPass
      ? 'bg-rose-600'
      : util > 0.85
      ? 'bg-amber-500'
      : 'bg-emerald-600';

    return (
      <tr key={rowKey} className="border-b border-slate-100 last:border-none">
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
              3D {results.storiesCount > 1 ? `${results.storiesCount}-Story ` : ''}{results.legsCount}-Leg Access Platform & Stairway Calculator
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
            Structural verification of {results.storiesCount}-story ({results.totalPlatformHeightMeters.toFixed(2)} m) {results.legsCount}-leg access platforms{(results.resolvedCutouts || []).length > 0 ? ` with ${(results.resolvedCutouts || []).length} deck cutout${(results.resolvedCutouts || []).length > 1 ? 's' : ''}` : ''}, inclined stairs, guardrails & eccentric payload per{' '}
            <span className="font-semibold text-slate-800">EN 1993-1-1 / EN 1993-1-4</span> &{' '}
            <span className="font-semibold text-slate-800">EN ISO 14122-2 / -3</span>.
            {metadata?.componentMark ? ` · Mark: ${metadata.componentMark}` : ''}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5 shrink-0">
          <button
            type="button"
            onClick={handleToggleDrawTopFrame}
            className={`px-3.5 py-2.5 rounded-xl text-xs font-bold inline-flex items-center gap-2 transition-colors cursor-pointer shrink-0 shadow-xs border ${
              showDrawTopFrame || inputs.drawnTopFrame?.enabled
                ? 'bg-amber-50 hover:bg-amber-100 text-amber-900 border-amber-300'
                : 'bg-white hover:bg-slate-50 text-slate-800 border-slate-300'
            }`}
            title="Draw or edit a custom 2D top frame (L-shape, U-shape, cross beams, cutouts) and apply directly to the 3D Platform"
          >
            <PenTool className="w-4 h-4 text-syspal-red" />
            <span>{showDrawTopFrame ? 'Close Top Frame Sketch' : 'Draw Top Frame'}</span>
          </button>
          {inputs.drawnTopFrame?.enabled && (
            <button
              type="button"
              onClick={() =>
                setInputs((prev) => ({
                  ...prev,
                  drawnTopFrame: prev.drawnTopFrame ? { ...prev.drawnTopFrame, enabled: false } : undefined,
                }))
              }
              className="px-3 py-2.5 bg-slate-100 hover:bg-slate-200 text-slate-700 border border-slate-300 rounded-xl text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer shrink-0"
              title="Revert 3D viewport to standard rectangular platform frame"
            >
              <RotateCcw className="w-3.5 h-3.5" />
              <span>Reset to Rect</span>
            </button>
          )}
          {onExportWord && (
            <button
              type="button"
              onClick={async () => {
                setIsExportingWord(true);
                try {
                  await onExportWord();
                } finally {
                  setIsExportingWord(false);
                }
              }}
              disabled={isExportingWord}
              className="px-4 py-2.5 bg-syspal-charcoal hover:bg-zinc-900 text-white rounded-xl text-xs font-bold inline-flex items-center gap-2 transition-colors cursor-pointer shrink-0 shadow-xs disabled:opacity-50"
              title="Generate a formatted Microsoft Word (.docx) technical calculation report explaining how every check passes"
            >
              <FileText className="w-4 h-4 text-rose-400" />
              <span>{isExportingWord ? 'Building Word...' : 'Export Word Report (.docx)'}</span>
            </button>
          )}
          {onExportPdf && (
            <button
              type="button"
              onClick={onExportPdf}
              className="px-4 py-2.5 bg-syspal-red hover:bg-syspal-red-hover text-white rounded-xl text-xs font-bold inline-flex items-center gap-2 transition-colors cursor-pointer shrink-0 shadow-xs"
            >
              <FileDown className="w-4 h-4 text-rose-100" />
              <span>Export 3D Platform Report (PDF)</span>
            </button>
          )}
        </div>
      </div>

      {/* Optional Interactive Top Frame Drawing Operation inside 3D Platform */}
      {showDrawTopFrame && (
        <div className="bg-amber-50/40 border border-amber-300 rounded-2xl p-4 space-y-3 shadow-xs">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h2 className="text-sm font-bold text-slate-900">
                Draw Top Frame Operation · Custom Perimeter, Cross Beams &amp; Cutouts
              </h2>
              <p className="text-[11px] text-slate-600">
                Sketch a freehand shape, place corners, draw internal X/Z or diagonal cross beams, and click Apply to update the 3D Platform model below.
              </p>
            </div>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => setShowDrawTopFrame(false)}
                className="px-3 py-1.5 text-xs font-semibold text-slate-700 bg-white hover:bg-slate-100 border border-slate-300 rounded-lg cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={!topFrameDraftResults.isValidPolygon}
                onClick={handleApplyDrawnTopFrame}
                className="px-3.5 py-1.5 text-xs font-bold text-white bg-syspal-red hover:bg-syspal-red-hover rounded-lg cursor-pointer disabled:opacity-40"
              >
                Apply Drawn Top Frame to 3D Platform
              </button>
            </div>
          </div>
          <TopFrameSketchCanvas
            inputs={topFrameDraft}
            results={topFrameDraftResults}
            onChange={setTopFrameDraft}
            onGenerate3D={handleApplyDrawnTopFrame}
          />
        </div>
      )}

      {/* 3D Interactive Viewport */}
      <div ref={viewportWrapRef}>
        <Platform3DViewport
          inputs={inputs}
          results={results}
          customSections={customSections}
          selectedWeldId={selectedWeldId}
          isPlacingWeld={isPlacingWeld}
          onSelectWeldId={setSelectedWeldId}
          onPlaceWeldAtPoint={handlePlaceWeldAtPoint}
          onTogglePlaceWeld={() => setIsPlacingWeld((v) => !v)}
          onToggleShowWeldSymbols={handleToggleShowWeldSymbols}
          onLegsQuantityChange={(qty) =>
            setInputs((prev) => ({
              ...prev,
              supportSpacingMode: 'by_leg_quantity',
              legsQuantity: qty,
            }))
          }
        />
      </div>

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
                <Layers className="w-4 h-4 text-syspal-red" />
                <h2 className="text-sm font-bold text-slate-900">1. Platform Dimensions & Steelwork</h2>
              </div>
              <span className="text-[11px] font-mono text-slate-500">
                {(results.resolvedCutouts || []).length > 0
                  ? `Net: ${results.platformAreaM2} m²/tier (${results.cutoutAreaM2} m² cut)`
                  : `Area: ${results.platformAreaM2} m²${results.storiesCount > 1 ? `/tier (${results.totalWalkableAreaM2} m²)` : ''}`}
              </span>
            </div>

            <div className="grid grid-cols-3 gap-3">
              <div>
                <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                  Length Lx (m)
                </label>
                <NumericInput
                  step={0.1}
                  min={1.2}
                  max={18}
                  fallback={1.2}
                  value={inputs.platformLengthMeters}
                  onChangeValue={(v) => updateField('platformLengthMeters', v)}
                  className="w-full px-2.5 py-1.5 text-sm font-mono border border-slate-300 rounded-lg focus:ring-2 focus:ring-syspal-red focus:border-syspal-red"
                />
              </div>
              <div>
                <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                  Depth Dz (m)
                </label>
                <NumericInput
                  step={0.1}
                  min={0.8}
                  max={12}
                  fallback={0.8}
                  value={inputs.platformDepthMeters}
                  onChangeValue={(v) => updateField('platformDepthMeters', v)}
                  className="w-full px-2.5 py-1.5 text-sm font-mono border border-slate-300 rounded-lg focus:ring-2 focus:ring-syspal-red focus:border-syspal-red"
                />
              </div>
              <div>
                <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                  {results.storiesCount > 1 ? 'Story Hy (m)' : 'Deck Height Hy (m)'}
                </label>
                <NumericInput
                  step={0.1}
                  min={0.5}
                  max={10}
                  fallback={0.5}
                  value={inputs.platformHeightMeters}
                  onChangeValue={(v) => updateField('platformHeightMeters', v)}
                  className="w-full px-2.5 py-1.5 text-sm font-mono border border-slate-300 rounded-lg focus:ring-2 focus:ring-syspal-red focus:border-syspal-red"
                />
              </div>
            </div>

            {/* Number of Stories (Multi-Story Tiers) */}
            <div className="bg-syspal-tint border border-syspal-tint-border rounded-xl p-3 space-y-2">
              <div className="flex items-center justify-between gap-3">
                <div>
                  <label className="block text-[11px] font-bold text-syspal-charcoal">
                    Number of Stories / Levels (1 – 6)
                  </label>
                  <div className="text-[11px] font-mono text-syspal-red">
                    Total Top Height: {results.totalPlatformHeightMeters.toFixed(2)} m · Walkable: {results.totalWalkableAreaM2} m²
                  </div>
                </div>
                <NumericInput
                  integer
                  step={1}
                  min={1}
                  max={6}
                  fallback={1}
                  value={inputs.numberOfStories || 1}
                  onChangeValue={(v) => updateField('numberOfStories', v)}
                  aria-label="Number of Stories"
                  className="w-20 px-2.5 py-1.5 text-sm font-mono font-bold text-center bg-white border border-syspal-tint-border rounded-lg focus:ring-2 focus:ring-syspal-red"
                />
              </div>
              <div className="flex flex-wrap gap-1.5">
                {[1, 2, 3, 4].map((n) => (
                  <button
                    key={n}
                    type="button"
                    onClick={() => updateField('numberOfStories', n)}
                    className={`px-2.5 py-1 text-[11px] font-semibold rounded-md border transition-colors cursor-pointer ${
                      (inputs.numberOfStories || 1) === n
                        ? 'bg-syspal-red text-white border-syspal-red'
                        : 'bg-white text-slate-700 border-syspal-tint-border hover:bg-rose-50'
                    }`}
                  >
                    {n} {n === 1 ? 'Story' : 'Stories'}
                  </button>
                ))}
              </div>
            </div>

            {/* Support Spacing Mode: By Leg Quantity OR Exact Support Distance (m) */}
            <div className="bg-slate-50 border border-slate-200 rounded-xl p-3 space-y-2.5">
              <div className="flex items-center justify-between gap-2 flex-wrap">
                <label className="block text-[11px] font-bold text-slate-700">
                  Support Leg Spacing &amp; Quantity
                </label>
                <div className="inline-flex rounded-lg border border-slate-300 bg-white p-0.5">
                  <button
                    type="button"
                    onClick={() => updateField('supportSpacingMode', 'by_leg_quantity' as SupportSpacingMode)}
                    className={`px-2 py-1 text-[10px] font-bold rounded-md transition-colors cursor-pointer ${
                      (inputs.supportSpacingMode || 'by_leg_quantity') === 'by_leg_quantity'
                        ? 'bg-syspal-charcoal text-white'
                        : 'text-slate-600 hover:bg-slate-100'
                    }`}
                  >
                    By Leg Qty
                  </button>
                  <button
                    type="button"
                    onClick={() =>
                      setInputs((prev) => ({
                        ...prev,
                        supportSpacingMode: 'by_support_distance',
                        supportDistanceMeters: prev.supportDistanceMeters || 1.5,
                      }))
                    }
                    className={`px-2 py-1 text-[10px] font-bold rounded-md transition-colors cursor-pointer ${
                      inputs.supportSpacingMode === 'by_support_distance'
                        ? 'bg-syspal-red text-white'
                        : 'text-slate-600 hover:bg-slate-100'
                    }`}
                  >
                    Specify Support Distance
                  </button>
                </div>
              </div>

              {(inputs.supportSpacingMode || 'by_leg_quantity') === 'by_leg_quantity' ? (
                <>
                  <div className="flex items-center justify-between gap-3">
                    <div className="text-[11px] font-mono text-slate-500">
                      {results.baysAlongLength} span bay(s) · Eff. Beam Span = {results.effectiveBeamSpanMeters.toFixed(2)} m
                    </div>
                    <NumericInput
                      integer
                      step={1}
                      min={4}
                      max={100}
                      fallback={4}
                      value={inputs.legsQuantity || 4}
                      onChangeValue={(v) => updateField('legsQuantity', v)}
                      aria-label="Support Legs Quantity"
                      className="w-24 px-2.5 py-1.5 text-sm font-mono font-bold text-center bg-white border border-slate-300 rounded-lg focus:ring-2 focus:ring-syspal-red focus:border-syspal-red"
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
                            ? 'bg-syspal-charcoal text-white border-syspal-charcoal'
                            : 'bg-white text-slate-700 border-slate-200 hover:bg-syspal-tint'
                        }`}
                      >
                        {qty} Legs ({Math.ceil(qty / 2)}×2)
                      </button>
                    ))}
                  </div>
                </>
              ) : (
                <>
                  <div className="flex items-center justify-between gap-3">
                    <div>
                      <div className="text-[11px] font-semibold text-slate-700">
                        Center-to-Center Support Distance (m)
                      </div>
                      <div className="text-[11px] font-mono text-slate-500">
                        Auto-fits <strong className="text-slate-900">{results.legsCount} Legs</strong> ({results.baysAlongLength} bays @ {results.effectiveBeamSpanMeters.toFixed(2)}m)
                        {results.endCantileverOverhangMeters > 0.01
                          ? ` · ${results.endCantileverOverhangMeters.toFixed(2)}m end overhang`
                          : ' · Flush ends'}
                      </div>
                    </div>
                    <NumericInput
                      step={0.1}
                      min={0.4}
                      max={inputs.platformLengthMeters}
                      fallback={1.5}
                      value={inputs.supportDistanceMeters ?? 1.5}
                      onChangeValue={(v) => updateField('supportDistanceMeters', v)}
                      aria-label="Support Distance in Meters"
                      className="w-24 px-2.5 py-1.5 text-sm font-mono font-bold text-center bg-white border border-syspal-tint-border rounded-lg focus:ring-2 focus:ring-syspal-red focus:border-syspal-red"
                    />
                  </div>
                  <div className="flex flex-wrap gap-1.5">
                    {[1.0, 1.2, 1.5, 2.0, 2.5].map((dist) => (
                      <button
                        key={dist}
                        type="button"
                        onClick={() =>
                          updateField(
                            'supportDistanceMeters',
                            Math.min(inputs.platformLengthMeters, dist)
                          )
                        }
                        className={`px-2.5 py-1 text-[11px] font-semibold rounded-md border transition-colors cursor-pointer ${
                          Math.abs((inputs.supportDistanceMeters ?? 1.5) - dist) < 0.01
                            ? 'bg-syspal-red text-white border-syspal-red'
                            : 'bg-white text-slate-700 border-slate-200 hover:bg-syspal-tint'
                        }`}
                      >
                        {dist.toFixed(1)} m Centers
                      </button>
                    ))}
                  </div>
                </>
              )}
            </div>

            {/* Material Selection: Standard Grades OR Custom Material */}
            <div className="space-y-2.5">
              <div className="flex items-center justify-between">
                <label className="text-[11px] font-semibold text-slate-600">
                  Structural Material & Grade
                </label>
                <label className="inline-flex items-center gap-1.5 text-[11px] font-bold text-syspal-red cursor-pointer">
                  <input
                    type="checkbox"
                    checked={inputs.useCustomMaterial}
                    onChange={(e) => updateField('useCustomMaterial', e.target.checked)}
                    className="w-3.5 h-3.5 rounded border-syspal-tint-border text-syspal-red"
                  />
                  <span>Use Custom Material</span>
                </label>
              </div>

              <div className="flex flex-wrap gap-1.5">
                {(['304', '304L', '316', '316L', 'S355', 'S275'] as SteelGrade[]).map((grade) => {
                  const isActive = !inputs.useCustomMaterial && inputs.steelGrade === grade;
                  return (
                    <button
                      key={grade}
                      type="button"
                      onClick={() =>
                        setInputs((prev) => ({
                          ...prev,
                          useCustomMaterial: false,
                          steelGrade: grade,
                        }))
                      }
                      className={`px-2.5 py-1 text-[11px] font-bold rounded-md border transition-colors cursor-pointer ${
                        isActive
                          ? 'bg-syspal-red text-white border-syspal-red shadow-xs'
                          : 'bg-white text-slate-700 border-slate-300 hover:border-syspal-red/60 hover:bg-rose-50/40'
                      }`}
                    >
                      {grade === '304L' ? '304L (Default)' : grade}
                    </button>
                  );
                })}
              </div>

              {!inputs.useCustomMaterial ? (
                <select
                  value={inputs.steelGrade}
                  onChange={(e) => updateField('steelGrade', e.target.value as SteelGrade)}
                  className="w-full px-3 py-2 text-xs font-semibold bg-white border border-slate-300 rounded-lg focus:ring-2 focus:ring-syspal-red"
                >
                  {(Object.keys(STEEL_GRADES) as SteelGrade[]).map((grade) => (
                    <option key={grade} value={grade}>
                      {STEEL_GRADES[grade].name} — fy={STEEL_GRADES[grade].fy} MPa
                    </option>
                  ))}
                </select>
              ) : (
                <div className="bg-syspal-tint border border-syspal-tint-border rounded-xl p-3 space-y-2.5">
                  <div className="flex flex-wrap gap-1.5">
                    <button
                      type="button"
                      onClick={() => applyCustomMaterialPreset('alu6082')}
                      className="px-2 py-1 text-[10px] font-semibold bg-white hover:bg-rose-50 border border-syspal-tint-border rounded cursor-pointer"
                    >
                      Aluminum 6082-T6
                    </button>
                    <button
                      type="button"
                      onClick={() => applyCustomMaterialPreset('duplex2205')}
                      className="px-2 py-1 text-[10px] font-semibold bg-white hover:bg-rose-50 border border-syspal-tint-border rounded cursor-pointer"
                    >
                      Duplex 2205
                    </button>
                    <button
                      type="button"
                      onClick={() => applyCustomMaterialPreset('s690ql')}
                      className="px-2 py-1 text-[10px] font-semibold bg-white hover:bg-rose-50 border border-syspal-tint-border rounded cursor-pointer"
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
                      <NumericInput
                        step={5}
                        min={50}
                        fallback={250}
                        value={inputs.customMaterial.fyMpa}
                        onChangeValue={(v) => updateCustomMaterial('fyMpa', v)}
                        className="w-full px-2 py-1 text-xs font-mono bg-white border border-slate-300 rounded-md"
                      />
                    </div>
                    <div>
                      <label className="block text-[10px] font-semibold text-slate-600 mb-0.5">
                        Modulus E (GPa)
                      </label>
                      <NumericInput
                        step={5}
                        min={20}
                        fallback={210}
                        value={inputs.customMaterial.eModulusGpa}
                        onChangeValue={(v) => updateCustomMaterial('eModulusGpa', v)}
                        className="w-full px-2 py-1 text-xs font-mono bg-white border border-slate-300 rounded-md"
                      />
                    </div>
                    <div>
                      <label className="block text-[10px] font-semibold text-slate-600 mb-0.5">
                        Density (kg/m³)
                      </label>
                      <NumericInput
                        step={50}
                        min={500}
                        fallback={7850}
                        value={inputs.customMaterial.densityKgPerM3}
                        onChangeValue={(v) => updateCustomMaterial('densityKgPerM3', v)}
                        className="w-full px-2 py-1 text-xs font-mono bg-white border border-slate-300 rounded-md"
                      />
                    </div>
                  </div>

                  <div className="grid grid-cols-3 gap-2 items-center">
                    <div>
                      <label className="block text-[10px] font-semibold text-slate-600 mb-0.5">
                        γM0
                      </label>
                      <NumericInput
                        step={0.05}
                        min={1.0}
                        fallback={1.05}
                        value={inputs.customMaterial.gammaM0}
                        onChangeValue={(v) => updateCustomMaterial('gammaM0', v)}
                        className="w-full px-2 py-1 text-xs font-mono bg-white border border-slate-300 rounded-md"
                      />
                    </div>
                    <div>
                      <label className="block text-[10px] font-semibold text-slate-600 mb-0.5">
                        γM1
                      </label>
                      <NumericInput
                        step={0.05}
                        min={1.0}
                        fallback={1.05}
                        value={inputs.customMaterial.gammaM1}
                        onChangeValue={(v) => updateCustomMaterial('gammaM1', v)}
                        className="w-full px-2 py-1 text-xs font-mono bg-white border border-slate-300 rounded-md"
                      />
                    </div>
                    <label className="inline-flex items-center gap-1.5 text-[10px] font-semibold text-slate-700 pt-3 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={inputs.customMaterial.isStainlessOrAlloy}
                        onChange={(e) => updateCustomMaterial('isStainlessOrAlloy', e.target.checked)}
                        className="w-3.5 h-3.5 rounded border-slate-300 text-syspal-red"
                      />
                      <span>Alloy Finish</span>
                    </label>
                  </div>

                  {(savedMaterials.length > 0 || onSaveCustomMaterial) && (
                    <div className="flex items-center justify-between gap-2 pt-2 border-t border-syspal-tint-border/70 flex-wrap">
                      {savedMaterials.length > 0 ? (
                        <select
                          value=""
                          onChange={(e) => {
                            const found = savedMaterials.find((m) => m.id === e.target.value);
                            if (found) {
                              setInputs((prev) => ({
                                ...prev,
                                useCustomMaterial: true,
                                customMaterial: {
                                  name: found.name,
                                  fyMpa: found.fyMpa,
                                  fuMpa: found.fuMpa,
                                  eModulusGpa: found.eModulusGpa,
                                  densityKgPerM3: found.densityKgPerM3,
                                  gammaM0: found.gammaM0,
                                  gammaM1: found.gammaM1,
                                  isStainlessOrAlloy: found.isStainlessOrAlloy,
                                },
                              }));
                            }
                          }}
                          className="flex-1 min-w-[140px] px-2 py-1 text-[10px] font-semibold bg-white border border-syspal-tint-border rounded-md"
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
                              id: `mat-${Date.now()}`,
                              createdAt: new Date().toISOString().split('T')[0],
                              source: '3D Platform',
                            })
                          }
                          className="px-2.5 py-1 text-[10px] font-bold text-white bg-syspal-red hover:bg-syspal-charcoal rounded-md inline-flex items-center gap-1 cursor-pointer"
                        >
                          <BookmarkPlus className="w-3 h-3" />
                          <span>Save to Material Library</span>
                        </button>
                      )}
                    </div>
                  )}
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
                      className="text-[10px] font-bold text-syspal-red hover:text-syspal-charcoal inline-flex items-center gap-0.5 cursor-pointer"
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
                      className="text-[10px] font-bold text-syspal-red hover:text-syspal-charcoal inline-flex items-center gap-0.5 cursor-pointer"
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

            {/* Vertical Support Size & Wall Thickness Override */}
            <div className="bg-slate-50 border border-slate-200 rounded-xl p-3 space-y-2.5">
              <div className="flex items-center justify-between gap-2 flex-wrap">
                <div>
                  <div className="text-[11px] font-bold text-slate-800">
                    Vertical Support Size &amp; Wall Thickness
                  </div>
                  <div className="text-[10px] font-mono text-slate-500">
                    Active Leg: <strong className="text-slate-800">{results.verticalSupportSummary || activeColCatalogSec.designation}</strong>
                  </div>
                </div>
                <div className="inline-flex rounded-lg border border-slate-300 bg-white p-0.5">
                  <button
                    type="button"
                    onClick={() => updateVerticalSpec({ useCustomSize: false })}
                    className={`px-2.5 py-1 text-[10px] font-bold rounded-md cursor-pointer ${
                      !verticalSpec.useCustomSize ? 'bg-slate-800 text-white' : 'text-slate-600 hover:bg-slate-100'
                    }`}
                  >
                    Catalog Section
                  </button>
                  <button
                    type="button"
                    onClick={() =>
                      updateVerticalSpec({
                        useCustomSize: true,
                        widthMm: verticalSpec.widthMm || activeColCatalogSec.width || 150,
                        depthMm: verticalSpec.depthMm || activeColCatalogSec.depth || 150,
                        thicknessMm: verticalSpec.thicknessMm || activeColCatalogSec.webThickness || 4.5,
                      })
                    }
                    className={`px-2.5 py-1 text-[10px] font-bold rounded-md cursor-pointer ${
                      verticalSpec.useCustomSize ? 'bg-syspal-red text-white' : 'text-slate-600 hover:bg-slate-100'
                    }`}
                  >
                    Custom Size &amp; Thickness
                  </button>
                </div>
              </div>

              {verticalSpec.useCustomSize && (
                <div className="grid grid-cols-3 gap-2">
                  <div>
                    <label className="block text-[10px] font-semibold text-slate-600 mb-0.5">
                      Width B (mm)
                    </label>
                    <NumericInput
                      step={5}
                      min={30}
                      max={400}
                      fallback={60}
                      value={verticalSpec.widthMm}
                      onChangeValue={(v) => updateVerticalSpec({ widthMm: v })}
                      className="w-full px-2 py-1 text-xs font-mono font-bold bg-white border border-slate-300 rounded-md"
                    />
                  </div>
                  <div>
                    <label className="block text-[10px] font-semibold text-slate-600 mb-0.5">
                      Depth H (mm)
                    </label>
                    <NumericInput
                      step={5}
                      min={30}
                      max={400}
                      fallback={60}
                      value={verticalSpec.depthMm}
                      onChangeValue={(v) => updateVerticalSpec({ depthMm: v })}
                      className="w-full px-2 py-1 text-xs font-mono font-bold bg-white border border-slate-300 rounded-md"
                    />
                  </div>
                  <div>
                    <label className="block text-[10px] font-semibold text-slate-600 mb-0.5">
                      Thickness t (mm)
                    </label>
                    <NumericInput
                      step={0.5}
                      min={2}
                      max={25}
                      fallback={4.5}
                      value={verticalSpec.thicknessMm}
                      onChangeValue={(v) => updateVerticalSpec({ thicknessMm: v })}
                      className="w-full px-2 py-1 text-xs font-mono font-bold text-syspal-red bg-white border border-rose-300 rounded-md"
                    />
                  </div>
                  {onAddCustomSection && (
                    <div className="col-span-3 flex justify-end pt-0.5">
                      <button
                        type="button"
                        onClick={() => {
                          const cat: 'SHS' | 'RHS' = Math.abs(verticalSpec.widthMm - verticalSpec.depthMm) < 0.5 ? 'SHS' : 'RHS';
                          const sec = calculateSectionProperties({
                            designation: `${cat} ${verticalSpec.widthMm} × ${verticalSpec.depthMm} × ${verticalSpec.thicknessMm} (3D Legs)`,
                            category: cat,
                            depth: verticalSpec.depthMm,
                            width: verticalSpec.widthMm,
                            webThickness: verticalSpec.thicknessMm,
                            flangeThickness: verticalSpec.thicknessMm,
                          });
                          onAddCustomSection(sec);
                        }}
                        className="px-2.5 py-1 text-[10px] font-bold text-syspal-red hover:bg-syspal-red hover:text-white bg-white border border-syspal-tint-border rounded-md inline-flex items-center gap-1 transition-colors cursor-pointer"
                      >
                        <BookmarkPlus className="w-3 h-3" />
                        <span>Save Profile to Material Library</span>
                      </button>
                    </div>
                  )}
                </div>
              )}
            </div>

            <div className="flex items-center justify-between gap-2 bg-rose-50/60 border border-syspal-tint-border rounded-lg px-3 py-2">
              <div className="text-[11px] text-slate-700">
                <span className="font-bold text-slate-900">Syspal 304L Spec:</span> SHS 150×150×4.5 frame/legs + SHS 60×60×5 cross supports
              </div>
              <button
                type="button"
                onClick={() =>
                  setInputs((prev) => ({
                    ...prev,
                    useCustomMaterial: false,
                    steelGrade: '304L',
                    perimeterBeamSectionId: 'shs-150-150-4.5-304l',
                    columnSectionId: 'shs-150-150-4.5-304l',
                    verticalSupportSpec: { useCustomSize: false, widthMm: 150, depthMm: 150, thicknessMm: 4.5 },
                    topFrameBoxSupports: {
                      ...legacyBox,
                      ...(prev.topFrameBoxSupports || {}),
                      boxSectionId: 'shs-60-60-5-304l',
                      zSupports: {
                        ...zSupportsCfg,
                        sectionId: 'shs-60-60-5-304l',
                        boxSpec: { useCustomSize: false, widthMm: 60, depthMm: 60, thicknessMm: 5 },
                      },
                      xSupports: {
                        ...xSupportsCfg,
                        sectionId: 'shs-60-60-5-304l',
                        boxSpec: { useCustomSize: false, widthMm: 60, depthMm: 60, thicknessMm: 5 },
                      },
                    },
                  }))
                }
                className="shrink-0 px-2.5 py-1 text-[10px] font-bold bg-syspal-red hover:bg-syspal-charcoal text-white rounded-md transition-colors cursor-pointer"
              >
                Apply 304L Default SHS
              </button>
            </div>

            {/* Dual X Supports & Z Supports (Top Frame Cross Supports with Independent Sizes & Thicknesses) */}
            <div className="bg-slate-50 border border-slate-200 rounded-xl p-3.5 space-y-3">
              <div className="flex items-center justify-between gap-2 flex-wrap">
                <div>
                  <label className="block text-[11px] font-bold text-slate-800">
                    Top Frame Cross Supports (X Support &amp; Z Support Sizes / Thickness)
                  </label>
                  <div className="text-[11px] font-mono text-slate-500">
                    Z-Beams: {results.zSupportEnabled ? `${(results.resolvedZSupportPositionsMeters || []).length}×` : 'Off'} · X-Beams:{' '}
                    {results.xSupportEnabled ? `${(results.resolvedXSupportPositionsMeters || []).length}×` : 'Off'} · Max Span{' '}
                    <strong className="text-slate-800">{results.topFrameBoxMaxClearSpanMeters.toFixed(2)} m</strong>
                  </div>
                </div>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => {
                      if (!showDrawTopFrame) {
                        setTopFrameDraft(convertPlatform3DToSketchInputs(inputs, results));
                        setShowDrawTopFrame(true);
                      }
                      window.scrollTo({ top: 0, behavior: 'smooth' });
                    }}
                    className="text-[10px] font-bold text-syspal-red bg-white hover:bg-syspal-tint px-2 py-0.5 rounded border border-syspal-tint-border inline-flex items-center gap-1 cursor-pointer"
                  >
                    <PenTool className="w-3 h-3" />
                    <span>Draw Top Frame</span>
                  </button>
                  <span
                    className={`text-[10px] font-mono font-bold px-2 py-0.5 rounded border ${
                      results.isBoxSupportPass
                        ? 'bg-sky-50 text-sky-800 border-sky-200'
                        : 'bg-rose-50 text-rose-700 border-rose-200'
                    }`}
                  >
                    Max ULS {(results.boxSupportUtilization * 100).toFixed(1)}%
                  </span>
                </div>
              </div>

              {(
                [
                  {
                    axis: 'z' as const,
                    title: 'Z Supports (Span Across Depth Z, Placed Along X)',
                    cfg: zSupportsCfg,
                    axisLimitM: inputs.platformLengthMeters,
                    coordPrefix: 'X',
                    positions: results.resolvedZSupportPositionsMeters || [],
                    summary: results.zSupportSectionSummary || 'SHS 60 × 60 × 5',
                    util: results.zSupportUtilization ?? 0,
                    isPass: results.isZSupportPass ?? true,
                    med: results.zSupportMomentMedKnM ?? 0,
                    mcrd: results.zSupportMomentMcRdKnM ?? 0,
                  },
                  {
                    axis: 'x' as const,
                    title: 'X Supports (Span Along Length X, Placed Across Z)',
                    cfg: xSupportsCfg,
                    axisLimitM: inputs.platformDepthMeters,
                    coordPrefix: 'Z',
                    positions: results.resolvedXSupportPositionsMeters || [],
                    summary: results.xSupportSectionSummary || 'SHS 60 × 60 × 5',
                    util: results.xSupportUtilization ?? 0,
                    isPass: results.isXSupportPass ?? true,
                    med: results.xSupportMomentMedKnM ?? 0,
                    mcrd: results.xSupportMomentMcRdKnM ?? 0,
                  },
                ]
              ).map((ax) => {
                const axCatSec =
                  allSections.find((s) => s.id === ax.cfg.sectionId) ||
                  STANDARD_SECTIONS.find((s) => s.id === 'shs-60-60-5-304l') ||
                  STANDARD_SECTIONS[4];
                const axSpec: CustomBoxDimSpec = {
                  useCustomSize: false,
                  widthMm: axCatSec.width || 60,
                  depthMm: axCatSec.depth || 60,
                  thicknessMm: axCatSec.webThickness || 5,
                  ...(ax.cfg.boxSpec || {}),
                };
                return (
                  <div key={ax.axis} className="bg-white border border-slate-200 rounded-xl p-3 space-y-2.5">
                    <div className="flex items-center justify-between gap-2 flex-wrap">
                      <label className="inline-flex items-center gap-2 cursor-pointer">
                        <input
                          type="checkbox"
                          checked={ax.cfg.enabled}
                          onChange={(e) => updateAxisSupports(ax.axis, { enabled: e.target.checked })}
                          className="w-4 h-4 rounded border-slate-300 text-syspal-red"
                        />
                        <span className="text-xs font-bold text-slate-900">{ax.title}</span>
                      </label>
                      {ax.cfg.enabled && (
                        <span
                          className={`text-[10px] font-mono font-bold px-1.5 py-0.5 rounded border ${
                            ax.isPass
                              ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                              : 'bg-rose-50 text-rose-700 border-rose-200'
                          }`}
                        >
                          {(ax.util * 100).toFixed(1)}% ULS
                        </span>
                      )}
                    </div>

                    {ax.cfg.enabled && (
                      <div className="space-y-2.5 pt-1 border-t border-slate-100">
                        <div className="flex items-center justify-between gap-2 flex-wrap">
                          <span className="text-[10px] font-mono text-slate-600">
                            Active: <strong className="text-slate-900">{ax.summary}</strong>
                          </span>
                          <div className="inline-flex rounded-md border border-slate-200 bg-slate-50 p-0.5">
                            <button
                              type="button"
                              onClick={() => updateAxisBoxSpec(ax.axis, { useCustomSize: false })}
                              className={`px-2 py-0.5 text-[10px] font-bold rounded cursor-pointer ${
                                !axSpec.useCustomSize ? 'bg-slate-800 text-white' : 'text-slate-600'
                              }`}
                            >
                              Catalog
                            </button>
                            <button
                              type="button"
                              onClick={() =>
                                updateAxisBoxSpec(ax.axis, {
                                  useCustomSize: true,
                                  widthMm: axSpec.widthMm || axCatSec.width || 60,
                                  depthMm: axSpec.depthMm || axCatSec.depth || 60,
                                  thicknessMm: axSpec.thicknessMm || axCatSec.webThickness || 5,
                                })
                              }
                              className={`px-2 py-0.5 text-[10px] font-bold rounded cursor-pointer ${
                                axSpec.useCustomSize ? 'bg-syspal-red text-white' : 'text-slate-600'
                              }`}
                            >
                              Custom Size &amp; Thickness
                            </button>
                          </div>
                        </div>

                        {!axSpec.useCustomSize ? (
                          <div className="flex items-center gap-2">
                            <select
                              value={ax.cfg.sectionId}
                              onChange={(e) => updateAxisSupports(ax.axis, { sectionId: e.target.value })}
                              className="w-full px-2 py-1.5 text-xs bg-white border border-slate-300 rounded-lg"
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
                              <optgroup label="Standard Box &amp; Frame Sections">
                                {STANDARD_SECTIONS.map((s) => (
                                  <option key={s.id} value={s.id}>
                                    {s.designation} ({s.massPerMeter} kg/m)
                                  </option>
                                ))}
                              </optgroup>
                            </select>
                            {onAddCustomSection && (
                              <button
                                type="button"
                                onClick={() => setCustomModalTarget(ax.axis === 'z' ? 'box_z' : 'box_x')}
                                className="shrink-0 text-[10px] font-bold text-syspal-red hover:text-syspal-charcoal inline-flex items-center gap-0.5 cursor-pointer"
                              >
                                <Plus className="w-3 h-3" />
                                <span>New</span>
                              </button>
                            )}
                          </div>
                        ) : (
                          <div className="grid grid-cols-3 gap-2">
                            <div>
                              <label className="block text-[10px] font-semibold text-slate-600 mb-0.5">
                                Width (mm)
                              </label>
                              <NumericInput
                                step={5}
                                min={25}
                                max={350}
                                fallback={60}
                                value={axSpec.widthMm}
                                onChangeValue={(v) => updateAxisBoxSpec(ax.axis, { widthMm: v })}
                                className="w-full px-2 py-1 text-xs font-mono font-bold border border-slate-300 rounded-md"
                              />
                            </div>
                            <div>
                              <label className="block text-[10px] font-semibold text-slate-600 mb-0.5">
                                Depth (mm)
                              </label>
                              <NumericInput
                                step={5}
                                min={25}
                                max={350}
                                fallback={60}
                                value={axSpec.depthMm}
                                onChangeValue={(v) => updateAxisBoxSpec(ax.axis, { depthMm: v })}
                                className="w-full px-2 py-1 text-xs font-mono font-bold border border-slate-300 rounded-md"
                              />
                            </div>
                            <div>
                              <label className="block text-[10px] font-semibold text-slate-600 mb-0.5">
                                Wall Thick (mm)
                              </label>
                              <NumericInput
                                step={0.5}
                                min={2}
                                max={25}
                                fallback={5}
                                value={axSpec.thicknessMm}
                                onChangeValue={(v) => updateAxisBoxSpec(ax.axis, { thicknessMm: v })}
                                className="w-full px-2 py-1 text-xs font-mono font-bold text-syspal-red border border-rose-300 rounded-md"
                              />
                            </div>
                            {onAddCustomSection && (
                              <div className="col-span-3 flex justify-end pt-0.5">
                                <button
                                  type="button"
                                  onClick={() => {
                                    const cat: 'SHS' | 'RHS' = Math.abs(axSpec.widthMm - axSpec.depthMm) < 0.5 ? 'SHS' : 'RHS';
                                    const sec = calculateSectionProperties({
                                      designation: `${cat} ${axSpec.widthMm} × ${axSpec.depthMm} × ${axSpec.thicknessMm} (${ax.axis.toUpperCase()}-Support)`,
                                      category: cat,
                                      depth: axSpec.depthMm,
                                      width: axSpec.widthMm,
                                      webThickness: axSpec.thicknessMm,
                                      flangeThickness: axSpec.thicknessMm,
                                    });
                                    onAddCustomSection(sec);
                                  }}
                                  className="px-2 py-1 text-[10px] font-bold text-syspal-red hover:bg-syspal-red hover:text-white bg-white border border-syspal-tint-border rounded-md inline-flex items-center gap-1 transition-colors cursor-pointer"
                                >
                                  <BookmarkPlus className="w-3 h-3" />
                                  <span>Save {ax.axis.toUpperCase()}-Box to Library</span>
                                </button>
                              </div>
                            )}
                          </div>
                        )}

                        <div className="grid grid-cols-3 gap-1 bg-slate-50 p-1 rounded-lg border border-slate-200">
                          {(
                            [
                              { id: 'auto_grid', label: 'Auto Grid' },
                              { id: 'align_to_legs', label: ax.axis === 'z' ? 'Align to Legs' : 'Centerline' },
                              { id: 'custom_positions', label: 'Custom' },
                            ] as { id: BoxSupportPlacementMode; label: string }[]
                          ).map((tab) => (
                            <button
                              key={tab.id}
                              type="button"
                              onClick={() => handleSwitchAxisPlacementMode(ax.axis, tab.id)}
                              className={`px-2 py-1 text-[10px] font-bold rounded-md transition-colors cursor-pointer ${
                                ax.cfg.placementMode === tab.id
                                  ? 'bg-syspal-red text-white'
                                  : 'text-slate-600 hover:bg-slate-200'
                              }`}
                            >
                              {tab.label}
                            </button>
                          ))}
                        </div>

                        {ax.cfg.placementMode === 'auto_grid' && (
                          <div className="flex items-center justify-between gap-2 flex-wrap">
                            <span className="text-[11px] font-semibold text-slate-600">
                              Pitch Along {ax.coordPrefix} (m)
                            </span>
                            <div className="flex items-center gap-1.5">
                              {[0.75, 1.0, 1.25].map((sp) => (
                                <button
                                  key={sp}
                                  type="button"
                                  onClick={() => updateAxisSupports(ax.axis, { autoSpacingMeters: Math.min(ax.axisLimitM, sp) })}
                                  className={`px-1.5 py-0.5 text-[10px] font-semibold rounded border cursor-pointer ${
                                    Math.abs(ax.cfg.autoSpacingMeters - sp) < 0.03
                                      ? 'bg-syspal-charcoal text-white border-syspal-charcoal'
                                      : 'bg-white text-slate-700 border-slate-200'
                                  }`}
                                >
                                  {sp.toFixed(2)}m
                                </button>
                              ))}
                              <NumericInput
                                step={0.05}
                                min={0.35}
                                max={ax.axisLimitM}
                                fallback={0.75}
                                value={ax.cfg.autoSpacingMeters}
                                onChangeValue={(v) => updateAxisSupports(ax.axis, { autoSpacingMeters: v })}
                                className="w-18 px-1.5 py-1 text-xs font-mono font-bold text-center border border-slate-300 rounded-md"
                              />
                            </div>
                          </div>
                        )}

                        {ax.cfg.placementMode === 'custom_positions' && (
                          <div className="space-y-1.5">
                            <div className="flex flex-wrap items-center gap-1.5">
                              {[1, 2, 3].map((cnt) => (
                                <button
                                  key={cnt}
                                  type="button"
                                  onClick={() => handleSpaceEquallyAxis(ax.axis, cnt)}
                                  className="px-2 py-0.5 text-[10px] font-semibold bg-slate-50 hover:bg-syspal-tint border border-slate-200 rounded cursor-pointer"
                                >
                                  Space {cnt}×
                                </button>
                              ))}
                              {ax.axis === 'z' && (
                                <button
                                  type="button"
                                  onClick={handleSyncZSupportsToLegs}
                                  className="px-2 py-0.5 text-[10px] font-semibold bg-slate-50 hover:bg-syspal-tint border border-slate-200 rounded cursor-pointer"
                                >
                                  Sync Legs
                                </button>
                              )}
                              <button
                                type="button"
                                onClick={() => handleAddAxisPos(ax.axis)}
                                className="ml-auto px-2 py-0.5 text-[10px] font-bold bg-syspal-red hover:bg-syspal-red-hover text-white rounded inline-flex items-center gap-0.5 cursor-pointer"
                              >
                                <Plus className="w-3 h-3" />
                                <span>Add</span>
                              </button>
                            </div>
                            <div className="grid grid-cols-2 sm:grid-cols-3 gap-1.5">
                              {(ax.cfg.customPositionsMeters || []).map((pos, idx) => (
                                <div key={idx} className="flex items-center gap-1 bg-slate-50 border border-slate-300 rounded-md px-2 py-0.5">
                                  <span className="text-[10px] font-mono font-bold text-slate-500">
                                    {ax.coordPrefix}{idx + 1}
                                  </span>
                                  <NumericInput
                                    step={0.05}
                                    min={0.05}
                                    max={Math.max(0.1, Number((ax.axisLimitM - 0.05).toFixed(2)))}
                                    fallback={0.5}
                                    value={pos}
                                    onChangeValue={(v) => handleUpdateAxisPos(ax.axis, idx, v)}
                                    className="w-full text-xs font-mono font-bold text-slate-900 bg-transparent focus:outline-none"
                                  />
                                  <button
                                    type="button"
                                    onClick={() => handleRemoveAxisPos(ax.axis, idx)}
                                    className="p-0.5 text-slate-400 hover:text-rose-600 cursor-pointer"
                                  >
                                    <Trash2 className="w-3 h-3" />
                                  </button>
                                </div>
                              ))}
                            </div>
                          </div>
                        )}

                        <div className="text-[10px] font-mono text-slate-500 flex flex-wrap justify-between gap-2 pt-1 border-t border-slate-100">
                          <span>
                            {ax.coordPrefix}: {ax.positions.length > 0 ? ax.positions.map((p) => `${p.toFixed(2)}m`).join(', ') : 'End Frame Only'}
                          </span>
                          <span>
                            M_Ed {ax.med.toFixed(2)} / M_c,Rd {ax.mcrd.toFixed(2)} kNm
                          </span>
                        </div>
                      </div>
                    )}
                  </div>
                );
              })}
            </div>

            <div className="space-y-3">
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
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
                  <div className="flex items-center justify-between gap-1 mb-1">
                    <label className="text-[11px] font-semibold text-slate-600">
                      {inputs.baseSupportType === 'bolted_baseplates'
                        ? 'Max Load / Baseplate (kg)'
                        : 'Max Load / Castor (kg)'}
                    </label>
                    {inputs.baseSupportType === 'bolted_baseplates' && (
                      <div className="inline-flex rounded border border-slate-300 bg-slate-100 p-0.5 text-[9px] font-bold">
                        <button
                          type="button"
                          onClick={() => updateBaseplateCap('useCalculatedCapacity', true)}
                          className={`px-1.5 py-0.5 rounded cursor-pointer ${
                            baseplateCapCfg.useCalculatedCapacity
                              ? 'bg-syspal-red text-white'
                              : 'text-slate-600 hover:bg-white'
                          }`}
                        >
                          Calc
                        </button>
                        <button
                          type="button"
                          onClick={() => updateBaseplateCap('useCalculatedCapacity', false)}
                          className={`px-1.5 py-0.5 rounded cursor-pointer ${
                            !baseplateCapCfg.useCalculatedCapacity
                              ? 'bg-slate-800 text-white'
                              : 'text-slate-600 hover:bg-white'
                          }`}
                        >
                          Manual
                        </button>
                      </div>
                    )}
                  </div>
                  {inputs.baseSupportType === 'bolted_baseplates' && baseplateCapCfg.useCalculatedCapacity ? (
                    <div className="w-full px-2.5 py-1.5 text-sm font-mono font-bold text-emerald-900 bg-emerald-50 border border-emerald-300 rounded-lg flex items-center justify-between">
                      <span>{results.effectiveCornerCapacityKg.toLocaleString()} kg</span>
                      <span className="text-[9px] font-sans font-bold uppercase text-emerald-700">Calc</span>
                    </div>
                  ) : (
                    <NumericInput
                      step={100}
                      min={100}
                      fallback={1000}
                      value={inputs.cornerCapacityKg}
                      onChangeValue={(v) => updateField('cornerCapacityKg', v)}
                      title="Maximum rated vertical load capacity for a single leg foot (baseplate anchor or castor wheel)"
                      className="w-full px-2.5 py-1.5 text-sm font-mono border border-slate-300 rounded-lg"
                    />
                  )}
                  <div className="text-[10px] text-slate-400 mt-0.5">
                    {inputs.baseSupportType === 'bolted_baseplates' && baseplateCapCfg.useCalculatedCapacity
                      ? results.baseplateGoverningMode || 'Calculated per EN 1993-1-8'
                      : 'Per-leg foot capacity'}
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

              {inputs.baseSupportType === 'bolted_baseplates' && baseplateCapCfg.useCalculatedCapacity && (
                <div className="bg-emerald-50/60 border border-emerald-200 rounded-xl p-3 space-y-2.5">
                  <div className="flex items-center justify-between gap-2 flex-wrap">
                    <span className="text-[11px] font-bold text-emerald-950">
                      Calculated Baseplate Max Load Inputs (EN 1993-1-8 / EN 1992-1-1)
                    </span>
                    <span className="text-[10px] font-mono font-bold text-emerald-800">
                      A_eff = {results.baseplateEffectiveAreaMm2?.toLocaleString() ?? '-'} mm² · Max {results.effectiveCornerCapacityKg.toLocaleString()} kg/leg
                    </span>
                  </div>
                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                    <div>
                      <label className="block text-[10px] font-semibold text-slate-600 mb-0.5">
                        Plate Width (mm)
                      </label>
                      <NumericInput
                        step={10}
                        min={60}
                        max={1200}
                        fallback={200}
                        value={baseplateCapCfg.plateWidthMm}
                        onChangeValue={(v) => updateBaseplateCap('plateWidthMm', v)}
                        className="w-full px-2 py-1 text-xs font-mono bg-white border border-slate-300 rounded-md"
                      />
                    </div>
                    <div>
                      <label className="block text-[10px] font-semibold text-slate-600 mb-0.5">
                        Plate Length (mm)
                      </label>
                      <NumericInput
                        step={10}
                        min={60}
                        max={1200}
                        fallback={200}
                        value={baseplateCapCfg.plateLengthMm}
                        onChangeValue={(v) => updateBaseplateCap('plateLengthMm', v)}
                        className="w-full px-2 py-1 text-xs font-mono bg-white border border-slate-300 rounded-md"
                      />
                    </div>
                    <div>
                      <label className="block text-[10px] font-semibold text-slate-600 mb-0.5">
                        Thickness t (mm)
                      </label>
                      <NumericInput
                        step={1}
                        min={4}
                        max={60}
                        fallback={10}
                        value={baseplateCapCfg.plateThicknessMm}
                        onChangeValue={(v) => updateBaseplateCap('plateThicknessMm', v)}
                        className="w-full px-2 py-1 text-xs font-mono bg-white border border-slate-300 rounded-md"
                      />
                    </div>
                    <div>
                      <label className="block text-[10px] font-semibold text-slate-600 mb-0.5">
                        Plate Material
                      </label>
                      <select
                        value={baseplateCapCfg.plateGrade}
                        onChange={(e) => updateBaseplateCap('plateGrade', e.target.value as StainlessPlateGrade)}
                        className="w-full px-1.5 py-1 text-xs font-semibold bg-white border border-slate-300 rounded-md"
                      >
                        {(Object.keys(PLATE_GRADE_SPECS) as StainlessPlateGrade[]).map((g) => (
                          <option key={g} value={g}>
                            {g} ({PLATE_GRADE_SPECS[g].fyMpa} MPa)
                          </option>
                        ))}
                      </select>
                    </div>
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                    <div className="sm:col-span-2">
                      <label className="block text-[10px] font-semibold text-slate-600 mb-0.5">
                        Floor / Substrate Type
                      </label>
                      <select
                        value={baseplateCapCfg.substrateType}
                        onChange={(e) => updateBaseplateCap('substrateType', e.target.value as BaseplateSubstrateType)}
                        className="w-full px-2 py-1 text-xs font-semibold bg-white border border-slate-300 rounded-md"
                      >
                        {(Object.keys(SUBSTRATE_SPECS) as BaseplateSubstrateType[]).map((st) => (
                          <option key={st} value={st}>
                            {SUBSTRATE_SPECS[st].label}
                          </option>
                        ))}
                      </select>
                    </div>
                    {SUBSTRATE_SPECS[baseplateCapCfg.substrateType]?.isConcreteSlab && (
                      <div>
                        <label className="block text-[10px] font-semibold text-slate-600 mb-0.5">
                          Slab Thick (mm)
                        </label>
                        <NumericInput
                          step={10}
                          min={50}
                          max={600}
                          fallback={150}
                          value={baseplateCapCfg.slabThicknessMm}
                          onChangeValue={(v) => updateBaseplateCap('slabThicknessMm', v)}
                          className="w-full px-2 py-1 text-xs font-mono bg-white border border-slate-300 rounded-md"
                        />
                      </div>
                    )}
                  </div>
                </div>
              )}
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
                  className="px-2 py-1 text-[11px] font-semibold bg-slate-100 hover:bg-syspal-tint hover:text-syspal-red border border-slate-200 rounded-md cursor-pointer"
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
                      topLandingWidthMeters: Math.max(prev.topLandingWidthMeters || 1.5, prev.stairWidthMeters + 0.5),
                      topLandingLengthMeters: Math.max(prev.topLandingLengthMeters || 1.5, prev.stairWidthMeters + 0.5),
                      landingSupportType: 'two_support_legs',
                      stairFlightDirection: 'turn_neg',
                    }))
                  }
                  className={`px-2 py-1 text-[11px] font-semibold border rounded-md cursor-pointer ${
                    inputs.includeTopLanding &&
                    inputs.stairPlacement === 'front_side' &&
                    inputs.stairFlightDirection !== 'straight'
                      ? 'bg-syspal-red text-white border-syspal-red'
                      : 'bg-syspal-tint text-syspal-charcoal hover:bg-rose-100 border-syspal-tint-border'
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
                      topLandingWidthMeters: Math.max(prev.topLandingWidthMeters || 1.5, prev.stairWidthMeters + 0.5),
                      topLandingLengthMeters: Math.max(prev.topLandingLengthMeters || 1.5, prev.stairWidthMeters + 0.5),
                      landingSupportType: 'two_support_legs',
                      stairFlightDirection: 'turn_neg',
                    }))
                  }
                  className={`px-2 py-1 text-[11px] font-semibold border rounded-md cursor-pointer ${
                    inputs.includeTopLanding &&
                    inputs.stairPlacement === 'rear_side' &&
                    inputs.stairFlightDirection !== 'straight'
                      ? 'bg-syspal-red text-white border-syspal-red'
                      : 'bg-syspal-tint text-syspal-charcoal hover:bg-rose-100 border-syspal-tint-border'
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
                      topLandingWidthMeters: Math.max(prev.topLandingWidthMeters || 1.5, prev.stairWidthMeters + 0.5),
                      topLandingLengthMeters: Math.max(prev.topLandingLengthMeters || 1.5, prev.stairWidthMeters + 0.5),
                      landingSupportType: 'two_support_legs',
                      stairFlightDirection: 'turn_neg',
                    }))
                  }
                  className={`px-2 py-1 text-[11px] font-semibold border rounded-md cursor-pointer ${
                    inputs.includeTopLanding &&
                    inputs.stairPlacement === 'right_end' &&
                    inputs.stairFlightDirection !== 'straight'
                      ? 'bg-syspal-red text-white border-syspal-red'
                      : 'bg-syspal-tint text-syspal-charcoal hover:bg-rose-100 border-syspal-tint-border'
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
                  className="px-2 py-1 text-[11px] font-semibold bg-slate-100 hover:bg-syspal-tint hover:text-syspal-red border border-slate-200 rounded-md cursor-pointer"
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
                  className="px-2 py-1 text-[11px] font-semibold bg-slate-100 hover:bg-syspal-tint hover:text-syspal-red border border-slate-200 rounded-md cursor-pointer"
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
                <NumericInput
                  step={0.05}
                  min={0.6}
                  max={2.0}
                  fallback={0.8}
                  value={inputs.stairWidthMeters}
                  onChangeValue={(v) => updateField('stairWidthMeters', v)}
                  className="w-full px-2.5 py-1.5 text-sm font-mono border border-slate-300 rounded-lg"
                />
              </div>
              <div>
                <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                  Pitch Angle (°)
                </label>
                <NumericInput
                  step={1}
                  min={25}
                  max={55}
                  fallback={38}
                  value={inputs.stairAngleDeg}
                  onChangeValue={(v) => updateField('stairAngleDeg', v)}
                  className="w-full px-2.5 py-1.5 text-sm font-mono border border-slate-300 rounded-lg"
                />
              </div>
            </div>

            {/* Top Landing & 90° Side-by-Side Orientation Sub-panel */}
            <div className="bg-syspal-tint border border-syspal-tint-border rounded-xl p-3.5 space-y-3">
              <div className="flex items-center justify-between gap-2 flex-wrap">
                <label className="inline-flex items-center gap-2 text-xs font-bold text-syspal-charcoal cursor-pointer">
                  <input
                    type="checkbox"
                    checked={inputs.includeTopLanding}
                    onChange={(e) => updateField('includeTopLanding', e.target.checked)}
                    className="w-4 h-4 rounded border-syspal-tint-border text-syspal-red focus:ring-syspal-red"
                  />
                  <span>Add Top Entry Landing Before Steps</span>
                </label>
                {inputs.includeTopLanding && inputs.stairFlightDirection !== 'straight' && (
                  <span className="text-[10px] font-bold px-2 py-0.5 rounded bg-syspal-red text-white">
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
                        ? 'bg-syspal-charcoal text-white border-syspal-charcoal'
                        : 'bg-white text-slate-700 border-slate-300 hover:bg-syspal-tint'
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
                        topLandingWidthMeters: Math.max(prev.topLandingWidthMeters || 1.5, prev.stairWidthMeters + 0.5),
                        topLandingLengthMeters: Math.max(prev.topLandingLengthMeters || 1.5, prev.stairWidthMeters + 0.5),
                        stairFlightDirection: 'turn_neg',
                      }))
                    }
                    className={`px-2 py-1.5 text-[11px] font-semibold rounded-lg border transition-colors cursor-pointer ${
                      inputs.includeTopLanding && inputs.stairFlightDirection === 'turn_neg'
                        ? 'bg-syspal-charcoal text-white border-syspal-charcoal'
                        : 'bg-white text-slate-700 border-slate-300 hover:bg-syspal-tint'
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
                        topLandingWidthMeters: Math.max(prev.topLandingWidthMeters || 1.5, prev.stairWidthMeters + 0.5),
                        topLandingLengthMeters: Math.max(prev.topLandingLengthMeters || 1.5, prev.stairWidthMeters + 0.5),
                        stairFlightDirection: 'turn_pos',
                      }))
                    }
                    className={`px-2 py-1.5 text-[11px] font-semibold rounded-lg border transition-colors cursor-pointer ${
                      inputs.includeTopLanding && inputs.stairFlightDirection === 'turn_pos'
                        ? 'bg-syspal-charcoal text-white border-syspal-charcoal'
                        : 'bg-white text-slate-700 border-slate-300 hover:bg-syspal-tint'
                    }`}
                  >
                    {inputs.stairPlacement === 'front_side' || inputs.stairPlacement === 'rear_side'
                      ? '90° Right (+X)'
                      : '90° Front (+Z)'}
                  </button>
                </div>
              </div>

              {inputs.includeTopLanding && (
                <div className="space-y-2 pt-1">
                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                    <div>
                      <label className="block text-[11px] font-semibold text-slate-700 mb-1">
                        Landing Width (m)
                      </label>
                      <NumericInput
                        step={0.05}
                        min={inputs.stairWidthMeters}
                        max={4.0}
                        fallback={inputs.stairWidthMeters}
                        value={inputs.topLandingWidthMeters ?? results.effectiveLandingWidthMeters}
                        onChangeValue={(v) => updateField('topLandingWidthMeters', v)}
                        className="w-full px-2 py-1.5 text-xs font-mono bg-white border border-slate-300 rounded-lg"
                      />
                    </div>
                    <div>
                      <label className="block text-[11px] font-semibold text-slate-700 mb-1">
                        Projection (m)
                      </label>
                      <NumericInput
                        step={0.05}
                        min={inputs.stairFlightDirection !== 'straight' ? inputs.stairWidthMeters + 0.45 : 0.6}
                        max={3.5}
                        fallback={1.0}
                        value={inputs.topLandingLengthMeters}
                        onChangeValue={(v) => updateField('topLandingLengthMeters', v)}
                        className="w-full px-2 py-1.5 text-xs font-mono bg-white border border-slate-300 rounded-lg"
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
                        className="w-full px-1.5 py-1.5 text-xs bg-white border border-slate-300 rounded-lg"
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
                        className="w-full px-1.5 py-1.5 text-xs bg-white border border-slate-300 rounded-lg"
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
                  {inputs.stairFlightDirection !== 'straight' && (
                    <div className="bg-emerald-50 border border-emerald-200 rounded-lg px-2.5 py-1.5 text-[11px] text-emerald-900 font-medium">
                      Clash-Free 90° Landing: Widened to <span className="font-mono font-bold">{results.effectiveLandingWidthMeters.toFixed(2)}m × {results.effectiveLandingDepthMeters.toFixed(2)}m</span> ({(results.effectiveLandingDepthMeters - inputs.stairWidthMeters).toFixed(2)}m setback clear of platform legs; exit support post shifted behind stair stringer).
                    </div>
                  )}
                </div>
              )}
            </div>

            {(inputs.numberOfStories || 1) > 1 && (() => {
              const nStories = Math.max(1, Math.round(inputs.numberOfStories || 1));
              const stairMode: MultiLevelStairStyle = inputs.stairMultiLevelMode || 'wrap_around';
              const wrapDir: StairWrapDirection = inputs.stairWrapDirection || 'ccw';
              const activeServed = resolveServedStories(nStories, inputs.stairServedStories);
              const maxServed = activeServed[activeServed.length - 1] ?? nStories;
              const skippedLevels = Array.from({ length: nStories }, (_, i) => i + 1).filter(
                (s) => !activeServed.includes(s)
              );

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
                <div className="bg-slate-50 border border-slate-300 rounded-xl p-3.5 space-y-3">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div>
                      <div className="text-xs font-bold text-slate-900">
                        Multi-Level Staircase &amp; Served Levels ({nStories} Stories)
                      </div>
                      <div className="text-[11px] text-slate-500">
                        One continuous stair routing cleanly across levels instead of stacked flights.
                      </div>
                    </div>
                    <span className="text-[10px] font-bold px-2 py-0.5 rounded bg-slate-800 text-white">
                      Up to L{maxServed}
                    </span>
                  </div>

                  <div>
                    <div className="text-[11px] font-semibold text-slate-700 mb-1">
                      Unified Staircase Routing
                    </div>
                    <div className="grid grid-cols-1 sm:grid-cols-3 gap-1.5">
                      {(
                        [
                          { id: 'wrap_around', label: 'Wrap Around Platform', sub: '90° corner turns' },
                          { id: 'switchback_tower', label: '180° Switchback Tower', sub: 'Compact dog-leg' },
                          { id: 'straight_continuous', label: 'Straight Continuous', sub: 'Inline flights' },
                        ] as { id: MultiLevelStairStyle; label: string; sub: string }[]
                      ).map((opt) => (
                        <button
                          key={opt.id}
                          type="button"
                          onClick={() => updateField('stairMultiLevelMode', opt.id)}
                          className={`px-2.5 py-2 text-left rounded-lg border transition-colors cursor-pointer ${
                            stairMode === opt.id
                              ? 'bg-syspal-red text-white border-syspal-red'
                              : 'bg-white text-slate-700 border-slate-300 hover:bg-syspal-tint'
                          }`}
                        >
                          <div className="text-[11px] font-bold leading-tight">{opt.label}</div>
                          <div
                            className={`text-[10px] mt-0.5 ${
                              stairMode === opt.id ? 'text-rose-100' : 'text-slate-500'
                            }`}
                          >
                            {opt.sub}
                          </div>
                        </button>
                      ))}
                    </div>
                  </div>

                  {stairMode === 'wrap_around' && (
                    <div>
                      <div className="text-[11px] font-semibold text-slate-700 mb-1">
                        Corner Wrap Direction
                      </div>
                      <div className="grid grid-cols-2 gap-1.5">
                        <button
                          type="button"
                          onClick={() => updateField('stairWrapDirection', 'ccw')}
                          className={`px-2.5 py-1.5 text-[11px] font-semibold rounded-lg border cursor-pointer ${
                            wrapDir === 'ccw'
                              ? 'bg-syspal-charcoal text-white border-syspal-charcoal'
                              : 'bg-white text-slate-700 border-slate-300 hover:bg-slate-100'
                          }`}
                        >
                          Counter-Clockwise (CCW)
                        </button>
                        <button
                          type="button"
                          onClick={() => updateField('stairWrapDirection', 'cw')}
                          className={`px-2.5 py-1.5 text-[11px] font-semibold rounded-lg border cursor-pointer ${
                            wrapDir === 'cw'
                              ? 'bg-syspal-charcoal text-white border-syspal-charcoal'
                              : 'bg-white text-slate-700 border-slate-300 hover:bg-slate-100'
                          }`}
                        >
                          Clockwise (CW)
                        </button>
                      </div>
                    </div>
                  )}

                  <div className="space-y-1.5">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="text-[11px] font-semibold text-slate-700">
                        Levels Served by Staircase
                      </span>
                      <div className="flex items-center gap-1.5">
                        <button
                          type="button"
                          onClick={() =>
                            updateField(
                              'stairServedStories',
                              Array.from({ length: nStories }, (_, i) => i + 1)
                            )
                          }
                          className="px-2 py-0.5 text-[10px] font-semibold bg-white hover:bg-syspal-tint border border-slate-300 rounded cursor-pointer"
                        >
                          All Levels (1–{nStories})
                        </button>
                        <button
                          type="button"
                          onClick={() => updateField('stairServedStories', [nStories])}
                          className="px-2 py-0.5 text-[10px] font-semibold bg-white hover:bg-syspal-tint border border-slate-300 rounded cursor-pointer"
                        >
                          Top Level Only (L{nStories})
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
                            className={`px-2.5 py-1 text-[11px] font-bold rounded-lg border transition-colors cursor-pointer ${
                              isServed
                                ? 'bg-emerald-600 text-white border-emerald-700'
                                : 'bg-white text-slate-500 border-slate-300 hover:bg-slate-100'
                            }`}
                          >
                            Level {story} {isServed ? '· Gate Open' : '· Pass-By'}
                          </button>
                        );
                      })}
                    </div>
                    <div className="text-[10px] text-slate-600 bg-white border border-slate-200 rounded-lg px-2.5 py-1.5">
                      Flights built: <span className="font-mono font-bold">1–{maxServed}</span> · Open entry gates:{' '}
                      <span className="font-mono font-bold text-emerald-700">
                        {activeServed.map((s) => `L${s}`).join(', ')}
                      </span>
                      {skippedLevels.length > 0 && (
                        <>
                          {' '}
                          · Enclosed perimeter rails:{' '}
                          <span className="font-mono font-bold text-slate-700">
                            {skippedLevels.map((s) => `L${s}`).join(', ')}
                          </span>
                        </>
                      )}
                    </div>
                  </div>
                </div>
              );
            })()}

            <div className="bg-slate-50 border border-slate-200 rounded-xl p-3 text-xs font-mono text-slate-700 grid grid-cols-2 gap-y-1.5">
              <div>Steps: <span className="font-bold text-slate-900">{results.stairNumberOfSteps}</span></div>
              <div>Rise R: <span className="font-bold text-slate-900">{results.stairStepRiseMm} mm</span></div>
              <div>Going G: <span className="font-bold text-slate-900">{results.stairStepGoingMm} mm</span></div>
              <div>Run: <span className="font-bold text-slate-900">{results.stairHorizontalRunMeters} m</span></div>
              <div className="col-span-2 text-[11px] text-slate-500 pt-1 border-t border-slate-200">
                Comfort Rule (540–700 mm): 2R + G = <span className="font-bold text-slate-800">{twoRPlusG.toFixed(0)} mm</span> · Pitch 30°–45°
                {inputs.includeTopLanding ? ` · Landing ${results.effectiveLandingWidthMeters.toFixed(2)}m × ${results.effectiveLandingDepthMeters.toFixed(2)}m` : ''}
              </div>
            </div>

            <div className="flex items-center justify-between gap-4 pt-1">
              <label className="inline-flex items-center gap-2 text-xs font-semibold text-slate-800 cursor-pointer">
                <input
                  type="checkbox"
                  checked={inputs.includeHandrails}
                  onChange={(e) => updateField('includeHandrails', e.target.checked)}
                  className="w-4 h-4 rounded border-slate-300 text-syspal-red focus:ring-syspal-red"
                />
                <span>Include 1.1m Guardrails, Knee-Rails & Toe-Boards</span>
              </label>
              {inputs.includeHandrails && (
                <div className="flex items-center gap-1.5 shrink-0">
                  <span className="text-[11px] text-slate-500">H(m)</span>
                  <NumericInput
                    step={0.05}
                    min={0.9}
                    max={1.5}
                    fallback={1.1}
                    value={inputs.handrailHeightMeters}
                    onChangeValue={(v) => updateField('handrailHeightMeters', v)}
                    className="w-16 px-2 py-1 text-xs font-mono border border-slate-300 rounded-md"
                  />
                </div>
              )}
            </div>
          </div>

          {/* 3. Deck, Tread Plate Angle via Stringers & Personnel Loads */}
          <div className="bg-white border border-slate-200 rounded-2xl p-5 shadow-xs space-y-4">
            <div className="flex items-center justify-between border-b border-slate-100 pb-3">
              <div className="flex items-center gap-2">
                <Users className="w-4 h-4 text-syspal-red" />
                <h2 className="text-sm font-bold text-slate-900">3. Deck Grating, Tread Plate Angle &amp; Personnel Load</h2>
              </div>
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
              <div>
                <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                  Deck (kg/m²)
                </label>
                <NumericInput
                  step={1}
                  min={5}
                  fallback={35}
                  value={inputs.deckPlateMassKgPerM2}
                  onChangeValue={(v) => updateField('deckPlateMassKgPerM2', v)}
                  className="w-full px-2.5 py-1.5 text-sm font-mono border border-slate-300 rounded-lg"
                />
              </div>
              <div>
                <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                  People Count
                </label>
                <NumericInput
                  integer
                  step={1}
                  min={0}
                  fallback={0}
                  value={inputs.numberOfPeople}
                  onChangeValue={(v) => updateField('numberOfPeople', v)}
                  className="w-full px-2.5 py-1.5 text-sm font-mono border border-slate-300 rounded-lg"
                />
              </div>
              <div>
                <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                  kg / Person
                </label>
                <NumericInput
                  step={5}
                  min={50}
                  fallback={100}
                  value={inputs.massPerPersonKg}
                  onChangeValue={(v) => updateField('massPerPersonKg', v)}
                  className="w-full px-2.5 py-1.5 text-sm font-mono border border-slate-300 rounded-lg"
                />
              </div>
              <div>
                <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                  Extra (kN/m²)
                </label>
                <NumericInput
                  step={0.25}
                  min={0}
                  fallback={0}
                  value={inputs.extraUniformLiveLoadKnPerM2}
                  onChangeValue={(v) => updateField('extraUniformLiveLoadKnPerM2', v)}
                  className="w-full px-2.5 py-1.5 text-sm font-mono border border-slate-300 rounded-lg"
                />
              </div>
            </div>

            {/* Sloped Tread Plate Floor & Support Stringer Sub-Panel */}
            <div className="bg-syspal-tint border border-syspal-tint-border rounded-xl p-3.5 space-y-3">
              <div className="flex items-center justify-between gap-2 flex-wrap">
                <label className="inline-flex items-center gap-2 text-xs font-bold text-syspal-charcoal cursor-pointer">
                  <input
                    type="checkbox"
                    checked={floorStringerCfg.enabled}
                    onChange={(e) => updateFloorStringer('enabled', e.target.checked)}
                    className="w-4 h-4 rounded border-syspal-tint-border text-syspal-red focus:ring-syspal-red"
                  />
                  <span>Angle Tread Plate Floor via Stringers</span>
                </label>
                {floorStringerCfg.enabled && (
                  <span className="text-[10px] font-mono font-bold px-2 py-0.5 rounded bg-syspal-charcoal text-white">
                    {floorStringerCfg.floorAngleDeg}° Slope (+{results.floorSlopeRiseMeters.toFixed(2)}m rise)
                  </span>
                )}
              </div>

              {floorStringerCfg.enabled && (
                <div className="space-y-2.5 pt-1 border-t border-syspal-tint-border/70">
                  <div className="flex flex-wrap gap-1.5">
                    {[2, 5, 8, 10, 15].map((ang) => (
                      <button
                        key={ang}
                        type="button"
                        onClick={() => updateFloorStringer('floorAngleDeg', ang)}
                        className={`px-2 py-0.5 text-[10px] font-bold rounded border transition-colors cursor-pointer ${
                          Math.abs(floorStringerCfg.floorAngleDeg - ang) < 0.05
                            ? 'bg-syspal-red text-white border-syspal-red'
                            : 'bg-white text-slate-700 border-syspal-tint-border hover:bg-rose-50'
                        }`}
                      >
                        {ang}° Slope
                      </button>
                    ))}
                  </div>

                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                    <div>
                      <label className="block text-[10px] font-semibold text-slate-700 mb-0.5">
                        Floor Angle (°)
                      </label>
                      <NumericInput
                        step={0.5}
                        min={0}
                        max={20}
                        fallback={0}
                        value={floorStringerCfg.floorAngleDeg}
                        onChangeValue={(v) => updateFloorStringer('floorAngleDeg', v)}
                        className="w-full px-2 py-1 text-xs font-mono font-bold bg-white border border-slate-300 rounded-md"
                      />
                    </div>
                    <div>
                      <label className="block text-[10px] font-semibold text-slate-700 mb-0.5">
                        Slope Direction
                      </label>
                      <select
                        value={floorStringerCfg.slopeDirection}
                        onChange={(e) => updateFloorStringer('slopeDirection', e.target.value as FloorSlopeDirection)}
                        className="w-full px-1.5 py-1 text-[11px] font-semibold bg-white border border-slate-300 rounded-md"
                      >
                        <option value="up_right">Up Right (+X)</option>
                        <option value="up_left">Up Left (-X)</option>
                        <option value="up_front">Up Front (+Z)</option>
                        <option value="up_rear">Up Rear (-Z)</option>
                      </select>
                    </div>
                    <div>
                      <label className="block text-[10px] font-semibold text-slate-700 mb-0.5">
                        Stringer Pitch (m)
                      </label>
                      <NumericInput
                        step={0.05}
                        min={0.25}
                        max={1.5}
                        fallback={0.5}
                        value={floorStringerCfg.stringerSpacingMeters}
                        onChangeValue={(v) => updateFloorStringer('stringerSpacingMeters', v)}
                        className="w-full px-2 py-1 text-xs font-mono bg-white border border-slate-300 rounded-md"
                      />
                    </div>
                    <div>
                      <label className="block text-[10px] font-semibold text-slate-700 mb-0.5">
                        Tread Plate (mm)
                      </label>
                      <NumericInput
                        step={1}
                        min={3}
                        max={20}
                        fallback={6}
                        value={floorStringerCfg.treadPlateThicknessMm}
                        onChangeValue={(v) => updateFloorStringer('treadPlateThicknessMm', v)}
                        className="w-full px-2 py-1 text-xs font-mono bg-white border border-slate-300 rounded-md"
                      />
                    </div>
                  </div>

                  {/* Stringer Steel Mode: Flat/Folded Plate Thickness (normally 6mm) vs Standard Catalog Profile */}
                  <div className="space-y-2 pt-1 border-t border-syspal-tint-border/60">
                    <div className="flex items-center justify-between gap-2 flex-wrap">
                      <span className="text-[10px] font-bold uppercase tracking-wider text-slate-700">
                        Stringer Steel Specification
                      </span>
                      <div className="inline-flex rounded-md border border-slate-300 bg-white p-0.5">
                        <button
                          type="button"
                          onClick={() => updateFloorStringer('stringerType', 'plate_thickness' as StringerProfileType)}
                          className={`px-2 py-0.5 text-[10px] font-bold rounded transition-colors cursor-pointer ${
                            (floorStringerCfg.stringerType || 'plate_thickness') === 'plate_thickness'
                              ? 'bg-syspal-red text-white'
                              : 'text-slate-600 hover:bg-slate-100'
                          }`}
                        >
                          Steel Plate Thickness (mm)
                        </button>
                        <button
                          type="button"
                          onClick={() => updateFloorStringer('stringerType', 'standard_section' as StringerProfileType)}
                          className={`px-2 py-0.5 text-[10px] font-bold rounded transition-colors cursor-pointer ${
                            floorStringerCfg.stringerType === 'standard_section'
                              ? 'bg-syspal-charcoal text-white'
                              : 'text-slate-600 hover:bg-slate-100'
                          }`}
                        >
                          Catalog Section
                        </button>
                      </div>
                    </div>

                    {(floorStringerCfg.stringerType || 'plate_thickness') === 'plate_thickness' ? (
                      <div className="space-y-2">
                        <div className="flex flex-wrap gap-1">
                          {[4, 5, 6, 8, 10, 12].map((thk) => (
                            <button
                              key={thk}
                              type="button"
                              onClick={() => updateFloorStringer('stringerThicknessMm', thk)}
                              className={`px-2 py-0.5 text-[10px] font-bold rounded border transition-colors cursor-pointer ${
                                (floorStringerCfg.stringerThicknessMm ?? 6) === thk
                                  ? 'bg-syspal-charcoal text-white border-syspal-charcoal'
                                  : 'bg-white text-slate-700 border-slate-300 hover:bg-rose-50'
                              }`}
                            >
                              {thk} mm{thk === 6 ? ' (Std)' : ''}
                            </button>
                          ))}
                        </div>
                        <div className="grid grid-cols-3 gap-2">
                          <div>
                            <label className="block text-[10px] font-semibold text-slate-700 mb-0.5">
                              Steel Thick t (mm)
                            </label>
                            <NumericInput
                              step={1}
                              min={2}
                              max={30}
                              fallback={6}
                              value={floorStringerCfg.stringerThicknessMm ?? 6}
                              onChangeValue={(v) => updateFloorStringer('stringerThicknessMm', v)}
                              className="w-full px-2 py-1 text-xs font-mono font-bold text-syspal-red bg-white border border-rose-300 rounded-md"
                            />
                          </div>
                          <div>
                            <label className="block text-[10px] font-semibold text-slate-700 mb-0.5">
                              Web Depth h (mm)
                            </label>
                            <NumericInput
                              step={10}
                              min={50}
                              max={400}
                              fallback={150}
                              value={floorStringerCfg.stringerDepthMm ?? 150}
                              onChangeValue={(v) => updateFloorStringer('stringerDepthMm', v)}
                              className="w-full px-2 py-1 text-xs font-mono bg-white border border-slate-300 rounded-md"
                            />
                          </div>
                          <div>
                            <label className="block text-[10px] font-semibold text-slate-700 mb-0.5">
                              Flange bf (mm)
                            </label>
                            <NumericInput
                              step={5}
                              min={0}
                              max={150}
                              fallback={0}
                              value={floorStringerCfg.stringerFlangeMm ?? 0}
                              onChangeValue={(v) => updateFloorStringer('stringerFlangeMm', v)}
                              title="0 mm = Laser-cut flat steel bar; > 0 mm = Folded C-channel flange width"
                              className="w-full px-2 py-1 text-xs font-mono bg-white border border-slate-300 rounded-md"
                            />
                          </div>
                        </div>
                      </div>
                    ) : (
                      <div className="flex items-end gap-2">
                        <div className="flex-1">
                          <div className="flex items-center justify-between mb-0.5">
                            <label className="text-[10px] font-semibold text-slate-700">
                              Floor Stringer Profile ({results.stringerCount}× Stringers · {results.stringerMassKg} kg)
                            </label>
                            {onAddCustomSection && (
                              <button
                                type="button"
                                onClick={() => setCustomModalTarget('stringer')}
                                className="text-[10px] font-bold text-syspal-red hover:text-syspal-charcoal inline-flex items-center gap-0.5 cursor-pointer"
                              >
                                <Plus className="w-3 h-3" />
                                <span>Custom</span>
                              </button>
                            )}
                          </div>
                          <select
                            value={floorStringerCfg.stringerSectionId}
                            onChange={(e) => updateFloorStringer('stringerSectionId', e.target.value)}
                            className="w-full px-2 py-1.5 text-xs bg-white border border-slate-300 rounded-md"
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
                    )}
                  </div>

                  <div className="bg-white/80 border border-syspal-tint-border rounded-lg px-2.5 py-1.5 text-[11px] font-mono text-slate-700 flex flex-wrap justify-between gap-2">
                    <span>
                      {results.stringerCount}× {results.stringerSectionSummary} ({results.stringerMassKg} kg): {(results.stringerUtilization * 100).toFixed(1)}% ({results.stringerMomentMedKnM}/{results.stringerMomentMcRdKnM} kNm)
                    </span>
                    <span>Tread Plate ({floorStringerCfg.treadPlateThicknessMm}mm): {(results.treadPlateUtilization * 100).toFixed(1)}%</span>
                  </div>
                </div>
              )}
            </div>
          </div>

          {/* 4. MULTIPLE REMOTE MASSES ON PLATFORM */}
          <div className="bg-white border-2 border-rose-200 rounded-2xl p-5 shadow-xs space-y-4">
            <div className="flex items-center justify-between border-b border-rose-100 pb-3 gap-2 flex-wrap">
              <div className="flex items-center gap-2">
                <Package className="w-4 h-4 text-rose-600 shrink-0" />
                <div>
                  <h2 className="text-sm font-bold text-slate-900">
                    4. Remote Masses on Platform
                  </h2>
                  <p className="text-[11px] text-slate-500">
                    {results.activeRemoteMassCount} Active · {results.remoteMassKg} kg total eccentric payload
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={handleAddRemoteMass}
                className="px-3 py-1.5 text-xs font-bold bg-syspal-red hover:bg-syspal-red-hover text-white rounded-lg inline-flex items-center gap-1 transition-colors cursor-pointer shrink-0"
              >
                <Plus className="w-3.5 h-3.5" />
                <span>Add Remote Mass</span>
              </button>
            </div>

            {/* Multi-Mass Layout Presets */}
            <div className="flex flex-wrap gap-1.5">
              <button
                type="button"
                onClick={addVibratoryConveyorPreset}
                className="px-2.5 py-1 text-[11px] font-bold bg-syspal-tint hover:bg-rose-100 text-syspal-red border border-syspal-tint-border rounded-md transition-colors cursor-pointer"
              >
                + Vibratory Conveyor (4-Leg Frame)
              </button>
              <button
                type="button"
                onClick={() => applyMultiRemotePreset('twin_skids')}
                className="px-2 py-1 text-[11px] font-semibold bg-slate-100 hover:bg-syspal-tint hover:text-syspal-red border border-slate-200 rounded-md transition-colors cursor-pointer"
              >
                Twin Skids (2×)
              </button>
              <button
                type="button"
                onClick={() => applyMultiRemotePreset('three_line')}
                className="px-2 py-1 text-[11px] font-semibold bg-slate-100 hover:bg-syspal-tint hover:text-syspal-red border border-slate-200 rounded-md transition-colors cursor-pointer"
              >
                3-Unit Line (3×)
              </button>
              <button
                type="button"
                onClick={() => applyMultiRemotePreset('quad_corners')}
                className="px-2 py-1 text-[11px] font-semibold bg-slate-100 hover:bg-syspal-tint hover:text-syspal-red border border-slate-200 rounded-md transition-colors cursor-pointer"
              >
                Quad Corners (4×)
              </button>
              {remoteMassList.length > 0 && (
                <button
                  type="button"
                  onClick={() => applyMultiRemotePreset('clear_all')}
                  className="px-2 py-1 text-[11px] font-semibold bg-rose-50 hover:bg-rose-100 text-rose-700 border border-rose-200 rounded-md transition-colors cursor-pointer"
                >
                  Clear All
                </button>
              )}
            </div>

            {remoteMassList.length === 0 ? (
              <div className="bg-slate-50 border border-dashed border-slate-300 rounded-xl p-4 text-center space-y-2">
                <p className="text-xs text-slate-500">
                  No remote equipment masses added. Platform checks uniform deck and personnel loads only.
                </p>
                <button
                  type="button"
                  onClick={handleAddRemoteMass}
                  className="px-3 py-1.5 text-xs font-semibold bg-white hover:bg-syspal-tint text-syspal-red border border-syspal-tint-border rounded-lg inline-flex items-center gap-1 cursor-pointer"
                >
                  <Plus className="w-3.5 h-3.5" />
                  <span>Add First Remote Mass</span>
                </button>
              </div>
            ) : (
              <div className="space-y-3">
                {remoteMassList.map((rm, idx) => {
                  const zFrontShare =
                    inputs.platformDepthMeters > 0
                      ? Math.round(
                          (Math.min(inputs.platformDepthMeters, Math.max(0, rm.positionZMeters)) /
                            inputs.platformDepthMeters) *
                            100
                        )
                      : 50;
                  const zRearShare = 100 - zFrontShare;
                  const storyNum = Math.max(1, Math.min(results.storiesCount, Math.round(rm.storyLevel || 1)));

                  return (
                    <div
                      key={rm.id || `rm-${idx}`}
                      className={`rounded-xl border p-3.5 space-y-3 transition-colors ${
                        rm.enabled
                          ? 'bg-rose-50/30 border-rose-200'
                          : 'bg-slate-50 border-slate-200 opacity-70'
                      }`}
                    >
                      {/* Card Header Row */}
                      <div className="flex items-center justify-between gap-2">
                        <div className="flex items-center gap-2 min-w-0">
                          <input
                            type="checkbox"
                            checked={rm.enabled}
                            onChange={(e) => updateRemoteMassItem(idx, 'enabled', e.target.checked)}
                            aria-label={`Enable Remote Mass ${idx + 1}`}
                            className="w-4 h-4 rounded border-rose-300 text-rose-600 focus:ring-rose-500 cursor-pointer"
                          />
                          <span className="text-xs font-bold text-slate-900 truncate">
                            Mass #{idx + 1}: {rm.label || 'Unnamed Skid'}
                          </span>
                          <span className="text-[11px] font-mono font-semibold text-rose-800 bg-rose-100 px-1.5 py-0.5 rounded shrink-0">
                            {rm.massKg} kg
                          </span>
                        </div>
                        <div className="flex items-center gap-1 shrink-0">
                          <button
                            type="button"
                            onClick={() => handleDuplicateRemoteMass(idx)}
                            title="Duplicate this remote mass"
                            className="p-1.5 text-slate-500 hover:text-syspal-red hover:bg-syspal-tint rounded-md transition-colors cursor-pointer"
                          >
                            <Copy className="w-3.5 h-3.5" />
                          </button>
                          <button
                            type="button"
                            onClick={() => handleRemoveRemoteMass(idx)}
                            title="Remove this remote mass"
                            className="p-1.5 text-slate-500 hover:text-rose-700 hover:bg-rose-100 rounded-md transition-colors cursor-pointer"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      </div>

                      <div className={rm.enabled ? 'space-y-2.5' : 'space-y-2.5 opacity-60 pointer-events-none'}>
                        <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                          <div className="sm:col-span-2">
                            <label className="block text-[10px] font-semibold text-slate-600 mb-0.5">
                              Description / Equipment Tag
                            </label>
                            <input
                              type="text"
                              value={rm.label}
                              onChange={(e) => updateRemoteMassItem(idx, 'label', e.target.value)}
                              placeholder="e.g. Pump & Valve Skid"
                              className="w-full px-2.5 py-1.5 text-xs font-semibold bg-white border border-slate-300 rounded-lg"
                            />
                          </div>
                          <div>
                            <label className="block text-[10px] font-semibold text-slate-600 mb-0.5">
                              Mass (kg)
                            </label>
                            <NumericInput
                              step={25}
                              min={0}
                              fallback={0}
                              value={rm.massKg}
                              onChangeValue={(v) => updateRemoteMassItem(idx, 'massKg', v)}
                              className="w-full px-2.5 py-1.5 text-xs font-mono font-bold text-rose-800 border border-rose-300 rounded-lg bg-white"
                            />
                          </div>
                        </div>

                        <div className={`grid gap-2.5 ${results.storiesCount > 1 ? 'grid-cols-3' : 'grid-cols-2'}`}>
                          <div>
                            <label className="block text-[10px] font-semibold text-slate-600 mb-0.5">
                              X (0–{inputs.platformLengthMeters.toFixed(1)}m)
                            </label>
                            <NumericInput
                              step={0.1}
                              min={0}
                              max={inputs.platformLengthMeters}
                              fallback={0}
                              value={rm.positionXMeters}
                              onChangeValue={(v) => updateRemoteMassItem(idx, 'positionXMeters', v)}
                              className="w-full px-2 py-1.5 text-xs font-mono bg-white border border-slate-300 rounded-lg"
                            />
                          </div>
                          <div>
                            <label className="block text-[10px] font-semibold text-slate-600 mb-0.5">
                              Z (0–{inputs.platformDepthMeters.toFixed(1)}m)
                            </label>
                            <NumericInput
                              step={0.1}
                              min={0}
                              max={inputs.platformDepthMeters}
                              fallback={0}
                              value={rm.positionZMeters}
                              onChangeValue={(v) => updateRemoteMassItem(idx, 'positionZMeters', v)}
                              className="w-full px-2 py-1.5 text-xs font-mono bg-white border border-slate-300 rounded-lg"
                            />
                          </div>
                          {results.storiesCount > 1 && (
                            <div>
                              <label className="block text-[10px] font-semibold text-slate-600 mb-0.5">
                                Story Level
                              </label>
                              <select
                                value={storyNum}
                                onChange={(e) =>
                                  updateRemoteMassItem(idx, 'storyLevel', parseInt(e.target.value, 10) || 1)
                                }
                                className="w-full px-2 py-1.5 text-xs font-semibold bg-white border border-slate-300 rounded-lg"
                              >
                                {Array.from({ length: results.storiesCount }, (_, sIdx) => sIdx + 1).map((lvl) => (
                                  <option key={lvl} value={lvl}>
                                    Story {lvl}
                                  </option>
                                ))}
                              </select>
                            </div>
                          )}
                        </div>

                        <div className="grid grid-cols-3 gap-2.5">
                          <div>
                            <label className="block text-[10px] font-semibold text-slate-600 mb-0.5">
                              Footprint X (m)
                            </label>
                            <NumericInput
                              step={0.1}
                              min={0.1}
                              max={inputs.platformLengthMeters}
                              fallback={0.5}
                              value={rm.footprintXMeters}
                              onChangeValue={(v) => updateRemoteMassItem(idx, 'footprintXMeters', v)}
                              className="w-full px-2 py-1.5 text-xs font-mono bg-white border border-slate-300 rounded-lg"
                            />
                          </div>
                          <div>
                            <label className="block text-[10px] font-semibold text-slate-600 mb-0.5">
                              Footprint Z (m)
                            </label>
                            <NumericInput
                              step={0.1}
                              min={0.1}
                              max={inputs.platformDepthMeters}
                              fallback={0.5}
                              value={rm.footprintZMeters}
                              onChangeValue={(v) => updateRemoteMassItem(idx, 'footprintZMeters', v)}
                              className="w-full px-2 py-1.5 text-xs font-mono bg-white border border-slate-300 rounded-lg"
                            />
                          </div>
                          <div>
                            <label className="block text-[10px] font-semibold text-slate-600 mb-0.5">
                              Eurocode Action
                            </label>
                            <select
                              value={rm.loadCategory}
                              onChange={(e) =>
                                updateRemoteMassItem(idx, 'loadCategory', e.target.value as 'dead_gk' | 'live_qk')
                              }
                              className="w-full px-1.5 py-1.5 text-[11px] bg-white border border-slate-300 rounded-lg"
                            >
                              <option value="dead_gk">Permanent Gk (1.35×)</option>
                              <option value="live_qk">Variable Qk (1.50×)</option>
                            </select>
                          </div>
                        </div>

                        <div className="flex flex-wrap items-center justify-between gap-2 pt-0.5">
                          <div className="flex flex-wrap gap-1">
                            {[
                              { id: 'center', label: 'Center' },
                              { id: 'front_mid', label: 'Front' },
                              { id: 'fl', label: 'FL' },
                              { id: 'fr', label: 'FR' },
                              { id: 'rl', label: 'RL' },
                              { id: 'rr', label: 'RR' },
                            ].map((btn) => (
                              <button
                                key={btn.id}
                                type="button"
                                onClick={() =>
                                  applySingleRemotePlacement(
                                    idx,
                                    btn.id as 'center' | 'fl' | 'fr' | 'rl' | 'rr' | 'front_mid'
                                  )
                                }
                                className="px-1.5 py-0.5 text-[10px] font-semibold bg-white hover:bg-syspal-tint hover:text-syspal-red border border-slate-200 rounded cursor-pointer"
                              >
                                {btn.label}
                              </button>
                            ))}
                          </div>
                          <span className="text-[10px] font-mono text-rose-900">
                            Z-Split: Front {zFrontShare}% / Rear {zRearShare}%
                          </span>
                        </div>

                        {/* 4-LEG POINT-LOAD FRAME & VIBRATORY CONVEYOR SUB-PANEL */}
                        {(() => {
                          const fc = rm.frameConfig || DEFAULT_FRAME_CONFIG;
                          const isFramed = !!fc.enabled;
                          const dyn = Math.max(1.0, fc.dynamicVibrationFactor || 1.25);
                          const biasL = Math.max(0.2, Math.min(0.8, (fc.longitudinalBiasPct ?? 55) / 100));
                          const biasR = 1 - biasL;
                          const gamma = rm.loadCategory === 'dead_gk' ? 1.35 : 1.50;
                          const totUlsKn = ((rm.massKg * dyn * 9.81) / 1000) * gamma;
                          const legUlsL = (totUlsKn * 0.5 * biasL).toFixed(2);
                          const legUlsR = (totUlsKn * 0.5 * biasR).toFixed(2);

                          const shapeOptions: { id: RemoteLegShape; label: string }[] = [
                            { id: 'square_shs', label: 'Square Box (SHS)' },
                            { id: 'circular_chs', label: 'Round Tube (CHS)' },
                            { id: 'rectangular_rhs', label: 'Rectangular (RHS)' },
                            { id: 'angle_channel', label: 'Angle / Channel' },
                            { id: 'spring_isolator', label: 'Spring Isolator' },
                          ];

                          return (
                            <div className="bg-white border border-slate-200 rounded-lg p-3 space-y-2.5">
                              <div className="flex items-center justify-between gap-2 flex-wrap">
                                <label className="inline-flex items-center gap-2 text-[11px] font-bold text-syspal-charcoal cursor-pointer">
                                  <input
                                    type="checkbox"
                                    checked={isFramed}
                                    onChange={(e) => updateRemoteMassFrame(idx, 'enabled', e.target.checked)}
                                    className="w-3.5 h-3.5 rounded border-slate-300 text-syspal-red focus:ring-syspal-red"
                                  />
                                  <span>4-Leg Support Frame &amp; Point Loads (Vibratory Conveyor)</span>
                                </label>
                                {isFramed && (
                                  <span className="text-[10px] font-mono font-bold px-2 py-0.5 rounded bg-syspal-charcoal text-white">
                                    4 Discrete Point Loads Active
                                  </span>
                                )}
                              </div>

                              {isFramed && (
                                <div className="space-y-2.5 pt-1 border-t border-slate-100">
                                  {/* Quick Uniform Shape + Individual 4 Leg Shapes */}
                                  <div className="flex items-center justify-between gap-2 flex-wrap">
                                    <span className="text-[10px] font-bold uppercase tracking-wider text-slate-500">
                                      Specify 4 Leg Shapes (Frame Corners)
                                    </span>
                                    <select
                                      aria-label={`Set all 4 leg shapes for mass ${idx + 1}`}
                                      value=""
                                      onChange={(e) => {
                                        const val = e.target.value as RemoteLegShape;
                                        if (val) updateRemoteMassFrame(idx, 'legShapes', [val, val, val, val]);
                                      }}
                                      className="px-2 py-0.5 text-[10px] font-semibold bg-syspal-tint text-syspal-red border border-syspal-tint-border rounded cursor-pointer"
                                    >
                                      <option value="">Set All 4 Legs Same...</option>
                                      {shapeOptions.map((opt) => (
                                        <option key={opt.id} value={opt.id}>
                                          All 4 → {opt.label}
                                        </option>
                                      ))}
                                    </select>
                                  </div>

                                  <div className="grid grid-cols-2 gap-2">
                                    {[
                                      { legIdx: 0 as const, label: 'Leg 1 (Rear-Left)' },
                                      { legIdx: 1 as const, label: 'Leg 2 (Rear-Right)' },
                                      { legIdx: 2 as const, label: 'Leg 3 (Front-Left)' },
                                      { legIdx: 3 as const, label: 'Leg 4 (Front-Right)' },
                                    ].map((leg) => (
                                      <div key={leg.legIdx}>
                                        <label className="block text-[10px] font-semibold text-slate-600 mb-0.5">
                                          {leg.label}
                                        </label>
                                        <select
                                          value={fc.legShapes[leg.legIdx]}
                                          onChange={(e) =>
                                            updateRemoteMassSingleLegShape(
                                              idx,
                                              leg.legIdx,
                                              e.target.value as RemoteLegShape
                                            )
                                          }
                                          className="w-full px-2 py-1 text-[11px] font-semibold bg-slate-50 border border-slate-300 rounded-md"
                                        >
                                          {shapeOptions.map((opt) => (
                                            <option key={opt.id} value={opt.id}>
                                              {opt.label}
                                            </option>
                                          ))}
                                        </select>
                                      </div>
                                    ))}
                                  </div>

                                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                                    <div>
                                      <label className="block text-[10px] font-semibold text-slate-600 mb-0.5">
                                        Frame Height (m)
                                      </label>
                                      <NumericInput
                                        step={0.05}
                                        min={0.25}
                                        max={2.2}
                                        fallback={0.65}
                                        value={fc.frameHeightMeters}
                                        onChangeValue={(v) => updateRemoteMassFrame(idx, 'frameHeightMeters', v)}
                                        className="w-full px-2 py-1 text-xs font-mono border border-slate-300 rounded-md"
                                      />
                                    </div>
                                    <div>
                                      <label className="block text-[10px] font-semibold text-slate-600 mb-0.5">
                                        Leg Size (mm)
                                      </label>
                                      <NumericInput
                                        step={5}
                                        min={35}
                                        max={180}
                                        fallback={65}
                                        value={fc.legWidthMm}
                                        onChangeValue={(v) => updateRemoteMassFrame(idx, 'legWidthMm', v)}
                                        className="w-full px-2 py-1 text-xs font-mono border border-slate-300 rounded-md"
                                      />
                                    </div>
                                    <div>
                                      <label className="block text-[10px] font-semibold text-slate-600 mb-0.5">
                                        Vib. Dyn Factor (×)
                                      </label>
                                      <NumericInput
                                        step={0.05}
                                        min={1.0}
                                        max={2.5}
                                        fallback={1.25}
                                        value={fc.dynamicVibrationFactor}
                                        onChangeValue={(v) => updateRemoteMassFrame(idx, 'dynamicVibrationFactor', v)}
                                        className="w-full px-2 py-1 text-xs font-mono font-bold text-syspal-red border border-rose-300 rounded-md"
                                      />
                                    </div>
                                    <div>
                                      <label className="block text-[10px] font-semibold text-slate-600 mb-0.5">
                                        Drive-End Bias (%)
                                      </label>
                                      <NumericInput
                                        step={5}
                                        min={20}
                                        max={80}
                                        fallback={50}
                                        value={fc.longitudinalBiasPct}
                                        onChangeValue={(v) => updateRemoteMassFrame(idx, 'longitudinalBiasPct', v)}
                                        className="w-full px-2 py-1 text-xs font-mono border border-slate-300 rounded-md"
                                      />
                                    </div>
                                  </div>

                                  <div className="flex items-center justify-between gap-2 flex-wrap pt-0.5">
                                    <label className="inline-flex items-center gap-1.5 text-[11px] font-medium text-slate-700 cursor-pointer">
                                      <input
                                        type="checkbox"
                                        checked={fc.includeConveyorTrough !== false}
                                        onChange={(e) =>
                                          updateRemoteMassFrame(idx, 'includeConveyorTrough', e.target.checked)
                                        }
                                        className="w-3.5 h-3.5 rounded border-slate-300 text-syspal-red"
                                      />
                                      <span>Show Vibratory Conveyor Trough &amp; Exciter Drive</span>
                                    </label>
                                    <span className="text-[10px] font-mono text-slate-600">
                                      Point Loads (ULS): RL/FL <strong className="text-syspal-red">{legUlsL} kN</strong> · RR/FR <strong className="text-syspal-red">{legUlsR} kN</strong>
                                    </span>
                                  </div>
                                </div>
                              )}
                            </div>
                          );
                        })()}
                      </div>
                    </div>
                  );
                })}
              </div>
            )}

            <div className="bg-rose-50/70 border border-rose-200 rounded-xl px-3 py-2 text-[11px] font-mono text-rose-900 flex flex-wrap justify-between gap-2">
              <span>Active Units: {results.activeRemoteMassCount} · Total: {results.remoteMassKg} kg</span>
              <span>Governing Beam Point Share (ULS): {results.beamRemotePointLoadUlsKn} kN ({results.governingBeamSide})</span>
            </div>
          </div>

          {/* 5. MULTIPLE PLATFORM CUTOUTS (WEIGH HEADS, SILOS, HOPPERS & LAYER PENETRATION) */}
          <div className="bg-white border-2 border-cyan-200 rounded-2xl p-5 shadow-xs space-y-4">
            <div className="flex items-center justify-between border-b border-cyan-100 pb-3 flex-wrap gap-2">
              <div className="flex items-center gap-2">
                <Scissors className="w-4 h-4 text-cyan-700" />
                <div>
                  <h2 className="text-sm font-bold text-slate-900">
                    5. Platform Cutouts (Weigh Heads, Silos &amp; Layer Height)
                  </h2>
                  <p className="text-[11px] text-slate-500">
                    Add multiple openings and set each silo&apos;s height &amp; whether it breaches only one layer or all layers
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => handleAddCutout()}
                className="px-2.5 py-1 text-xs font-bold bg-cyan-700 hover:bg-cyan-800 text-white rounded-lg inline-flex items-center gap-1 cursor-pointer"
              >
                <Plus className="w-3.5 h-3.5" />
                <span>Add Cutout</span>
              </button>
            </div>

            {/* Cutout List Tabs */}
            <div className="flex flex-wrap gap-1.5">
              {cutoutList.map((item, idx) => {
                const isSelected = idx === safeCutIdx;
                return (
                  <div
                    key={item.id || idx}
                    className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg border text-xs transition-colors ${
                      isSelected
                        ? 'bg-cyan-700 text-white border-cyan-700 font-bold'
                        : item.enabled
                        ? 'bg-cyan-50 text-cyan-950 border-cyan-200 font-semibold'
                        : 'bg-slate-50 text-slate-500 border-slate-200'
                    }`}
                  >
                    <input
                      type="checkbox"
                      checked={item.enabled}
                      onChange={(e) => updateCutoutAt(idx, 'enabled', e.target.checked)}
                      title="Enable / disable cutout"
                      className="w-3.5 h-3.5 rounded cursor-pointer"
                    />
                    <button
                      type="button"
                      onClick={() => setSelectedCutoutIdx(idx)}
                      className="cursor-pointer text-left"
                    >
                      #{idx + 1} {item.label || 'Cutout'}
                    </button>
                    <button
                      type="button"
                      onClick={() => handleDuplicateCutout(idx)}
                      title="Duplicate cutout"
                      className="opacity-75 hover:opacity-100 cursor-pointer"
                    >
                      <Copy className="w-3 h-3" />
                    </button>
                    <button
                      type="button"
                      onClick={() => handleRemoveCutout(idx)}
                      title="Remove cutout"
                      className="opacity-75 hover:opacity-100 cursor-pointer"
                    >
                      <Trash2 className="w-3 h-3" />
                    </button>
                  </div>
                );
              })}
            </div>

            <div className="flex flex-wrap gap-1.5">
              {[
                { id: 'silo_center', label: 'Circular Silo' },
                { id: 'weigher_center', label: 'Multi-Head Weigher' },
                { id: 'front_notch', label: 'Front Edge U-Notch' },
                { id: 'right_notch', label: 'Right Edge U-Notch' },
              ].map((btn) => (
                <button
                  key={btn.id}
                  type="button"
                  onClick={() => applyCutoutPreset(btn.id as 'silo_center' | 'weigher_center' | 'front_notch' | 'right_notch')}
                  className="px-2.5 py-1 text-[11px] font-semibold bg-cyan-50 hover:bg-cyan-100 text-cyan-900 border border-cyan-200 rounded-md transition-colors cursor-pointer"
                >
                  Apply to #{safeCutIdx + 1}: {btn.label}
                </button>
              ))}
            </div>

            <div className={activeCutout.enabled ? 'space-y-3.5' : 'space-y-3.5 opacity-55'}>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                    Cutout #{safeCutIdx + 1} Equipment Label
                  </label>
                  <input
                    type="text"
                    value={activeCutout.label}
                    onChange={(e) => updateCutoutAt(safeCutIdx, 'label', e.target.value)}
                    placeholder="e.g. Weigh Head Silo #1"
                    className="w-full px-3 py-1.5 text-xs font-semibold border border-slate-300 rounded-lg"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                    Opening Shape
                  </label>
                  <select
                    value={activeCutout.shape}
                    onChange={(e) => updateCutoutAt(safeCutIdx, 'shape', e.target.value as CutoutShape)}
                    className="w-full px-2.5 py-1.5 text-xs font-semibold bg-white border border-slate-300 rounded-lg"
                  >
                    <option value="circular">Circular Opening (Silo / Tank)</option>
                    <option value="rectangular">Rectangular Opening / Edge Notch</option>
                  </select>
                </div>
              </div>

              {activeCutout.shape === 'circular' ? (
                <div className="grid grid-cols-3 gap-3">
                  <div>
                    <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                      Diameter Ø (m)
                    </label>
                    <NumericInput
                      step={0.05}
                      min={0.3}
                      max={Math.max(0.5, Math.min(inputs.platformLengthMeters, inputs.platformDepthMeters) - 0.1)}
                      fallback={0.3}
                      value={activeCutout.diameterMeters}
                      onChangeValue={(v) => updateCutoutAt(safeCutIdx, 'diameterMeters', v)}
                      className="w-full px-2.5 py-1.5 text-sm font-mono font-bold text-cyan-900 border border-cyan-300 rounded-lg bg-cyan-50/40"
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                      Center X (m)
                    </label>
                    <NumericInput
                      step={0.1}
                      min={0}
                      max={inputs.platformLengthMeters}
                      fallback={0}
                      value={activeCutout.centerXMeters}
                      onChangeValue={(v) => updateCutoutAt(safeCutIdx, 'centerXMeters', v)}
                      className="w-full px-2.5 py-1.5 text-sm font-mono border border-slate-300 rounded-lg"
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                      Center Z (m)
                    </label>
                    <NumericInput
                      step={0.1}
                      min={0}
                      max={inputs.platformDepthMeters}
                      fallback={0}
                      value={activeCutout.centerZMeters}
                      onChangeValue={(v) => updateCutoutAt(safeCutIdx, 'centerZMeters', v)}
                      className="w-full px-2.5 py-1.5 text-sm font-mono border border-slate-300 rounded-lg"
                    />
                  </div>
                </div>
              ) : (
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
                  <div>
                    <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                      Width X (m)
                    </label>
                    <NumericInput
                      step={0.05}
                      min={0.3}
                      max={inputs.platformLengthMeters}
                      fallback={0.3}
                      value={activeCutout.widthXMeters}
                      onChangeValue={(v) => updateCutoutAt(safeCutIdx, 'widthXMeters', v)}
                      className="w-full px-2 py-1.5 text-sm font-mono font-bold text-cyan-900 border border-cyan-300 rounded-lg bg-cyan-50/40"
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                      Depth Z (m)
                    </label>
                    <NumericInput
                      step={0.05}
                      min={0.3}
                      max={inputs.platformDepthMeters}
                      fallback={0.3}
                      value={activeCutout.depthZMeters}
                      onChangeValue={(v) => updateCutoutAt(safeCutIdx, 'depthZMeters', v)}
                      className="w-full px-2 py-1.5 text-sm font-mono font-bold text-cyan-900 border border-cyan-300 rounded-lg bg-cyan-50/40"
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                      Center X (m)
                    </label>
                    <NumericInput
                      step={0.1}
                      min={0}
                      max={inputs.platformLengthMeters}
                      fallback={0}
                      value={activeCutout.centerXMeters}
                      onChangeValue={(v) => updateCutoutAt(safeCutIdx, 'centerXMeters', v)}
                      className="w-full px-2.5 py-1.5 text-sm font-mono border border-slate-300 rounded-lg"
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                      Center Z (m)
                    </label>
                    <NumericInput
                      step={0.1}
                      min={0}
                      max={inputs.platformDepthMeters}
                      fallback={0}
                      value={activeCutout.centerZMeters}
                      onChangeValue={(v) => updateCutoutAt(safeCutIdx, 'centerZMeters', v)}
                      className="w-full px-2 py-1.5 text-sm font-mono border border-slate-300 rounded-lg"
                    />
                  </div>
                </div>
              )}

              {/* Silo Height & Single-Layer vs Multi-Layer Breach Control */}
              <div className="bg-cyan-50/50 border border-cyan-200 rounded-xl p-3 space-y-2">
                <div className="text-[11px] font-bold text-cyan-950">
                  Silo / Equipment Height &amp; Layer Penetration Scope
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                  <div>
                    <label className="block text-[10px] font-semibold text-slate-600 mb-0.5">
                      Silo / Weigher Height (m)
                    </label>
                    <NumericInput
                      step={0.1}
                      min={0.4}
                      max={25}
                      fallback={2.5}
                      value={activeCutout.equipmentHeightMeters ?? 3.6}
                      onChangeValue={(v) => updateCutoutAt(safeCutIdx, 'equipmentHeightMeters', v)}
                      className="w-full px-2 py-1.5 text-xs font-mono font-bold text-cyan-950 bg-white border border-cyan-300 rounded-lg"
                    />
                  </div>
                  <div>
                    <label className="block text-[10px] font-semibold text-slate-600 mb-0.5">
                      Layer Breach Mode
                    </label>
                    <select
                      value={activeCutout.breachScope || 'all_stories'}
                      onChange={(e) =>
                        updateCutoutAt(safeCutIdx, 'breachScope', e.target.value as CutoutBreachScope)
                      }
                      className="w-full px-2 py-1.5 text-xs font-semibold bg-white border border-slate-300 rounded-lg"
                    >
                      <option value="all_stories">All Layers (Full Height)</option>
                      <option value="single_layer">Only One Layer (Single Story)</option>
                      <option value="by_height">Auto by Silo Height</option>
                    </select>
                  </div>
                  {(activeCutout.breachScope || 'all_stories') === 'single_layer' && (
                    <div>
                      <label className="block text-[10px] font-semibold text-slate-600 mb-0.5">
                        Breached Layer / Story
                      </label>
                      <select
                        value={Math.min(results.storiesCount, activeCutout.breachStoryLevel || 1)}
                        onChange={(e) =>
                          updateCutoutAt(safeCutIdx, 'breachStoryLevel', parseInt(e.target.value, 10) || 1)
                        }
                        className="w-full px-2 py-1.5 text-xs font-bold text-cyan-950 bg-white border border-cyan-300 rounded-lg"
                      >
                        {Array.from({ length: results.storiesCount }, (_, i) => i + 1).map((lvl) => (
                          <option key={lvl} value={lvl}>
                            Layer {lvl} ({(lvl * inputs.platformHeightMeters).toFixed(2)} m)
                          </option>
                        ))}
                      </select>
                    </div>
                  )}
                </div>

                {(() => {
                  const resCut = (results.resolvedCutouts || []).find((rc) => rc.id === activeCutout.id);
                  const breached = resCut?.breachedStories || [];
                  return (
                    <div className="text-[10px] font-mono text-cyan-900">
                      {!activeCutout.enabled
                        ? 'Cutout disabled (all deck layers remain solid).'
                        : breached.length > 0
                        ? `Breaches Layer(s): ${breached.map((s) => `Story ${s} (${(s * inputs.platformHeightMeters).toFixed(2)}m)`).join(', ')} · Other layers stay solid`
                        : `Silo (${(activeCutout.equipmentHeightMeters ?? 0).toFixed(2)}m) sits below Story 1 (${inputs.platformHeightMeters.toFixed(2)}m) — 0 deck layers breached`}
                    </div>
                  );
                })()}
              </div>

              <div className="bg-slate-50 border border-slate-200 rounded-xl p-2.5 space-y-2">
                <div className="flex items-center justify-between gap-2 flex-wrap">
                  <span className="text-[11px] font-bold text-slate-700">
                    Handrails Around Cutout #{safeCutIdx + 1}
                  </span>
                  <div className="inline-flex rounded-lg border border-slate-300 bg-white p-0.5">
                    <button
                      type="button"
                      onClick={() => updateCutoutAt(safeCutIdx, 'includeGuardrails', true)}
                      className={`px-2.5 py-1 text-[11px] font-bold rounded-md transition-colors cursor-pointer ${
                        activeCutout.includeGuardrails
                          ? 'bg-cyan-700 text-white shadow-xs'
                          : 'text-slate-600 hover:bg-slate-100'
                      }`}
                    >
                      Keep Cutout Handrails
                    </button>
                    <button
                      type="button"
                      onClick={() => updateCutoutAt(safeCutIdx, 'includeGuardrails', false)}
                      className={`px-2.5 py-1 text-[11px] font-bold rounded-md transition-colors cursor-pointer ${
                        !activeCutout.includeGuardrails
                          ? 'bg-syspal-red text-white shadow-xs'
                          : 'text-slate-600 hover:bg-slate-100'
                      }`}
                    >
                      Remove Around Cutout
                    </button>
                  </div>
                </div>

                <div className="flex flex-wrap gap-4 pt-0.5">
                  <label className="inline-flex items-center gap-1.5 text-xs font-semibold text-cyan-900 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={activeCutout.boxLegsAroundCutout !== false}
                      onChange={(e) => updateCutoutAt(safeCutIdx, 'boxLegsAroundCutout', e.target.checked)}
                      className="w-3.5 h-3.5 rounded border-cyan-400 text-cyan-700"
                    />
                    <span>Box Frame &amp; Support Legs Around Cutout</span>
                  </label>
                  <label className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-700 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={activeCutout.showEquipmentGhost}
                      onChange={(e) => updateCutoutAt(safeCutIdx, 'showEquipmentGhost', e.target.checked)}
                      className="w-3.5 h-3.5 rounded border-slate-300 text-cyan-700"
                    />
                    <span>Show 3D Silo / Weigher Silhouette</span>
                  </label>
                </div>
              </div>

              <div className="bg-cyan-50/70 border border-cyan-200 rounded-xl px-3 py-2 text-[11px] font-mono text-cyan-950 flex flex-wrap justify-between gap-2">
                <span>
                  Active Cutouts: {(results.resolvedCutouts || []).length} · Avg Cut: -{results.cutoutAreaM2} m²/tier · Boxed +
                  {results.cutoutSupportLegsCount} Legs
                  {results.omittedPerimeterLegsCount > 0 ? ` (-${results.omittedPerimeterLegsCount} omitted)` : ''}
                </span>
                <span>Net Walkable: {results.platformAreaM2.toFixed(2)} m²/tier · {results.totalWalkableAreaM2.toFixed(2)} m² total</span>
              </div>
            </div>
          </div>

          <BoltPlateConnectionsPanel
            connections={inputs.boltConnections || []}
            results={results.boltConnectionResults || []}
            onChange={(next) => updateField('boltConnections', next)}
          />

          {/* 7. MODULAR SECTION SPLITS WITH BOLTED FLANGE PLATES */}
          <div className="bg-white border border-slate-200 rounded-2xl p-5 shadow-xs space-y-4">
            <div className="flex items-center justify-between gap-2 flex-wrap border-b border-slate-100 pb-3">
              <div>
                <h2 className="text-sm font-bold text-slate-900">
                  7. Modular Section Splits (Bolted Flange Plates)
                </h2>
                <p className="text-[11px] text-slate-500">
                  Split frame &amp; decking into transportable modules joined via bolted end-flange splices
                </p>
              </div>
              <label className="inline-flex items-center gap-2 text-xs font-bold text-slate-800 cursor-pointer">
                <input
                  type="checkbox"
                  checked={modularCfg.enabled}
                  onChange={(e) => updateModularSplit('enabled', e.target.checked)}
                  className="w-4 h-4 rounded border-slate-300 text-syspal-red focus:ring-syspal-red"
                />
                <span>{modularCfg.enabled ? 'Enabled' : 'Disabled'}</span>
              </label>
            </div>

            {modularCfg.enabled && (
              <div className="space-y-3">
                {/* Quick Transport Split Presets */}
                <div className="flex flex-wrap gap-1.5">
                  {[
                    { label: '2×1 Length Split', sx: 2, sz: 1 },
                    { label: '3×1 Length Split', sx: 3, sz: 1 },
                    { label: '2×2 Quad Modules', sx: 2, sz: 2 },
                    { label: '1×2 Depth Split', sx: 1, sz: 2 },
                  ].map((p) => {
                    const active =
                      modularCfg.splitCountAlongX === p.sx &&
                      modularCfg.splitCountAlongZ === p.sz;
                    return (
                      <button
                        key={p.label}
                        type="button"
                        onClick={() =>
                          setInputs((prev) => ({
                            ...prev,
                            modularSplitConfig: {
                              ...modularCfg,
                              ...(prev.modularSplitConfig || {}),
                              enabled: true,
                              splitCountAlongX: p.sx,
                              splitCountAlongZ: p.sz,
                            },
                          }))
                        }
                        className={`px-2 py-1 text-[10px] font-bold rounded border transition-colors cursor-pointer ${
                          active
                            ? 'bg-syspal-red text-white border-syspal-red'
                            : 'bg-slate-50 text-slate-700 border-slate-200 hover:bg-syspal-tint'
                        }`}
                      >
                        {p.label}
                      </button>
                    );
                  })}
                </div>

                {/* Module Counts & Bolts/Flange */}
                <div className="grid grid-cols-3 gap-2">
                  <div>
                    <label className="block text-[10px] font-semibold text-slate-600 mb-0.5">
                      X Sections (1–6)
                    </label>
                    <NumericInput
                      integer
                      min={1}
                      max={6}
                      fallback={2}
                      value={modularCfg.splitCountAlongX}
                      onChangeValue={(v) => updateModularSplit('splitCountAlongX', v)}
                      className="w-full px-2 py-1 text-xs font-mono font-bold bg-white border border-slate-300 rounded-md"
                    />
                  </div>
                  <div>
                    <label className="block text-[10px] font-semibold text-slate-600 mb-0.5">
                      Z Sections (1–4)
                    </label>
                    <NumericInput
                      integer
                      min={1}
                      max={4}
                      fallback={1}
                      value={modularCfg.splitCountAlongZ}
                      onChangeValue={(v) => updateModularSplit('splitCountAlongZ', v)}
                      className="w-full px-2 py-1 text-xs font-mono font-bold bg-white border border-slate-300 rounded-md"
                    />
                  </div>
                  <div>
                    <label className="block text-[10px] font-semibold text-slate-600 mb-0.5">
                      Bolts / Flange
                    </label>
                    <select
                      value={modularCfg.boltsPerFlange}
                      onChange={(e) =>
                        updateModularSplit('boltsPerFlange', parseInt(e.target.value, 10) || 4)
                      }
                      className="w-full px-2 py-1 text-xs font-mono font-bold bg-white border border-slate-300 rounded-md"
                    >
                      {[2, 4, 6, 8].map((cnt) => (
                        <option key={cnt} value={cnt}>
                          {cnt} Bolts
                        </option>
                      ))}
                    </select>
                  </div>
                </div>

                {/* Flange Plate Size & Throat */}
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                  <div>
                    <label className="block text-[10px] font-semibold text-slate-600 mb-0.5">
                      Flange W (mm)
                    </label>
                    <NumericInput
                      step={10}
                      min={60}
                      max={800}
                      fallback={200}
                      value={modularCfg.plateWidthMm}
                      onChangeValue={(v) => updateModularSplit('plateWidthMm', v)}
                      className="w-full px-2 py-1 text-xs font-mono bg-white border border-slate-300 rounded-md"
                    />
                  </div>
                  <div>
                    <label className="block text-[10px] font-semibold text-slate-600 mb-0.5">
                      Flange H (mm)
                    </label>
                    <NumericInput
                      step={10}
                      min={60}
                      max={800}
                      fallback={200}
                      value={modularCfg.plateHeightMm}
                      onChangeValue={(v) => updateModularSplit('plateHeightMm', v)}
                      className="w-full px-2 py-1 text-xs font-mono bg-white border border-slate-300 rounded-md"
                    />
                  </div>
                  <div>
                    <label className="block text-[10px] font-semibold text-slate-600 mb-0.5">
                      Plate t (mm)
                    </label>
                    <NumericInput
                      step={1}
                      min={4}
                      max={40}
                      fallback={12}
                      value={modularCfg.plateThicknessMm}
                      onChangeValue={(v) => updateModularSplit('plateThicknessMm', v)}
                      className="w-full px-2 py-1 text-xs font-mono bg-white border border-slate-300 rounded-md"
                    />
                  </div>
                  <div>
                    <label className="block text-[10px] font-semibold text-slate-600 mb-0.5">
                      Weld Throat a (mm)
                    </label>
                    <NumericInput
                      step={0.5}
                      min={3}
                      max={15}
                      fallback={5}
                      value={modularCfg.weldThroatMm}
                      onChangeValue={(v) => updateModularSplit('weldThroatMm', v)}
                      className="w-full px-2 py-1 text-xs font-mono bg-white border border-slate-300 rounded-md"
                    />
                  </div>
                </div>

                {/* Grades & Bolt Size */}
                <div className="grid grid-cols-3 gap-2">
                  <div>
                    <label className="block text-[10px] font-semibold text-slate-600 mb-0.5">
                      Flange Material
                    </label>
                    <select
                      value={modularCfg.plateGrade}
                      onChange={(e) =>
                        updateModularSplit('plateGrade', e.target.value as StainlessPlateGrade)
                      }
                      className="w-full px-1.5 py-1 text-xs font-semibold bg-white border border-slate-300 rounded-md"
                    >
                      {(Object.keys(PLATE_GRADE_SPECS) as StainlessPlateGrade[]).map((g) => (
                        <option key={g} value={g}>
                          {g} ({PLATE_GRADE_SPECS[g].fyMpa} MPa)
                        </option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <label className="block text-[10px] font-semibold text-slate-600 mb-0.5">
                      Splice Bolt Size
                    </label>
                    <select
                      value={modularCfg.boltSize}
                      onChange={(e) => updateModularSplit('boltSize', e.target.value as BoltSizeM)}
                      className="w-full px-1.5 py-1 text-xs font-mono font-bold bg-white border border-slate-300 rounded-md"
                    >
                      {BOLT_SIZES_ORDER.map((sz) => (
                        <option key={sz} value={sz}>
                          {sz}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <label className="block text-[10px] font-semibold text-slate-600 mb-0.5">
                      Bolt Grade
                    </label>
                    <select
                      value={modularCfg.boltGrade}
                      onChange={(e) => updateModularSplit('boltGrade', e.target.value as BoltGrade)}
                      className="w-full px-1.5 py-1 text-xs font-semibold bg-white border border-slate-300 rounded-md"
                    >
                      {(Object.keys(BOLT_GRADE_SPECS) as BoltGrade[]).map((bg) => (
                        <option key={bg} value={bg}>
                          {bg}
                        </option>
                      ))}
                    </select>
                  </div>
                </div>

                {/* Live Splice Summary */}
                {results.modularSplitResult && (
                  <div
                    className={`rounded-xl p-3 border text-[11px] font-mono space-y-1.5 ${
                      results.modularSplitResult.isSplicePass
                        ? 'bg-slate-50 border-slate-200 text-slate-800'
                        : 'bg-rose-50 border-rose-200 text-rose-950'
                    }`}
                  >
                    <div className="flex items-center justify-between flex-wrap gap-2">
                      <span>
                        <strong>{results.modularSplitResult.totalModules} Modules</strong> · Max Module{' '}
                        {(inputs.platformLengthMeters / Math.max(1, modularCfg.splitCountAlongX)).toFixed(2)}m ×{' '}
                        {(inputs.platformDepthMeters / Math.max(1, modularCfg.splitCountAlongZ)).toFixed(2)}m
                      </span>
                      <span
                        className={`px-2 py-0.5 rounded font-bold text-[10px] border ${
                          results.modularSplitResult.isSplicePass
                            ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                            : 'bg-rose-100 text-rose-800 border-rose-300'
                        }`}
                      >
                        {results.modularSplitResult.isSplicePass ? 'SPLICE PASS' : 'SPLICE FAIL'} ·{' '}
                        {(results.modularSplitResult.overallSpliceUtilization * 100).toFixed(1)}%
                      </span>
                    </div>
                    <div className="text-[10px] text-slate-600 flex flex-wrap justify-between gap-2">
                      <span>
                        {results.modularSplitResult.totalFlangePairs} Flange Pairs ·{' '}
                        {results.modularSplitResult.totalSpliceBolts} Bolts · +
                        {results.modularSplitResult.spliceMassAdditionKg} kg
                      </span>
                      <span>
                        Bolt {(results.modularSplitResult.flangeBoltUtilization * 100).toFixed(0)}% · Plate{' '}
                        {(results.modularSplitResult.flangePlateUtilization * 100).toFixed(0)}% · Weld{' '}
                        {(results.modularSplitResult.flangeWeldUtilization * 100).toFixed(0)}%
                      </span>
                    </div>
                  </div>
                )}
              </div>
            )}
          </div>

          {/* 8. Joint-by-Joint Weld Mapping & Spec */}
          <WeldMappingPanel
            sectionNumber="8"
            config={inputs.weldMapping}
            steelGrade={inputs.steelGrade}
            nodes={results.weldHeatNodes || []}
            weldResistanceMpa={results.weldResistanceMpa ?? 230}
            selectedWeldId={selectedWeldId}
            onSelectWeldId={setSelectedWeldId}
            isPlacingWeld={isPlacingWeld}
            onTogglePlaceWeld={() => {
              setIsPlacingWeld((v) => !v);
              handleViewWeldModel();
            }}
            onViewModel={handleViewWeldModel}
            defaultCenterCoords={{
              x: Number(((inputs.platformLengthMeters || 4) / 2).toFixed(2)),
              y: Number((inputs.platformHeightMeters || 1.6).toFixed(2)),
              z: Number(((inputs.platformDepthMeters || 3) / 2).toFixed(2)),
            }}
            onChange={(next) => updateField('weldMapping', next)}
          />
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
                <span className="text-xs font-mono font-bold text-syspal-charcoal bg-syspal-tint px-2.5 py-1 rounded-lg border border-syspal-tint-border">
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
                <div className="text-slate-500 text-[11px]">Steel Frame (Beams+Posts{results.stringerMassKg > 0 ? '+Stringers' : ''})</div>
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
                <div className="font-mono font-bold text-syspal-charcoal text-sm mt-0.5">{results.totalDeadMassKg} kg</div>
              </div>
              <div className="bg-slate-50 rounded-xl p-3 border border-slate-200">
                <div className="text-slate-500 text-[11px]">Personnel Live Mass (Qk)</div>
                <div className="font-mono font-bold text-syspal-charcoal text-sm mt-0.5">{results.personnelLiveMassKg} kg</div>
              </div>
              <div className="bg-rose-50/70 rounded-xl p-3 border border-rose-200">
                <div className="text-rose-700 text-[11px] font-semibold">
                  Remote Masses ({results.activeRemoteMassCount} active)
                </div>
                <div className="font-mono font-bold text-rose-900 text-sm mt-0.5">
                  {results.remoteMassKg} kg total
                </div>
              </div>
            </div>
          </div>

          {/* Weld Heat Map & Joint Throat Stress Summary */}
          {(results.weldHeatNodes || []).length > 0 && (() => {
            const nodes = results.weldHeatNodes || [];
            const topHotNodes = [...nodes].sort((a, b) => b.utilization - a.utilization).slice(0, 6);
            const peakPct = ((results.maxWeldUtilization ?? 0) * 100).toFixed(1);
            const avgPct = ((results.avgWeldUtilization ?? 0) * 100).toFixed(1);
            return (
              <div className="bg-white border border-slate-200 rounded-2xl p-5 shadow-xs space-y-3.5">
                <div className="flex items-center justify-between gap-2 flex-wrap border-b border-slate-100 pb-3">
                  <div className="flex items-center gap-2">
                    <Flame className="w-4 h-4 text-syspal-red" />
                    <div>
                      <h2 className="text-sm font-bold text-slate-900">
                        Weld Heat Map &amp; Joint Throat Stress (EN 1993-1-8 Cl. 4.5.3.3)
                      </h2>
                      <p className="text-[11px] text-slate-500">
                        {nodes.length} structural weld nodes evaluated against f_vw,d = {results.weldResistanceMpa ?? 0} MPa (toggle 3D thermal overlay in viewport dock)
                      </p>
                    </div>
                  </div>
                  <div className="flex items-center gap-2 font-mono text-[11px]">
                    <span className="px-2 py-0.5 rounded bg-slate-100 text-slate-700 border border-slate-200 font-semibold">
                      Avg {avgPct}%
                    </span>
                    <span
                      className={`px-2 py-0.5 rounded font-bold border ${
                        results.isWeldPass !== false
                          ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                          : 'bg-rose-50 text-rose-700 border-rose-200'
                      }`}
                    >
                      Peak {peakPct}%
                    </span>
                  </div>
                </div>

                {/* Thermal Gradient Scale Bar */}
                <div className="space-y-1">
                  <div className="h-2 w-full rounded-full bg-gradient-to-r from-sky-500 via-emerald-500 via-60% to-rose-600" />
                  <div className="flex justify-between text-[10px] font-mono text-slate-500">
                    <span>0% Cool</span>
                    <span>50% Moderate</span>
                    <span>80% Elevated</span>
                    <span>100%+ Overstressed</span>
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                  {topHotNodes.map((n) => {
                    const uPct = Math.round(n.utilization * 100);
                    const badgeClass =
                      n.utilization > 1.0
                        ? 'bg-rose-50 border-rose-300 text-rose-800'
                        : n.utilization > 0.8
                        ? 'bg-orange-50 border-orange-300 text-orange-800'
                        : n.utilization > 0.5
                        ? 'bg-amber-50 border-amber-200 text-amber-800'
                        : 'bg-emerald-50 border-emerald-200 text-emerald-800';
                    return (
                      <div
                        key={n.id}
                        className="flex items-center justify-between gap-2 bg-slate-50 border border-slate-200 rounded-xl px-3 py-2 text-[11px]"
                      >
                        <div className="min-w-0">
                          <div className="font-bold text-slate-800 truncate">{n.label}</div>
                          <div className="text-[10px] font-mono text-slate-500">
                            a={n.throatMm}mm · Lw={n.weldLengthMm}mm · {n.stressMpa}/{n.resistanceMpa} MPa
                          </div>
                        </div>
                        <span className={`px-2 py-0.5 rounded border font-mono font-bold shrink-0 ${badgeClass}`}>
                          {uPct}%
                        </span>
                      </div>
                    );
                  })}
                </div>
              </div>
            );
          })()}

          {/* Detailed Verification Table */}
          <div className="bg-white border border-slate-200 rounded-2xl p-5 shadow-xs overflow-x-auto">
            <div className="flex items-center gap-2 border-b border-slate-100 pb-3 mb-2">
              <ShieldCheck className="w-4 h-4 text-syspal-red" />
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
                  results.calculatedBaseplateLoadKg
                    ? `EN 1993-1-8 Baseplate Calc (${results.baseplateGoverningMode})`
                    : 'Worst Leg Foot Serviceability Check',
                  `Peak Leg ${results.maxCornerReactionKg} kg / ${results.effectiveCornerCapacityKg} kg limit`,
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
                {results.zSupportEnabled &&
                  renderUtilRow(
                    `Z Cross Supports (${results.zSupportSectionSummary || 'SHS 60×60×5'})`,
                    `EN 1993-1-1 Cl. 6.2.5 (${(results.resolvedZSupportPositionsMeters || []).length}× Z-Beams · Max ${(results.zSupportMaxClearSpanMeters ?? results.topFrameBoxMaxClearSpanMeters).toFixed(2)}m pitch)`,
                    `M_Ed ${results.zSupportMomentMedKnM ?? results.boxSupportMomentMedKnM} / M_c,Rd ${results.zSupportMomentMcRdKnM ?? results.boxSupportMomentMcRdKnM} kNm`,
                    results.zSupportUtilization ?? results.boxSupportUtilization,
                    results.isZSupportPass ?? results.isBoxSupportPass,
                    'z-cross-supports'
                  )}
                {results.xSupportEnabled &&
                  renderUtilRow(
                    `X Cross Supports (${results.xSupportSectionSummary || 'SHS 60×60×5'})`,
                    `EN 1993-1-1 Cl. 6.2.5 (${(results.resolvedXSupportPositionsMeters || []).length}× X-Beams · Max ${(results.xSupportMaxClearSpanMeters ?? results.topFrameBoxMaxClearSpanMeters).toFixed(2)}m pitch)`,
                    `M_Ed ${results.xSupportMomentMedKnM ?? results.boxSupportMomentMedKnM} / M_c,Rd ${results.xSupportMomentMcRdKnM ?? results.boxSupportMomentMcRdKnM} kNm`,
                    results.xSupportUtilization ?? results.boxSupportUtilization,
                    results.isXSupportPass ?? results.isBoxSupportPass,
                    'x-cross-supports'
                  )}
                {!results.zSupportEnabled && !results.xSupportEnabled &&
                  renderUtilRow(
                    'Top Frame Cross Supports (Disabled)',
                    'Enable X Supports or Z Supports in Section 1 for internal deck framing',
                    'End perimeter girders only',
                    0,
                    true,
                    'no-cross-supports'
                  )}
                {floorStringerCfg.enabled &&
                  renderUtilRow(
                    `Inclined Floor Stringers (${results.stringerSectionSummary})`,
                    `EN 1993-1-1 Cl. 6.2.5 (${results.stringerCount} stringers @ ${floorStringerCfg.stringerSpacingMeters.toFixed(2)}m pitch)`,
                    `M_Ed ${results.stringerMomentMedKnM} / M_c,Rd ${results.stringerMomentMcRdKnM} kNm`,
                    results.stringerUtilization,
                    results.stringerUtilization <= 1.0,
                    'floor-stringers'
                  )}
                {floorStringerCfg.enabled &&
                  renderUtilRow(
                    `Angled Tread Plate Span Check (${floorStringerCfg.treadPlateThicknessMm} mm)`,
                    `${floorStringerCfg.floorAngleDeg}° Floor Angle (+${results.floorSlopeRiseMeters.toFixed(2)}m rise)`,
                    `Local plate bending across ${floorStringerCfg.stringerSpacingMeters.toFixed(2)}m stringer centers`,
                    results.treadPlateUtilization,
                    results.treadPlateUtilization <= 1.0,
                    'tread-plate'
                  )}
                {(results.boltConnectionResults || []).map((bp) =>
                  renderUtilRow(
                    `Bolted Plate: ${bp.label} (${bp.holeCount}× ${bp.defaultBoltSummary})`,
                    `EN 1993-1-8 / -1-4 (${bp.plateSizeSummary} · ${bp.plateGradeLabel.split(' ')[0]})`,
                    `Ned=${bp.appliedAxialKn}kN, Ved=${bp.appliedShearKn}kN, Med=${bp.appliedMomentKnM}kNm · Min Bolt: ${bp.recommendedBoltLabel}`,
                    bp.overallUtilization,
                    bp.isPass,
                    `bolt-plate-${bp.id}`
                  )
                )}
                {results.modularSplitResult?.enabled &&
                  (results.modularSplitResult.spliceCountX > 0 ||
                    results.modularSplitResult.spliceCountZ > 0) &&
                  renderUtilRow(
                    `Modular Bolted Flange Splices (${results.modularSplitResult.totalModules} Modules)`,
                    `EN 1993-1-8 / -1-4 (${results.modularSplitResult.totalFlangePairs} flange pairs · ${results.modularSplitResult.totalSpliceBolts}× ${modularCfg.boltSize} ${modularCfg.boltGrade})`,
                    `M_Ed=${results.modularSplitResult.governingSpliceMomentKnM} kNm · Bolt ${(results.modularSplitResult.flangeBoltUtilization * 100).toFixed(0)}% · Plate ${(results.modularSplitResult.flangePlateUtilization * 100).toFixed(0)}% · Weld ${(results.modularSplitResult.flangeWeldUtilization * 100).toFixed(0)}%`,
                    results.modularSplitResult.overallSpliceUtilization,
                    results.modularSplitResult.isSplicePass,
                    'modular-flange-splices'
                  )}
                {(results.weldHeatNodes || []).length > 0 &&
                  renderUtilRow(
                    `Weld Heat Map Peak Joint (${results.criticalWeldLabel || 'Frame Welds'})`,
                    `EN 1993-1-8 Cl. 4.5.3.3 (${(results.weldHeatNodes || []).length} joints · f_vw,d = ${results.weldResistanceMpa ?? 0} MPa)`,
                    `Peak ${((results.maxWeldUtilization ?? 0) * 100).toFixed(1)}% · Mean ${((results.avgWeldUtilization ?? 0) * 100).toFixed(1)}%`,
                    results.maxWeldUtilization ?? 0,
                    results.isWeldPass !== false,
                    'weld-heat-map-peak'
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
              updateVerticalSpec({ useCustomSize: false });
            } else if (customModalTarget === 'stringer') {
              updateFloorStringer('stringerSectionId', newSection.id);
            } else if (customModalTarget === 'box_z') {
              updateAxisSupports('z', { sectionId: newSection.id });
              updateAxisBoxSpec('z', { useCustomSize: false });
            } else if (customModalTarget === 'box_x' || customModalTarget === 'box_support') {
              updateAxisSupports('x', { sectionId: newSection.id });
              updateAxisBoxSpec('x', { useCustomSize: false });
            }
          }}
        />
      )}
    </div>
  );
};
