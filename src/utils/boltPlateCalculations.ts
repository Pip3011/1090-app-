import {
  BaseplateCapacityConfig,
  BaseplateSubstrateType,
  BoltGrade,
  BoltHoleCheckDetail,
  BoltHoleCoord,
  BoltPlateCheckResult,
  BoltPlateConnectionConfig,
  BoltSizeM,
  StainlessPlateGrade,
} from '../types';

export interface PlateGradeSpec {
  id: StainlessPlateGrade;
  name: string;
  fyMpa: number;
  fuMpa: number;
  gammaM0: number;
  gammaM2: number;
  isStainless: boolean;
}

export const PLATE_GRADE_SPECS: Record<StainlessPlateGrade, PlateGradeSpec> = {
  '304': {
    id: '304',
    name: '304 Stainless Plate (EN 1.4301)',
    fyMpa: 210,
    fuMpa: 520,
    gammaM0: 1.10,
    gammaM2: 1.25,
    isStainless: true,
  },
  '304L': {
    id: '304L',
    name: '304L Stainless Plate (EN 1.4307)',
    fyMpa: 200,
    fuMpa: 500,
    gammaM0: 1.10,
    gammaM2: 1.25,
    isStainless: true,
  },
  '316': {
    id: '316',
    name: '316 Stainless Plate (EN 1.4401)',
    fyMpa: 220,
    fuMpa: 530,
    gammaM0: 1.10,
    gammaM2: 1.25,
    isStainless: true,
  },
  '316L': {
    id: '316L',
    name: '316L Stainless Plate (EN 1.4404)',
    fyMpa: 220,
    fuMpa: 520,
    gammaM0: 1.10,
    gammaM2: 1.25,
    isStainless: true,
  },
  Duplex2205: {
    id: 'Duplex2205',
    name: 'Duplex 2205 Stainless Plate (EN 1.4462)',
    fyMpa: 460,
    fuMpa: 640,
    gammaM0: 1.10,
    gammaM2: 1.25,
    isStainless: true,
  },
  S275: {
    id: 'S275',
    name: 'S275 Carbon Steel Plate (EN 10025)',
    fyMpa: 275,
    fuMpa: 410,
    gammaM0: 1.00,
    gammaM2: 1.25,
    isStainless: false,
  },
  S355: {
    id: 'S355',
    name: 'S355 Carbon Steel Plate (EN 10025)',
    fyMpa: 355,
    fuMpa: 490,
    gammaM0: 1.00,
    gammaM2: 1.25,
    isStainless: false,
  },
};

export interface BoltDimSpec {
  size: BoltSizeM;
  dMm: number;
  d0Mm: number;
  tensileAreaMm2: number;
}

export const BOLT_SIZE_SPECS: Record<BoltSizeM, BoltDimSpec> = {
  M8: { size: 'M8', dMm: 8, d0Mm: 9, tensileAreaMm2: 36.6 },
  M10: { size: 'M10', dMm: 10, d0Mm: 11, tensileAreaMm2: 58.0 },
  M12: { size: 'M12', dMm: 12, d0Mm: 14, tensileAreaMm2: 84.3 },
  M16: { size: 'M16', dMm: 16, d0Mm: 18, tensileAreaMm2: 157.0 },
  M20: { size: 'M20', dMm: 20, d0Mm: 22, tensileAreaMm2: 245.0 },
  M24: { size: 'M24', dMm: 24, d0Mm: 26, tensileAreaMm2: 353.0 },
  M30: { size: 'M30', dMm: 30, d0Mm: 33, tensileAreaMm2: 561.0 },
};

export interface BoltGradeSpec {
  grade: BoltGrade;
  label: string;
  fybMpa: number;
  fubMpa: number;
  alphaV: number;
  k2: number;
  gammaM2: number;
  isStainless: boolean;
}

export const BOLT_GRADE_SPECS: Record<BoltGrade, BoltGradeSpec> = {
  'A4-70': {
    grade: 'A4-70',
    label: 'A4-70 Stainless (EN ISO 3506)',
    fybMpa: 450,
    fubMpa: 700,
    alphaV: 0.6,
    k2: 0.9,
    gammaM2: 1.25,
    isStainless: true,
  },
  'A4-80': {
    grade: 'A4-80',
    label: 'A4-80 High-Strength Stainless',
    fybMpa: 600,
    fubMpa: 800,
    alphaV: 0.6,
    k2: 0.9,
    gammaM2: 1.25,
    isStainless: true,
  },
  'A2-70': {
    grade: 'A2-70',
    label: 'A2-70 (304) Stainless',
    fybMpa: 450,
    fubMpa: 700,
    alphaV: 0.6,
    k2: 0.9,
    gammaM2: 1.25,
    isStainless: true,
  },
  'A4-50': {
    grade: 'A4-50',
    label: 'A4-50 Annealed Stainless',
    fybMpa: 210,
    fubMpa: 500,
    alphaV: 0.6,
    k2: 0.9,
    gammaM2: 1.25,
    isStainless: true,
  },
  '8.8': {
    grade: '8.8',
    label: 'Grade 8.8 Carbon / BZP',
    fybMpa: 640,
    fubMpa: 800,
    alphaV: 0.6,
    k2: 0.9,
    gammaM2: 1.25,
    isStainless: false,
  },
  '10.9': {
    grade: '10.9',
    label: 'Grade 10.9 High-Strength Carbon',
    fybMpa: 900,
    fubMpa: 1000,
    alphaV: 0.5,
    k2: 0.9,
    gammaM2: 1.25,
    isStainless: false,
  },
};

export const BOLT_SIZES_ORDER: BoltSizeM[] = ['M8', 'M10', 'M12', 'M16', 'M20', 'M24', 'M30'];

export interface PlatformConnectionForceContext {
  legAxialCompKn: number;
  legSwayShearKn: number;
  legSwayMomentKnM: number;
  beamEndShearKn: number;
  beamDesignMomentKnM: number;
  boxSupportEndShearKn: number;
  boxSupportMomentKnM: number;
  landingLegAxialCompKn: number;
  stairFootShearKn: number;
}

export function resolveConnectionForces(
  conn: BoltPlateConnectionConfig,
  ctx: PlatformConnectionForceContext
): { axialKn: number; shearKn: number; momentKnM: number; torsionKnM: number } {
  switch (conn.forceSource) {
    case 'leg_baseplate':
      return {
        axialKn: -Math.abs(ctx.legAxialCompKn),
        shearKn: Math.abs(ctx.legSwayShearKn),
        momentKnM: Math.abs(ctx.legSwayMomentKnM),
        torsionKnM: 0,
      };
    case 'beam_to_leg_endplate':
      return {
        axialKn: 0.5, // Nominal tying force
        shearKn: Math.abs(ctx.beamEndShearKn),
        momentKnM: Math.abs(ctx.beamDesignMomentKnM * 0.2), // Semi-rigid end-plate moment transfer
        torsionKnM: 0,
      };
    case 'box_support_bracket':
      return {
        axialKn: 0,
        shearKn: Math.abs(ctx.boxSupportEndShearKn),
        momentKnM: Math.abs(ctx.boxSupportMomentKnM * 0.15),
        torsionKnM: 0,
      };
    case 'stair_landing_plate':
      return {
        axialKn: -Math.abs(ctx.landingLegAxialCompKn),
        shearKn: Math.max(0.8, 0.35 * Math.abs(ctx.stairFootShearKn)),
        momentKnM: 0.25,
        torsionKnM: 0,
      };
    case 'custom_manual':
    default:
      return {
        axialKn: conn.customAxialKn ?? 0,
        shearKn: Math.abs(conn.customShearKn ?? 0),
        momentKnM: Math.abs(conn.customMomentKnM ?? 0),
        torsionKnM: Math.abs(conn.customTorsionKnM ?? 0),
      };
  }
}

function evaluateSingleBoltGroup(
  holes: BoltHoleCoord[],
  plateW: number,
  plateH: number,
  plateT: number,
  plateSpec: PlateGradeSpec,
  defaultBoltSize: BoltSizeM,
  defaultBoltGrade: BoltGrade,
  forces: { axialKn: number; shearKn: number; momentKnM: number; torsionKnM: number },
  forceUniformSize?: BoltSizeM
) {
  const n = holes.length;
  if (n === 0) {
    return {
      boltDetails: [] as BoltHoleCheckDetail[],
      maxBoltShearKn: 0,
      maxBoltTensionKn: 0,
      minBoltShearCapacityKn: 0,
      minBoltTensionCapacityKn: 0,
      minPlateBearingCapacityKn: 0,
      boltCombinedUtilization: 999,
      plateBearingUtilization: 999,
      plateBendingUtilization: 999,
      plateShearUtilization: 999,
      minEdgeDistanceMm: 0,
      requiredMinEdgeMm: 17,
      minBoltSpacingMm: 0,
      requiredMinSpacingMm: 31,
      isGeometryCompliant: false,
      overallUtilization: 999,
      isPass: false,
    };
  }

  const xc = holes.reduce((s, h) => s + h.xMm, 0) / n;
  const yc = holes.reduce((s, h) => s + h.yMm, 0) / n;

  let ipMm2 = 0;
  let iyyMm2 = 0;
  for (const h of holes) {
    const dx = h.xMm - xc;
    const dy = h.yMm - yc;
    ipMm2 += dx * dx + dy * dy;
    iyyMm2 += dy * dy;
  }

  const halfW = plateW / 2;
  const halfH = plateH / 2;
  const fuRedPlate = plateSpec.isStainless
    ? Math.min(plateSpec.fuMpa, 0.5 * plateSpec.fyMpa + 0.6 * plateSpec.fuMpa)
    : plateSpec.fuMpa;

  // Determine net tension moment after baseplate compression stabilization if axial is compressive
  const compStabilizeArmM = (0.35 * plateH) / 1000;
  const netMomentKnM =
    forces.axialKn < 0
      ? Math.max(0, forces.momentKnM - Math.abs(forces.axialKn) * compStabilizeArmM)
      : forces.momentKnM;

  let maxBoltShearKn = 0;
  let maxBoltTensionKn = 0;
  let minBoltShearCapacityKn = Infinity;
  let minBoltTensionCapacityKn = Infinity;
  let minPlateBearingCapacityKn = Infinity;
  let boltCombinedUtilization = 0;
  let plateBearingUtilization = 0;
  let minEdgeDistanceMm = Infinity;
  let requiredMinEdgeMm = 0;
  let minBoltSpacingMm = n > 1 ? Infinity : 999;
  let requiredMinSpacingMm = 0;
  let isGeometryCompliant = true;

  const boltDetails: BoltHoleCheckDetail[] = holes.map((h, idx) => {
    const bSize = forceUniformSize ?? h.boltSizeOverride ?? defaultBoltSize;
    const bGrade = h.boltGradeOverride ?? defaultBoltGrade;
    const dim = BOLT_SIZE_SPECS[bSize];
    const grd = BOLT_GRADE_SPECS[bGrade];

    const edgeDist = Math.min(halfW + h.xMm, halfW - h.xMm, halfH + h.yMm, halfH - h.yMm);
    const reqEdge = 1.2 * dim.d0Mm;
    if (edgeDist < minEdgeDistanceMm) minEdgeDistanceMm = edgeDist;
    if (reqEdge > requiredMinEdgeMm) requiredMinEdgeMm = reqEdge;

    let nearestSpacing = n > 1 ? Infinity : 999;
    let reqSpace = 2.2 * dim.d0Mm;
    for (let j = 0; j < n; j++) {
      if (j === idx) continue;
      const otherSize = forceUniformSize ?? holes[j].boltSizeOverride ?? defaultBoltSize;
      const otherDim = BOLT_SIZE_SPECS[otherSize];
      const dist = Math.hypot(h.xMm - holes[j].xMm, h.yMm - holes[j].yMm);
      if (dist < nearestSpacing) {
        nearestSpacing = dist;
        reqSpace = 2.2 * Math.max(dim.d0Mm, otherDim.d0Mm);
      }
    }
    if (n > 1 && nearestSpacing < minBoltSpacingMm) minBoltSpacingMm = nearestSpacing;
    if (n > 1 && reqSpace > requiredMinSpacingMm) requiredMinSpacingMm = reqSpace;

    const geomOk = edgeDist >= reqEdge - 0.05 && (n <= 1 || nearestSpacing >= reqSpace - 0.05);
    if (!geomOk) isGeometryCompliant = false;

    // 2D Bolt-group Shear (Direct Shear + Torsion)
    const dx = h.xMm - xc;
    const dy = h.yMm - yc;
    const vy =
      forces.shearKn / n + (ipMm2 > 1 ? (forces.torsionKnM * 1e3 * dx) / ipMm2 : 0);
    const vx = ipMm2 > 1 ? -(forces.torsionKnM * 1e3 * dy) / ipMm2 : 0;
    const shearForceKn = Math.hypot(vx, vy);

    // Bolt Tension (Direct Tension + Bending Moment)
    let tensionForceKn = forces.axialKn > 0 ? forces.axialKn / n : 0;
    if (netMomentKnM > 0) {
      if (iyyMm2 > 1) {
        tensionForceKn += (netMomentKnM * 1e3 * Math.max(0, dy)) / iyyMm2;
      } else {
        // Collinear single horizontal row: split moment across plate edge lever
        tensionForceKn += (netMomentKnM * 1e3) / Math.max(40, 0.5 * plateH * n);
      }
    }

    // Eurocode 3 Capacities (EN 1993-1-8 Cl. 3.6.1 & EN 1993-1-4)
    const shearResistanceKn =
      (grd.alphaV * grd.fubMpa * dim.tensileAreaMm2) / (grd.gammaM2 * 1000);
    const tensionResistanceKn =
      (grd.k2 * grd.fubMpa * dim.tensileAreaMm2) / (grd.gammaM2 * 1000);

    const effEdge = Math.max(0.5, edgeDist);
    const alphaD = Math.min(
      effEdge / (3 * dim.d0Mm),
      n > 1 ? Math.max(0.05, nearestSpacing / (3 * dim.d0Mm) - 0.25) : 1.0
    );
    const alphaB = Math.max(0.05, Math.min(alphaD, grd.fubMpa / plateSpec.fuMpa, 1.0));
    const k1 = Math.max(
      0.2,
      Math.min(
        2.8 * (effEdge / dim.d0Mm) - 1.7,
        n > 1 ? 1.4 * (nearestSpacing / dim.d0Mm) - 1.7 : 2.5,
        2.5
      )
    );
    const bearingResistanceKn =
      (k1 * alphaB * fuRedPlate * dim.dMm * plateT) / (plateSpec.gammaM2 * 1000);

    const combinedInteraction =
      (shearResistanceKn > 0 ? shearForceKn / shearResistanceKn : 999) +
      (tensionResistanceKn > 0 ? tensionForceKn / (1.4 * tensionResistanceKn) : 999);
    const bearingUtil =
      bearingResistanceKn > 0 ? shearForceKn / bearingResistanceKn : 999;

    if (shearForceKn > maxBoltShearKn) maxBoltShearKn = shearForceKn;
    if (tensionForceKn > maxBoltTensionKn) maxBoltTensionKn = tensionForceKn;
    if (shearResistanceKn < minBoltShearCapacityKn) minBoltShearCapacityKn = shearResistanceKn;
    if (tensionResistanceKn < minBoltTensionCapacityKn) minBoltTensionCapacityKn = tensionResistanceKn;
    if (bearingResistanceKn < minPlateBearingCapacityKn) minPlateBearingCapacityKn = bearingResistanceKn;
    if (combinedInteraction > boltCombinedUtilization) boltCombinedUtilization = combinedInteraction;
    if (bearingUtil > plateBearingUtilization) plateBearingUtilization = bearingUtil;

    return {
      id: h.id,
      xMm: Number(h.xMm.toFixed(1)),
      yMm: Number(h.yMm.toFixed(1)),
      boltSize: bSize,
      boltGrade: bGrade,
      holeDiameterMm: dim.d0Mm,
      minEdgeDistMm: Number(edgeDist.toFixed(1)),
      minSpacingMm: Number((n > 1 ? nearestSpacing : 0).toFixed(1)),
      shearForceKn: Number(shearForceKn.toFixed(2)),
      tensionForceKn: Number(tensionForceKn.toFixed(2)),
      shearResistanceKn: Number(shearResistanceKn.toFixed(2)),
      tensionResistanceKn: Number(tensionResistanceKn.toFixed(2)),
      bearingResistanceKn: Number(bearingResistanceKn.toFixed(2)),
      combinedInteraction: Number(combinedInteraction.toFixed(3)),
      bearingUtilization: Number(bearingUtil.toFixed(3)),
      isGeometryValid: geomOk,
      isPass: geomOk && combinedInteraction <= 1.0 && bearingUtil <= 1.0,
    };
  });

  // Plate Net Shear Resistance (EN 1993-1-1 Cl. 6.2.6)
  const avgHoleD0 =
    boltDetails.reduce((s, d) => s + d.holeDiameterMm, 0) / Math.max(1, boltDetails.length);
  const estHolesAlongShearLine = Math.max(1, Math.round(Math.sqrt(n)));
  const netShearHeightMm = Math.max(plateH * 0.35, plateH - estHolesAlongShearLine * avgHoleD0);
  const plateShearCapKn =
    (plateT * netShearHeightMm * (plateSpec.fyMpa / Math.sqrt(3))) / (plateSpec.gammaM0 * 1000);
  const plateShearUtilization = plateShearCapKn > 0 ? forces.shearKn / plateShearCapKn : 999;

  // Plate Out-of-Plane Bending Thickness Check (T-stub cantilever over plate strip)
  const leverMm = Math.max(18, 0.25 * Math.min(plateW, plateH));
  const effStripWidthMm = Math.max(60, Math.min(plateW, 4 * plateT + 60));
  const compPerBoltKn = forces.axialKn < 0 ? Math.abs(forces.axialKn) / n : 0;
  const governingPlateForceKn = Math.max(maxBoltTensionKn, compPerBoltKn);
  const plateBendEdKnM = governingPlateForceKn * (leverMm / 1000);
  const plateBendRdKnM =
    ((effStripWidthMm * plateT * plateT) / 4) * plateSpec.fyMpa / (plateSpec.gammaM0 * 1e6);
  const plateBendingUtilization = plateBendRdKnM > 0 ? plateBendEdKnM / plateBendRdKnM : 999;

  const overallUtilization = Math.max(
    boltCombinedUtilization,
    plateBearingUtilization,
    plateBendingUtilization,
    plateShearUtilization
  );
  const isPass = isGeometryCompliant && overallUtilization <= 1.0;

  return {
    boltDetails,
    maxBoltShearKn,
    maxBoltTensionKn,
    minBoltShearCapacityKn,
    minBoltTensionCapacityKn,
    minPlateBearingCapacityKn,
    boltCombinedUtilization,
    plateBearingUtilization,
    plateBendingUtilization,
    plateShearUtilization,
    minEdgeDistanceMm: minEdgeDistanceMm === Infinity ? 0 : minEdgeDistanceMm,
    requiredMinEdgeMm,
    minBoltSpacingMm: n > 1 && minBoltSpacingMm !== Infinity ? minBoltSpacingMm : 0,
    requiredMinSpacingMm,
    isGeometryCompliant,
    overallUtilization,
    isPass,
  };
}

export function evaluateBoltPlateConnection(
  conn: BoltPlateConnectionConfig,
  ctx: PlatformConnectionForceContext
): BoltPlateCheckResult {
  const plateW = Math.max(40, Math.min(1200, conn.plateWidthMm || 200));
  const plateH = Math.max(40, Math.min(1200, conn.plateHeightMm || 200));
  const plateT = Math.max(3, Math.min(60, conn.plateThicknessMm || 10));
  const plateSpec = PLATE_GRADE_SPECS[conn.plateGrade] || PLATE_GRADE_SPECS['304L'];
  const forces = resolveConnectionForces(conn, ctx);

  const evalRes = evaluateSingleBoltGroup(
    conn.holes || [],
    plateW,
    plateH,
    plateT,
    plateSpec,
    conn.boltSize,
    conn.boltGrade,
    forces
  );

  // Material / Galvanic Compatibility Check
  const usedBoltGrades = new Set<BoltGrade>([
    conn.boltGrade,
    ...(conn.holes || [])
      .map((h) => h.boltGradeOverride)
      .filter((g): g is BoltGrade => !!g),
  ]);
  const hasCarbonBoltOnStainless =
    plateSpec.isStainless &&
    Array.from(usedBoltGrades).some((g) => !BOLT_GRADE_SPECS[g].isStainless);
  const isMaterialCompatible = !hasCarbonBoltOnStainless;
  const compatibilityWarning = hasCarbonBoltOnStainless
    ? `Galvanic corrosion risk: Carbon bolt (${Array.from(usedBoltGrades).join('/')}) on ${conn.plateGrade} stainless plate — switch bolts to A4-70 or A4-80.`
    : undefined;

  // Find smallest uniform bolt size that passes strength + geometry (using stainless grade if plate is stainless)
  const recGrade: BoltGrade =
    plateSpec.isStainless && !BOLT_GRADE_SPECS[conn.boltGrade].isStainless
      ? 'A4-70'
      : conn.boltGrade;
  let recommendedBoltLabel = 'Re-space Holes / Increase Plate';
  for (const candSize of BOLT_SIZES_ORDER) {
    const candEval = evaluateSingleBoltGroup(
      conn.holes || [],
      plateW,
      plateH,
      plateT,
      plateSpec,
      candSize,
      recGrade,
      forces,
      candSize
    );
    if (candEval.isPass) {
      recommendedBoltLabel = `${candSize} ${recGrade} (${Math.round(candEval.overallUtilization * 100)}%)`;
      break;
    }
  }
  if (recommendedBoltLabel === 'Re-space Holes / Increase Plate') {
    for (const candSize of BOLT_SIZES_ORDER) {
      const candEval = evaluateSingleBoltGroup(
        conn.holes || [],
        plateW,
        plateH,
        plateT,
        plateSpec,
        candSize,
        recGrade,
        forces,
        candSize
      );
      if (
        candEval.isGeometryCompliant &&
        candEval.boltCombinedUtilization <= 1.0 &&
        candEval.plateBearingUtilization <= 1.0
      ) {
        recommendedBoltLabel = `${candSize} ${recGrade} (Thicken Plate: ${Math.round(Math.max(candEval.plateBendingUtilization, candEval.plateShearUtilization) * 100)}%)`;
        break;
      }
    }
  }

  return {
    id: conn.id,
    label: conn.label || 'Bolted Plate',
    enabled: conn.enabled,
    forceSource: conn.forceSource,
    plateSizeSummary: `${plateW} × ${plateH} × ${plateT} mm`,
    plateGradeLabel: plateSpec.name,
    defaultBoltSummary: `${conn.boltSize} ${conn.boltGrade}`,
    appliedAxialKn: Number(forces.axialKn.toFixed(2)),
    appliedShearKn: Number(forces.shearKn.toFixed(2)),
    appliedMomentKnM: Number(forces.momentKnM.toFixed(2)),
    appliedTorsionKnM: Number(forces.torsionKnM.toFixed(2)),
    holeCount: (conn.holes || []).length,
    boltDetails: evalRes.boltDetails,
    maxBoltShearKn: Number(evalRes.maxBoltShearKn.toFixed(2)),
    maxBoltTensionKn: Number(evalRes.maxBoltTensionKn.toFixed(2)),
    minBoltShearCapacityKn: Number(
      (evalRes.minBoltShearCapacityKn === Infinity ? 0 : evalRes.minBoltShearCapacityKn).toFixed(2)
    ),
    minBoltTensionCapacityKn: Number(
      (evalRes.minBoltTensionCapacityKn === Infinity ? 0 : evalRes.minBoltTensionCapacityKn).toFixed(2)
    ),
    minPlateBearingCapacityKn: Number(
      (evalRes.minPlateBearingCapacityKn === Infinity ? 0 : evalRes.minPlateBearingCapacityKn).toFixed(2)
    ),
    boltCombinedUtilization: Number(evalRes.boltCombinedUtilization.toFixed(3)),
    plateBearingUtilization: Number(evalRes.plateBearingUtilization.toFixed(3)),
    plateBendingUtilization: Number(evalRes.plateBendingUtilization.toFixed(3)),
    plateShearUtilization: Number(evalRes.plateShearUtilization.toFixed(3)),
    minEdgeDistanceMm: Number(evalRes.minEdgeDistanceMm.toFixed(1)),
    requiredMinEdgeMm: Number(evalRes.requiredMinEdgeMm.toFixed(1)),
    minBoltSpacingMm: Number(evalRes.minBoltSpacingMm.toFixed(1)),
    requiredMinSpacingMm: Number(evalRes.requiredMinSpacingMm.toFixed(1)),
    isGeometryCompliant: evalRes.isGeometryCompliant,
    isMaterialCompatible,
    compatibilityWarning,
    recommendedBoltLabel,
    overallUtilization: Number(evalRes.overallUtilization.toFixed(3)),
    isPass: evalRes.isPass,
  };
}

export interface SubstrateSpec {
  id: BaseplateSubstrateType;
  label: string;
  fckMpa: number;
  fjdMpa: number; // Design bearing strength (EN 1993-1-8 Cl. 6.2.5 / substrate limit)
  isConcreteSlab: boolean;
}

export const SUBSTRATE_SPECS: Record<BaseplateSubstrateType, SubstrateSpec> = {
  concrete_c20_25: {
    id: 'concrete_c20_25',
    label: 'C20/25 Concrete Slab (fjd = 11.1 MPa)',
    fckMpa: 20,
    fjdMpa: 11.1,
    isConcreteSlab: true,
  },
  concrete_c25_30: {
    id: 'concrete_c25_30',
    label: 'C25/30 Industrial Slab (fjd = 13.9 MPa)',
    fckMpa: 25,
    fjdMpa: 13.9,
    isConcreteSlab: true,
  },
  concrete_c30_37: {
    id: 'concrete_c30_37',
    label: 'C30/37 Heavy Slab (fjd = 16.7 MPa)',
    fckMpa: 30,
    fjdMpa: 16.7,
    isConcreteSlab: true,
  },
  resin_screed: {
    id: 'resin_screed',
    label: 'Food-Grade Resin / Grout Screed (4.0 MPa)',
    fckMpa: 10,
    fjdMpa: 4.0,
    isConcreteSlab: false,
  },
  tarmac_asphalt: {
    id: 'tarmac_asphalt',
    label: 'Tarmac / Heavy Asphalt (0.8 MPa)',
    fckMpa: 2,
    fjdMpa: 0.8,
    isConcreteSlab: false,
  },
  compacted_subbase: {
    id: 'compacted_subbase',
    label: 'Compacted Hardcore / Sub-base (0.3 MPa)',
    fckMpa: 0.8,
    fjdMpa: 0.3,
    isConcreteSlab: false,
  },
};

export interface BaseplateCalcSummary {
  maxLoadKg: number;
  bearingCapKg: number;
  plateFlexCapKg: number;
  slabPunchCapKg: number;
  effectiveAreaMm2: number;
  cantileverProjectionCMm: number;
  governingMode: string;
}

export function calculateBaseplateCapacity(
  cfg: BaseplateCapacityConfig,
  colWidthMm: number,
  colDepthMm: number,
  colWallMm: number,
  legAxialUlsKn: number,
  legMomentUlsKnM: number
): BaseplateCalcSummary {
  const plateW = Math.max(60, Math.min(1200, cfg.plateWidthMm || 250));
  const plateL = Math.max(60, Math.min(1200, cfg.plateLengthMm || 250));
  const plateT = Math.max(4, Math.min(60, cfg.plateThicknessMm || 12));
  const slabT = Math.max(50, Math.min(600, cfg.slabThicknessMm || 150));

  const plateSpec = PLATE_GRADE_SPECS[cfg.plateGrade] || PLATE_GRADE_SPECS['304L'];
  const subSpec = SUBSTRATE_SPECS[cfg.substrateType] || SUBSTRATE_SPECS.concrete_c25_30;

  const bCol = Math.max(30, colWidthMm || 100);
  const hCol = Math.max(30, colDepthMm || 100);
  const tCol = Math.max(3, Math.min(bCol * 0.25, colWallMm || 5));

  // 1. Eurocode 3 EN 1993-1-8 Cl. 6.2.5 Effective Rigid Projection c & Bearing Area A_eff
  const cMm = plateT * Math.sqrt(plateSpec.fyMpa / (3 * subSpec.fjdMpa * plateSpec.gammaM0));
  const bEff = Math.min(plateW, bCol + 2 * cMm);
  const hEff = Math.min(plateL, hCol + 2 * cMm);
  const innerW = Math.max(0, bCol - 2 * tCol - 2 * cMm);
  const innerH = Math.max(0, hCol - 2 * tCol - 2 * cMm);
  const aEff = Math.max(2 * (bCol + hCol) * tCol, bEff * hEff - innerW * innerH);

  // Sway moment eccentricity reduction on effective bearing area
  const eccMm =
    legAxialUlsKn > 0.2
      ? Math.min(0.25 * Math.min(plateW, plateL), (Math.abs(legMomentUlsKnM) * 1000) / legAxialUlsKn)
      : 0;
  const eccFactor = Math.max(0.45, 1 - (2 * eccMm) / Math.max(50, hEff));

  const gammaLoad = 1.42; // Representative ULS/SLS ratio (1.35 Gk + 1.50 Qk)
  const bearingUlsKn = (aEff * subSpec.fjdMpa * eccFactor) / 1000;
  const bearingCapKg = Math.round((bearingUlsKn * 1000) / (9.81 * gammaLoad));

  // 2. Baseplate Cantilever Plastic Flexure Check around Column Perimeter
  const ovhMm = Math.max(12, 0.5 * Math.max(plateW - bCol, plateL - hCol));
  const colPerimMm = 2 * (bCol + hCol);
  const mplRdPerMm = (plateT * plateT * plateSpec.fyMpa) / (4 * plateSpec.gammaM0); // N*mm / mm
  const plateFlexUlsKn = ((2 * mplRdPerMm * colPerimMm) / ovhMm) / 1000;
  const plateFlexCapKg = Math.round((plateFlexUlsKn * 1000) / (9.81 * gammaLoad));

  // 3. Floor Slab Punching Shear (EN 1992-1-1 Cl. 6.4.4) when resting on a Concrete Slab
  let slabPunchCapKg = Number.POSITIVE_INFINITY;
  if (subSpec.isConcreteSlab) {
    const dEff = Math.max(40, slabT - 35);
    const kScale = Math.min(2.0, 1 + Math.sqrt(200 / dEff));
    const rhoL = 0.004; // Nominal minimum slab mesh reinforcement ratio
    const vRdc = Math.max(
      0.035 * Math.pow(kScale, 1.5) * Math.sqrt(subSpec.fckMpa),
      0.12 * kScale * Math.pow(100 * rhoL * subSpec.fckMpa, 1 / 3)
    );
    const u1 = 2 * (bEff + hEff) + 2 * Math.PI * dEff;
    const punchUlsKn = (vRdc * u1 * dEff) / 1000;
    slabPunchCapKg = Math.round((punchUlsKn * 1000) / (9.81 * gammaLoad));
  }

  const maxLoadKg = Math.max(100, Math.min(bearingCapKg, plateFlexCapKg, slabPunchCapKg));
  let governingMode = 'Plate Bearing on Substrate';
  if (maxLoadKg === plateFlexCapKg) {
    governingMode = 'Baseplate Bending Thickness';
  } else if (subSpec.isConcreteSlab && maxLoadKg === slabPunchCapKg) {
    governingMode = `Concrete Slab Punching (${slabT}mm)`;
  }

  return {
    maxLoadKg,
    bearingCapKg,
    plateFlexCapKg,
    slabPunchCapKg: Number.isFinite(slabPunchCapKg) ? slabPunchCapKg : bearingCapKg,
    effectiveAreaMm2: Math.round(aEff),
    cantileverProjectionCMm: Number(cMm.toFixed(1)),
    governingMode,
  };
}
