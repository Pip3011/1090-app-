import {
  AccessPlatform3DInputs,
  AccessPlatform3DResults,
  AxisBoxSupportConfig,
  BoltHoleCoord,
  BoltPlateConnectionConfig,
  CustomBoxDimSpec,
  ModularSplitResultSummary,
  PlatformCutoutConfig,
  ResolvedCutoutBox,
  SteelSection,
  WeldHeatNode,
} from '../types';
import { STANDARD_SECTIONS, STEEL_GRADES } from '../data/steelSections';
import { calculateBaseplateCapacity, evaluateBoltPlateConnection, PLATE_GRADE_SPECS } from './boltPlateCalculations';
import { applyWeldMappingToNodes, getRecommendedFillerForSteel } from './weldMappingHelpers';

export function resolveServedStories(storiesCount: number, raw?: number[]): number[] {
  const nStories = Math.max(1, Math.min(6, Math.round(storiesCount || 1)));
  if (!raw || raw.length === 0) {
    return Array.from({ length: nStories }, (_, i) => i + 1);
  }
  const clean = Array.from(
    new Set(
      raw
        .map((n) => Math.round(n))
        .filter((n) => Number.isFinite(n) && n >= 1 && n <= nStories)
    )
  ).sort((a, b) => a - b);
  return clean.length > 0 ? clean : [nStories];
}

export function resolveHollowBoxSection(
  allSections: SteelSection[],
  fallbackId: string,
  spec?: CustomBoxDimSpec,
  gradeTag?: string
): SteelSection {
  const baseSec =
    allSections.find((s) => s.id === fallbackId) ||
    STANDARD_SECTIONS.find((s) => s.id === 'shs-60-60-5-304l') ||
    STANDARD_SECTIONS.find((s) => s.id === 'shs-150-150-4.5-304l') ||
    STANDARD_SECTIONS[4];

  if (!spec?.useCustomSize) {
    return baseSec;
  }

  const B = Math.max(25, Math.min(450, Number(spec.widthMm) || baseSec.width || 60));
  const H = Math.max(25, Math.min(450, Number(spec.depthMm) || baseSec.depth || 60));
  const maxWall = Math.max(2, Math.min(0.45 * B, 0.45 * H));
  const t = Number(Math.max(2, Math.min(30, maxWall, Number(spec.thicknessMm) || baseSec.webThickness || 5)).toFixed(1));
  const Bi = Math.max(2, B - 2 * t);
  const Hi = Math.max(2, H - 2 * t);

  const areaCm2 = Number(((2 * t * (B + H - 2 * t) * 0.985) / 100).toFixed(2));
  const massPerMeter = Number((areaCm2 * 0.785).toFixed(2));
  const iyCm4 = Number((((B * Math.pow(H, 3) - Bi * Math.pow(Hi, 3)) / 12) * 0.975 / 1e4).toFixed(1));
  const wplyCm3 = Number((((B * H * H - Bi * Hi * Hi) / 4) / 1e3).toFixed(1));
  const welyCm3 = Number(((iyCm4 * 1e4) / (H / 2) / 1e3).toFixed(1));
  const cat: 'SHS' | 'RHS' = Math.abs(B - H) < 0.5 ? 'SHS' : 'RHS';
  const suffix = gradeTag ? ` (${gradeTag})` : '';

  return {
    id: `custom-dim-${cat.toLowerCase()}-${B}-${H}-${t}`,
    designation: `${cat} ${B} × ${H} × ${t}${suffix}`,
    category: cat,
    depth: H,
    width: B,
    webThickness: t,
    flangeThickness: t,
    massPerMeter,
    area: areaCm2,
    secondMomentOfAreaY: iyCm4,
    plasticSectionModulusY: wplyCm3,
    elasticSectionModulusY: welyCm3,
  };
}

export function calculateAccessPlatform3D(
  inputs: AccessPlatform3DInputs,
  customSectionsList: SteelSection[] = []
): AccessPlatform3DResults {
  const allSections = [...STANDARD_SECTIONS, ...customSectionsList];
  const beamSec =
    allSections.find((s) => s.id === inputs.perimeterBeamSectionId) ||
    STANDARD_SECTIONS.find((s) => s.id === 'shs-150-150-4.5-304l') ||
    STANDARD_SECTIONS[4];

  // Material Properties (Standard Grade or User Custom Material)
  const useCustomMat = !!inputs.useCustomMaterial && !!inputs.customMaterial;
  const gradeInfo = STEEL_GRADES[inputs.steelGrade] || STEEL_GRADES['304L'];
  const gradeShortTag = useCustomMat
    ? inputs.customMaterial?.name?.split(' ')[0] || 'Custom'
    : inputs.steelGrade;

  const colSec = resolveHollowBoxSection(
    allSections,
    inputs.columnSectionId,
    inputs.verticalSupportSpec,
    gradeShortTag
  );

  let materialDisplayName = gradeInfo.name;
  let fy = gradeInfo.fy;
  let E = gradeInfo.E;
  let gammaM0 = gradeInfo.isStainless ? 1.10 : 1.00;
  let gammaM1 = gradeInfo.isStainless ? 1.10 : 1.00;
  let densityFactor = 1.0;
  let isAlloyOrStainless = !!gradeInfo.isStainless;

  if (useCustomMat) {
    const cm = inputs.customMaterial;
    materialDisplayName = cm.name?.trim() || 'Custom Structural Material';
    fy = Math.max(50, cm.fyMpa || 250);
    E = Math.max(20000, (cm.eModulusGpa || 210) * 1000);
    gammaM0 = Math.max(1.0, cm.gammaM0 || 1.05);
    gammaM1 = Math.max(1.0, cm.gammaM1 || 1.05);
    densityFactor = Math.max(0.1, (cm.densityKgPerM3 || 7850) / 7850);
    isAlloyOrStainless = !!cm.isStainlessOrAlloy;
  } else if (!gradeInfo.isStainless) {
    const maxTf = Math.max(beamSec.flangeThickness, colSec.flangeThickness);
    if (maxTf > 16 && maxTf <= 40) fy = Math.max(215, fy - 10);
    else if (maxTf > 40) fy = Math.max(205, fy - 20);
  }

  const Lx = Math.max(1.2, inputs.platformLengthMeters);
  const Dz = Math.max(0.8, inputs.platformDepthMeters);
  const Hy = Math.max(0.5, inputs.platformHeightMeters);
  const storiesCount = Math.max(1, Math.min(6, Math.round(inputs.numberOfStories || 1)));
  const resolvedServedStories = resolveServedStories(storiesCount, inputs.stairServedStories);
  const stairMaxServedStory = Math.max(...resolvedServedStories);
  const totalPlatformHeightMeters = storiesCount * Hy;
  const grossPlatformAreaM2 = Lx * Dz;

  // Dual X & Z Top Frame Box Supports (with full backward compatibility for legacy single-axis topFrameBoxSupports)
  const legacyBox = inputs.topFrameBoxSupports || {
    placementMode: 'auto_grid' as const,
    orientation: 'transverse_z' as const,
    boxSectionId: 'shs-60-60-5-304l',
    autoSpacingMeters: 0.75,
    customPositionsMeters: [Number((Lx / 2).toFixed(2))],
  };
  const legacyIsX = legacyBox.orientation === 'longitudinal_x';

  const zSupportCfg: AxisBoxSupportConfig = legacyBox.zSupports
    ? {
        placementMode: legacyBox.zSupports.placementMode || 'auto_grid',
        sectionId: legacyBox.zSupports.sectionId || 'shs-60-60-5-304l',
        boxSpec: legacyBox.zSupports.boxSpec,
        autoSpacingMeters: legacyBox.zSupports.autoSpacingMeters || 0.75,
        customPositionsMeters: legacyBox.zSupports.customPositionsMeters || [Number((Lx / 2).toFixed(2))],
        enabled: legacyBox.zSupports.enabled,
      }
    : {
        enabled: !legacyIsX,
        placementMode: !legacyIsX ? legacyBox.placementMode : 'auto_grid',
        sectionId: !legacyIsX ? legacyBox.boxSectionId : 'shs-60-60-5-304l',
        autoSpacingMeters: !legacyIsX ? legacyBox.autoSpacingMeters || 0.75 : 1.0,
        customPositionsMeters: !legacyIsX ? legacyBox.customPositionsMeters || [Number((Lx / 2).toFixed(2))] : [Number((Lx / 2).toFixed(2))],
      };

  const xSupportCfg: AxisBoxSupportConfig = legacyBox.xSupports
    ? {
        placementMode: legacyBox.xSupports.placementMode || 'auto_grid',
        sectionId: legacyBox.xSupports.sectionId || 'shs-60-60-5-304l',
        boxSpec: legacyBox.xSupports.boxSpec,
        autoSpacingMeters: legacyBox.xSupports.autoSpacingMeters || 0.85,
        customPositionsMeters: legacyBox.xSupports.customPositionsMeters || [Number((Dz / 2).toFixed(2))],
        enabled: legacyBox.xSupports.enabled,
      }
    : {
        enabled: legacyIsX,
        placementMode: legacyIsX ? legacyBox.placementMode : 'auto_grid',
        sectionId: legacyIsX ? legacyBox.boxSectionId : 'shs-60-60-5-304l',
        autoSpacingMeters: legacyIsX ? legacyBox.autoSpacingMeters || 0.85 : 0.85,
        customPositionsMeters: legacyIsX ? legacyBox.customPositionsMeters || [Number((Dz / 2).toFixed(2))] : [Number((Dz / 2).toFixed(2))],
      };

  const xBoxSec = resolveHollowBoxSection(allSections, xSupportCfg.sectionId, xSupportCfg.boxSpec, gradeShortTag);
  const zBoxSec = resolveHollowBoxSection(allSections, zSupportCfg.sectionId, zSupportCfg.boxSpec, gradeShortTag);
  const primaryBoxSec = zSupportCfg.enabled ? zBoxSec : xBoxSec;

  // Multi-Cutout Geometry & Per-Story Layer Breach Resolution (Silos, Weigh Heads, Notches)
  const rawCutoutsList: PlatformCutoutConfig[] =
    inputs.cutouts && inputs.cutouts.length > 0
      ? inputs.cutouts
      : inputs.cutout
      ? [inputs.cutout]
      : [];

  const resolvedCutouts: ResolvedCutoutBox[] = [];
  const boxRim = Math.max(
    0.06,
    Math.min(0.14, (Math.max(xBoxSec.width, zBoxSec.width, primaryBoxSec.width) / 1000) * 0.75 + 0.03)
  );

  rawCutoutsList.forEach((rawCut, idx) => {
    if (!rawCut?.enabled) return;
    const cutId = rawCut.id || `cut-${idx + 1}`;
    const breachScope = rawCut.breachScope || 'all_stories';
    const equipHeight = Math.max(
      0.4,
      Number(rawCut.equipmentHeightMeters ?? Math.max(2.5, totalPlatformHeightMeters + 1.2))
    );
    const singleStoryTarget = Math.max(1, Math.min(storiesCount, Math.round(rawCut.breachStoryLevel || 1)));
    const breachedStories: number[] = [];
    for (let s = 1; s <= storiesCount; s++) {
      if (breachScope === 'all_stories') {
        breachedStories.push(s);
      } else if (breachScope === 'single_layer') {
        if (s === singleStoryTarget) breachedStories.push(s);
      } else {
        // 'by_height': ground-up silo breaches decks at or below its vertical height
        if (s * Hy <= equipHeight + 0.05) {
          breachedStories.push(s);
        }
      }
    }

    let cx = Math.max(0, Math.min(Lx, rawCut.centerXMeters ?? Lx / 2));
    let cz = Math.max(0, Math.min(Dz, rawCut.centerZMeters ?? Dz / 2));

    if (rawCut.shape === 'circular') {
      const dia = Math.max(0.25, Math.min(Math.min(Lx, Dz) * 0.9, rawCut.diameterMeters || 1.2));
      const r = dia / 2;
      cx = Math.max(Math.min(Lx / 2, r + 0.05), Math.min(Lx - r - 0.05, cx));
      cz = Math.max(Math.min(Dz / 2, r + 0.05), Math.min(Dz - r - 0.05, cz));
      const openX1 = Math.max(0, cx - r);
      const openX2 = Math.min(Lx, cx + r);
      const openZ1 = Math.max(0, cz - r);
      const openZ2 = Math.min(Dz, cz + r);
      const boxX1 = Math.max(0, openX1 - boxRim);
      const boxX2 = Math.min(Lx, openX2 + boxRim);
      const boxZ1 = Math.max(0, openZ1 - boxRim);
      const boxZ2 = Math.min(Dz, openZ2 + boxRim);
      const boxOverlapRatio =
        4 * r * r > 0 ? (Math.max(0, openX2 - openX1) * Math.max(0, openZ2 - openZ1)) / (4 * r * r) : 1;

      resolvedCutouts.push({
        id: cutId,
        label: rawCut.label || `Cutout #${idx + 1}`,
        shape: 'circular',
        x1: Number(boxX1.toFixed(3)),
        x2: Number(boxX2.toFixed(3)),
        z1: Number(boxZ1.toFixed(3)),
        z2: Number(boxZ2.toFixed(3)),
        openX1: Number(openX1.toFixed(3)),
        openX2: Number(openX2.toFixed(3)),
        openZ1: Number(openZ1.toFixed(3)),
        openZ2: Number(openZ2.toFixed(3)),
        cx: Number(cx.toFixed(3)),
        cz: Number(cz.toFixed(3)),
        radius: Number(r.toFixed(3)),
        isCircular: true,
        touchesLeft: boxX1 <= 0.04,
        touchesRight: boxX2 >= Lx - 0.04,
        touchesRear: boxZ1 <= 0.04,
        touchesFront: boxZ2 >= Dz - 0.04,
        areaM2: Math.min(grossPlatformAreaM2 * 0.85, Math.PI * r * r * boxOverlapRatio),
        perimeterM: Math.PI * dia * Math.min(1, boxOverlapRatio * 1.15),
        includeGuardrails: rawCut.includeGuardrails !== false,
        showEquipmentGhost: rawCut.showEquipmentGhost !== false,
        boxLegsAroundCutout: rawCut.boxLegsAroundCutout !== false,
        equipmentHeightMeters: Number(equipHeight.toFixed(2)),
        breachScope,
        breachedStories,
        minBreachedStory: breachedStories.length > 0 ? breachedStories[0] : 0,
        maxBreachedStory: breachedStories.length > 0 ? breachedStories[breachedStories.length - 1] : 0,
      });
    } else {
      const cw = Math.max(0.25, Math.min(Lx * 0.9, rawCut.widthXMeters || 1.2));
      const cd = Math.max(0.25, Math.min(Dz * 0.9, rawCut.depthZMeters || 1.2));
      const openX1 = Math.max(0, cx - cw / 2);
      const openX2 = Math.min(Lx, cx + cw / 2);
      const openZ1 = Math.max(0, cz - cd / 2);
      const openZ2 = Math.min(Dz, cz + cd / 2);
      const overlapW = Math.max(0, openX2 - openX1);
      const overlapD = Math.max(0, openZ2 - openZ1);
      const touchesLeft = openX1 <= 0.04;
      const touchesRight = openX2 >= Lx - 0.04;
      const touchesRear = openZ1 <= 0.04;
      const touchesFront = openZ2 >= Dz - 0.04;
      const perimM =
        (touchesLeft ? 0 : overlapD) +
        (touchesRight ? 0 : overlapD) +
        (touchesRear ? 0 : overlapW) +
        (touchesFront ? 0 : overlapW);

      resolvedCutouts.push({
        id: cutId,
        label: rawCut.label || `Cutout #${idx + 1}`,
        shape: 'rectangular',
        x1: Number(openX1.toFixed(3)),
        x2: Number(openX2.toFixed(3)),
        z1: Number(openZ1.toFixed(3)),
        z2: Number(openZ2.toFixed(3)),
        openX1: Number(openX1.toFixed(3)),
        openX2: Number(openX2.toFixed(3)),
        openZ1: Number(openZ1.toFixed(3)),
        openZ2: Number(openZ2.toFixed(3)),
        cx: Number(((openX1 + openX2) / 2).toFixed(3)),
        cz: Number(((openZ1 + openZ2) / 2).toFixed(3)),
        radius: 0,
        isCircular: false,
        touchesLeft,
        touchesRight,
        touchesRear,
        touchesFront,
        areaM2: Math.min(grossPlatformAreaM2 * 0.85, overlapW * overlapD),
        perimeterM: perimM,
        includeGuardrails: rawCut.includeGuardrails !== false,
        showEquipmentGhost: rawCut.showEquipmentGhost !== false,
        boxLegsAroundCutout: rawCut.boxLegsAroundCutout !== false,
        equipmentHeightMeters: Number(equipHeight.toFixed(2)),
        breachScope,
        breachedStories,
        minBreachedStory: breachedStories.length > 0 ? breachedStories[0] : 0,
        maxBreachedStory: breachedStories.length > 0 ? breachedStories[breachedStories.length - 1] : 0,
      });
    }
  });

  const isPointInsideSingleCutout = (cb: ResolvedCutoutBox, px: number, pz: number, tol = 0.02): boolean => {
    if (cb.isCircular) {
      return Math.hypot(px - cb.cx, pz - cb.cz) < cb.radius - tol;
    }
    const xIn =
      (px > cb.openX1 + tol && px < cb.openX2 - tol) ||
      (cb.touchesLeft && px <= 0.04 && cb.openX2 > 0.04) ||
      (cb.touchesRight && px >= Lx - 0.04 && cb.openX1 < Lx - 0.04);
    const zIn =
      (pz > cb.openZ1 + tol && pz < cb.openZ2 - tol) ||
      (cb.touchesRear && pz <= 0.04 && cb.openZ2 > 0.04) ||
      (cb.touchesFront && pz >= Dz - 0.04 && cb.openZ1 < Dz - 0.04);
    return xIn && zIn;
  };

  // Compute exact net deck area per story (handling multi-cutouts and single-layer breaches)
  const storyAreasM2: number[] = [];
  const storyCutoutPerimM: number[] = [];
  const storyCutoutRailM: number[] = [];
  for (let s = 1; s <= storiesCount; s++) {
    const sCuts = resolvedCutouts.filter((c) => c.breachedStories.includes(s));
    let sCutArea = 0;
    if (sCuts.length === 1) {
      sCutArea = sCuts[0].areaM2;
    } else if (sCuts.length > 1) {
      const gx = 40;
      const gz = 40;
      let hit = 0;
      for (let ix = 0; ix < gx; ix++) {
        const px = ((ix + 0.5) / gx) * Lx;
        for (let iz = 0; iz < gz; iz++) {
          const pz = ((iz + 0.5) / gz) * Dz;
          if (sCuts.some((c) => isPointInsideSingleCutout(c, px, pz, 0))) {
            hit++;
          }
        }
      }
      sCutArea = Math.min(grossPlatformAreaM2 * 0.9, (hit / (gx * gz)) * grossPlatformAreaM2);
    }
    storyAreasM2.push(Number(Math.max(0.25, grossPlatformAreaM2 - sCutArea).toFixed(2)));
    storyCutoutPerimM.push(sCuts.reduce((sum, c) => sum + c.perimeterM, 0));
    storyCutoutRailM.push(sCuts.reduce((sum, c) => sum + (c.includeGuardrails ? c.perimeterM : 0), 0));
  }

  const totalWalkableAreaM2 = storyAreasM2.reduce((s, a) => s + a, 0);
  const platformAreaM2 = totalWalkableAreaM2 / storiesCount;
  const cutoutAreaM2 = Math.max(0, grossPlatformAreaM2 - platformAreaM2);
  const cutoutPerimeterMeters =
    storyCutoutPerimM.reduce((s, p) => s + p, 0) / Math.max(1, storiesCount);
  const areaNetRatio = grossPlatformAreaM2 > 0 ? platformAreaM2 / grossPlatformAreaM2 : 1;

  const breachingCutouts = resolvedCutouts.filter((c) => c.breachedStories.length > 0);
  const cutEnabled = breachingCutouts.length > 0;
  const cutoutBoxRectMeters: AccessPlatform3DResults['cutoutBoxRectMeters'] =
    breachingCutouts.length > 0
      ? {
          x1: breachingCutouts[0].x1,
          x2: breachingCutouts[0].x2,
          z1: breachingCutouts[0].z1,
          z2: breachingCutouts[0].z2,
          openX1: breachingCutouts[0].openX1,
          openX2: breachingCutouts[0].openX2,
          openZ1: breachingCutouts[0].openZ1,
          openZ2: breachingCutouts[0].openZ2,
          cx: breachingCutouts[0].cx,
          cz: breachingCutouts[0].cz,
          radius: breachingCutouts[0].radius,
          isCircular: breachingCutouts[0].isCircular,
          touchesLeft: breachingCutouts[0].touchesLeft,
          touchesRight: breachingCutouts[0].touchesRight,
          touchesRear: breachingCutouts[0].touchesRear,
          touchesFront: breachingCutouts[0].touchesFront,
        }
      : undefined;

  // Support Legs Quantity / Exact Support Distance & Multi-Bay Span Geometry
  const spacingMode = inputs.supportSpacingMode || 'by_leg_quantity';
  const nominalLegsQty = Math.max(4, Math.min(100, Math.round(inputs.legsQuantity || 4)));
  let frontNominalCount = Math.ceil(nominalLegsQty / 2);
  let rearNominalCount = Math.floor(nominalLegsQty / 2);
  let baysAlongLength = Math.max(1, rearNominalCount - 1);
  let effectiveBeamSpanMeters = Lx / baysAlongLength;
  let endCantileverOverhangMeters = 0;

  if (spacingMode === 'by_support_distance') {
    const dSup = Math.max(0.4, Math.min(Lx, inputs.supportDistanceMeters || Lx));
    baysAlongLength = Math.max(1, Math.floor(Lx / dSup + 1e-6));
    rearNominalCount = baysAlongLength + 1;
    frontNominalCount = baysAlongLength + 1;
    effectiveBeamSpanMeters = dSup;
    endCantileverOverhangMeters = Math.max(0, (Lx - baysAlongLength * dSup) / 2);
  }

  const isPointInsideAnyCutoutOpening = (px: number, pz: number): boolean =>
    breachingCutouts.some((cb) => isPointInsideSingleCutout(cb, px, pz, 0.02));

  interface ActiveLegNode {
    x: number;
    z: number;
    kind: 'perimeter' | 'cutout_box';
    row?: 'front' | 'rear';
    rowIndex?: number;
    topStory: number;
    reactionUlsKn: number;
    reactionCharKn: number;
  }

  const keptPerimeterLegs: ActiveLegNode[] = [];
  let omittedPerimeterLegsCount = 0;

  for (let i = 0; i < frontNominalCount; i++) {
    const fx =
      spacingMode === 'by_support_distance'
        ? endCantileverOverhangMeters + i * effectiveBeamSpanMeters
        : frontNominalCount <= 1
        ? Lx / 2
        : (i / (frontNominalCount - 1)) * Lx;
    if (cutEnabled && isPointInsideAnyCutoutOpening(fx, Dz)) {
      omittedPerimeterLegsCount++;
    } else {
      keptPerimeterLegs.push({
        x: Number(fx.toFixed(3)),
        z: Dz,
        kind: 'perimeter',
        row: 'front',
        rowIndex: i,
        topStory: storiesCount,
        reactionUlsKn: 0,
        reactionCharKn: 0,
      });
    }
  }

  for (let i = 0; i < rearNominalCount; i++) {
    const rx =
      spacingMode === 'by_support_distance'
        ? endCantileverOverhangMeters + i * effectiveBeamSpanMeters
        : rearNominalCount <= 1
        ? Lx / 2
        : (i / (rearNominalCount - 1)) * Lx;
    if (cutEnabled && isPointInsideAnyCutoutOpening(rx, 0)) {
      omittedPerimeterLegsCount++;
    } else {
      keptPerimeterLegs.push({
        x: Number(rx.toFixed(3)),
        z: 0,
        kind: 'perimeter',
        row: 'rear',
        rowIndex: i,
        topStory: storiesCount,
        reactionUlsKn: 0,
        reactionCharKn: 0,
      });
    }
  }

  const cutoutAddedLegs: ActiveLegNode[] = [];
  for (const cb of breachingCutouts) {
    if (!cb.boxLegsAroundCutout) continue;
    const candidates: [number, number][] = [
      [cb.x1, cb.z1],
      [cb.x2, cb.z1],
      [cb.x1, cb.z2],
      [cb.x2, cb.z2],
    ];
    for (const [cxLeg, czLeg] of candidates) {
      if (isPointInsideAnyCutoutOpening(cxLeg, czLeg)) continue;
      if (keptPerimeterLegs.some((p) => Math.hypot(p.x - cxLeg, p.z - czLeg) < 0.22)) continue;
      const nearbyCutLeg = cutoutAddedLegs.find((p) => Math.hypot(p.x - cxLeg, p.z - czLeg) < 0.22);
      if (nearbyCutLeg) {
        nearbyCutLeg.topStory = Math.max(nearbyCutLeg.topStory, cb.maxBreachedStory);
        continue;
      }
      cutoutAddedLegs.push({
        x: Number(cxLeg.toFixed(3)),
        z: Number(czLeg.toFixed(3)),
        kind: 'cutout_box',
        topStory: Math.max(1, Math.min(storiesCount, cb.maxBreachedStory)),
        reactionUlsKn: 0,
        reactionCharKn: 0,
      });
    }
  }

  const allActiveLegs: ActiveLegNode[] = [...keptPerimeterLegs, ...cutoutAddedLegs];
  const cutoutSupportLegsCount = cutoutAddedLegs.length;
  const legsCount = Math.max(4, allActiveLegs.length);
  const frontLegsCount = frontNominalCount;
  const rearLegsCount = rearNominalCount;

  // 1. Stairway Geometry per EN ISO 14122-3 (Per Floor-to-Floor Story Hy)
  const pitchDeg = Math.max(25, Math.min(55, inputs.stairAngleDeg || 38));
  const pitchRad = (pitchDeg * Math.PI) / 180;
  const stairNumberOfSteps = Math.max(2, Math.round((Hy * 1000) / 195));
  const stairStepRiseMm = (Hy * 1000) / stairNumberOfSteps;
  const stairStepGoingMm = stairStepRiseMm / Math.tan(pitchRad);
  const stairHorizontalRunMeters = (stairNumberOfSteps * stairStepGoingMm) / 1000;
  const stairStringerLengthMeters = Math.sqrt(Hy * Hy + stairHorizontalRunMeters * stairHorizontalRunMeters);
  const twoRPlusG = 2 * stairStepRiseMm + stairStepGoingMm;
  const isStairGeometryCompliant =
    pitchDeg >= 30 &&
    pitchDeg <= 45 &&
    stairStepRiseMm <= 210 &&
    stairStepGoingMm >= 210 &&
    twoRPlusG >= 540 &&
    twoRPlusG <= 700;

  // Resolve Independent X Support Positions (at Z coords 0..Dz) and Z Support Positions (at X coords 0..Lx)
  const resolveAxisStations = (
    cfg: AxisBoxSupportConfig,
    axisSpan: number,
    isZSupportsAlongX: boolean
  ): { positions: number[]; stations: number[]; maxClearSpan: number } => {
    if (!cfg.enabled) {
      return { positions: [], stations: [0, axisSpan], maxClearSpan: axisSpan };
    }
    let raw: number[] = [];
    if (cfg.placementMode === 'align_to_legs') {
      if (isZSupportsAlongX) {
        const legStep =
          spacingMode === 'by_support_distance'
            ? Math.max(0.01, effectiveBeamSpanMeters)
            : rearLegsCount > 1
            ? Lx / (rearLegsCount - 1)
            : Lx;
        for (let i = 0; i < rearLegsCount; i++) {
          const lx = endCantileverOverhangMeters + i * legStep;
          if (lx > 0.04 && lx < Lx - 0.04) raw.push(lx);
        }
      } else {
        raw = [Dz / 2];
      }
    } else if (cfg.placementMode === 'custom_positions') {
      raw = (cfg.customPositionsMeters || []).map((p) =>
        Math.max(0.04, Math.min(Math.max(0.04, axisSpan - 0.04), Number.isFinite(p) ? p : axisSpan / 2))
      );
    } else {
      const autoStep = Math.max(0.35, Math.min(axisSpan, cfg.autoSpacingMeters || 0.75));
      const count = Math.max(0, Math.floor(axisSpan / autoStep) - 1);
      for (let j = 1; j <= count; j++) {
        raw.push((j / (count + 1)) * axisSpan);
      }
    }

    raw.sort((a, b) => a - b);
    const positions: number[] = [];
    for (const pos of raw) {
      if (positions.length === 0 || pos - positions[positions.length - 1] >= 0.02) {
        positions.push(Number(pos.toFixed(3)));
      }
    }
    const stations = [0, ...positions, axisSpan];
    let maxClearSpan = 0;
    for (let i = 1; i < stations.length; i++) {
      const gap = stations[i] - stations[i - 1];
      if (gap > maxClearSpan) maxClearSpan = gap;
    }
    return { positions, stations, maxClearSpan };
  };

  const zRes = resolveAxisStations(zSupportCfg, Lx, true);
  const xRes = resolveAxisStations(xSupportCfg, Dz, false);
  const resolvedZSupportPositionsMeters = zRes.positions;
  const resolvedXSupportPositionsMeters = xRes.positions;
  const resolvedBoxSupportPositionsMeters =
    zSupportCfg.enabled ? resolvedZSupportPositionsMeters : resolvedXSupportPositionsMeters;
  const topFrameBoxMaxClearSpanMeters =
    zSupportCfg.enabled && xSupportCfg.enabled
      ? Math.min(zRes.maxClearSpan, xRes.maxClearSpan)
      : zSupportCfg.enabled
      ? zRes.maxClearSpan
      : xSupportCfg.enabled
      ? xRes.maxClearSpan
      : Math.min(Lx, Dz);

  // Floor Stringers & Angled Tread Plate Configuration (Flat/Folded Steel Thickness OR Catalog Section)
  const fsc = inputs.floorStringerConfig;
  const floorSlopeEnabled = !!fsc?.enabled;
  const floorAngleDeg = floorSlopeEnabled ? Math.max(0, Math.min(25, fsc?.floorAngleDeg ?? 5)) : 0;
  const floorAngleRad = (floorAngleDeg * Math.PI) / 180;
  const slopeDir = fsc?.slopeDirection || 'up_right';
  const isSlopeAlongX = slopeDir === 'up_right' || slopeDir === 'up_left';
  const slopeRunM = isSlopeAlongX ? Lx : Dz;
  const slopeCrossSpanM = isSlopeAlongX ? Dz : Lx;
  const floorSlopeRiseMeters = floorSlopeEnabled ? slopeRunM * Math.tan(floorAngleRad) : 0;

  const stringerType = fsc?.stringerType || 'plate_thickness';
  const stringerSec =
    allSections.find((s) => s.id === fsc?.stringerSectionId) ||
    STANDARD_SECTIONS.find((s) => s.id === 'rhs-200-100-6') ||
    STANDARD_SECTIONS[9] ||
    beamSec;

  let stringerMassPerMeter = stringerSec.massPerMeter;
  let stringerWplyCm3 = stringerSec.plasticSectionModulusY;
  let stringerSectionSummary = stringerSec.designation;

  if (stringerType === 'plate_thickness') {
    const tStr = Math.max(2, Math.min(30, fsc?.stringerThicknessMm ?? 6));
    const hStr = Math.max(50, Math.min(400, fsc?.stringerDepthMm ?? 150));
    const bfStr = Math.max(0, Math.min(150, fsc?.stringerFlangeMm ?? 0));
    const bOv = Math.max(0, bfStr - tStr);
    const areaMm2 = hStr * tStr + 2 * bOv * tStr;
    stringerMassPerMeter = (areaMm2 / 100) * 0.785;
    const wplyMm3 = (tStr * hStr * hStr) / 4 + 2 * bOv * tStr * ((hStr - tStr) / 2);
    stringerWplyCm3 = wplyMm3 / 1000;
    stringerSectionSummary =
      bfStr > tStr ? `${hStr}×${bfStr}×${tStr}mm Folded Channel` : `${hStr}×${tStr}mm Flat Steel Plate`;
  }

  const stringerSpacingM = Math.max(0.25, Math.min(1.5, fsc?.stringerSpacingMeters || 0.5));
  const stringerCount = floorSlopeEnabled ? Math.max(2, Math.ceil(slopeCrossSpanM / stringerSpacingM) + 1) : 0;
  const actualStringerPitchM =
    floorSlopeEnabled && stringerCount > 1 ? slopeCrossSpanM / (stringerCount - 1) : stringerSpacingM;
  const stringerRunLenM = floorSlopeEnabled ? slopeRunM / Math.max(0.5, Math.cos(floorAngleRad)) : 0;

  const singleStoryStringerMassKg = floorSlopeEnabled
    ? (stringerCount * stringerRunLenM * stringerMassPerMeter * densityFactor +
        stringerCount * floorSlopeRiseMeters * 0.5 * 14 * densityFactor) *
      areaNetRatio
    : 0;
  const stringerMassKg = singleStoryStringerMassKg * storiesCount;

  // 2. Structural Frame & Access Component Dead Masses (kg) across all stories
  const boxRefMass = Math.max(xBoxSec.massPerMeter, zBoxSec.massPerMeter, beamSec.massPerMeter * 0.72);
  let totalPerimeterBeamsKg = 0;
  let totalInternalJoistsKg = 0;
  let totalHandrailsKg = 0;
  let totalDeckPlateKg = 0;

  for (let s = 1; s <= storiesCount; s++) {
    const sCuts = resolvedCutouts.filter((c) => c.breachedStories.includes(s));
    const sArea = storyAreasM2[s - 1];
    const sAreaRatio = grossPlatformAreaM2 > 0 ? sArea / grossPlatformAreaM2 : 1;

    let cutOpenFrontLen = 0;
    let cutOpenRearLen = 0;
    let cutOpenLeftLen = 0;
    let cutOpenRightLen = 0;
    let sBoxFramingLenM = 0;
    let sOuterCutGapM = 0;

    for (const cb of sCuts) {
      if (cb.touchesFront) {
        cutOpenFrontLen += Math.max(0, cb.x2 - cb.x1);
        sOuterCutGapM += Math.max(0, cb.openX2 - cb.openX1);
      }
      if (cb.touchesRear) {
        cutOpenRearLen += Math.max(0, cb.x2 - cb.x1);
        sOuterCutGapM += Math.max(0, cb.openX2 - cb.openX1);
      }
      if (cb.touchesLeft) {
        cutOpenLeftLen += Math.max(0, cb.z2 - cb.z1);
        sOuterCutGapM += Math.max(0, cb.openZ2 - cb.openZ1);
      }
      if (cb.touchesRight) {
        cutOpenRightLen += Math.max(0, cb.z2 - cb.z1);
        sOuterCutGapM += Math.max(0, cb.openZ2 - cb.openZ1);
      }
      if (!cb.touchesLeft) sBoxFramingLenM += Dz;
      if (!cb.touchesRight) sBoxFramingLenM += Dz;
      const boxInnerW = Math.max(0, cb.x2 - cb.x1);
      if (!cb.touchesRear) sBoxFramingLenM += boxInnerW;
      if (!cb.touchesFront) sBoxFramingLenM += boxInnerW;
    }

    const netPerimBeamM = Math.max(
      0.5,
      2 * Lx + 2 * Dz - Math.min(1.8 * Lx + 1.8 * Dz, cutOpenFrontLen + cutOpenRearLen + cutOpenLeftLen + cutOpenRightLen)
    );
    totalPerimeterBeamsKg += netPerimBeamM * beamSec.massPerMeter * densityFactor;

    const xJoistMassStory = xSupportCfg.enabled
      ? resolvedXSupportPositionsMeters.length * Lx * sAreaRatio * xBoxSec.massPerMeter
      : 0;
    const zJoistMassStory = zSupportCfg.enabled
      ? resolvedZSupportPositionsMeters.length * Dz * sAreaRatio * zBoxSec.massPerMeter
      : 0;
    totalInternalJoistsKg += (xJoistMassStory + zJoistMassStory + sBoxFramingLenM * boxRefMass) * densityFactor;

    const perimRailLenM = Math.max(0, 2 * Lx + 2 * Dz - sOuterCutGapM);
    const handrailRunM = inputs.includeHandrails
      ? Math.max(0, perimRailLenM - inputs.stairWidthMeters) + storyCutoutRailM[s - 1]
      : 0;
    totalHandrailsKg += handrailRunM * 16 * Math.max(0.45, Math.min(1.0, densityFactor));
    totalDeckPlateKg += sArea * Math.max(5, inputs.deckPlateMassKgPerM2 || 35);
  }

  const internalJoistsPerStoryKg = totalInternalJoistsKg / storiesCount;
  const deckPlateMassPerStoryKg = totalDeckPlateKg / storiesCount;
  const columnsMassKg = allActiveLegs.reduce(
    (sum, leg) => sum + leg.topStory * Hy * colSec.massPerMeter * densityFactor,
    0
  );
  const steelFrameMassKg =
    totalPerimeterBeamsKg + totalInternalJoistsKg + stringerMassKg + columnsMassKg;
  const deckAndHandrailMassKg = totalDeckPlateKg + totalHandrailsKg;

  const stairW = Math.max(0.6, Math.min(2.0, inputs.stairWidthMeters || 1.0));
  const stairStringersKg = 2 * stairStringerLengthMeters * 18 * densityFactor;
  const stairTreadsKg = stairNumberOfSteps * stairW * 14 * Math.max(0.45, Math.min(1.0, densityFactor));
  const stairRailsKg = inputs.includeHandrails
    ? 2 * stairStringerLengthMeters * 10 * Math.max(0.45, Math.min(1.0, densityFactor))
    : 0;
  const singleStairAssemblyMassKg = stairStringersKg + stairTreadsKg + stairRailsKg;
  const stairAssemblyMassKg = singleStairAssemblyMassKg * stairMaxServedStory;

  // Optional Top Landing at Step Entry (per served story) — Auto-widen when 90° turned to eliminate leg/stair clash
  const hasLanding = !!inputs.includeTopLanding;
  const flightDir = inputs.stairFlightDirection || 'straight';
  const is90Turn = hasLanding && flightDir !== 'straight';
  const edgeSpanMax =
    inputs.stairPlacement === 'front_side' || inputs.stairPlacement === 'rear_side' ? Lx : Dz;
  const desiredLandingWidth = is90Turn
    ? Math.max(stairW + 0.45, inputs.topLandingWidthMeters || stairW + 0.50)
    : Math.max(stairW, inputs.topLandingWidthMeters || stairW);
  const effectiveLandingWidthMeters = hasLanding
    ? Math.min(Math.max(stairW, edgeSpanMax), desiredLandingWidth)
    : 0;
  const effectiveLandingDepthMeters = hasLanding
    ? Math.max(
        is90Turn ? stairW + 0.45 : 0.6,
        inputs.topLandingLengthMeters || (is90Turn ? stairW + 0.50 : 1.0)
      )
    : 0;
  const landingAreaM2 = hasLanding ? effectiveLandingWidthMeters * effectiveLandingDepthMeters : 0;
  const landingFrameKg = hasLanding
    ? ((2 * effectiveLandingDepthMeters + 2 * effectiveLandingWidthMeters) * (beamSec.massPerMeter * 0.65) * stairMaxServedStory +
        (inputs.landingSupportType === 'two_support_legs'
          ? 2 * (stairMaxServedStory * Hy) * (colSec.massPerMeter * 0.6)
          : 24 * stairMaxServedStory)) *
      densityFactor
    : 0;
  const landingDeckKg = landingAreaM2 * Math.max(5, inputs.deckPlateMassKgPerM2 || 35) * stairMaxServedStory;
  const landingRailLenM = hasLanding
    ? is90Turn
      ? 2 * effectiveLandingDepthMeters + Math.max(0, effectiveLandingWidthMeters - stairW)
      : 2 * effectiveLandingDepthMeters
    : 0;
  const landingRailsKg =
    hasLanding && inputs.includeHandrails
      ? landingRailLenM * 16 * Math.max(0.45, Math.min(1.0, densityFactor)) * stairMaxServedStory
      : 0;
  const landingMassKg = landingFrameKg + landingDeckKg + landingRailsKg;

  const totalDeadMassKg = steelFrameMassKg + deckAndHandrailMassKg + stairAssemblyMassKg + landingMassKg;

  // 3. Personnel & Uniform Live Loads on Platform (per story & total across stories)
  const personnelPerStoryKg = Math.max(0, inputs.numberOfPeople || 0) * Math.max(50, inputs.massPerPersonKg || 100);
  const personnelLiveMassKg = personnelPerStoryKg * storiesCount;
  const personnelPerStoryCharKn = (personnelPerStoryKg * 9.81) / 1000;
  const extraLivePerStoryCharKn = Math.max(0, inputs.extraUniformLiveLoadKnPerM2 || 0) * platformAreaM2;
  const uniformLivePerStoryCharKn = personnelPerStoryCharKn + extraLivePerStoryCharKn;
  const totalUniformLiveCharKn = uniformLivePerStoryCharKn * storiesCount;

  const deckDeadPerStoryCharKn =
    ((deckPlateMassPerStoryKg + internalJoistsPerStoryKg + singleStoryStringerMassKg) * 9.81) / 1000;
  const beamDeadCharPerM = ((beamSec.massPerMeter * densityFactor + (inputs.includeHandrails ? 16 : 0)) * 9.81) / 1000;

  // Distributed UDL per Front or Rear main longitudinal beam on a single story (evaluated over effective clear span)
  const beamDeadUdlChar = beamDeadCharPerM + (0.5 * deckDeadPerStoryCharKn) / Lx;
  const beamLiveUdlChar = (0.5 * uniformLivePerStoryCharKn) / Lx;
  const beamUlsUdlKnPerM = 1.35 * beamDeadUdlChar + 1.50 * beamLiveUdlChar;
  const beamSlsUdlKnPerM = beamDeadUdlChar + beamLiveUdlChar;

  // 4. Multiple Remote Masses on Platform (Eccentric 3D Positions x_m, z_m, storyLevel)
  const rawRemoteList =
    inputs.remoteMasses && inputs.remoteMasses.length > 0
      ? inputs.remoteMasses
      : inputs.remoteMass
      ? [inputs.remoteMass]
      : [];

  interface NormalizedRemoteMassSummary {
    massKg: number;
    loadCategory: 'dead_gk' | 'live_qk';
    charKn: number;
    rmX: number;
    rmZ: number;
  }

  interface NormalizedLoadPatch {
    rmX: number;
    rmZ: number;
    rmFootX: number;
    rmFootZ: number;
    storyLevel: number;
    charKn: number;
    ulsKn: number;
    zShareFront: number;
    zShareRear: number;
    loadCategory: 'dead_gk' | 'live_qk';
  }

  const enabledRemoteRaw = rawRemoteList.filter((m) => !!m?.enabled && (m.massKg || 0) > 0);
  const activeRemoteMassCount = enabledRemoteRaw.length;
  const remoteMassKg = enabledRemoteRaw.reduce((sum, m) => sum + Math.max(0, m.massKg), 0);

  const activeLoadPatches: NormalizedLoadPatch[] = [];
  const activeRemoteSummaries: NormalizedRemoteMassSummary[] = [];

  for (const m of enabledRemoteRaw) {
    const massKg = Math.max(0, m.massKg);
    const rmX = Math.max(0, Math.min(Lx, m.positionXMeters));
    const rmZ = Math.max(0, Math.min(Dz, m.positionZMeters));
    const rmFootX = Math.max(0.1, Math.min(Lx, m.footprintXMeters || 0.8));
    const rmFootZ = Math.max(0.1, Math.min(Dz, m.footprintZMeters || 0.8));
    const storyLevel = Math.max(1, Math.min(storiesCount, Math.round(m.storyLevel || storiesCount)));
    const gamma = m.loadCategory === 'dead_gk' ? 1.35 : 1.50;

    if (m.frameConfig?.enabled) {
      const dynFactor = Math.max(1.0, Math.min(3.0, m.frameConfig.dynamicVibrationFactor || 1.25));
      const biasLeft = Math.max(0.2, Math.min(0.8, (m.frameConfig.longitudinalBiasPct ?? 50) / 100));
      const biasRight = 1 - biasLeft;
      const legPatchW = Math.max(0.06, Math.min(0.25, (m.frameConfig.legWidthMm || 65) / 1000));
      const totalCharKn = (massKg * dynFactor * 9.81) / 1000;
      const totalUlsKn = totalCharKn * gamma;

      activeRemoteSummaries.push({
        massKg,
        loadCategory: m.loadCategory,
        charKn: (massKg * 9.81) / 1000,
        rmX,
        rmZ,
      });

      const xL = Math.max(0, Math.min(Lx, rmX - rmFootX / 2));
      const xR = Math.max(0, Math.min(Lx, rmX + rmFootX / 2));
      const zR = Math.max(0, Math.min(Dz, rmZ - rmFootZ / 2));
      const zF = Math.max(0, Math.min(Dz, rmZ + rmFootZ / 2));

      const legPts = [
        { x: xL, z: zR, frac: 0.5 * biasLeft },
        { x: xR, z: zR, frac: 0.5 * biasRight },
        { x: xL, z: zF, frac: 0.5 * biasLeft },
        { x: xR, z: zF, frac: 0.5 * biasRight },
      ];

      for (const lp of legPts) {
        const zShareFront = Dz > 0 ? lp.z / Dz : 0.5;
        const zShareRear = 1 - zShareFront;
        activeLoadPatches.push({
          rmX: lp.x,
          rmZ: lp.z,
          rmFootX: legPatchW,
          rmFootZ: legPatchW,
          storyLevel,
          charKn: totalCharKn * lp.frac,
          ulsKn: totalUlsKn * lp.frac,
          zShareFront,
          zShareRear,
          loadCategory: m.loadCategory,
        });
      }
    } else {
      const charKn = (massKg * 9.81) / 1000;
      const ulsKn = charKn * gamma;
      const zShareFront = Dz > 0 ? rmZ / Dz : 0.5;
      const zShareRear = 1 - zShareFront;
      activeRemoteSummaries.push({
        massKg,
        loadCategory: m.loadCategory,
        charKn,
        rmX,
        rmZ,
      });
      activeLoadPatches.push({
        rmX,
        rmZ,
        rmFootX,
        rmFootZ,
        storyLevel,
        charKn,
        ulsKn,
        zShareFront,
        zShareRear,
        loadCategory: m.loadCategory,
      });
    }
  }

  // Evaluate EVERY story, BOTH Front Beam & Rear Beam, and EVERY span bay to find governing beam design case
  const L_eff = effectiveBeamSpanMeters;
  const raUdl = (beamUlsUdlKnPerM * L_eff) / 2;
  const raSlsUdl = (beamSlsUdlKnPerM * L_eff) / 2;
  const spanMm = L_eff * 1000;
  const iyBeamMm4 = beamSec.secondMomentOfAreaY * 1e4;
  const nSeg = 100;
  const dxMm = spanMm / nSeg;
  const dxM = L_eff / nSeg;

  let governingBeamSide: 'Front Beam' | 'Rear Beam' = 'Front Beam';
  let beamRemotePointLoadUlsKn = 0;
  let beamDesignMomentMedKnM = 0;
  let beamDesignShearVedKn = 0;
  let beamDeflectionMm = 0;
  let worstGoverningScore = -1;

  for (let story = 1; story <= storiesCount; story++) {
    const storyMasses = activeLoadPatches.filter((m) => m.storyLevel === story);
    const sides: ('Front Beam' | 'Rear Beam')[] = ['Front Beam', 'Rear Beam'];

    for (const side of sides) {
      for (let bayIdx = 0; bayIdx < baysAlongLength; bayIdx++) {
        const bayStartX = endCantileverOverhangMeters + bayIdx * L_eff;
        const patches: {
          x1: number;
          x2: number;
          xc: number;
          pUls: number;
          pSls: number;
          wUls: number;
          wSls: number;
          raUls: number;
          rbUls: number;
          raSls: number;
        }[] = [];

        let sideBayRemoteUls = 0;
        let raTotalUls = raUdl;
        let rbTotalUls = raUdl;

        for (const m of storyMasses) {
          const share = side === 'Front Beam' ? m.zShareFront : m.zShareRear;
          const pUls = m.ulsKn * share;
          const pSls = m.charKn * share;
          const massStart = m.rmX - m.rmFootX / 2;
          const massEnd = m.rmX + m.rmFootX / 2;
          const overlapStart = Math.max(bayStartX, massStart);
          const overlapEnd = Math.min(bayStartX + L_eff, massEnd);

          // If a tiny point-like load sits inside or at boundary of this interior bay
          const inSpanBounds = m.rmX >= bayStartX - 0.001 && m.rmX <= bayStartX + L_eff + 0.001;
          const centerBayIdx = Math.min(
            baysAlongLength - 1,
            Math.max(0, Math.floor((m.rmX - endCantileverOverhangMeters) / Math.max(0.01, L_eff)))
          );
          if (overlapEnd > overlapStart + 0.001 || (inSpanBounds && centerBayIdx === bayIdx)) {
            const x1 = overlapEnd > overlapStart + 0.001
              ? Math.max(0, overlapStart - bayStartX)
              : Math.max(0, Math.min(L_eff - 0.05, m.rmX - bayStartX - 0.025));
            const x2 = overlapEnd > overlapStart + 0.001
              ? Math.min(L_eff, overlapEnd - bayStartX)
              : Math.min(L_eff, x1 + 0.05);
            const len = Math.max(0.05, x2 - x1);
            const xc = (x1 + x2) / 2;
            const overlapFrac = m.rmFootX > 0 && overlapEnd > overlapStart + 0.001
              ? Math.min(1, (overlapEnd - overlapStart) / m.rmFootX)
              : 1;
            const pBayUls = pUls * overlapFrac;
            const pBaySls = pSls * overlapFrac;
            const rA_pUls = (pBayUls * (L_eff - xc)) / L_eff;
            const rB_pUls = (pBayUls * xc) / L_eff;
            const rA_pSls = (pBaySls * (L_eff - xc)) / L_eff;

            patches.push({
              x1,
              x2,
              xc,
              pUls: pBayUls,
              pSls: pBaySls,
              wUls: pBayUls / len,
              wSls: pBaySls / len,
              raUls: rA_pUls,
              rbUls: rB_pUls,
              raSls: rA_pSls,
            });
            sideBayRemoteUls += pBayUls;
            raTotalUls += rA_pUls;
            rbTotalUls += rB_pUls;
          }
        }

        const shearCand = Math.max(raTotalUls, rbTotalUls);
        let momentCand = 0;
        const kappa: number[] = new Array(nSeg + 1);

        for (let i = 0; i <= nSeg; i++) {
          const x = i * dxM;
          let mUls = raUdl * x - 0.5 * beamUlsUdlKnPerM * x * x;
          let mSls = raSlsUdl * x - 0.5 * beamSlsUdlKnPerM * x * x;

          for (const pt of patches) {
            if (x <= pt.x1) {
              mUls += pt.raUls * x;
              mSls += pt.raSls * x;
            } else if (x <= pt.x2) {
              mUls += pt.raUls * x - 0.5 * pt.wUls * Math.pow(x - pt.x1, 2);
              mSls += pt.raSls * x - 0.5 * pt.wSls * Math.pow(x - pt.x1, 2);
            } else {
              mUls += pt.raUls * x - pt.pUls * (x - pt.xc);
              mSls += pt.raSls * x - pt.pSls * (x - pt.xc);
            }
          }

          const mUlsClamped = Math.max(0, mUls);
          if (mUlsClamped > momentCand) momentCand = mUlsClamped;
          kappa[i] = (Math.max(0, mSls) * 1e6) / (E * iyBeamMm4);
        }

        const thetaRaw = new Array(nSeg + 1).fill(0);
        const yRaw = new Array(nSeg + 1).fill(0);
        for (let i = 1; i <= nSeg; i++) thetaRaw[i] = thetaRaw[i - 1] + 0.5 * (kappa[i - 1] + kappa[i]) * dxMm;
        for (let i = 1; i <= nSeg; i++) yRaw[i] = yRaw[i - 1] + 0.5 * (thetaRaw[i - 1] + thetaRaw[i]) * dxMm;
        let deflCand = 0;
        for (let i = 0; i <= nSeg; i++) {
          const yTrue = Math.abs(yRaw[i] - (i / nSeg) * yRaw[nSeg]);
          if (yTrue > deflCand) deflCand = yTrue;
        }

        // Composite severity score prioritizes bending moment, then shear, then deflection
        const score = momentCand * 1000 + shearCand * 10 + deflCand;
        if (score > worstGoverningScore) {
          worstGoverningScore = score;
          governingBeamSide = side;
          beamRemotePointLoadUlsKn = sideBayRemoteUls;
          beamDesignMomentMedKnM = momentCand;
          beamDesignShearVedKn = shearCand;
          beamDeflectionMm = deflCand;
        }
      }

      // Also check symmetric end cantilever overhangs if support distance leaves an overhang
      if (endCantileverOverhangMeters > 0.02) {
        const cantRegions = [
          { start: 0, end: endCantileverOverhangMeters, rootX: endCantileverOverhangMeters },
          { start: Lx - endCantileverOverhangMeters, end: Lx, rootX: Lx - endCantileverOverhangMeters },
        ];
        for (const reg of cantRegions) {
          const eLen = endCantileverOverhangMeters;
          let mCant = 0.5 * beamUlsUdlKnPerM * eLen * eLen;
          let vCant = beamUlsUdlKnPerM * eLen;
          let cantRemoteUls = 0;
          let cantDefl = (beamSlsUdlKnPerM * Math.pow(eLen * 1000, 4)) / (8 * E * iyBeamMm4);

          for (const m of storyMasses) {
            const share = side === 'Front Beam' ? m.zShareFront : m.zShareRear;
            const massStart = m.rmX - m.rmFootX / 2;
            const massEnd = m.rmX + m.rmFootX / 2;
            const ovStart = Math.max(reg.start, massStart);
            const ovEnd = Math.min(reg.end, massEnd);
            if (ovEnd > ovStart + 0.001) {
              const frac = m.rmFootX > 0 ? Math.min(1, (ovEnd - ovStart) / m.rmFootX) : 1;
              const pUls = m.ulsKn * share * frac;
              const pSls = m.charKn * share * frac;
              const armM = Math.max(0.01, Math.abs(reg.rootX - (ovStart + ovEnd) / 2));
              mCant += pUls * armM;
              vCant += pUls;
              cantRemoteUls += pUls;
              const armMm = armM * 1000;
              const eMm = eLen * 1000;
              cantDefl += (pSls * 1000 * armMm * armMm * (3 * eMm - armMm)) / (6 * E * iyBeamMm4);
            }
          }

          const scoreCant = mCant * 1000 + vCant * 10 + cantDefl;
          if (scoreCant > worstGoverningScore) {
            worstGoverningScore = scoreCant;
            governingBeamSide = side;
            beamRemotePointLoadUlsKn = cantRemoteUls;
            beamDesignMomentMedKnM = mCant;
            beamDesignShearVedKn = vCant;
            beamDeflectionMm = cantDefl;
          }
        }
      }
    }
  }

  // Beam Resistances (Mc,Rd, Mb,Rd, Vc,Rd)
  const beamMomentResistanceMcRdKnM = (beamSec.plasticSectionModulusY * fy * 1e-3) / gammaM0;
  const beamBendingUtilization =
    beamMomentResistanceMcRdKnM > 0 ? beamDesignMomentMedKnM / beamMomentResistanceMcRdKnM : 999;

  const restraintPtsAlongX = zSupportCfg.enabled
    ? resolvedZSupportPositionsMeters.length
    : Math.max(0, Math.floor(Lx / 1.2) - 1);
  const joistsPerBay = Math.max(0, Math.floor(restraintPtsAlongX / baysAlongLength));
  const lCrBeamMm = (joistsPerBay > 0 ? L_eff / (joistsPerBay + 1) : L_eff) * 1000;

  let chiLt = 1.0;
  if (beamSec.category !== 'SHS' && beamSec.category !== 'CHS') {
    const isRHS = beamSec.category === 'RHS';
    const bMm = beamSec.width;
    const hMm = beamSec.depth;
    const tMm = beamSec.flangeThickness;
    const izBeamMm4 = isRHS
      ? Math.max(1e4, (hMm * Math.pow(bMm, 3) - Math.max(1, hMm - 2 * tMm) * Math.pow(Math.max(1, bMm - 2 * tMm), 3)) / 12)
      : beamSec.secondMomentOfAreaY * 1e4 * 0.12;
    const itBeamMm4 = isRHS
      ? (2 * tMm * Math.pow(Math.max(1, bMm - tMm) * Math.max(1, hMm - tMm), 2)) / Math.max(1, bMm + hMm - 2 * tMm)
      : (2 * bMm * Math.pow(tMm, 3)) / 3;
    const iwBeamMm6 = isRHS ? 0 : (izBeamMm4 * Math.pow(hMm, 2)) / 4;
    const G = E / (2 * 1.3);
    const mcrNmm =
      ((Math.PI * Math.PI * E * izBeamMm4) / (lCrBeamMm * lCrBeamMm)) *
      Math.sqrt(iwBeamMm6 / Math.max(1, izBeamMm4) + (lCrBeamMm * lCrBeamMm * G * itBeamMm4) / Math.max(1, Math.PI * Math.PI * E * izBeamMm4));
    const lambdaLt = Math.sqrt(Math.max(0.1, (beamSec.plasticSectionModulusY * fy * 1e-3) / Math.max(0.1, mcrNmm * 1e-6)));
    const alphaLt = isAlloyOrStainless ? 0.49 : hMm / bMm > 1.2 ? 0.34 : 0.49;
    const phiLt = 0.5 * (1 + alphaLt * (lambdaLt - 0.2) + lambdaLt * lambdaLt);
    chiLt = Math.min(1.0, 1.0 / (phiLt + Math.sqrt(Math.max(0.01, phiLt * phiLt - lambdaLt * lambdaLt))));
  }
  const beamBucklingResistanceMbRdKnM = (chiLt * beamSec.plasticSectionModulusY * fy * 1e-3) / gammaM1;
  const beamBucklingUtilization =
    beamBucklingResistanceMbRdKnM > 0 ? beamDesignMomentMedKnM / beamBucklingResistanceMbRdKnM : 999;

  const hwBeam = Math.max(10, beamSec.depth - 2 * beamSec.flangeThickness);
  let avBeam = beamSec.area * 100 - 2 * beamSec.width * beamSec.flangeThickness + (beamSec.webThickness + 2 * beamSec.flangeThickness) * beamSec.flangeThickness;
  if (avBeam < hwBeam * beamSec.webThickness) avBeam = hwBeam * beamSec.webThickness * 1.05;
  const beamShearResistanceVcRdKn = (avBeam * (fy / Math.sqrt(3))) / (gammaM0 * 1000);
  const beamShearUtilization =
    beamShearResistanceVcRdKn > 0 ? beamDesignShearVedKn / beamShearResistanceVcRdKn : 999;

  const beamAllowableDeflectionMm = spanMm / Math.max(100, inputs.deflectionLimitRatio || 360);
  const beamDeflectionUtilization =
    beamAllowableDeflectionMm > 0 ? beamDeflectionMm / beamAllowableDeflectionMm : 999;

  const isBeamPass =
    beamBendingUtilization <= 1.0 &&
    beamBucklingUtilization <= 1.0 &&
    beamShearUtilization <= 1.0 &&
    beamDeflectionUtilization <= 1.0;

  // 5. Stairway & Top Landing Reactions + All-Leg Base Reactions (Cumulative Across Stories & All Remote Masses)
  const stairDeadCharKn = (singleStairAssemblyMassKg * 9.81) / 1000;
  const stairLiveCharKn = 2.0 * (stairW * stairStringerLengthMeters);
  const stairTotalUlsKn = 1.35 * stairDeadCharKn + 1.50 * stairLiveCharKn;
  const stairFootReactionKn = stairTotalUlsKn * 0.5;
  const stairTopReactionKn = stairTotalUlsKn * 0.5;

  const landingDeadPerStoryCharKn = ((landingMassKg / Math.max(1, stairMaxServedStory)) * 9.81) / 1000;
  const landingLivePerStoryCharKn = hasLanding ? 2.0 * landingAreaM2 : 0;
  const landingTotalPerStoryUlsKn = 1.35 * landingDeadPerStoryCharKn + 1.50 * landingLivePerStoryCharKn;

  let edgeTransferUlsKn = stairTopReactionKn * stairMaxServedStory;
  let edgeTransferCharKn = (stairDeadCharKn + stairLiveCharKn) * 0.5 * stairMaxServedStory;
  let landingLegReactionKn = 0;

  if (hasLanding) {
    if (inputs.landingSupportType === 'two_support_legs') {
      const outerSupportTotalUlsKn = (0.5 * landingTotalPerStoryUlsKn + stairTopReactionKn) * stairMaxServedStory;
      landingLegReactionKn = outerSupportTotalUlsKn / 2;
      edgeTransferUlsKn = 0.5 * landingTotalPerStoryUlsKn * stairMaxServedStory;
      edgeTransferCharKn = 0.5 * (landingDeadPerStoryCharKn + landingLivePerStoryCharKn) * stairMaxServedStory;
    } else {
      edgeTransferUlsKn = (landingTotalPerStoryUlsKn + stairTopReactionKn) * stairMaxServedStory;
      edgeTransferCharKn =
        (landingDeadPerStoryCharKn + landingLivePerStoryCharKn + (stairDeadCharKn + stairLiveCharKn) * 0.5) *
        stairMaxServedStory;
    }
  }

  // Uniform platform load distributed across all legsCount legs
  const uniformDeadUlsKn = 1.35 * (((steelFrameMassKg + deckAndHandrailMassKg) * 9.81) / 1000);
  const uniformLiveUlsKn = 1.50 * totalUniformLiveCharKn;
  const perLegUniformUlsKn = (uniformDeadUlsKn + uniformLiveUlsKn) / legsCount;
  const perLegUniformCharKn = (((steelFrameMassKg + deckAndHandrailMassKg) * 9.81) / 1000 + totalUniformLiveCharKn) / legsCount;

  // Piecewise linear X weights for a row of `count` posts along [overhang .. Lx - overhang]
  const computeRowXWeights = (count: number, xPos: number): number[] => {
    const weights = new Array(count).fill(0);
    if (count <= 1) {
      weights[0] = 1;
      return weights;
    }
    const xStart = endCantileverOverhangMeters;
    const step =
      spacingMode === 'by_support_distance'
        ? Math.max(0.01, effectiveBeamSpanMeters)
        : Math.max(0.01, Lx / (count - 1));
    const totalSpan = step * (count - 1);
    const rel = xPos - xStart;

    if (rel <= 0) {
      const cantShift = Math.min(0.45, Math.abs(rel) / step);
      weights[0] = 1 + cantShift;
      weights[1] = -cantShift;
      return weights;
    }
    if (rel >= totalSpan) {
      const cantShift = Math.min(0.45, (rel - totalSpan) / step);
      weights[count - 1] = 1 + cantShift;
      weights[count - 2] = -cantShift;
      return weights;
    }

    const idx = Math.min(count - 2, Math.max(0, Math.floor(rel / step)));
    const localT = Math.min(1, Math.max(0, (rel - idx * step) / step));
    weights[idx] = 1 - localT;
    weights[idx + 1] = localT;
    return weights;
  };

  const frontLegUls: number[] = new Array(frontLegsCount).fill(perLegUniformUlsKn);
  const rearLegUls: number[] = new Array(rearLegsCount).fill(perLegUniformUlsKn);
  const frontLegChar: number[] = new Array(frontLegsCount).fill(perLegUniformCharKn);
  const rearLegChar: number[] = new Array(rearLegsCount).fill(perLegUniformCharKn);

  let reactionFLKn = 0;
  let reactionFRKn = 0;
  let reactionRLKn = 0;
  let reactionRRKn = 0;
  let reactionIntermediateMaxKn = 0;
  let maxCornerReactionKn = 0;
  let maxLegServiceKn = 0;

  const useCutoutAdjustedLegDist =
    cutEnabled && (omittedPerimeterLegsCount > 0 || cutoutSupportLegsCount > 0) && allActiveLegs.length > 0;

  const align = inputs.stairEdgeAlignment || 'center';
  const wStart = align === 'start' ? 0.78 : align === 'end' ? 0.22 : 0.5;
  const wEnd = 1 - wStart;

  if (!useCutoutAdjustedLegDist) {
    // Superpose EVERY active remote mass / 4-leg point load into leg axial loads
    for (const m of activeLoadPatches) {
      const fWeights = computeRowXWeights(frontLegsCount, m.rmX);
      const rWeights = computeRowXWeights(rearLegsCount, m.rmX);
      for (let i = 0; i < frontLegsCount; i++) {
        frontLegUls[i] += m.ulsKn * m.zShareFront * fWeights[i];
        frontLegChar[i] += m.charKn * m.zShareFront * fWeights[i];
      }
      for (let i = 0; i < rearLegsCount; i++) {
        rearLegUls[i] += m.ulsKn * m.zShareRear * rWeights[i];
        rearLegChar[i] += m.charKn * m.zShareRear * rWeights[i];
      }
    }

    // Add stair/landing edge transfer into attached legs
    if (inputs.stairPlacement === 'front_side') {
      const stairCenterX = align === 'start' ? 0.15 * Lx : align === 'end' ? 0.85 * Lx : 0.5 * Lx;
      const sw = computeRowXWeights(frontLegsCount, stairCenterX);
      for (let i = 0; i < frontLegsCount; i++) {
        frontLegUls[i] += edgeTransferUlsKn * sw[i];
        frontLegChar[i] += edgeTransferCharKn * sw[i];
      }
    } else if (inputs.stairPlacement === 'rear_side') {
      const stairCenterX = align === 'start' ? 0.15 * Lx : align === 'end' ? 0.85 * Lx : 0.5 * Lx;
      const sw = computeRowXWeights(rearLegsCount, stairCenterX);
      for (let i = 0; i < rearLegsCount; i++) {
        rearLegUls[i] += edgeTransferUlsKn * sw[i];
        rearLegChar[i] += edgeTransferCharKn * sw[i];
      }
    } else if (inputs.stairPlacement === 'left_end') {
      rearLegUls[0] += edgeTransferUlsKn * wStart;
      frontLegUls[0] += edgeTransferUlsKn * wEnd;
      rearLegChar[0] += edgeTransferCharKn * wStart;
      frontLegChar[0] += edgeTransferCharKn * wEnd;
    } else {
      rearLegUls[rearLegsCount - 1] += edgeTransferUlsKn * wStart;
      frontLegUls[frontLegsCount - 1] += edgeTransferUlsKn * wEnd;
      rearLegChar[rearLegsCount - 1] += edgeTransferCharKn * wStart;
      frontLegChar[frontLegsCount - 1] += edgeTransferCharKn * wEnd;
    }

    // Sync exact reaction values back onto active leg nodes
    allActiveLegs.forEach((leg) => {
      if (leg.row === 'front' && leg.rowIndex !== undefined) {
        leg.reactionUlsKn = frontLegUls[leg.rowIndex];
        leg.reactionCharKn = frontLegChar[leg.rowIndex];
      } else if (leg.row === 'rear' && leg.rowIndex !== undefined) {
        leg.reactionUlsKn = rearLegUls[leg.rowIndex];
        leg.reactionCharKn = rearLegChar[leg.rowIndex];
      }
    });

    reactionFLKn = frontLegUls[0];
    reactionFRKn = frontLegUls[frontLegsCount - 1];
    reactionRLKn = rearLegUls[0];
    reactionRRKn = rearLegUls[rearLegsCount - 1];

    for (let i = 1; i < frontLegsCount - 1; i++) {
      if (frontLegUls[i] > reactionIntermediateMaxKn) reactionIntermediateMaxKn = frontLegUls[i];
    }
    for (let i = 1; i < rearLegsCount - 1; i++) {
      if (rearLegUls[i] > reactionIntermediateMaxKn) reactionIntermediateMaxKn = rearLegUls[i];
    }

    maxCornerReactionKn = Math.max(...frontLegUls, ...rearLegUls);
    maxLegServiceKn = Math.max(...frontLegChar, ...rearLegChar);
  } else {
    // Distribute uniform + remote + stair loads across kept perimeter legs + cutout box legs
    allActiveLegs.forEach((leg) => {
      leg.reactionUlsKn = perLegUniformUlsKn;
      leg.reactionCharKn = perLegUniformCharKn;
    });

    const distribute2DPoint = (px: number, pz: number, ulsKn: number, charKn: number) => {
      const invW = allActiveLegs.map((leg) => {
        const d2 = Math.pow(leg.x - px, 2) + Math.pow(leg.z - pz, 2);
        return 1 / (0.12 + d2);
      });
      const sumW = invW.reduce((s, w) => s + w, 0) || 1;
      allActiveLegs.forEach((leg, i) => {
        const frac = invW[i] / sumW;
        leg.reactionUlsKn += ulsKn * frac;
        leg.reactionCharKn += charKn * frac;
      });
    };

    for (const m of activeLoadPatches) {
      distribute2DPoint(m.rmX, m.rmZ, m.ulsKn, m.charKn);
    }

    let stairX = Lx / 2;
    let stairZ = Dz / 2;
    if (inputs.stairPlacement === 'front_side') {
      stairX = align === 'start' ? 0.15 * Lx : align === 'end' ? 0.85 * Lx : 0.5 * Lx;
      stairZ = Dz;
    } else if (inputs.stairPlacement === 'rear_side') {
      stairX = align === 'start' ? 0.15 * Lx : align === 'end' ? 0.85 * Lx : 0.5 * Lx;
      stairZ = 0;
    } else if (inputs.stairPlacement === 'left_end') {
      stairX = 0;
      stairZ = align === 'start' ? 0.15 * Dz : align === 'end' ? 0.85 * Dz : 0.5 * Dz;
    } else {
      stairX = Lx;
      stairZ = align === 'start' ? 0.15 * Dz : align === 'end' ? 0.85 * Dz : 0.5 * Dz;
    }
    distribute2DPoint(stairX, stairZ, edgeTransferUlsKn, edgeTransferCharKn);

    const findNearestLegReaction = (tx: number, tz: number) => {
      let best = allActiveLegs[0];
      let bestDist = Infinity;
      for (const leg of allActiveLegs) {
        const d = Math.hypot(leg.x - tx, leg.z - tz);
        if (d < bestDist) {
          bestDist = d;
          best = leg;
        }
      }
      return best;
    };

    const flLeg = findNearestLegReaction(0, Dz);
    const frLeg = findNearestLegReaction(Lx, Dz);
    const rlLeg = findNearestLegReaction(0, 0);
    const rrLeg = findNearestLegReaction(Lx, 0);

    reactionFLKn = flLeg.reactionUlsKn;
    reactionFRKn = frLeg.reactionUlsKn;
    reactionRLKn = rlLeg.reactionUlsKn;
    reactionRRKn = rrLeg.reactionUlsKn;

    const cornerSet = new Set([flLeg, frLeg, rlLeg, rrLeg]);
    for (const leg of allActiveLegs) {
      if (!cornerSet.has(leg) && leg.reactionUlsKn > reactionIntermediateMaxKn) {
        reactionIntermediateMaxKn = leg.reactionUlsKn;
      }
      if (leg.reactionUlsKn > maxCornerReactionKn) maxCornerReactionKn = leg.reactionUlsKn;
      if (leg.reactionCharKn > maxLegServiceKn) maxLegServiceKn = leg.reactionCharKn;
    }
  }

  const resolvedLegPositionsMeters = allActiveLegs.map((leg) => ({
    x: leg.x,
    z: leg.z,
    kind: leg.kind,
    reactionUlsKn: Number(leg.reactionUlsKn.toFixed(2)),
    topStory: leg.topStory,
  }));

  const maxCornerReactionKg = (maxLegServiceKn * 1000) / 9.81;

  // 6. Column Axial Compression + Handrail Sway Buckling (EN 1993-1-1 Cl. 6.3.1 & 6.3.3)
  const maxColumnAxialNedKn = maxCornerReactionKn;
  const horizRailLoadUlsKn = inputs.includeHandrails ? 1.50 * (0.3 * Math.max(Lx, Dz)) : 1.50 * 0.5;
  const columnMomentMedKnM =
    (horizRailLoadUlsKn * (Hy + (inputs.includeHandrails ? inputs.handrailHeightMeters : 0))) / legsCount;

  const bpCapCfg = inputs.baseplateCapacityConfig;
  const useCalcBaseplate =
    inputs.baseSupportType === 'bolted_baseplates' && !!bpCapCfg?.useCalculatedCapacity;
  const baseplateSummary = useCalcBaseplate && bpCapCfg
    ? calculateBaseplateCapacity(
        bpCapCfg,
        colSec.width,
        colSec.depth,
        colSec.webThickness,
        maxColumnAxialNedKn,
        columnMomentMedKnM
      )
    : undefined;
  const effectiveCornerCapacityKg =
    useCalcBaseplate && baseplateSummary ? baseplateSummary.maxLoadKg : inputs.cornerCapacityKg;
  const cornerCapacityUtilization =
    effectiveCornerCapacityKg > 0 ? maxCornerReactionKg / effectiveCornerCapacityKg : 999;
  const isBaseOrCastorPass = cornerCapacityUtilization <= 1.0;

  const kCol = inputs.baseSupportType === 'bolted_baseplates' ? 1.5 : 1.8;
  const lCrColMm = kCol * Hy * 1000;
  const colAreaMm2 = colSec.area * 100;
  const iMinColMm4 =
    colSec.category === 'SHS' || colSec.category === 'CHS'
      ? colSec.secondMomentOfAreaY * 1e4
      : colSec.category === 'UC'
      ? colSec.secondMomentOfAreaY * 1e4 * 0.34
      : colSec.secondMomentOfAreaY * 1e4 * 0.14;
  const nCrColKn = ((Math.PI * Math.PI * E * iMinColMm4) / (lCrColMm * lCrColMm)) / 1000;
  const columnSlendernessLambdaBar = Math.sqrt(Math.max(0.01, (colAreaMm2 * fy) / 1000 / Math.max(1, nCrColKn)));
  const alphaCol = isAlloyOrStainless ? 0.49 : 0.34;
  const phiCol = 0.5 * (1 + alphaCol * (columnSlendernessLambdaBar - 0.2) + columnSlendernessLambdaBar * columnSlendernessLambdaBar);
  const chiCol = Math.min(1.0, 1.0 / (phiCol + Math.sqrt(Math.max(0.01, phiCol * phiCol - columnSlendernessLambdaBar * columnSlendernessLambdaBar))));
  const columnBucklingResistanceNbRdKn = (chiCol * colAreaMm2 * fy) / (gammaM1 * 1000);
  const colMcRdKnM = (colSec.plasticSectionModulusY * fy * 1e-3) / gammaM0;
  const columnCombinedUtilization =
    (columnBucklingResistanceNbRdKn > 0 ? maxColumnAxialNedKn / columnBucklingResistanceNbRdKn : 999) +
    (colMcRdKnM > 0 ? columnMomentMedKnM / colMcRdKnM : 999);
  const isColumnPass = columnCombinedUtilization <= 1.0;

  // 7. 3D Overturning Stability Check (Summed over all stories & dead remote masses)
  const deadCharKn = ((steelFrameMassKg + deckAndHandrailMassKg + stairAssemblyMassKg * 0.5 + landingMassKg * 0.5) * 9.81) / 1000;
  const minRestoringArm = Math.min(Dz / 2, Lx / 2);

  let remoteRestoringMomentKnM = 0;
  for (const m of activeRemoteSummaries) {
    if (m.loadCategory === 'dead_gk') {
      const edgeX = Math.max(0.02, Math.min(m.rmX, Lx - m.rmX));
      const edgeZ = Math.max(0.02, Math.min(m.rmZ, Dz - m.rmZ));
      remoteRestoringMomentKnM += m.charKn * Math.min(edgeX, edgeZ);
    }
  }

  const restoringMomentKnM = deadCharKn * minRestoringArm + remoteRestoringMomentKnM;
  const charHorizPushPerStoryKn = inputs.includeHandrails ? 0.3 * Math.max(Lx, Dz) : 0.4;
  const hrAdd = inputs.includeHandrails ? inputs.handrailHeightMeters : 0;
  let overturningMomentKnM = 0;
  for (let s = 1; s <= storiesCount; s++) {
    overturningMomentKnM += charHorizPushPerStoryKn * (s * Hy + hrAdd);
  }
  const overturningSafetyFactor =
    overturningMomentKnM > 0.01 ? restoringMomentKnM / overturningMomentKnM : 99.0;
  const isStabilityPass =
    inputs.baseSupportType === 'bolted_baseplates' ? overturningSafetyFactor >= 1.20 : overturningSafetyFactor >= 1.50;

  // 8. Dual X & Z Top Frame Supporting Box Sections ULS Bending Verification
  const deckPerM2Kn = (Math.max(5, inputs.deckPlateMassKgPerM2 || 35) * 9.81) / 1000;
  const livePerM2Kn = uniformLivePerStoryCharKn / Math.max(0.25, platformAreaM2);
  const stringerDeadPerM2Kn = floorSlopeEnabled
    ? (singleStoryStringerMassKg * 9.81) / 1000 / Math.max(0.25, platformAreaM2)
    : 0;

  const evaluateAxisBoxSupports = (
    enabled: boolean,
    isTransverseZ: boolean,
    positions: number[],
    stations: number[],
    sec: SteelSection,
    twoWayDeckShare: number
  ) => {
    const mcRd = (sec.plasticSectionModulusY * fy * 1e-3) / gammaM0;
    if (!enabled) {
      return { med: 0, mcRd, util: 0, isPass: true, spanLen: isTransverseZ ? Dz : Lx };
    }
    const axisSpan = isTransverseZ ? Lx : Dz;
    const beamSpan = isTransverseZ ? Dz : Lx;
    const idxList = positions.length > 0 ? positions.map((_, idx) => idx + 1) : [0];
    let med = 0;

    for (const stIdx of idxList) {
      const pos = stations[stIdx];
      const tribPitch =
        positions.length > 0
          ? 0.5 * ((pos - stations[stIdx - 1]) + (stations[stIdx + 1] - pos))
          : 0.5 * axisSpan;
      const boxDeadChar =
        (sec.massPerMeter * densityFactor * 9.81) / 1000 +
        tribPitch * twoWayDeckShare * (deckPerM2Kn + stringerDeadPerM2Kn);
      const boxLiveChar = tribPitch * twoWayDeckShare * livePerM2Kn;
      const boxUlsUdl = 1.35 * boxDeadChar + 1.50 * boxLiveChar;
      const udlMom = (boxUlsUdl * beamSpan * beamSpan) / 8;

      let maxStoryPatchMom = 0;
      for (let s = 1; s <= storiesCount; s++) {
        let sMom = 0;
        for (const p of activeLoadPatches) {
          if (p.storyLevel !== s) continue;
          const pAxisCoord = isTransverseZ ? p.rmX : p.rmZ;
          const pSpanCoord = isTransverseZ ? p.rmZ : p.rmX;
          const fAxis = Math.max(0.05, (isTransverseZ ? p.rmFootX : p.rmFootZ) || 0.4);
          const fSpan = Math.max(0.05, Math.min(beamSpan, (isTransverseZ ? p.rmFootZ : p.rmFootX) || 0.4));

          const samples = 9;
          let share = 0;
          for (let k = 0; k < samples; k++) {
            const frac = k / (samples - 1) - 0.5;
            const xq = Math.max(0, Math.min(axisSpan, pAxisCoord + frac * fAxis));
            for (let bi = 0; bi < stations.length - 1; bi++) {
              const sL = stations[bi];
              const sR = stations[bi + 1];
              if (xq >= sL - 1e-6 && xq <= sR + 1e-6) {
                const spanLR = Math.max(1e-4, sR - sL);
                const wR = Math.max(0, Math.min(1, (xq - sL) / spanLR));
                const wL = 1 - wR;
                if (bi === stIdx) share += wL / samples;
                if (bi + 1 === stIdx) share += wR / samples;
                break;
              }
            }
          }

          if (share > 1e-4) {
            const c = Math.max(fSpan / 2, Math.min(beamSpan - fSpan / 2, pSpanCoord));
            const rRatio = (beamSpan - c) / Math.max(0.1, beamSpan);
            const a1 = Math.max(0, c - fSpan / 2);
            sMom += p.ulsKn * twoWayDeckShare * share * rRatio * (a1 + 0.5 * fSpan * rRatio);
          }
        }
        if (sMom > maxStoryPatchMom) maxStoryPatchMom = sMom;
      }

      const candMom = udlMom + maxStoryPatchMom;
      if (candMom > med) med = candMom;
    }

    const util = mcRd > 0 ? med / mcRd : 999;
    return { med, mcRd, util, isPass: util <= 1.0, spanLen: beamSpan };
  };

  // Two-way Grashof load share when both X supports and Z supports have active interior members
  const bothAxesActive =
    xSupportCfg.enabled &&
    zSupportCfg.enabled &&
    resolvedXSupportPositionsMeters.length > 0 &&
    resolvedZSupportPositionsMeters.length > 0;
  const spanXForZBeams = Math.max(0.1, zRes.maxClearSpan); // deck spans along X between Z supports
  const spanZForXBeams = Math.max(0.1, xRes.maxClearSpan); // deck spans along Z between X supports
  const xShare = bothAxesActive
    ? Math.pow(spanXForZBeams, 4) / (Math.pow(spanXForZBeams, 4) + Math.pow(spanZForXBeams, 4))
    : xSupportCfg.enabled
    ? 1.0
    : 0;
  const zShare = bothAxesActive ? 1 - xShare : zSupportCfg.enabled ? 1.0 : 0;

  const xEval = evaluateAxisBoxSupports(
    xSupportCfg.enabled,
    false,
    resolvedXSupportPositionsMeters,
    xRes.stations,
    xBoxSec,
    xShare
  );
  const zEval = evaluateAxisBoxSupports(
    zSupportCfg.enabled,
    true,
    resolvedZSupportPositionsMeters,
    zRes.stations,
    zBoxSec,
    zShare
  );

  const boxGoverningIsX = xSupportCfg.enabled && (!zSupportCfg.enabled || xEval.util > zEval.util);
  const boxSupportMomentMedKnM = boxGoverningIsX ? xEval.med : zEval.med;
  const boxSupportMomentMcRdKnM = boxGoverningIsX ? xEval.mcRd : zEval.mcRd;
  const boxSupportUtilization = Math.max(xEval.util, zEval.util);
  const isBoxSupportPass = xEval.isPass && zEval.isPass;
  const governingBoxSpanSingleLenM = boxGoverningIsX ? xEval.spanLen : zEval.spanLen;

  // 9. Angled Tread Plate & Floor Stringers Verification (Eurocode 3 ULS Bending + Plate Span)
  const maxPatchUls = activeLoadPatches.length > 0 ? Math.max(...activeLoadPatches.map((p) => p.ulsKn)) : 0;

  const boxCrossesStringers =
    (isSlopeAlongX && zSupportCfg.enabled) || (!isSlopeAlongX && xSupportCfg.enabled);
  const stringerCrossClearSpan = isSlopeAlongX ? zRes.maxClearSpan : xRes.maxClearSpan;

  const stringerSpanM = floorSlopeEnabled
    ? boxCrossesStringers
      ? Math.min(stringerRunLenM, Math.max(0.25, stringerCrossClearSpan) / Math.max(0.5, Math.cos(floorAngleRad)))
      : stringerRunLenM
    : 0;
  const stringerDeadCharPerM =
    (stringerMassPerMeter * densityFactor * 9.81) / 1000 + actualStringerPitchM * deckPerM2Kn;
  const stringerLiveCharPerM = actualStringerPitchM * livePerM2Kn;
  const stringerUlsUdl = (1.35 * stringerDeadCharPerM + 1.50 * stringerLiveCharPerM) * Math.cos(floorAngleRad);
  const stringerMomentMedKnM = floorSlopeEnabled
    ? (stringerUlsUdl * stringerSpanM * stringerSpanM) / 8 + (0.65 * maxPatchUls * stringerSpanM) / 4
    : 0;
  const stringerMomentMcRdKnM = (stringerWplyCm3 * fy * 1e-3) / gammaM0;
  const stringerUtilization =
    floorSlopeEnabled && stringerMomentMcRdKnM > 0 ? stringerMomentMedKnM / stringerMomentMcRdKnM : 0;

  const tPlateMm = Math.max(3, Math.min(25, fsc?.treadPlateThicknessMm || 6));
  const plateWelMm3PerM = (1000 * tPlateMm * tPlateMm) / 6;
  const plateMrdKnMPerM = (plateWelMm3PerM * fy) / (gammaM0 * 1e6);
  const plateUlsQ = (1.35 * deckPerM2Kn + 1.50 * livePerM2Kn) * Math.cos(floorAngleRad);
  const plateMedKnMPerM = floorSlopeEnabled
    ? (plateUlsQ * actualStringerPitchM * actualStringerPitchM) / 8 + 0.15 + 0.15 * maxPatchUls * actualStringerPitchM
    : 0;
  const treadPlateUtilization =
    floorSlopeEnabled && plateMrdKnMPerM > 0 ? plateMedKnMPerM / plateMrdKnMPerM : 0;
  const isStringerAndTreadPass = !floorSlopeEnabled || (stringerUtilization <= 1.0 && treadPlateUtilization <= 1.0);

  // 10. Bolted Plate & Connection Force Verification (EN 1993-1-8 / EN 1993-1-4)
  const boltForceCtx = {
    legAxialCompKn: maxColumnAxialNedKn,
    legSwayShearKn: horizRailLoadUlsKn / Math.max(1, legsCount),
    legSwayMomentKnM: columnMomentMedKnM,
    beamEndShearKn: beamDesignShearVedKn,
    beamDesignMomentKnM: beamDesignMomentMedKnM,
    boxSupportEndShearKn: Math.max(1.5, (2 * boxSupportMomentMedKnM) / Math.max(0.4, governingBoxSpanSingleLenM)),
    boxSupportMomentKnM: boxSupportMomentMedKnM,
    landingLegAxialCompKn: landingLegReactionKn,
    stairFootShearKn: stairFootReactionKn,
  };
  const boltConnectionResults = (inputs.boltConnections || [])
    .filter((c) => !!c?.enabled)
    .map((c) => evaluateBoltPlateConnection(c, boltForceCtx));
  const isBoltPlatesPass = boltConnectionResults.every((r) => r.isPass);
  const worstBoltPlateUtilization =
    boltConnectionResults.length > 0
      ? Math.max(...boltConnectionResults.map((r) => r.overallUtilization))
      : 0;

  // 11. Modular Section Splits with Bolted Flange Plates (EN 1993-1-8 Splice Verification)
  const modCfg = inputs.modularSplitConfig;
  const modEnabled = !!modCfg?.enabled;
  const sectionsX = modEnabled ? Math.max(1, Math.min(6, Math.round(modCfg?.splitCountAlongX || 1))) : 1;
  const sectionsZ = modEnabled ? Math.max(1, Math.min(4, Math.round(modCfg?.splitCountAlongZ || 1))) : 1;
  const spliceStationsXMeters: number[] = [];
  const spliceStationsZMeters: number[] = [];
  if (modEnabled) {
    for (let k = 1; k < sectionsX; k++) {
      spliceStationsXMeters.push(Number(((k / sectionsX) * Lx).toFixed(3)));
    }
    for (let k = 1; k < sectionsZ; k++) {
      spliceStationsZMeters.push(Number(((k / sectionsZ) * Dz).toFixed(3)));
    }
  }
  const spliceCountX = spliceStationsXMeters.length;
  const spliceCountZ = spliceStationsZMeters.length;

  const spPlateW = Math.max(80, Math.min(600, modCfg?.plateWidthMm || Math.max(180, beamSec.width + 50)));
  const spPlateH = Math.max(80, Math.min(600, modCfg?.plateHeightMm || Math.max(180, beamSec.depth + 50)));
  const spPlateT = Math.max(4, Math.min(50, modCfg?.plateThicknessMm || 12));
  const spPlateGrade = modCfg?.plateGrade || '304L';
  const spBoltSize = modCfg?.boltSize || 'M12';
  const spBoltGrade = modCfg?.boltGrade || 'A4-70';
  const spBoltsPerFlange = Math.max(2, Math.min(12, Math.round(modCfg?.boltsPerFlange || 4)));
  const spWeldThroatMm = Math.max(3, Math.min(20, modCfg?.weldThroatMm || 5));

  // Eurocode 3 EN 1993-1-8 Weld Design Shear Strength f_vw,d = (fu / sqrt(3)) / (beta_w * gamma_M2)
  const gammaM2 = 1.25;
  const baseFu = useCustomMat
    ? Math.max(100, inputs.customMaterial?.fuMpa || 450)
    : gradeInfo.fu;
  const baseBetaW = useCustomMat
    ? inputs.customMaterial?.isStainlessOrAlloy
      ? 1.0
      : 0.9
    : gradeInfo.betaW;
  const weldResistanceMpa = (baseFu / Math.sqrt(3)) / (baseBetaW * gammaM2);

  // Evaluate governing splice moment & shear at actual X/Z splice stations
  let governingSpliceMomentKnM = 0;
  let governingSpliceShearKn = 0;

  if (modEnabled && (spliceCountX > 0 || spliceCountZ > 0)) {
    for (const sx of spliceStationsXMeters) {
      // Find relative position u inside local bay [0..1]
      const relBay =
        spacingMode === 'by_support_distance'
          ? ((sx - endCantileverOverhangMeters) / Math.max(0.1, L_eff)) % 1
          : ((sx / Math.max(0.1, Lx)) * baysAlongLength) % 1;
      const u = Math.max(0.05, Math.min(0.95, relBay < 0 ? relBay + 1 : relBay));
      const mRatio = Math.max(0.18, 4 * u * (1 - u));
      const vRatio = Math.max(0.18, Math.abs(1 - 2 * u));
      governingSpliceMomentKnM = Math.max(governingSpliceMomentKnM, beamDesignMomentMedKnM * mRatio);
      governingSpliceShearKn = Math.max(governingSpliceShearKn, beamDesignShearVedKn * vRatio);
    }

    if (spliceCountZ > 0) {
      const zEndSpanM = Dz;
      const zUdlKnM = 0.5 * beamUlsUdlKnPerM + 0.5 * (resolvedXSupportPositionsMeters.length > 0 ? xEval.med * 8 / (Lx * Lx) : 0);
      const mZMax = Math.max(0.8, (zUdlKnM * zEndSpanM * zEndSpanM) / 8 + (zSupportCfg.enabled ? zEval.med * 0.45 : beamDesignMomentMedKnM * 0.35));
      const vZMax = Math.max(2.0, (zUdlKnM * zEndSpanM) / 2 + (zSupportCfg.enabled ? (2 * zEval.med) / Math.max(0.4, Dz) : beamDesignShearVedKn * 0.35));
      for (const sz of spliceStationsZMeters) {
        const uz = Math.max(0.05, Math.min(0.95, sz / Math.max(0.2, Dz)));
        governingSpliceMomentKnM = Math.max(governingSpliceMomentKnM, mZMax * Math.max(0.2, 4 * uz * (1 - uz)));
        governingSpliceShearKn = Math.max(governingSpliceShearKn, vZMax * Math.max(0.2, Math.abs(1 - 2 * uz)));
      }
    }
  }

  // Generate flange plate bolt pattern & evaluate via boltPlateCalculations
  let flangeBoltUtilization = 0;
  let flangePlateUtilization = 0;
  let flangeWeldUtilization = 0;
  let overallSpliceUtilization = 0;
  let isSplicePass = true;

  const flangePairsPerX =
    2 + (xSupportCfg.enabled ? resolvedXSupportPositionsMeters.length : 0);
  const flangePairsPerZ =
    2 + (zSupportCfg.enabled ? resolvedZSupportPositionsMeters.length : 0);
  const totalFlangePairs = modEnabled
    ? storiesCount * (spliceCountX * flangePairsPerX + spliceCountZ * flangePairsPerZ)
    : 0;
  const totalSpliceBolts = totalFlangePairs * spBoltsPerFlange;
  const spPlateSpec = PLATE_GRADE_SPECS[spPlateGrade] || PLATE_GRADE_SPECS['304L'];
  const singlePlateKg = ((spPlateW * spPlateH * spPlateT) / 1e9) * 7900;
  const spliceMassAdditionKg = modEnabled
    ? Number((totalFlangePairs * (2 * singlePlateKg + spBoltsPerFlange * 0.14)).toFixed(1))
    : 0;

  if (modEnabled && (spliceCountX > 0 || spliceCountZ > 0)) {
    const margin = Math.max(24, Math.min(42, Math.round(spPlateW * 0.16)));
    const xOff = Math.max(20, spPlateW / 2 - margin);
    const yOff = Math.max(20, spPlateH / 2 - margin);
    const spliceHoles: BoltHoleCoord[] = [];
    if (spBoltsPerFlange <= 2) {
      spliceHoles.push({ id: 'sh-1', xMm: 0, yMm: yOff }, { id: 'sh-2', xMm: 0, yMm: -yOff });
    } else if (spBoltsPerFlange <= 4) {
      spliceHoles.push(
        { id: 'sh-1', xMm: -xOff, yMm: yOff },
        { id: 'sh-2', xMm: xOff, yMm: yOff },
        { id: 'sh-3', xMm: -xOff, yMm: -yOff },
        { id: 'sh-4', xMm: xOff, yMm: -yOff }
      );
    } else if (spBoltsPerFlange <= 6) {
      spliceHoles.push(
        { id: 'sh-1', xMm: -xOff, yMm: yOff },
        { id: 'sh-2', xMm: xOff, yMm: yOff },
        { id: 'sh-3', xMm: -xOff, yMm: 0 },
        { id: 'sh-4', xMm: xOff, yMm: 0 },
        { id: 'sh-5', xMm: -xOff, yMm: -yOff },
        { id: 'sh-6', xMm: xOff, yMm: -yOff }
      );
    } else {
      const rows = 4;
      let idx = 1;
      for (let r = 0; r < rows; r++) {
        const yy = Math.round(yOff - (r / (rows - 1)) * 2 * yOff);
        spliceHoles.push({ id: `sh-${idx++}`, xMm: -xOff, yMm: yy });
        spliceHoles.push({ id: `sh-${idx++}`, xMm: xOff, yMm: yy });
      }
    }

    const tempSpliceConn: BoltPlateConnectionConfig = {
      id: 'mod-flange-splice',
      enabled: true,
      label: 'Modular Flange Splice',
      forceSource: 'custom_manual',
      plateWidthMm: spPlateW,
      plateHeightMm: spPlateH,
      plateThicknessMm: spPlateT,
      plateGrade: spPlateGrade,
      boltSize: spBoltSize,
      boltGrade: spBoltGrade,
      holes: spliceHoles,
      customAxialKn: Math.max(1.0, governingSpliceShearKn * 0.15),
      customShearKn: governingSpliceShearKn,
      customMomentKnM: governingSpliceMomentKnM,
      customTorsionKnM: 0,
    };
    const spliceEval = evaluateBoltPlateConnection(tempSpliceConn, boltForceCtx);
    flangeBoltUtilization = spliceEval.boltCombinedUtilization;
    flangePlateUtilization = Math.max(
      spliceEval.plateBearingUtilization,
      spliceEval.plateBendingUtilization,
      spliceEval.plateShearUtilization
    );

    // Flange-to-beam perimeter fillet weld check (EN 1993-1-8 Cl. 4.5.3.3)
    const spliceWeldFu = Math.min(baseFu, spPlateSpec.fuMpa);
    const spliceWeldResMpa = (spliceWeldFu / Math.sqrt(3)) / (baseBetaW * gammaM2);
    const bW = Math.max(40, beamSec.width);
    const bH = Math.max(40, beamSec.depth);
    const wwY = spWeldThroatMm * bH * (bW + bH / 3); // mm^3 perimeter weld section modulus
    const sigmaPerpWeld = (governingSpliceMomentKnM * 1e6) / Math.max(1, wwY);
    const tauShearWeld = (governingSpliceShearKn * 1000) / Math.max(1, 2 * spWeldThroatMm * bH);
    const eqWeldStress = Math.sqrt(sigmaPerpWeld * sigmaPerpWeld + tauShearWeld * tauShearWeld);
    flangeWeldUtilization = spliceWeldResMpa > 0 ? eqWeldStress / spliceWeldResMpa : 999;

    overallSpliceUtilization = Math.max(
      flangeBoltUtilization,
      flangePlateUtilization,
      flangeWeldUtilization
    );
    isSplicePass =
      spliceEval.isPass &&
      flangeWeldUtilization <= 1.0;
  }

  const modularSplitResult: ModularSplitResultSummary = {
    enabled: modEnabled,
    sectionsAlongX: sectionsX,
    sectionsAlongZ: sectionsZ,
    totalModules: sectionsX * sectionsZ,
    spliceCountX,
    spliceCountZ,
    spliceStationsXMeters,
    spliceStationsZMeters,
    totalFlangePairs,
    totalSpliceBolts,
    spliceMassAdditionKg,
    governingSpliceMomentKnM: Number(governingSpliceMomentKnM.toFixed(2)),
    governingSpliceShearKn: Number(governingSpliceShearKn.toFixed(2)),
    flangeBoltUtilization: Number(flangeBoltUtilization.toFixed(3)),
    flangePlateUtilization: Number(flangePlateUtilization.toFixed(3)),
    flangeWeldUtilization: Number(flangeWeldUtilization.toFixed(3)),
    overallSpliceUtilization: Number(overallSpliceUtilization.toFixed(3)),
    isSplicePass,
    maxModuleLengthMeters: Number((Lx / sectionsX).toFixed(2)),
    maxModuleDepthMeters: Number((Dz / sectionsZ).toFixed(2)),
  };

  // 12. 3D Weld Heat Map & Joint Throat Stress Evaluation (EN 1993-1-8 Cl. 4.5)
  const frameWeldThroatMm = Math.max(
    3,
    Math.min(8, Math.round(Math.min(beamSec.webThickness, colSec.webThickness) * 0.9 * 2) / 2)
  );
  const weldHeatNodes: WeldHeatNode[] = [];
  const colPerimMm =
    colSec.category === 'CHS'
      ? Math.PI * colSec.depth
      : 2 * (colSec.width + colSec.depth);
  const beamPerimMm =
    beamSec.category === 'CHS'
      ? Math.PI * beamSec.depth
      : 2 * (beamSec.width + beamSec.depth);
  const boxPerimMm = 2 * (primaryBoxSec.width + primaryBoxSec.depth);

  // Helper: proximity amplification from nearby active remote loads on a given story
  const getRemoteProximityFactor = (px: number, pz: number, story?: number) => {
    let boost = 0;
    for (const p of activeLoadPatches) {
      if (story !== undefined && p.storyLevel !== story) continue;
      const dist = Math.hypot(p.rmX - px, p.rmZ - pz);
      const decay = 1 / (0.65 + dist * dist);
      boost += (p.ulsKn / Math.max(10, beamDesignShearVedKn * 2)) * decay * 0.45;
    }
    return Math.min(1.85, 1 + boost);
  };

  // (a) Baseplate-to-Leg Collar Welds (y = 0.02m)
  allActiveLegs.forEach((leg, idx) => {
    const legShear = Math.max(1.2, horizRailLoadUlsKn / Math.max(1, legsCount) + leg.reactionUlsKn * 0.08);
    const colMom = columnMomentMedKnM * (leg.reactionUlsKn / Math.max(1, maxCornerReactionKn));
    const awMm2 = frameWeldThroatMm * colPerimMm;
    const wwMm3 = frameWeldThroatMm * colSec.depth * (colSec.width + colSec.depth / 3);
    const sigBend = (colMom * 1e6) / Math.max(1, wwMm3);
    const sigAx = (leg.reactionUlsKn * 0.25 * 1000) / Math.max(1, awMm2);
    const tauSh = (legShear * 1000) / Math.max(1, 2 * frameWeldThroatMm * colSec.depth);
    const stress = Math.sqrt(Math.pow(sigBend + sigAx, 2) + tauSh * tauSh);
    const util = weldResistanceMpa > 0 ? stress / weldResistanceMpa : 0;
    weldHeatNodes.push({
      id: `weld-bp-${idx}`,
      label: `Baseplate Collar L${idx + 1}`,
      category: 'baseplate_collar',
      x: leg.x,
      y: 0.02,
      z: leg.z,
      weldLengthMm: Math.round(colPerimMm),
      throatMm: frameWeldThroatMm,
      demandKn: Number(leg.reactionUlsKn.toFixed(1)),
      stressMpa: Number(stress.toFixed(1)),
      resistanceMpa: Number(weldResistanceMpa.toFixed(1)),
      utilization: Number(util.toFixed(3)),
    });
  });

  // (b) Beam-to-Leg Junction Welds across every story
  for (let s = 1; s <= storiesCount; s++) {
    const sy = s * Hy;
    allActiveLegs.forEach((leg, idx) => {
      if (s > leg.topStory) return;
      const prox = getRemoteProximityFactor(leg.x, leg.z, s);
      const localShear = (beamDesignShearVedKn * 0.65 * prox) + (leg.reactionUlsKn / storiesCount) * 0.22;
      const localMoment = beamDesignMomentMedKnM * 0.24 * prox;
      const wwBeam = frameWeldThroatMm * beamSec.depth * (beamSec.width + beamSec.depth / 3);
      const sigB = (localMoment * 1e6) / Math.max(1, wwBeam);
      const tauS = (localShear * 1000) / Math.max(1, 2 * frameWeldThroatMm * beamSec.depth);
      const stress = Math.sqrt(sigB * sigB + tauS * tauS);
      const util = weldResistanceMpa > 0 ? stress / weldResistanceMpa : 0;
      weldHeatNodes.push({
        id: `weld-bl-s${s}-l${idx}`,
        label: `Beam-to-Leg S${s}·L${idx + 1}`,
        category: 'beam_to_leg',
        x: leg.x,
        y: Number(sy.toFixed(3)),
        z: leg.z,
        weldLengthMm: Math.round(beamPerimMm),
        throatMm: frameWeldThroatMm,
        demandKn: Number(localShear.toFixed(1)),
        stressMpa: Number(stress.toFixed(1)),
        resistanceMpa: Number(weldResistanceMpa.toFixed(1)),
        utilization: Number(util.toFixed(3)),
      });
    });

    // (c) Transverse Z-Support End Welds (at z = 0 and z = Dz)
    if (zSupportCfg.enabled) {
      resolvedZSupportPositionsMeters.forEach((px, zi) => {
        [0, Dz].forEach((pz, ei) => {
          const prox = getRemoteProximityFactor(px, pz, s);
          const vBox = Math.max(1.5, (2 * zEval.med) / Math.max(0.4, Dz)) * prox;
          const mBox = zEval.med * 0.2 * prox;
          const wwZ = frameWeldThroatMm * zBoxSec.depth * (zBoxSec.width + zBoxSec.depth / 3);
          const stress = Math.sqrt(
            Math.pow((mBox * 1e6) / Math.max(1, wwZ), 2) +
              Math.pow((vBox * 1000) / Math.max(1, 2 * frameWeldThroatMm * zBoxSec.depth), 2)
          );
          const util = weldResistanceMpa > 0 ? stress / weldResistanceMpa : 0;
          weldHeatNodes.push({
            id: `weld-z-s${s}-${zi}-${ei}`,
            label: `Z-Support Weld S${s}·#${zi + 1}`,
            category: 'z_support_joint',
            x: px,
            y: Number(sy.toFixed(3)),
            z: pz,
            weldLengthMm: Math.round(2 * (zBoxSec.width + zBoxSec.depth)),
            throatMm: frameWeldThroatMm,
            demandKn: Number(vBox.toFixed(1)),
            stressMpa: Number(stress.toFixed(1)),
            resistanceMpa: Number(weldResistanceMpa.toFixed(1)),
            utilization: Number(util.toFixed(3)),
          });
        });
      });
    }

    // (d) Longitudinal X-Support End Welds (at x = 0 and x = Lx)
    if (xSupportCfg.enabled) {
      resolvedXSupportPositionsMeters.forEach((pz, xi) => {
        [0, Lx].forEach((px, ei) => {
          const prox = getRemoteProximityFactor(px, pz, s);
          const vBox = Math.max(1.5, (2 * xEval.med) / Math.max(0.4, Lx)) * prox;
          const mBox = xEval.med * 0.2 * prox;
          const wwX = frameWeldThroatMm * xBoxSec.depth * (xBoxSec.width + xBoxSec.depth / 3);
          const stress = Math.sqrt(
            Math.pow((mBox * 1e6) / Math.max(1, wwX), 2) +
              Math.pow((vBox * 1000) / Math.max(1, 2 * frameWeldThroatMm * xBoxSec.depth), 2)
          );
          const util = weldResistanceMpa > 0 ? stress / weldResistanceMpa : 0;
          weldHeatNodes.push({
            id: `weld-x-s${s}-${xi}-${ei}`,
            label: `X-Support Weld S${s}·#${xi + 1}`,
            category: 'x_support_joint',
            x: px,
            y: Number(sy.toFixed(3)),
            z: pz,
            weldLengthMm: Math.round(2 * (xBoxSec.width + xBoxSec.depth)),
            throatMm: frameWeldThroatMm,
            demandKn: Number(vBox.toFixed(1)),
            stressMpa: Number(stress.toFixed(1)),
            resistanceMpa: Number(weldResistanceMpa.toFixed(1)),
            utilization: Number(util.toFixed(3)),
          });
        });
      });
    }

    // (e) Cutout Box Framing Corner Welds
    resolvedCutouts.forEach((cb, ci) => {
      if (!cb.breachedStories.includes(s)) return;
      const corners: [number, number][] = [
        [cb.x1, cb.z1],
        [cb.x2, cb.z1],
        [cb.x1, cb.z2],
        [cb.x2, cb.z2],
      ];
      corners.forEach(([cx, cz], k) => {
        const prox = getRemoteProximityFactor(cx, cz, s);
        const vCut = Math.max(2.5, beamDesignShearVedKn * 0.32) * prox;
        const wwBox = frameWeldThroatMm * primaryBoxSec.depth * (primaryBoxSec.width + primaryBoxSec.depth / 3);
        const stress = Math.sqrt(
          Math.pow((boxSupportMomentMedKnM * 0.28 * 1e6) / Math.max(1, wwBox), 2) +
            Math.pow((vCut * 1000) / Math.max(1, 2 * frameWeldThroatMm * primaryBoxSec.depth), 2)
        );
        const util = weldResistanceMpa > 0 ? stress / weldResistanceMpa : 0;
        weldHeatNodes.push({
          id: `weld-cut-s${s}-${ci}-${k}`,
          label: `Cutout Frame S${s}·C${ci + 1}`,
          category: 'cutout_frame',
          x: cx,
          y: Number(sy.toFixed(3)),
          z: cz,
          weldLengthMm: Math.round(boxPerimMm),
          throatMm: frameWeldThroatMm,
          demandKn: Number(vCut.toFixed(1)),
          stressMpa: Number(stress.toFixed(1)),
          resistanceMpa: Number(weldResistanceMpa.toFixed(1)),
          utilization: Number(util.toFixed(3)),
        });
      });
    });

    // (f) Modular Bolted Flange Splice Perimeter Welds
    if (modEnabled) {
      spliceStationsXMeters.forEach((sx, sxi) => {
        [0, Dz, ...resolvedXSupportPositionsMeters].forEach((pz, zi) => {
          const isPerim = pz === 0 || pz === Dz;
          const prox = getRemoteProximityFactor(sx, pz, s);
          const localUtil = flangeWeldUtilization * (isPerim ? 1.0 : 0.65) * Math.min(1.25, Math.max(0.7, prox * 0.85));
          const stress = localUtil * weldResistanceMpa;
          weldHeatNodes.push({
            id: `weld-spx-s${s}-${sxi}-${zi}`,
            label: `X-Splice Flange Weld S${s} (${sx.toFixed(2)}m)`,
            category: 'flange_splice',
            x: sx,
            y: Number(sy.toFixed(3)),
            z: pz,
            weldLengthMm: Math.round(isPerim ? beamPerimMm : boxPerimMm),
            throatMm: spWeldThroatMm,
            demandKn: Number((governingSpliceShearKn * (isPerim ? 1 : 0.55)).toFixed(1)),
            stressMpa: Number(stress.toFixed(1)),
            resistanceMpa: Number(weldResistanceMpa.toFixed(1)),
            utilization: Number(localUtil.toFixed(3)),
          });
        });
      });

      spliceStationsZMeters.forEach((sz, szi) => {
        [0, Lx, ...resolvedZSupportPositionsMeters].forEach((px, xi) => {
          const isPerim = px === 0 || px === Lx;
          const prox = getRemoteProximityFactor(px, sz, s);
          const localUtil = flangeWeldUtilization * (isPerim ? 0.85 : 0.6) * Math.min(1.25, Math.max(0.7, prox * 0.85));
          const stress = localUtil * weldResistanceMpa;
          weldHeatNodes.push({
            id: `weld-spz-s${s}-${szi}-${xi}`,
            label: `Z-Splice Flange Weld S${s} (${sz.toFixed(2)}m)`,
            category: 'flange_splice',
            x: px,
            y: Number(sy.toFixed(3)),
            z: sz,
            weldLengthMm: Math.round(isPerim ? beamPerimMm : boxPerimMm),
            throatMm: spWeldThroatMm,
            demandKn: Number((governingSpliceShearKn * (isPerim ? 0.85 : 0.5)).toFixed(1)),
            stressMpa: Number(stress.toFixed(1)),
            resistanceMpa: Number(weldResistanceMpa.toFixed(1)),
            utilization: Number(localUtil.toFixed(3)),
          });
        });
      });
    }
  }

  // (g) Stair Header Connection Weld
  const stairXCoord =
    inputs.stairPlacement === 'left_end'
      ? 0
      : inputs.stairPlacement === 'right_end'
      ? Lx
      : align === 'start'
      ? 0.15 * Lx
      : align === 'end'
      ? 0.85 * Lx
      : 0.5 * Lx;
  const stairZCoord =
    inputs.stairPlacement === 'rear_side'
      ? 0
      : inputs.stairPlacement === 'front_side'
      ? Dz
      : align === 'start'
      ? 0.15 * Dz
      : align === 'end'
      ? 0.85 * Dz
      : 0.5 * Dz;
  const stairWeldStress = (stairTopReactionKn * 1000) / Math.max(1, 2 * frameWeldThroatMm * 180);
  weldHeatNodes.push({
    id: 'weld-stair-top',
    label: 'Stair Stringer Header Weld',
    category: 'stair_landing',
    x: Number(stairXCoord.toFixed(3)),
    y: Number(Hy.toFixed(3)),
    z: Number(stairZCoord.toFixed(3)),
    weldLengthMm: 360,
    throatMm: frameWeldThroatMm,
    demandKn: Number(stairTopReactionKn.toFixed(1)),
    stressMpa: Number(stairWeldStress.toFixed(1)),
    resistanceMpa: Number(weldResistanceMpa.toFixed(1)),
    utilization: Number((weldResistanceMpa > 0 ? stairWeldStress / weldResistanceMpa : 0).toFixed(3)),
  });

  const {
    nodes: mappedWeldHeatNodes,
    maxWeldUtilization,
    avgWeldUtilization,
    criticalWeldLabel,
    isWeldPass,
  } = applyWeldMappingToNodes(
    weldHeatNodes,
    inputs.weldMapping,
    getRecommendedFillerForSteel(inputs.steelGrade)
  );

  const totalSteelFrameWithSplicesKg = steelFrameMassKg + spliceMassAdditionKg;
  const totalDeadWithSplicesKg = totalDeadMassKg + spliceMassAdditionKg;

  const overallPlatformStatus: 'PASS' | 'FAIL' =
    isBeamPass &&
    isColumnPass &&
    isBaseOrCastorPass &&
    isStabilityPass &&
    isStairGeometryCompliant &&
    isBoxSupportPass &&
    isStringerAndTreadPass &&
    isBoltPlatesPass &&
    isSplicePass &&
    isWeldPass
      ? 'PASS'
      : 'FAIL';

  return {
    materialDisplayName,
    yieldStrengthFy: fy,
    youngsModulusE: E,
    gammaM0,
    gammaM1,
    storiesCount,
    totalPlatformHeightMeters: Number(totalPlatformHeightMeters.toFixed(2)),
    grossPlatformAreaM2: Number(grossPlatformAreaM2.toFixed(2)),
    cutoutAreaM2: Number(cutoutAreaM2.toFixed(2)),
    cutoutPerimeterMeters: Number(cutoutPerimeterMeters.toFixed(2)),
    platformAreaM2: Number(platformAreaM2.toFixed(2)),
    totalWalkableAreaM2: Number(totalWalkableAreaM2.toFixed(2)),
    storyAreasM2,
    legsCount,
    cutoutSupportLegsCount,
    omittedPerimeterLegsCount,
    cutoutBoxRectMeters,
    resolvedCutouts,
    resolvedLegPositionsMeters,
    verticalSupportSummary: colSec.designation,
    resolvedColumnWidthMm: colSec.width,
    resolvedColumnDepthMm: colSec.depth,
    baysAlongLength,
    effectiveBeamSpanMeters: Number(effectiveBeamSpanMeters.toFixed(2)),
    endCantileverOverhangMeters: Number(endCantileverOverhangMeters.toFixed(2)),
    resolvedBoxSupportPositionsMeters,
    topFrameBoxMaxClearSpanMeters: Number(topFrameBoxMaxClearSpanMeters.toFixed(2)),
    boxSupportMomentMedKnM: Number(boxSupportMomentMedKnM.toFixed(2)),
    boxSupportMomentMcRdKnM: Number(boxSupportMomentMcRdKnM.toFixed(2)),
    boxSupportUtilization: Number(boxSupportUtilization.toFixed(3)),
    isBoxSupportPass,
    resolvedXSupportPositionsMeters,
    resolvedZSupportPositionsMeters,
    xSupportEnabled: xSupportCfg.enabled,
    zSupportEnabled: zSupportCfg.enabled,
    xSupportSectionSummary: xBoxSec.designation,
    zSupportSectionSummary: zBoxSec.designation,
    xSupportWidthMm: xBoxSec.width,
    xSupportDepthMm: xBoxSec.depth,
    zSupportWidthMm: zBoxSec.width,
    zSupportDepthMm: zBoxSec.depth,
    xSupportMaxClearSpanMeters: Number(xRes.maxClearSpan.toFixed(2)),
    zSupportMaxClearSpanMeters: Number(zRes.maxClearSpan.toFixed(2)),
    xSupportMomentMedKnM: Number(xEval.med.toFixed(2)),
    xSupportMomentMcRdKnM: Number(xEval.mcRd.toFixed(2)),
    xSupportUtilization: Number(xEval.util.toFixed(3)),
    isXSupportPass: xEval.isPass,
    zSupportMomentMedKnM: Number(zEval.med.toFixed(2)),
    zSupportMomentMcRdKnM: Number(zEval.mcRd.toFixed(2)),
    zSupportUtilization: Number(zEval.util.toFixed(3)),
    isZSupportPass: zEval.isPass,
    floorSlopeRiseMeters: Number(floorSlopeRiseMeters.toFixed(2)),
    stringerCount,
    stringerMassKg: Number(stringerMassKg.toFixed(1)),
    stringerSectionSummary,
    stringerMomentMedKnM: Number(stringerMomentMedKnM.toFixed(2)),
    stringerMomentMcRdKnM: Number(stringerMomentMcRdKnM.toFixed(2)),
    stringerUtilization: Number(stringerUtilization.toFixed(3)),
    treadPlateUtilization: Number(treadPlateUtilization.toFixed(3)),
    isStringerAndTreadPass,
    steelFrameMassKg: Number(totalSteelFrameWithSplicesKg.toFixed(1)),
    deckAndHandrailMassKg: Number(deckAndHandrailMassKg.toFixed(1)),
    stairAssemblyMassKg: Number(stairAssemblyMassKg.toFixed(1)),
    landingMassKg: Number(landingMassKg.toFixed(1)),
    totalDeadMassKg: Number(totalDeadWithSplicesKg.toFixed(1)),
    personnelLiveMassKg: Number(personnelLiveMassKg.toFixed(1)),
    remoteMassKg: Number(remoteMassKg.toFixed(1)),
    activeRemoteMassCount,
    governingBeamSide,
    beamUlsUdlKnPerM: Number(beamUlsUdlKnPerM.toFixed(2)),
    beamRemotePointLoadUlsKn: Number(beamRemotePointLoadUlsKn.toFixed(2)),
    beamDesignMomentMedKnM: Number(beamDesignMomentMedKnM.toFixed(2)),
    beamMomentResistanceMcRdKnM: Number(beamMomentResistanceMcRdKnM.toFixed(2)),
    beamBucklingResistanceMbRdKnM: Number(beamBucklingResistanceMbRdKnM.toFixed(2)),
    beamBendingUtilization: Number(beamBendingUtilization.toFixed(3)),
    beamBucklingUtilization: Number(beamBucklingUtilization.toFixed(3)),
    beamDesignShearVedKn: Number(beamDesignShearVedKn.toFixed(2)),
    beamShearResistanceVcRdKn: Number(beamShearResistanceVcRdKn.toFixed(2)),
    beamShearUtilization: Number(beamShearUtilization.toFixed(3)),
    beamDeflectionMm: Number(beamDeflectionMm.toFixed(2)),
    beamAllowableDeflectionMm: Number(beamAllowableDeflectionMm.toFixed(2)),
    beamDeflectionUtilization: Number(beamDeflectionUtilization.toFixed(3)),
    isBeamPass,
    maxColumnAxialNedKn: Number(maxColumnAxialNedKn.toFixed(2)),
    columnMomentMedKnM: Number(columnMomentMedKnM.toFixed(2)),
    columnBucklingResistanceNbRdKn: Number(columnBucklingResistanceNbRdKn.toFixed(2)),
    columnCombinedUtilization: Number(columnCombinedUtilization.toFixed(3)),
    columnSlendernessLambdaBar: Number(columnSlendernessLambdaBar.toFixed(2)),
    isColumnPass,
    reactionFLKn: Number(reactionFLKn.toFixed(2)),
    reactionFRKn: Number(reactionFRKn.toFixed(2)),
    reactionRLKn: Number(reactionRLKn.toFixed(2)),
    reactionRRKn: Number(reactionRRKn.toFixed(2)),
    reactionIntermediateMaxKn: Number(reactionIntermediateMaxKn.toFixed(2)),
    stairFootReactionKn: Number(stairFootReactionKn.toFixed(2)),
    landingLegReactionKn: Number(landingLegReactionKn.toFixed(2)),
    maxCornerReactionKn: Number(maxCornerReactionKn.toFixed(2)),
    maxCornerReactionKg: Number(maxCornerReactionKg.toFixed(0)),
    effectiveCornerCapacityKg: Math.round(effectiveCornerCapacityKg),
    calculatedBaseplateLoadKg: baseplateSummary?.maxLoadKg,
    baseplateGoverningMode: baseplateSummary?.governingMode,
    baseplateEffectiveAreaMm2: baseplateSummary?.effectiveAreaMm2,
    cornerCapacityUtilization: Number(cornerCapacityUtilization.toFixed(3)),
    isBaseOrCastorPass,
    stairNumberOfSteps,
    stairStepRiseMm: Number(stairStepRiseMm.toFixed(1)),
    stairStepGoingMm: Number(stairStepGoingMm.toFixed(1)),
    stairHorizontalRunMeters: Number(stairHorizontalRunMeters.toFixed(2)),
    stairStringerLengthMeters: Number(stairStringerLengthMeters.toFixed(2)),
    effectiveLandingDepthMeters: Number(effectiveLandingDepthMeters.toFixed(2)),
    effectiveLandingWidthMeters: Number(effectiveLandingWidthMeters.toFixed(2)),
    resolvedServedStories,
    stairMaxServedStory,
    isStairGeometryCompliant,
    overturningMomentKnM: Number(overturningMomentKnM.toFixed(2)),
    restoringMomentKnM: Number(restoringMomentKnM.toFixed(2)),
    overturningSafetyFactor: Number(overturningSafetyFactor.toFixed(2)),
    isStabilityPass,
    boltConnectionResults,
    isBoltPlatesPass,
    worstBoltPlateUtilization: Number(worstBoltPlateUtilization.toFixed(3)),
    modularSplitResult,
    isModularSplitPass: isSplicePass,
    weldHeatNodes: mappedWeldHeatNodes,
    maxWeldUtilization,
    avgWeldUtilization: Number(avgWeldUtilization.toFixed(3)),
    criticalWeldLabel,
    weldResistanceMpa: Number(weldResistanceMpa.toFixed(1)),
    isWeldPass,
    overallPlatformStatus,
  };
}
