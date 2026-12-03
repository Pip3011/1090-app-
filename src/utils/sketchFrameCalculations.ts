import {
  AccessPlatform3DInputs,
  AccessPlatform3DResults,
  PlatformCutoutConfig,
  SketchColumnCalcResult,
  SketchCrossMember,
  SketchCutoutItem,
  SketchMemberCalcResult,
  SketchPlatformInputs,
  SketchPlatformResults,
  SketchPoint2D,
  StairPlacement,
  SteelGrade,
  SteelSection,
  WeldHeatNode,
} from '../types';
import { STANDARD_SECTIONS, STEEL_GRADES } from '../data/steelSections';
import { resolveHollowBoxSection, resolveServedStories } from './platform3dCalculations';
import {
  applyWeldMappingToNodes,
  createDefaultWeldMappingConfig,
  getRecommendedFillerForSteel,
} from './weldMappingHelpers';

export const DEFAULT_SKETCH_PERIMETER: SketchPoint2D[] = [
  { id: 'pt-1', x: 1.0, z: 1.0, hasLeg: true },
  { id: 'pt-2', x: 6.5, z: 1.0, hasLeg: true },
  { id: 'pt-3', x: 6.5, z: 3.5, hasLeg: true },
  { id: 'pt-4', x: 4.0, z: 3.5, hasLeg: true },
  { id: 'pt-5', x: 4.0, z: 5.5, hasLeg: true },
  { id: 'pt-6', x: 1.0, z: 5.5, hasLeg: true },
];

export const DEFAULT_SKETCH_CROSS_MEMBERS: SketchCrossMember[] = [
  { id: 'cm-1', x1: 4.0, z1: 1.0, x2: 4.0, z2: 3.5, label: 'Bay Divider' },
  { id: 'cm-2', x1: 1.0, z1: 3.5, x2: 4.0, z2: 3.5, label: 'Mid Tie Beam' },
];

export function getSketchPresetShape(
  preset: 'l_shape' | 'u_shape' | 't_shape' | 'chamfer' | 'rectangle'
): { points: SketchPoint2D[]; crossMembers: SketchCrossMember[] } {
  if (preset === 'l_shape') {
    return {
      points: DEFAULT_SKETCH_PERIMETER.map((p) => ({ ...p })),
      crossMembers: DEFAULT_SKETCH_CROSS_MEMBERS.map((c) => ({ ...c })),
    };
  }
  if (preset === 'u_shape') {
    return {
      points: [
        { id: 'u-1', x: 1.0, z: 1.0, hasLeg: true },
        { id: 'u-2', x: 7.0, z: 1.0, hasLeg: true },
        { id: 'u-3', x: 7.0, z: 5.0, hasLeg: true },
        { id: 'u-4', x: 5.0, z: 5.0, hasLeg: true },
        { id: 'u-5', x: 5.0, z: 2.8, hasLeg: true },
        { id: 'u-6', x: 3.0, z: 2.8, hasLeg: true },
        { id: 'u-7', x: 3.0, z: 5.0, hasLeg: true },
        { id: 'u-8', x: 1.0, z: 5.0, hasLeg: true },
      ],
      crossMembers: [
        { id: 'uc-1', x1: 3.0, z1: 1.0, x2: 3.0, z2: 2.8, label: 'Wing Tie L' },
        { id: 'uc-2', x1: 5.0, z1: 1.0, x2: 5.0, z2: 2.8, label: 'Wing Tie R' },
      ],
    };
  }
  if (preset === 't_shape') {
    return {
      points: [
        { id: 't-1', x: 1.0, z: 1.0, hasLeg: true },
        { id: 't-2', x: 7.0, z: 1.0, hasLeg: true },
        { id: 't-3', x: 7.0, z: 3.0, hasLeg: true },
        { id: 't-4', x: 5.0, z: 3.0, hasLeg: true },
        { id: 't-5', x: 5.0, z: 6.0, hasLeg: true },
        { id: 't-6', x: 3.0, z: 6.0, hasLeg: true },
        { id: 't-7', x: 3.0, z: 3.0, hasLeg: true },
        { id: 't-8', x: 1.0, z: 3.0, hasLeg: true },
      ],
      crossMembers: [
        { id: 'tc-1', x1: 3.0, z1: 1.0, x2: 3.0, z2: 3.0, label: 'Stem Tie L' },
        { id: 'tc-2', x1: 5.0, z1: 1.0, x2: 5.0, z2: 3.0, label: 'Stem Tie R' },
        { id: 'tc-3', x1: 3.0, z1: 3.0, x2: 5.0, z2: 3.0, label: 'Neck Beam' },
      ],
    };
  }
  if (preset === 'chamfer') {
    return {
      points: [
        { id: 'ch-1', x: 1.0, z: 1.0, hasLeg: true },
        { id: 'ch-2', x: 6.5, z: 1.0, hasLeg: true },
        { id: 'ch-3', x: 6.5, z: 3.5, hasLeg: true },
        { id: 'ch-4', x: 5.0, z: 5.0, hasLeg: true },
        { id: 'ch-5', x: 1.0, z: 5.0, hasLeg: true },
      ],
      crossMembers: [
        { id: 'chc-1', x1: 3.75, z1: 1.0, x2: 3.75, z2: 5.0, label: 'Center Stringer' },
        { id: 'chc-2', x1: 1.0, z1: 3.0, x2: 6.5, z2: 3.0, label: 'Transverse Tie' },
      ],
    };
  }
  // rectangle
  return {
    points: [
      { id: 'r-1', x: 1.0, z: 1.0, hasLeg: true },
      { id: 'r-2', x: 6.0, z: 1.0, hasLeg: true },
      { id: 'r-3', x: 6.0, z: 4.0, hasLeg: true },
      { id: 'r-4', x: 1.0, z: 4.0, hasLeg: true },
    ],
    crossMembers: [
      { id: 'rc-1', x1: 3.5, z1: 1.0, x2: 3.5, z2: 4.0, label: 'Mid Cross Beam' },
    ],
  };
}

export function createDefaultSketchPlatformInputs(
  steelGrade: SteelGrade = '304L'
): SketchPlatformInputs {
  return {
    perimeterPoints: DEFAULT_SKETCH_PERIMETER.map((p) => ({ ...p })),
    crossMembers: DEFAULT_SKETCH_CROSS_MEMBERS.map((c) => ({ ...c })),
    cutouts: [],
    stairEdgeIndex: 2,
    hasGenerated3D: true,
    platformHeightMeters: 1.6,
    numberOfStories: 1,
    stairMultiLevelMode: 'wrap_around',
    stairWrapDirection: 'ccw',
    maxBeamBayWithoutLegMeters: 3.2,
    steelGrade,
    useCustomMaterial: false,
    customMaterial: {
      name: 'Stainless 316L Custom',
      fyMpa: 220,
      fuMpa: 520,
      eModulusGpa: 200,
      densityKgPerM3: 7950,
      gammaM0: 1.1,
      gammaM1: 1.1,
      isStainlessOrAlloy: true,
    },
    perimeterBeamSectionId: 'shs-150-150-4.5-304l',
    crossBeamSectionId: 'shs-100-100-5-304l',
    columnSectionId: 'shs-150-150-4.5-304l',
    verticalSupportSpec: {
      useCustomSize: false,
      widthMm: 150,
      depthMm: 150,
      thicknessMm: 4.5,
    },
    deckPlateMassKgPerM2: 35,
    numberOfPeople: 4,
    massPerPersonKg: 100,
    extraUniformLiveLoadKnPerM2: 0.75,
    equipmentPointLoadKg: 350,
    equipmentLoadPosition: { x: 2.5, z: 2.5 },
    includeHandrails: true,
    handrailHeightMeters: 1.1,
    stairWidthMeters: 1.0,
    stairAngleDeg: 38,
    deflectionLimitRatio: 360,
    baseSupportType: 'bolted_baseplates',
    cornerCapacityKg: 3500,
    weldMapping: createDefaultWeldMappingConfig(steelGrade),
  };
}

export function computePolygonSignedArea(pts: { x: number; z: number }[]): number {
  if (pts.length < 3) return 0;
  let area = 0;
  for (let i = 0; i < pts.length; i++) {
    const a = pts[i];
    const b = pts[(i + 1) % pts.length];
    area += a.x * b.z - b.x * a.z;
  }
  return area / 2;
}

export function pointInPolygon(px: number, pz: number, poly: { x: number; z: number }[]): boolean {
  let inside = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const xi = poly[i].x;
    const zi = poly[i].z;
    const xj = poly[j].x;
    const zj = poly[j].z;
    const intersect =
      zi > pz !== zj > pz && px < ((xj - xi) * (pz - zi)) / (zj - zi + 1e-12) + xi;
    if (intersect) inside = !inside;
  }
  return inside;
}

function pointToSegmentDistSq(
  px: number,
  pz: number,
  x1: number,
  z1: number,
  x2: number,
  z2: number
): number {
  const dx = x2 - x1;
  const dz = z2 - z1;
  const lenSq = dx * dx + dz * dz;
  if (lenSq < 1e-9) return (px - x1) * (px - x1) + (pz - z1) * (pz - z1);
  const t = Math.max(0, Math.min(1, ((px - x1) * dx + (pz - z1) * dz) / lenSq));
  const projX = x1 + t * dx;
  const projZ = z1 + t * dz;
  return (px - projX) * (px - projX) + (pz - projZ) * (pz - projZ);
}

/**
 * Douglas-Peucker polyline simplification + optional 90/45 deg snap for rough freehand sketches
 */
export function simplifyRoughSketchPoints(
  rawPts: { x: number; z: number }[],
  epsilonMeters = 0.28,
  snapGridMeters = 0.25,
  orthoSnap = true
): SketchPoint2D[] {
  if (rawPts.length < 3) return [];

  const dp = (pts: { x: number; z: number }[], eps: number): { x: number; z: number }[] => {
    if (pts.length <= 2) return pts;
    const first = pts[0];
    const last = pts[pts.length - 1];
    let maxDist = 0;
    let index = 0;
    for (let i = 1; i < pts.length - 1; i++) {
      const d = Math.sqrt(pointToSegmentDistSq(pts[i].x, pts[i].z, first.x, first.z, last.x, last.z));
      if (d > maxDist) {
        maxDist = d;
        index = i;
      }
    }
    if (maxDist > eps) {
      const left = dp(pts.slice(0, index + 1), eps);
      const right = dp(pts.slice(index), eps);
      return [...left.slice(0, -1), ...right];
    }
    return [first, last];
  };

  // Close loop temporarily if start & end are reasonably close
  const closedInput = [...rawPts];
  if (Math.hypot(rawPts[0].x - rawPts[rawPts.length - 1].x, rawPts[0].z - rawPts[rawPts.length - 1].z) < 0.8) {
    closedInput.pop();
  }
  const simplified = dp(closedInput, epsilonMeters);
  if (simplified.length < 3) return [];

  const snapped: { x: number; z: number }[] = [];
  for (let i = 0; i < simplified.length; i++) {
    let sx = Math.round(simplified[i].x / snapGridMeters) * snapGridMeters;
    let sz = Math.round(simplified[i].z / snapGridMeters) * snapGridMeters;
    if (orthoSnap && snapped.length > 0) {
      const prev = snapped[snapped.length - 1];
      const dx = sx - prev.x;
      const dz = sz - prev.z;
      const angle = Math.abs((Math.atan2(dz, dx) * 180) / Math.PI);
      if (angle < 16 || angle > 164) sz = prev.z;
      else if (Math.abs(angle - 90) < 16) sx = prev.x;
    }
    if (
      snapped.length === 0 ||
      Math.hypot(sx - snapped[snapped.length - 1].x, sz - snapped[snapped.length - 1].z) >= 0.35
    ) {
      snapped.push({ x: Number(sx.toFixed(2)), z: Number(sz.toFixed(2)) });
    }
  }

  // Merge last with first if too close
  if (
    snapped.length > 3 &&
    Math.hypot(snapped[0].x - snapped[snapped.length - 1].x, snapped[0].z - snapped[snapped.length - 1].z) < 0.4
  ) {
    snapped.pop();
  }

  // Remove collinear points
  const clean: { x: number; z: number }[] = [];
  for (let i = 0; i < snapped.length; i++) {
    const prev = snapped[(i - 1 + snapped.length) % snapped.length];
    const curr = snapped[i];
    const next = snapped[(i + 1) % snapped.length];
    const cross = Math.abs((curr.x - prev.x) * (next.z - curr.z) - (curr.z - prev.z) * (next.x - curr.x));
    if (cross > 0.04) {
      clean.push(curr);
    }
  }

  return (clean.length >= 3 ? clean : snapped).map((p, idx) => ({
    id: `sk-pt-${Date.now()}-${idx}`,
    x: p.x,
    z: p.z,
    hasLeg: true,
  }));
}

export function calculateSketchPlatform(
  inputs: SketchPlatformInputs,
  customSections: SteelSection[] = []
): SketchPlatformResults {
  const pts = inputs.perimeterPoints || [];
  const allSections = [...STANDARD_SECTIONS, ...customSections];

  const useCustomMat = Boolean(inputs.useCustomMaterial && inputs.customMaterial);
  const gradeInfo = STEEL_GRADES[inputs.steelGrade] || STEEL_GRADES['304L'];
  const fy = useCustomMat ? Math.max(40, inputs.customMaterial.fyMpa || 220) : gradeInfo.fy;
  const fu = useCustomMat ? Math.max(100, inputs.customMaterial.fuMpa || 500) : gradeInfo.fu;
  const E = useCustomMat ? Math.max(20, inputs.customMaterial.eModulusGpa || 200) * 1000 : gradeInfo.E;
  const densityKgM3 = useCustomMat ? Math.max(500, inputs.customMaterial.densityKgPerM3 || 7900) : 7850;
  const densityFactor = densityKgM3 / 7850;
  const gammaM0 = useCustomMat
    ? Math.max(1.0, inputs.customMaterial.gammaM0 || 1.1)
    : inputs.steelGrade === 'S275' || inputs.steelGrade === 'S355'
    ? 1.0
    : 1.1;
  const gammaM1 = useCustomMat
    ? Math.max(1.0, inputs.customMaterial.gammaM1 || 1.1)
    : gammaM0;
  const gammaM2 = 1.25;
  const betaW = useCustomMat
    ? inputs.customMaterial.isStainlessOrAlloy
      ? 1.0
      : 0.9
    : gradeInfo.betaW;
  const materialDisplayName = useCustomMat
    ? inputs.customMaterial.name || 'Custom Material'
    : gradeInfo.name;

  const perimeterSec =
    allSections.find((s) => s.id === inputs.perimeterBeamSectionId) ||
    STANDARD_SECTIONS.find((s) => s.id === 'shs-150-150-4.5-304l') ||
    STANDARD_SECTIONS[0];
  const crossSec =
    allSections.find((s) => s.id === inputs.crossBeamSectionId) ||
    STANDARD_SECTIONS.find((s) => s.id === 'shs-100-100-5-304l') ||
    perimeterSec;
  const colSec = resolveHollowBoxSection(
    allSections,
    inputs.columnSectionId,
    inputs.verticalSupportSpec,
    inputs.steelGrade
  );

  const storiesCount = Math.max(1, Math.min(4, Math.round(inputs.numberOfStories || 1)));
  const Hy = Math.max(0.5, Math.min(4.5, inputs.platformHeightMeters || 1.6));
  const totalPlatformHeightMeters = Hy * storiesCount;
  const weldResistanceMpa = (fu / Math.sqrt(3)) / (betaW * gammaM2);

  if (pts.length < 3) {
    return {
      isValidPolygon: false,
      materialDisplayName,
      yieldStrengthFy: fy,
      youngsModulusE: E,
      gammaM0,
      gammaM1,
      storiesCount,
      totalPlatformHeightMeters,
      minX: 0,
      maxX: 0,
      minZ: 0,
      maxZ: 0,
      boundingLengthX: 0,
      boundingDepthZ: 0,
      grossPolygonAreaM2: 0,
      cutoutAreaM2: 0,
      netWalkableAreaPerStoryM2: 0,
      totalWalkableAreaM2: 0,
      perimeterLengthMeters: 0,
      members: [],
      columns: [],
      maxBeamUtilization: 0,
      maxColumnUtilization: 0,
      maxBaseUtilization: 0,
      maxCornerReactionKg: 0,
      stairNumberOfSteps: 0,
      stairStepRiseMm: 0,
      stairStepGoingMm: 0,
      stairHorizontalRunMeters: 0,
      isStairGeometryCompliant: false,
      overturningMomentKnM: 0,
      restoringMomentKnM: 0,
      overturningSafetyFactor: 0,
      isStabilityPass: false,
      steelFrameMassKg: 0,
      deckAndHandrailMassKg: 0,
      stairMassKg: 0,
      totalDeadMassKg: 0,
      personnelLiveMassKg: 0,
      equipmentLoadKg: 0,
      weldHeatNodes: [],
      maxWeldUtilization: 0,
      avgWeldUtilization: 0,
      criticalWeldLabel: 'None',
      weldResistanceMpa: Number(weldResistanceMpa.toFixed(1)),
      isWeldPass: true,
      overallStatus: 'FAIL',
    };
  }

  const minX = Math.min(...pts.map((p) => p.x));
  const maxX = Math.max(...pts.map((p) => p.x));
  const minZ = Math.min(...pts.map((p) => p.z));
  const maxZ = Math.max(...pts.map((p) => p.z));
  const boundingLengthX = Math.max(0.2, maxX - minX);
  const boundingDepthZ = Math.max(0.2, maxZ - minZ);

  const grossPolygonAreaM2 = Math.max(0.1, Math.abs(computePolygonSignedArea(pts)));
  const cutoutAreaRaw = (inputs.cutouts || []).reduce((sum, c) => {
    return sum + (c.shape === 'circular' ? Math.PI * Math.pow(Math.max(0.2, c.diameter) / 2, 2) : Math.max(0.2, c.widthX) * Math.max(0.2, c.depthZ));
  }, 0);
  const cutoutAreaM2 = Math.min(grossPolygonAreaM2 * 0.65, cutoutAreaRaw);
  const netWalkableAreaPerStoryM2 = Math.max(0.1, grossPolygonAreaM2 - cutoutAreaM2);
  const totalWalkableAreaM2 = netWalkableAreaPerStoryM2 * storiesCount;

  // Resolve perimeter edges & leg locations (corners + intermediate bay subdivisions)
  const maxBay = Math.max(1.0, Math.min(8.0, inputs.maxBeamBayWithoutLegMeters || 3.2));
  const legsRaw: { id: string; label: string; x: number; z: number; kind: 'corner' | 'intermediate' }[] = [];

  pts.forEach((p, idx) => {
    if (p.hasLeg !== false) {
      legsRaw.push({
        id: `col-v-${idx}`,
        label: `Corner Leg C${idx + 1}`,
        x: p.x,
        z: p.z,
        kind: 'corner',
      });
    }
  });

  let perimeterLengthMeters = 0;
  interface SegmentGeom {
    id: string;
    label: string;
    kind: 'perimeter' | 'cross_member';
    x1: number;
    z1: number;
    x2: number;
    z2: number;
    spanMeters: number;
    clearSubSpanMeters: number;
    sec: SteelSection;
  }

  const segments: SegmentGeom[] = [];
  for (let i = 0; i < pts.length; i++) {
    const a = pts[i];
    const b = pts[(i + 1) % pts.length];
    const len = Math.max(0.2, Math.hypot(b.x - a.x, b.z - a.z));
    perimeterLengthMeters += len;

    const baysOnEdge = Math.max(1, Math.ceil(len / maxBay));
    const subSpan = len / baysOnEdge;
    for (let k = 1; k < baysOnEdge; k++) {
      const t = k / baysOnEdge;
      const ix = Number((a.x + t * (b.x - a.x)).toFixed(3));
      const iz = Number((a.z + t * (b.z - a.z)).toFixed(3));
      if (!legsRaw.some((l) => Math.hypot(l.x - ix, l.z - iz) < 0.2)) {
        legsRaw.push({
          id: `col-int-${i}-${k}`,
          label: `Mid Leg E${i + 1}.${k}`,
          x: ix,
          z: iz,
          kind: 'intermediate',
        });
      }
    }

    segments.push({
      id: `perim-${i}`,
      label: `Edge B${i + 1} (V${i + 1}→V${((i + 1) % pts.length) + 1})`,
      kind: 'perimeter',
      x1: a.x,
      z1: a.z,
      x2: b.x,
      z2: b.z,
      spanMeters: len,
      clearSubSpanMeters: subSpan,
      sec: perimeterSec,
    });
  }

  const allCross = inputs.crossMembers || [];
  allCross.forEach((cm, idx) => {
    const len = Math.max(0.2, Math.hypot(cm.x2 - cm.x1, cm.z2 - cm.z1));
    // Find intersections with other cross members to obtain true unbraced sub-span
    const tSplits: number[] = [0, 1];
    allCross.forEach((other, oIdx) => {
      if (oIdx === idx) return;
      const dx1 = cm.x2 - cm.x1;
      const dz1 = cm.z2 - cm.z1;
      const dx2 = other.x2 - other.x1;
      const dz2 = other.z2 - other.z1;
      const denom = dx1 * dz2 - dz1 * dx2;
      if (Math.abs(denom) < 1e-6) return;
      const t = ((other.x1 - cm.x1) * dz2 - (other.z1 - cm.z1) * dx2) / denom;
      const u = ((other.x1 - cm.x1) * dz1 - (other.z1 - cm.z1) * dx1) / denom;
      if (t > 0.02 && t < 0.98 && u >= -0.02 && u <= 1.02) {
        tSplits.push(t);
      }
    });
    tSplits.sort((a, b) => a - b);
    let maxSubT = 0;
    for (let k = 1; k < tSplits.length; k++) {
      maxSubT = Math.max(maxSubT, tSplits[k] - tSplits[k - 1]);
    }
    const trueSubSpan = Math.min(len, maxBay, Math.max(0.2, maxSubT * len));

    segments.push({
      id: cm.id || `cm-${idx}`,
      label: cm.label || `Cross Beam X${idx + 1}`,
      kind: 'cross_member',
      x1: cm.x1,
      z1: cm.z1,
      x2: cm.x2,
      z2: cm.z2,
      spanMeters: len,
      clearSubSpanMeters: trueSubSpan,
      sec: crossSec,
    });
  });

  // Loading on single story
  const deckKgPerM2 = Math.max(5, inputs.deckPlateMassKgPerM2 || 35);
  const personnelPerStoryKg = Math.max(0, inputs.numberOfPeople || 0) * Math.max(50, inputs.massPerPersonKg || 100);
  const liveUdlKnPerM2 =
    ((personnelPerStoryKg * 9.81) / 1000) / netWalkableAreaPerStoryM2 +
    Math.max(0, inputs.extraUniformLiveLoadKnPerM2 || 0);
  const deckDeadUdlKnPerM2 = (deckKgPerM2 * 9.81) / 1000;
  const totalSurfaceUlsKnPerM2 = 1.35 * deckDeadUdlKnPerM2 + 1.5 * liveUdlKnPerM2;
  const totalSurfaceSlsKnPerM2 = deckDeadUdlKnPerM2 + liveUdlKnPerM2;

  const eqMassKg = Math.max(0, inputs.equipmentPointLoadKg || 0);
  const eqUlsKn = ((eqMassKg * 9.81) / 1000) * 1.5;
  const eqSlsKn = (eqMassKg * 9.81) / 1000;
  const eqPos = inputs.equipmentLoadPosition || {
    x: (minX + maxX) / 2,
    z: (minZ + maxZ) / 2,
  };

  // Sample polygon grid points to compute realistic tributary area & equipment proximity per beam & per column
  const nx = 18;
  const nz = 18;
  const cellArea = (boundingLengthX * boundingDepthZ) / (nx * nz);
  const memberTribArea = new Map<string, number>();
  const colTribArea = new Map<string, number>();
  segments.forEach((s) => memberTribArea.set(s.id, 0));
  legsRaw.forEach((c) => colTribArea.set(c.id, 0));

  let insideCellCount = 0;
  for (let ix = 0; ix < nx; ix++) {
    for (let iz = 0; iz < nz; iz++) {
      const px = minX + ((ix + 0.5) / nx) * boundingLengthX;
      const pz = minZ + ((iz + 0.5) / nz) * boundingDepthZ;
      if (!pointInPolygon(px, pz, pts)) continue;
      insideCellCount++;

      // Nearest beam segment receives tributary load
      let bestSegId = segments[0]?.id;
      let bestSegD = Infinity;
      for (const seg of segments) {
        const d2 = pointToSegmentDistSq(px, pz, seg.x1, seg.z1, seg.x2, seg.z2);
        if (d2 < bestSegD) {
          bestSegD = d2;
          bestSegId = seg.id;
        }
      }
      if (bestSegId) {
        memberTribArea.set(bestSegId, (memberTribArea.get(bestSegId) || 0) + cellArea);
      }

      // Nearest leg receives column tributary area
      let bestColId = legsRaw[0]?.id;
      let bestColD = Infinity;
      for (const col of legsRaw) {
        const d2 = (px - col.x) * (px - col.x) + (pz - col.z) * (pz - col.z);
        if (d2 < bestColD) {
          bestColD = d2;
          bestColId = col.id;
        }
      }
      if (bestColId) {
        colTribArea.set(bestColId, (colTribArea.get(bestColId) || 0) + cellArea);
      }
    }
  }

  const sampledArea = Math.max(0.1, insideCellCount * cellArea);
  const areaScale = netWalkableAreaPerStoryM2 / sampledArea;

  // Evaluate every perimeter & cross-member segment (EN 1993-1-1 / EN 1993-1-4)
  const members: SketchMemberCalcResult[] = segments.map((seg) => {
    const tribArea = (memberTribArea.get(seg.id) || 0) * areaScale;
    const selfKnPerM = ((seg.sec.massPerMeter * densityFactor * 9.81) / 1000) * 1.35;
    const handrailKnPerM =
      seg.kind === 'perimeter' && inputs.includeHandrails
        ? ((16 * Math.max(0.45, Math.min(1.0, densityFactor)) * 9.81) / 1000) * 1.35
        : 0;
    const udlUls = selfKnPerM + handrailKnPerM + (tribArea * totalSurfaceUlsKnPerM2) / seg.spanMeters;
    const udlSls =
      ((seg.sec.massPerMeter * densityFactor * 9.81) / 1000) +
      (tribArea * totalSurfaceSlsKnPerM2) / seg.spanMeters;

    // Distribute equipment point load inversely proportional to squared distance to segment
    const dEq = Math.sqrt(pointToSegmentDistSq(eqPos.x, eqPos.z, seg.x1, seg.z1, seg.x2, seg.z2));
    const eqShare = eqUlsKn > 0 ? Math.max(0.05, 1 / (1 + dEq * dEq * 1.2)) : 0;
    const ptUlsOnSeg = eqUlsKn * Math.min(0.65, eqShare);
    const ptSlsOnSeg = eqSlsKn * Math.min(0.65, eqShare);

    const L = seg.clearSubSpanMeters;
    const medKnM = (udlUls * L * L) / 8 + (ptUlsOnSeg * L) / 4;
    const vedKn = (udlUls * L) / 2 + ptUlsOnSeg / 2;

    const mcRdKnM = (seg.sec.plasticSectionModulusY * 1000 * fy) / (gammaM0 * 1e6);
    const ltbFactor =
      seg.sec.category === 'SHS' || seg.sec.category === 'RHS' || seg.sec.category === 'CHS'
        ? 0.98
        : 0.78;
    const mbRdKnM = mcRdKnM * ltbFactor;
    const areaMm2 = Math.max(200, seg.sec.area * 100);
    const avMm2 =
      seg.sec.category === 'SHS' || seg.sec.category === 'RHS'
        ? Math.max(200, areaMm2 * (seg.sec.depth / Math.max(1, seg.sec.depth + seg.sec.width)))
        : seg.sec.category === 'CHS'
        ? Math.max(200, (2 * areaMm2) / Math.PI)
        : Math.max(200, seg.sec.depth * seg.sec.webThickness);
    const vcRdKn = (avMm2 * (fy / Math.sqrt(3))) / (gammaM0 * 1000);

    const iyMm4 = Math.max(1e4, seg.sec.secondMomentOfAreaY * 1e4);
    const Lmm = L * 1000;
    const deflMm =
      (5 * udlSls * Math.pow(Lmm, 4)) / (384 * E * iyMm4) +
      (ptSlsOnSeg * 1000 * Math.pow(Lmm, 3)) / (48 * E * iyMm4);
    const allowableDeflectionMm = Lmm / Math.max(150, inputs.deflectionLimitRatio || 360);

    const bendingUtil = mcRdKnM > 0 ? medKnM / mcRdKnM : 99;
    const ltbUtil = mbRdKnM > 0 ? medKnM / mbRdKnM : 99;
    const shearUtil = vcRdKn > 0 ? vedKn / vcRdKn : 99;
    const deflUtil = allowableDeflectionMm > 0 ? deflMm / allowableDeflectionMm : 99;
    const maxUtil = Math.max(bendingUtil, ltbUtil, shearUtil, deflUtil);

    return {
      id: seg.id,
      label: seg.label,
      kind: seg.kind,
      x1: seg.x1,
      z1: seg.z1,
      x2: seg.x2,
      z2: seg.z2,
      spanMeters: Number(seg.spanMeters.toFixed(2)),
      clearSubSpanMeters: Number(L.toFixed(2)),
      tributaryAreaM2: Number(tribArea.toFixed(2)),
      udlUlsKnPerM: Number(udlUls.toFixed(2)),
      medKnM: Number(medKnM.toFixed(2)),
      mcRdKnM: Number(mcRdKnM.toFixed(2)),
      mbRdKnM: Number(mbRdKnM.toFixed(2)),
      vedKn: Number(vedKn.toFixed(2)),
      vcRdKn: Number(vcRdKn.toFixed(2)),
      deflectionMm: Number(deflMm.toFixed(2)),
      allowableDeflectionMm: Number(allowableDeflectionMm.toFixed(2)),
      bendingUtil: Number(bendingUtil.toFixed(3)),
      ltbUtil: Number(ltbUtil.toFixed(3)),
      shearUtil: Number(shearUtil.toFixed(3)),
      deflUtil: Number(deflUtil.toFixed(3)),
      maxUtil: Number(maxUtil.toFixed(3)),
      isPass: maxUtil <= 1.0,
    };
  });

  // Evaluate columns & baseplates (EN 1993-1-1 Cl. 6.3.3)
  const colAreaMm2 = Math.max(250, colSec.area * 100);
  const iyColMm4 = Math.max(1e4, colSec.secondMomentOfAreaY * 1e4);
  const izColMm4 =
    colSec.category === 'SHS' || colSec.category === 'CHS'
      ? iyColMm4
      : Math.max(
          1e4,
          iyColMm4 *
            Math.min(
              1,
              Math.pow(colSec.width / Math.max(1, colSec.depth), colSec.category === 'RHS' ? 1.6 : 2.1)
            )
        );
  const iMinMm = Math.sqrt(Math.min(iyColMm4, izColMm4) / colAreaMm2);
  const LcrMm = Hy * 1000 * 1.15;
  const lambda1 = Math.PI * Math.sqrt(E / fy);
  const lambdaBar = LcrMm / Math.max(5, iMinMm) / lambda1;
  const alphaImp = 0.49;
  const phi = 0.5 * (1 + alphaImp * (lambdaBar - 0.2) + lambdaBar * lambdaBar);
  const chi = Math.min(1.0, 1 / (phi + Math.sqrt(Math.max(0.01, phi * phi - lambdaBar * lambdaBar))));
  const nbRdKn = (chi * colAreaMm2 * fy) / (gammaM1 * 1000);
  const colMcRdKnM = (colSec.plasticSectionModulusY * 1000 * fy) / (gammaM0 * 1e6);

  const charHorizPushPerStoryKn = inputs.includeHandrails
    ? 0.3 * Math.max(boundingLengthX, boundingDepthZ)
    : 0.4;
  const horizRailLoadUlsKn = charHorizPushPerStoryKn * 1.5;
  const colSwayMoment = (horizRailLoadUlsKn / Math.max(1, legsRaw.length)) * (Hy * 0.45);
  const colSelfKg = Hy * storiesCount * colSec.massPerMeter * densityFactor;
  const colBaseCapKg = Math.max(250, inputs.cornerCapacityKg || 3500);

  // Sum column distances to equipment load so total equipment point load distributes across columns
  const colEqWeights = legsRaw.map((c) => 1 / (0.25 + Math.pow(c.x - eqPos.x, 2) + Math.pow(c.z - eqPos.z, 2)));
  const sumEqW = colEqWeights.reduce((a, b) => a + b, 0) || 1;

  const columns: SketchColumnCalcResult[] = legsRaw.map((c, idx) => {
    const tribArea = (colTribArea.get(c.id) || 0) * areaScale;
    const colFrameShareUlsKn =
      storiesCount * (tribArea * totalSurfaceUlsKnPerM2) +
      ((colSelfKg * 9.81) / 1000) * 1.35 +
      (eqUlsKn * colEqWeights[idx]) / sumEqW;
    const colServiceKg =
      ((storiesCount * tribArea * totalSurfaceSlsKnPerM2 + (eqSlsKn * colEqWeights[idx]) / sumEqW) * 1000) /
        9.81 +
      colSelfKg;
    const axialU = nbRdKn > 0 ? colFrameShareUlsKn / nbRdKn : 99;
    const momU = colMcRdKnM > 0 ? colSwayMoment / colMcRdKnM : 99;
    const combinedUtil = axialU + 0.85 * momU;
    const baseUtil = colServiceKg / colBaseCapKg;

    return {
      id: c.id,
      label: c.label,
      x: c.x,
      z: c.z,
      kind: c.kind,
      tributaryAreaM2: Number(tribArea.toFixed(2)),
      axialUlsKn: Number(colFrameShareUlsKn.toFixed(2)),
      serviceReactionKg: Number(colServiceKg.toFixed(0)),
      momentKnM: Number(colSwayMoment.toFixed(2)),
      nbRdKn: Number(nbRdKn.toFixed(2)),
      combinedUtil: Number(combinedUtil.toFixed(3)),
      baseUtil: Number(baseUtil.toFixed(3)),
      isPass: combinedUtil <= 1.0 && baseUtil <= 1.0,
    };
  });

  // Stair geometry (EN ISO 14122-3)
  const resolvedServedStories = resolveServedStories(storiesCount, inputs.stairServedStories);
  const stairMaxServedStory = Math.max(...resolvedServedStories);
  const stairAngle = Math.max(25, Math.min(55, inputs.stairAngleDeg || 38));
  const stairW = Math.max(0.6, Math.min(2.0, inputs.stairWidthMeters || 1.0));
  const stairNumberOfSteps = Math.max(2, Math.round((Hy * 1000) / 185));
  const stairStepRiseMm = (Hy * 1000) / stairNumberOfSteps;
  const stairStepGoingMm = stairStepRiseMm / Math.tan((stairAngle * Math.PI) / 180);
  const stairHorizontalRunMeters = (stairNumberOfSteps * stairStepGoingMm) / 1000;
  const stairRunCheck = 2 * stairStepRiseMm + stairStepGoingMm;
  const isStairGeometryCompliant =
    stairAngle >= 30 && stairAngle <= 45 && stairRunCheck >= 550 && stairRunCheck <= 710;

  // Masses
  const perimeterSteelKg = perimeterLengthMeters * perimeterSec.massPerMeter * densityFactor * storiesCount;
  const crossSteelKg = (inputs.crossMembers || []).reduce(
    (sum, cm) => sum + Math.hypot(cm.x2 - cm.x1, cm.z2 - cm.z1) * crossSec.massPerMeter * densityFactor * storiesCount,
    0
  );
  const legsSteelKg = legsRaw.length * colSelfKg;
  const steelFrameMassKg = perimeterSteelKg + crossSteelKg + legsSteelKg;
  const deckMassKg = netWalkableAreaPerStoryM2 * deckKgPerM2 * storiesCount;
  const handrailMassKg = inputs.includeHandrails
    ? perimeterLengthMeters * 16 * Math.max(0.45, Math.min(1.0, densityFactor)) * storiesCount
    : 0;
  const deckAndHandrailMassKg = deckMassKg + handrailMassKg;
  const stairLen = Math.hypot(Hy, stairHorizontalRunMeters);
  const stairMassKg =
    (stairLen * 2 * 18 + stairNumberOfSteps * stairW * 12) *
    stairMaxServedStory *
    Math.max(0.45, Math.min(1.0, densityFactor));
  const totalDeadMassKg = steelFrameMassKg + deckAndHandrailMassKg + stairMassKg;

  // Overturning Stability (EN ISO 14122-3 governing single-edge push + bolted baseplate vs freestanding threshold)
  const leverMinM = Math.min(boundingLengthX, boundingDepthZ) * 0.45;
  const restoringMomentKnM = ((totalDeadMassKg * 9.81) / 1000) * leverMinM;
  const hrAdd = inputs.includeHandrails ? inputs.handrailHeightMeters || 1.1 : 0;
  let overturningMomentKnM = 0;
  for (let s = 1; s <= storiesCount; s++) {
    overturningMomentKnM += charHorizPushPerStoryKn * (s * Hy + hrAdd);
  }
  overturningMomentKnM = Math.max(0.2, overturningMomentKnM);
  const overturningSafetyFactor = restoringMomentKnM / overturningMomentKnM;
  const isStabilityPass =
    inputs.baseSupportType === 'bolted_baseplates'
      ? overturningSafetyFactor >= 1.2
      : overturningSafetyFactor >= 1.5;

  // Weld Map & Heat Map Nodes for Arbitrary Sketch Frame
  const baseThroat = Math.max(
    3,
    Math.min(8, Math.round(Math.min(perimeterSec.webThickness, colSec.webThickness) * 0.9 * 2) / 2)
  );
  const perimBeamLengthMm = Math.round(2 * (perimeterSec.width + perimeterSec.depth));
  const crossBeamPerimMm = Math.round(2 * (crossSec.width + crossSec.depth));
  const colPerimMm = Math.round(2 * (colSec.width + colSec.depth));
  const rawWeldNodes: WeldHeatNode[] = [];

  for (let s = 1; s <= storiesCount; s++) {
    const sy = Number((s * Hy).toFixed(3));
    // Vertex miter & beam-to-leg welds
    pts.forEach((pt, idx) => {
      const m1 = members[idx];
      const m0 = members[(idx - 1 + pts.length) % pts.length];
      const vLocal = Math.max(m1?.vedKn || 4, m0?.vedKn || 4);
      const mLocal = Math.max(m1?.medKnM || 1, m0?.medKnM || 1) * 0.35;
      const ww = baseThroat * perimeterSec.depth * (perimeterSec.width + perimeterSec.depth / 3);
      const stress = Math.sqrt(
        Math.pow((mLocal * 1e6) / Math.max(1, ww), 2) +
          Math.pow((vLocal * 1000) / Math.max(1, 2 * baseThroat * perimeterSec.depth), 2)
      );
      rawWeldNodes.push({
        id: `sk-weld-v-s${s}-${idx}`,
        label: `Vertex Miter / Leg S${s}·V${idx + 1}`,
        category: 'beam_to_leg',
        x: pt.x,
        y: sy,
        z: pt.z,
        weldLengthMm: perimBeamLengthMm,
        throatMm: baseThroat,
        demandKn: Number(vLocal.toFixed(1)),
        stressMpa: Number(stress.toFixed(1)),
        resistanceMpa: Number(weldResistanceMpa.toFixed(1)),
        utilization: Number((stress / Math.max(1, weldResistanceMpa)).toFixed(3)),
      });
    });

    // Cross-member T-joints at both ends
    members
      .filter((m) => m.kind === 'cross_member')
      .forEach((cm, ci) => {
        const ww = baseThroat * crossSec.depth * (crossSec.width + crossSec.depth / 3);
        const stress = Math.sqrt(
          Math.pow((cm.medKnM * 0.25 * 1e6) / Math.max(1, ww), 2) +
            Math.pow((cm.vedKn * 1000) / Math.max(1, 2 * baseThroat * crossSec.depth), 2)
        );
        [
          { px: cm.x1, pz: cm.z1, end: 'A' },
          { px: cm.x2, pz: cm.z2, end: 'B' },
        ].forEach((ep) => {
          rawWeldNodes.push({
            id: `sk-weld-cm-s${s}-${ci}-${ep.end}`,
            label: `${cm.label} Joint ${ep.end} (S${s})`,
            category: 'x_support_joint',
            x: ep.px,
            y: sy,
            z: ep.pz,
            weldLengthMm: crossBeamPerimMm,
            throatMm: baseThroat,
            demandKn: Number(cm.vedKn.toFixed(1)),
            stressMpa: Number(stress.toFixed(1)),
            resistanceMpa: Number(weldResistanceMpa.toFixed(1)),
            utilization: Number((stress / Math.max(1, weldResistanceMpa)).toFixed(3)),
          });
        });
      });
  }

  // Baseplate collar welds at ground y = 0.02m
  columns.forEach((c, idx) => {
    const ww = baseThroat * colSec.depth * (colSec.width + colSec.depth / 3);
    const aw = baseThroat * colPerimMm;
    const sig = (c.momentKnM * 1e6) / Math.max(1, ww) + (c.axialUlsKn * 250) / Math.max(1, aw);
    const tau = (Math.max(1.5, c.axialUlsKn * 0.08) * 1000) / Math.max(1, 2 * baseThroat * colSec.depth);
    const stress = Math.sqrt(sig * sig + tau * tau);
    rawWeldNodes.push({
      id: `sk-weld-bp-${idx}`,
      label: `Baseplate Collar ${c.label}`,
      category: 'baseplate_collar',
      x: c.x,
      y: 0.02,
      z: c.z,
      weldLengthMm: colPerimMm,
      throatMm: baseThroat,
      demandKn: Number(c.axialUlsKn.toFixed(1)),
      stressMpa: Number(stress.toFixed(1)),
      resistanceMpa: Number(weldResistanceMpa.toFixed(1)),
      utilization: Number((stress / Math.max(1, weldResistanceMpa)).toFixed(3)),
    });
  });

  // Stair header weld at stair edge midpoint
  const stIdx = Math.max(0, Math.min(pts.length - 1, inputs.stairEdgeIndex || 0));
  const sa = pts[stIdx];
  const sb = pts[(stIdx + 1) % pts.length];
  const stairTopKn = 6.5;
  const stairStress = (stairTopKn * 1000) / Math.max(1, 2 * baseThroat * 180);
  rawWeldNodes.push({
    id: 'sk-weld-stair',
    label: `Stair Stringer Header (Edge B${stIdx + 1})`,
    category: 'stair_landing',
    x: Number(((sa.x + sb.x) / 2).toFixed(2)),
    y: Number(Hy.toFixed(2)),
    z: Number(((sa.z + sb.z) / 2).toFixed(2)),
    weldLengthMm: 360,
    throatMm: baseThroat,
    demandKn: stairTopKn,
    stressMpa: Number(stairStress.toFixed(1)),
    resistanceMpa: Number(weldResistanceMpa.toFixed(1)),
    utilization: Number((stairStress / Math.max(1, weldResistanceMpa)).toFixed(3)),
  });

  const {
    nodes: weldHeatNodes,
    maxWeldUtilization,
    avgWeldUtilization,
    criticalWeldLabel,
    isWeldPass,
  } = applyWeldMappingToNodes(
    rawWeldNodes,
    inputs.weldMapping,
    getRecommendedFillerForSteel(inputs.steelGrade)
  );

  const governingMember = members.reduce<SketchMemberCalcResult | undefined>(
    (best, cur) => (!best || cur.maxUtil > best.maxUtil ? cur : best),
    undefined
  );
  const governingColumn = columns.reduce<SketchColumnCalcResult | undefined>(
    (best, cur) => (!best || Math.max(cur.combinedUtil, cur.baseUtil) > Math.max(best.combinedUtil, best.baseUtil) ? cur : best),
    undefined
  );

  const maxBeamUtilization = governingMember?.maxUtil || 0;
  const maxColumnUtilization = Math.max(0, ...columns.map((c) => c.combinedUtil));
  const maxBaseUtilization = Math.max(0, ...columns.map((c) => c.baseUtil));
  const maxCornerReactionKg = Math.max(0, ...columns.map((c) => c.serviceReactionKg));

  const isBeamsPass = members.every((m) => m.isPass);
  const isColsPass = columns.every((c) => c.isPass);
  const overallStatus: 'PASS' | 'FAIL' =
    isBeamsPass &&
    isColsPass &&
    isStairGeometryCompliant &&
    isStabilityPass &&
    isWeldPass
      ? 'PASS'
      : 'FAIL';

  return {
    isValidPolygon: true,
    materialDisplayName,
    yieldStrengthFy: fy,
    youngsModulusE: E,
    gammaM0,
    gammaM1,
    storiesCount,
    totalPlatformHeightMeters: Number(totalPlatformHeightMeters.toFixed(2)),
    minX,
    maxX,
    minZ,
    maxZ,
    boundingLengthX: Number(boundingLengthX.toFixed(2)),
    boundingDepthZ: Number(boundingDepthZ.toFixed(2)),
    grossPolygonAreaM2: Number(grossPolygonAreaM2.toFixed(2)),
    cutoutAreaM2: Number(cutoutAreaM2.toFixed(2)),
    netWalkableAreaPerStoryM2: Number(netWalkableAreaPerStoryM2.toFixed(2)),
    totalWalkableAreaM2: Number(totalWalkableAreaM2.toFixed(2)),
    perimeterLengthMeters: Number(perimeterLengthMeters.toFixed(2)),
    members,
    columns,
    governingMember,
    governingColumn,
    maxBeamUtilization,
    maxColumnUtilization,
    maxBaseUtilization,
    maxCornerReactionKg,
    stairNumberOfSteps,
    stairStepRiseMm: Number(stairStepRiseMm.toFixed(1)),
    stairStepGoingMm: Number(stairStepGoingMm.toFixed(1)),
    stairHorizontalRunMeters: Number(stairHorizontalRunMeters.toFixed(2)),
    resolvedServedStories,
    stairMaxServedStory,
    isStairGeometryCompliant,
    overturningMomentKnM: Number(overturningMomentKnM.toFixed(2)),
    restoringMomentKnM: Number(restoringMomentKnM.toFixed(2)),
    overturningSafetyFactor: Number(overturningSafetyFactor.toFixed(2)),
    isStabilityPass,
    steelFrameMassKg: Number(steelFrameMassKg.toFixed(1)),
    deckAndHandrailMassKg: Number(deckAndHandrailMassKg.toFixed(1)),
    stairMassKg: Number(stairMassKg.toFixed(1)),
    totalDeadMassKg: Number(totalDeadMassKg.toFixed(1)),
    personnelLiveMassKg: Number((personnelPerStoryKg * storiesCount).toFixed(0)),
    equipmentLoadKg: eqMassKg,
    weldHeatNodes,
    maxWeldUtilization,
    avgWeldUtilization,
    criticalWeldLabel,
    weldResistanceMpa: Number(weldResistanceMpa.toFixed(1)),
    isWeldPass,
    overallStatus,
  };
}

/**
 * Import the active 3D Platform configuration (bounds, custom drawn top frame, X/Z box supports,
 * cutouts, sections, loads, stairs, and weld mapping) into the Weld Tab / Top-Frame Sketch model.
 */
export function convertPlatform3DToSketchInputs(
  p3d: AccessPlatform3DInputs,
  p3dRes: AccessPlatform3DResults
): SketchPlatformInputs {
  const Lx = Math.max(0.8, p3d.platformLengthMeters || 4.5);
  const Dz = Math.max(0.8, p3d.platformDepthMeters || 2.5);
  const ox = Math.max(0.4, Math.min(8.8 - Lx, Number(((10 - Lx) / 2).toFixed(2))));
  const oz = Math.max(0.4, Math.min(6.2 - Dz, Number(((7 - Dz) / 2).toFixed(2))));

  const hasCustomDrawn =
    !!p3d.drawnTopFrame?.enabled && (p3d.drawnTopFrame.perimeterPoints || []).length >= 3;

  const perimeterPoints: SketchPoint2D[] = hasCustomDrawn
    ? p3d.drawnTopFrame!.perimeterPoints.map((p) => ({ ...p }))
    : [
        { id: 'p3d-c1', x: ox, z: oz, hasLeg: true },
        { id: 'p3d-c2', x: Number((ox + Lx).toFixed(2)), z: oz, hasLeg: true },
        {
          id: 'p3d-c3',
          x: Number((ox + Lx).toFixed(2)),
          z: Number((oz + Dz).toFixed(2)),
          hasLeg: true,
        },
        { id: 'p3d-c4', x: ox, z: Number((oz + Dz).toFixed(2)), hasLeg: true },
      ];

  const crossMembers: SketchCrossMember[] = [];
  if (hasCustomDrawn) {
    (p3d.drawnTopFrame!.crossMembers || []).forEach((cm) => {
      crossMembers.push({ ...cm });
    });
  } else {
    (p3dRes.resolvedZSupportPositionsMeters || p3dRes.resolvedBoxSupportPositionsMeters || []).forEach(
      (posX, idx) => {
        if (posX > 0.08 && posX < Lx - 0.08) {
          crossMembers.push({
            id: `p3d-z-${idx}`,
            x1: Number((ox + posX).toFixed(2)),
            z1: oz,
            x2: Number((ox + posX).toFixed(2)),
            z2: Number((oz + Dz).toFixed(2)),
            label: `Z Support #${idx + 1}`,
          });
        }
      }
    );
    (p3dRes.resolvedXSupportPositionsMeters || []).forEach((posZ, idx) => {
      if (posZ > 0.08 && posZ < Dz - 0.08) {
        crossMembers.push({
          id: `p3d-x-${idx}`,
          x1: ox,
          z1: Number((oz + posZ).toFixed(2)),
          x2: Number((ox + Lx).toFixed(2)),
          z2: Number((oz + posZ).toFixed(2)),
          label: `X Support #${idx + 1}`,
        });
      }
    });
  }

  const minX = Math.min(...perimeterPoints.map((p) => p.x));
  const minZ = Math.min(...perimeterPoints.map((p) => p.z));
  const originX = hasCustomDrawn ? minX : ox;
  const originZ = hasCustomDrawn ? minZ : oz;

  const cutouts: SketchCutoutItem[] = (p3dRes.resolvedCutouts || []).map((c, idx) => ({
    id: c.id || `p3d-cut-${idx}`,
    label: c.label || `Cutout #${idx + 1}`,
    shape: c.shape,
    cx: Number((originX + c.cx).toFixed(2)),
    cz: Number((originZ + c.cz).toFixed(2)),
    widthX: Number(Math.max(0.3, c.openX2 - c.openX1).toFixed(2)),
    depthZ: Number(Math.max(0.3, c.openZ2 - c.openZ1).toFixed(2)),
    diameter: Number(Math.max(0.3, c.radius * 2).toFixed(2)),
    includeGuardrails: c.includeGuardrails,
    equipmentHeightMeters: c.equipmentHeightMeters || 2.5,
  }));

  const stairEdgeIndex = hasCustomDrawn
    ? p3d.drawnTopFrame?.stairEdgeIndex ?? 1
    : p3d.stairPlacement === 'rear_side'
    ? 0
    : p3d.stairPlacement === 'right_end'
    ? 1
    : p3d.stairPlacement === 'front_side'
    ? 2
    : 3;

  const enabledMasses = (p3d.remoteMasses && p3d.remoteMasses.length > 0 ? p3d.remoteMasses : [p3d.remoteMass]).filter(
    (m) => m && m.enabled && m.massKg > 0
  );
  const equipmentPointLoadKg = enabledMasses.reduce((s, m) => s + m.massKg, 0);
  const eqTarget = enabledMasses[0];
  const equipmentLoadPosition = eqTarget
    ? {
        x: Number((originX + Math.min(Lx, Math.max(0, eqTarget.positionXMeters))).toFixed(2)),
        z: Number((originZ + Math.min(Dz, Math.max(0, eqTarget.positionZMeters))).toFixed(2)),
      }
    : {
        x: Number((originX + Lx * 0.5).toFixed(2)),
        z: Number((originZ + Dz * 0.5).toFixed(2)),
      };

  const crossBeamSectionId =
    p3d.topFrameBoxSupports?.zSupports?.sectionId ||
    p3d.topFrameBoxSupports?.xSupports?.sectionId ||
    p3d.topFrameBoxSupports?.boxSectionId ||
    'shs-100-100-5-304l';

  const maxBay =
    p3d.supportSpacingMode === 'by_support_distance'
      ? Math.max(1.0, p3d.supportDistanceMeters || 2.5)
      : Math.max(1.2, p3dRes.effectiveBeamSpanMeters || 2.8);

  return {
    perimeterPoints,
    crossMembers,
    cutouts,
    stairEdgeIndex,
    hasGenerated3D: true,
    platformHeightMeters: p3d.platformHeightMeters,
    numberOfStories: Math.max(1, p3d.numberOfStories || 1),
    maxBeamBayWithoutLegMeters: Number(maxBay.toFixed(2)),
    steelGrade: p3d.steelGrade,
    useCustomMaterial: p3d.useCustomMaterial,
    customMaterial: { ...p3d.customMaterial },
    perimeterBeamSectionId: p3d.perimeterBeamSectionId,
    crossBeamSectionId,
    columnSectionId: p3d.columnSectionId,
    verticalSupportSpec: p3d.verticalSupportSpec ? { ...p3d.verticalSupportSpec } : undefined,
    deckPlateMassKgPerM2: p3d.deckPlateMassKgPerM2,
    numberOfPeople: p3d.numberOfPeople,
    massPerPersonKg: p3d.massPerPersonKg,
    extraUniformLiveLoadKnPerM2: p3d.extraUniformLiveLoadKnPerM2,
    equipmentPointLoadKg,
    equipmentLoadPosition,
    includeHandrails: p3d.includeHandrails,
    handrailHeightMeters: p3d.handrailHeightMeters,
    stairWidthMeters: p3d.stairWidthMeters,
    stairAngleDeg: p3d.stairAngleDeg,
    stairMultiLevelMode: p3d.stairMultiLevelMode || 'wrap_around',
    stairWrapDirection: p3d.stairWrapDirection || 'ccw',
    stairServedStories: p3d.stairServedStories ? [...p3d.stairServedStories] : undefined,
    deflectionLimitRatio: p3d.deflectionLimitRatio,
    baseSupportType: p3d.baseSupportType,
    cornerCapacityKg: p3dRes.effectiveCornerCapacityKg || p3d.cornerCapacityKg,
    weldMapping: p3d.weldMapping
      ? {
          ...p3d.weldMapping,
          categorySpecs: { ...p3d.weldMapping.categorySpecs },
          jointOverrides: { ...p3d.weldMapping.jointOverrides },
          additionalWelds: p3d.weldMapping.additionalWelds
            ? p3d.weldMapping.additionalWelds.map((w) => ({ ...w }))
            : [],
        }
      : createDefaultWeldMappingConfig(p3d.steelGrade),
  };
}

/**
 * Apply a 2D drawn top frame (perimeter polygon, cross beams, cutouts, and stair edge)
 * directly back onto an AccessPlatform3DInputs object.
 */
export function applyDrawnTopFrameToPlatform3D(
  drawn: SketchPlatformInputs,
  prev: AccessPlatform3DInputs
): AccessPlatform3DInputs {
  const pts = drawn.perimeterPoints || [];
  if (pts.length < 3) return prev;

  const minX = Math.min(...pts.map((p) => p.x));
  const maxX = Math.max(...pts.map((p) => p.x));
  const minZ = Math.min(...pts.map((p) => p.z));
  const maxZ = Math.max(...pts.map((p) => p.z));
  const Lx = Math.max(0.8, Number((maxX - minX).toFixed(2)));
  const Dz = Math.max(0.8, Number((maxZ - minZ).toFixed(2)));

  // Extract near-X (longitudinal) & near-Z (transverse) drawn cross members
  const xPosList: number[] = [];
  const zPosList: number[] = [];
  (drawn.crossMembers || []).forEach((cm) => {
    const dx = Math.abs(cm.x2 - cm.x1);
    const dz = Math.abs(cm.z2 - cm.z1);
    if (dz <= 0.35 && dx > 0.2) {
      const zRel = Number((((cm.z1 + cm.z2) / 2) - minZ).toFixed(2));
      if (zRel > 0.08 && zRel < Dz - 0.08) xPosList.push(zRel);
    } else if (dx <= 0.35 && dz > 0.2) {
      const xRel = Number((((cm.x1 + cm.x2) / 2) - minX).toFixed(2));
      if (xRel > 0.08 && xRel < Lx - 0.08) zPosList.push(xRel);
    }
  });

  const dedupeSorted = (arr: number[]) =>
    arr
      .sort((a, b) => a - b)
      .filter((v, i, a) => i === 0 || Math.abs(v - a[i - 1]) > 0.06);

  const uniqueZStationsForX = dedupeSorted(xPosList);
  const uniqueXStationsForZ = dedupeSorted(zPosList);

  const prevBox = prev.topFrameBoxSupports || {
    placementMode: 'auto_grid' as const,
    orientation: 'transverse_z' as const,
    boxSectionId: 'shs-60-60-5-304l',
    autoSpacingMeters: 0.75,
    customPositionsMeters: [1.5],
  };

  const nextCutouts: PlatformCutoutConfig[] =
    (drawn.cutouts || []).length > 0
      ? drawn.cutouts.map((c, idx) => ({
          id: c.id || `drawn-cut-${idx}`,
          enabled: true,
          label: c.label || `Cutout #${idx + 1}`,
          shape: c.shape,
          widthXMeters: c.widthX,
          depthZMeters: c.depthZ,
          diameterMeters: c.diameter,
          centerXMeters: Number(Math.max(0.25, Math.min(Lx - 0.25, c.cx - minX)).toFixed(2)),
          centerZMeters: Number(Math.max(0.25, Math.min(Dz - 0.25, c.cz - minZ)).toFixed(2)),
          includeGuardrails: c.includeGuardrails,
          showEquipmentGhost: false,
          boxLegsAroundCutout: true,
          equipmentHeightMeters: 2.2,
          breachScope: 'all_stories',
          breachStoryLevel: 1,
        }))
      : prev.cutouts || [];

  // Map stairEdgeIndex to closest bounding edge
  const sIdx = Math.max(0, Math.min(pts.length - 1, drawn.stairEdgeIndex || 0));
  const sa = pts[sIdx];
  const sb = pts[(sIdx + 1) % pts.length];
  const smx = (sa.x + sb.x) / 2;
  const smz = (sa.z + sb.z) / 2;
  const distLeft = Math.abs(smx - minX);
  const distRight = Math.abs(smx - maxX);
  const distRear = Math.abs(smz - minZ);
  const distFront = Math.abs(smz - maxZ);
  const minDist = Math.min(distLeft, distRight, distRear, distFront);
  const stairPlacement: StairPlacement =
    minDist === distRight
      ? 'right_end'
      : minDist === distLeft
      ? 'left_end'
      : minDist === distRear
      ? 'rear_side'
      : 'front_side';

  return {
    ...prev,
    platformLengthMeters: Lx,
    platformDepthMeters: Dz,
    numberOfStories: drawn.numberOfStories,
    stairPlacement,
    stairMultiLevelMode: drawn.stairMultiLevelMode || prev.stairMultiLevelMode || 'wrap_around',
    stairWrapDirection: drawn.stairWrapDirection || prev.stairWrapDirection || 'ccw',
    stairServedStories: drawn.stairServedStories ? [...drawn.stairServedStories] : prev.stairServedStories,
    cutouts: nextCutouts,
    cutout: nextCutouts[0] || prev.cutout,
    topFrameBoxSupports: {
      ...prevBox,
      zSupports: {
        ...(prevBox.zSupports || {
          enabled: true,
          placementMode: 'auto_grid',
          sectionId: prevBox.boxSectionId,
          autoSpacingMeters: 0.75,
          customPositionsMeters: [1.5],
        }),
        enabled: uniqueXStationsForZ.length > 0 ? true : prevBox.zSupports?.enabled ?? true,
        placementMode:
          uniqueXStationsForZ.length > 0
            ? 'custom_positions'
            : prevBox.zSupports?.placementMode || 'auto_grid',
        customPositionsMeters:
          uniqueXStationsForZ.length > 0
            ? uniqueXStationsForZ
            : prevBox.zSupports?.customPositionsMeters || [Number((Lx / 2).toFixed(2))],
      },
      xSupports: {
        ...(prevBox.xSupports || {
          enabled: false,
          placementMode: 'auto_grid',
          sectionId: prevBox.boxSectionId,
          autoSpacingMeters: 0.85,
          customPositionsMeters: [1.25],
        }),
        enabled: uniqueZStationsForX.length > 0 ? true : prevBox.xSupports?.enabled ?? false,
        placementMode:
          uniqueZStationsForX.length > 0
            ? 'custom_positions'
            : prevBox.xSupports?.placementMode || 'auto_grid',
        customPositionsMeters:
          uniqueZStationsForX.length > 0
            ? uniqueZStationsForX
            : prevBox.xSupports?.customPositionsMeters || [Number((Dz / 2).toFixed(2))],
      },
    },
    drawnTopFrame: {
      enabled: true,
      perimeterPoints: pts.map((p) => ({ ...p })),
      crossMembers: (drawn.crossMembers || []).map((c) => ({ ...c })),
      stairEdgeIndex: sIdx,
    },
  };
}
