import {
  SteelGrade,
  WeldCategorySpec,
  WeldHeatNode,
  WeldJointCategory,
  WeldMappingConfig,
  WeldNdtMethod,
  WeldPatternType,
  WeldProcessCode,
  WeldProcurementSummaryRow,
  WeldProcurementTotals,
  WeldSymbolType,
} from '../types';

export const WELD_PROCESS_OPTIONS: {
  id: WeldProcessCode;
  code: string;
  label: string;
  shortLabel: string;
  colorHex: string;
}[] = [
  { id: '135_MIG_MAG', code: '135', label: '135 — MIG / MAG (GMAW)', shortLabel: '135 MIG', colorHex: '#0284c7' },
  { id: '141_TIG_GTAW', code: '141', label: '141 — TIG (GTAW)', shortLabel: '141 TIG', colorHex: '#10b981' },
  { id: '136_FCAW', code: '136', label: '136 — Flux-Cored (FCAW)', shortLabel: '136 FCAW', colorHex: '#f59e0b' },
  { id: '111_MMA_STICK', code: '111', label: '111 — Manual Metal Arc (MMA)', shortLabel: '111 MMA', colorHex: '#8b5cf6' },
];

export const FILLER_GRADE_OPTIONS: {
  id: string;
  label: string;
  compatibleGrades: string;
}[] = [
  { id: 'ER308LSi', label: 'ER308LSi (EN ISO 14343-A G 19 9 L Si)', compatibleGrades: '304 / 304L' },
  { id: 'ER316LSi', label: 'ER316LSi (EN ISO 14343-A G 19 12 3 L Si)', compatibleGrades: '316 / 316L' },
  { id: 'ER2209', label: 'ER2209 (EN ISO 14343-A G 22 9 3 N L)', compatibleGrades: 'Duplex 2205' },
  { id: 'ER70S-6', label: 'ER70S-6 / G42 (EN ISO 14341-A G 42 4 M)', compatibleGrades: 'S275 / S355' },
  { id: 'ER4043', label: 'ER4043 / AlSi5 (EN ISO 18273)', compatibleGrades: 'Aluminium 6082' },
];

export const WELD_PATTERN_OPTIONS: {
  id: WeldPatternType;
  label: string;
  symbol: string;
}[] = [
  { id: 'continuous_fillet', label: 'Continuous Fillet Weld', symbol: 'FW' },
  { id: 'staggered_intermittent', label: 'Staggered Intermittent Fillet', symbol: 'IFW' },
  { id: 'full_pen_butt', label: 'Full Penetration Butt Weld', symbol: 'FPBW' },
];

export const WELD_SYMBOL_OPTIONS: {
  id: WeldSymbolType;
  label: string;
  shortLabel: string;
  glyph: string;
  isoRef: string;
}[] = [
  { id: 'fillet', label: 'Fillet Weld (ISO 2553)', shortLabel: 'Fillet', glyph: '△', isoRef: 'ISO 2553-1 No.3' },
  { id: 'double_fillet', label: 'Double-Sided Fillet Weld', shortLabel: 'Dbl Fillet', glyph: '△/△', isoRef: 'ISO 2553-1 No.3×2' },
  { id: 'all_around_fillet', label: 'Weld All-Around Fillet (○)', shortLabel: 'All-Around', glyph: '○ △', isoRef: 'ISO 2553 Cl.6.2' },
  { id: 'stitch_fillet', label: 'Staggered Intermittent Fillet', shortLabel: 'Stitch', glyph: '△ n×l(e)', isoRef: 'ISO 2553 Table 3' },
  { id: 'single_bevel_butt', label: 'Single-Bevel / V-Butt Weld', shortLabel: 'V-Butt', glyph: '▽', isoRef: 'ISO 2553-1 No.1' },
  { id: 'square_butt', label: 'Square Butt Weld', shortLabel: 'Sq Butt', glyph: '||', isoRef: 'ISO 2553-1 No.2' },
  { id: 'plug_slot', label: 'Plug / Slot Weld', shortLabel: 'Slot', glyph: '⊔', isoRef: 'ISO 2553-1 No.6' },
];

export const WELD_NDT_OPTIONS: {
  id: WeldNdtMethod;
  label: string;
  shortLabel: string;
}[] = [
  { id: 'VT_100', label: 'VT 100% (Visual Inspection)', shortLabel: 'VT 100%' },
  { id: 'DPI_PT', label: 'DPI / PT (Dye Penetrant)', shortLabel: 'DPI / PT' },
  { id: 'MPI', label: 'MPI (Magnetic Particle)', shortLabel: 'MPI' },
  { id: 'UT_RT', label: 'UT / RT (Ultrasonic / Radiographic)', shortLabel: 'UT / RT' },
];

export const WELD_CATEGORY_META: Record<
  WeldJointCategory,
  { label: string; shortLabel: string; colorHex: string; defaultThroatMm: number }
> = {
  beam_to_leg: {
    label: 'Beam-to-Leg Junction',
    shortLabel: 'Beam-Leg',
    colorHex: '#2563eb',
    defaultThroatMm: 5,
  },
  baseplate_collar: {
    label: 'Baseplate Collar',
    shortLabel: 'Baseplate',
    colorHex: '#0d9488',
    defaultThroatMm: 5,
  },
  x_support_joint: {
    label: 'Longitudinal X-Support',
    shortLabel: 'X-Support',
    colorHex: '#0891b2',
    defaultThroatMm: 4,
  },
  z_support_joint: {
    label: 'Transverse Z-Support',
    shortLabel: 'Z-Support',
    colorHex: '#6366f1',
    defaultThroatMm: 4,
  },
  cutout_frame: {
    label: 'Cutout Box Framing',
    shortLabel: 'Cutout',
    colorHex: '#d97706',
    defaultThroatMm: 4.5,
  },
  flange_splice: {
    label: 'Bolted Flange Splice',
    shortLabel: 'Flange',
    colorHex: '#e11d48',
    defaultThroatMm: 5,
  },
  stair_landing: {
    label: 'Stair / Landing Header',
    shortLabel: 'Stair',
    colorHex: '#7c3aed',
    defaultThroatMm: 5,
  },
};

export function getRecommendedFillerForSteel(steelGrade: SteelGrade): string {
  if (steelGrade === '316' || steelGrade === '316L') return 'ER316LSi';
  if (steelGrade === '304' || steelGrade === '304L') return 'ER308LSi';
  return 'ER70S-6';
}

export function createDefaultWeldMappingConfig(
  steelGrade: SteelGrade = '304L'
): WeldMappingConfig {
  const isStainless =
    steelGrade === '304L' ||
    steelGrade === '316L' ||
    steelGrade === '304' ||
    steelGrade === '316';
  const defaultProcess: WeldProcessCode = isStainless ? '141_TIG_GTAW' : '135_MIG_MAG';
  const defaultNdt: WeldNdtMethod =
    steelGrade === '304L' || steelGrade === '316L' ? 'DPI_PT' : 'VT_100';

  return {
    enabled: true,
    showWeldSymbols: true,
    defaultSymbol: 'fillet',
    defaultProcess,
    fillerGrade: getRecommendedFillerForSteel(steelGrade),
    defaultNdt,
    colorMode: 'utilization_heat',
    categorySpecs: {
      beam_to_leg: {
        throatMm: 5,
        pattern: 'continuous_fillet',
        process: defaultProcess,
        ndt: defaultNdt,
        weldSymbol: 'all_around_fillet',
      },
      baseplate_collar: {
        throatMm: 5,
        pattern: 'continuous_fillet',
        process: defaultProcess,
        ndt: defaultNdt,
        weldSymbol: 'all_around_fillet',
      },
      x_support_joint: {
        throatMm: 4,
        pattern: 'continuous_fillet',
        process: defaultProcess,
        ndt: 'VT_100',
        weldSymbol: 'fillet',
      },
      z_support_joint: {
        throatMm: 4,
        pattern: 'continuous_fillet',
        process: defaultProcess,
        ndt: 'VT_100',
        weldSymbol: 'fillet',
      },
      cutout_frame: {
        throatMm: 4.5,
        pattern: 'continuous_fillet',
        process: defaultProcess,
        ndt: defaultNdt,
        weldSymbol: 'double_fillet',
      },
      flange_splice: {
        throatMm: 5,
        pattern: 'continuous_fillet',
        process: defaultProcess,
        ndt: defaultNdt,
        weldSymbol: 'all_around_fillet',
      },
      stair_landing: {
        throatMm: 5,
        pattern: 'continuous_fillet',
        process: defaultProcess,
        ndt: defaultNdt,
        weldSymbol: 'fillet',
      },
    },
    jointOverrides: {},
    additionalWelds: [],
  };
}

export function getDefaultSymbolForPattern(
  pattern: WeldPatternType,
  category?: WeldJointCategory
): WeldSymbolType {
  if (pattern === 'staggered_intermittent') return 'stitch_fillet';
  if (pattern === 'full_pen_butt') return 'single_bevel_butt';
  if (category === 'baseplate_collar' || category === 'flange_splice' || category === 'beam_to_leg') {
    return 'all_around_fillet';
  }
  return 'fillet';
}

export function formatWeldSymbolCallout(node: WeldHeatNode): string {
  const sym = node.weldSymbol || getDefaultSymbolForPattern(node.pattern || 'continuous_fillet', node.category);
  const opt = WELD_SYMBOL_OPTIONS.find((s) => s.id === sym) || WELD_SYMBOL_OPTIONS[0];
  const aStr = `a${node.throatMm.toFixed(node.throatMm % 1 === 0 ? 0 : 1)}`;
  if (sym === 'stitch_fillet') {
    return `${opt.glyph.split(' ')[0]} ${aStr} (${Math.round((node.effectiveRatio ?? 0.33) * 100)}%)`;
  }
  if (sym === 'single_bevel_butt' || sym === 'square_butt') {
    return `${opt.glyph} ${node.throatMm.toFixed(1)}mm`;
  }
  return `${opt.glyph} ${aStr}`;
}

export function calculateNodeWeldVolumeCm3(
  throatMm: number,
  weldLengthMm: number,
  pattern: WeldPatternType,
  weldSymbol: WeldSymbolType,
  effectiveRatio: number
): number {
  const effLenMm = Math.max(0, weldLengthMm) * Math.max(0.15, Math.min(1, effectiveRatio));
  // Theoretical throat triangle area for fillet weld is a^2 (since leg s = a * sqrt(2) => 0.5*s^2 = a^2),
  // plus ~8% weld reinforcement crown factor.
  let crossSectionMm2 = 1.08 * throatMm * throatMm;
  if (weldSymbol === 'double_fillet') {
    crossSectionMm2 = 2.0 * 1.08 * throatMm * throatMm;
  } else if (pattern === 'full_pen_butt' || weldSymbol === 'single_bevel_butt' || weldSymbol === 'square_butt') {
    crossSectionMm2 = 1.35 * throatMm * throatMm;
  } else if (weldSymbol === 'plug_slot') {
    crossSectionMm2 = 1.6 * throatMm * throatMm;
  }
  return Number(((crossSectionMm2 * effLenMm) / 1000).toFixed(2));
}

export function createWeldSymbolTagCanvas(
  node: WeldHeatNode,
  showSymbols: boolean,
  isSelected: boolean,
  accentHex: string
): HTMLCanvasElement {
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 96;
  const ctx = canvas.getContext('2d');
  if (!ctx) return canvas;

  ctx.clearRect(0, 0, canvas.width, canvas.height);

  // Dark pill card with crisp border
  const bg = isSelected ? '#1e293b' : 'rgba(15, 23, 42, 0.92)';
  const border = isSelected ? '#ffffff' : accentHex;

  ctx.fillStyle = bg;
  ctx.strokeStyle = border;
  ctx.lineWidth = isSelected ? 4 : 3;
  ctx.beginPath();
  ctx.roundRect(6, 6, 244, 72, 12);
  ctx.fill();
  ctx.stroke();

  // Pointer stem at bottom center
  ctx.fillStyle = border;
  ctx.beginPath();
  ctx.moveTo(120, 78);
  ctx.lineTo(136, 78);
  ctx.lineTo(128, 94);
  ctx.closePath();
  ctx.fill();

  const code = node.weldCode || 'W';
  ctx.fillStyle = accentHex;
  ctx.font = 'bold 20px ui-monospace, SFMono-Regular, Menlo, monospace';
  ctx.fillText(code, 16, 34);

  if (!showSymbols) {
    ctx.fillStyle = '#f8fafc';
    ctx.font = 'bold 18px ui-monospace, SFMono-Regular, Menlo, monospace';
    ctx.fillText(`a${node.throatMm.toFixed(1)} · ${Math.round(node.utilization * 100)}%`, 78, 34);
    ctx.fillStyle = '#cbd5e1';
    ctx.font = '600 14px system-ui, -apple-system, sans-serif';
    const shortLbl = (node.label || '').slice(0, 26);
    ctx.fillText(shortLbl, 16, 62);
    return canvas;
  }

  // ISO 2553 reference line + geometric weld symbol drawn vectorially
  const sym = node.weldSymbol || getDefaultSymbolForPattern(node.pattern || 'continuous_fillet', node.category);
  const rx = 86;
  const ry = 46;

  // Leader elbow + reference line
  ctx.strokeStyle = '#f8fafc';
  ctx.lineWidth = 2.5;
  ctx.beginPath();
  ctx.moveTo(74, 58);
  ctx.lineTo(rx, ry);
  ctx.lineTo(202, ry);
  ctx.stroke();

  // All-around circle if applicable
  if (sym === 'all_around_fillet') {
    ctx.beginPath();
    ctx.arc(rx, ry, 7, 0, Math.PI * 2);
    ctx.strokeStyle = '#38bdf8';
    ctx.lineWidth = 2.5;
    ctx.stroke();
    ctx.strokeStyle = '#f8fafc';
  }

  // Geometric symbol on reference line
  const sx = rx + 26;
  ctx.strokeStyle = '#fbbf24';
  ctx.lineWidth = 2.5;
  if (sym === 'fillet' || sym === 'all_around_fillet' || sym === 'stitch_fillet') {
    ctx.beginPath();
    ctx.moveTo(sx, ry);
    ctx.lineTo(sx, ry - 20);
    ctx.lineTo(sx + 20, ry);
    ctx.closePath();
    ctx.stroke();
  } else if (sym === 'double_fillet') {
    ctx.beginPath();
    ctx.moveTo(sx, ry);
    ctx.lineTo(sx, ry - 18);
    ctx.lineTo(sx + 18, ry);
    ctx.moveTo(sx, ry);
    ctx.lineTo(sx, ry + 18);
    ctx.lineTo(sx + 18, ry);
    ctx.stroke();
  } else if (sym === 'single_bevel_butt') {
    ctx.beginPath();
    ctx.moveTo(sx + 2, ry - 18);
    ctx.lineTo(sx + 11, ry);
    ctx.lineTo(sx + 20, ry - 18);
    ctx.stroke();
  } else if (sym === 'square_butt') {
    ctx.beginPath();
    ctx.moveTo(sx + 6, ry - 18);
    ctx.lineTo(sx + 6, ry);
    ctx.moveTo(sx + 14, ry - 18);
    ctx.lineTo(sx + 14, ry);
    ctx.stroke();
  } else {
    ctx.strokeRect(sx + 2, ry - 16, 18, 16);
  }

  // Throat a + stitch text right beside symbol
  ctx.fillStyle = '#fde68a';
  ctx.font = 'bold 19px ui-monospace, SFMono-Regular, Menlo, monospace';
  const aTxt = `a${node.throatMm.toFixed(node.throatMm % 1 === 0 ? 0 : 1)}`;
  ctx.fillText(aTxt, sx + 26, ry - 6);

  // Process / length subline
  ctx.fillStyle = '#cbd5e1';
  ctx.font = '600 13px ui-monospace, SFMono-Regular, Menlo, monospace';
  const proc = (node.process || '141_TIG_GTAW').split('_')[0];
  ctx.fillText(`ISO ${proc} · L=${Math.round(node.weldLengthMm)}mm`, 88, 67);

  return canvas;
}

export function getWeldMapColorHex(
  node: WeldHeatNode,
  colorMode: WeldMappingConfig['colorMode'] = 'utilization_heat'
): string {
  if (colorMode === 'process') {
    const found = WELD_PROCESS_OPTIONS.find((p) => p.id === node.process);
    return found ? found.colorHex : '#0284c7';
  }
  if (colorMode === 'category') {
    return WELD_CATEGORY_META[node.category]?.colorHex || '#0284c7';
  }
  if (colorMode === 'throat_size') {
    const a = node.throatMm || 4;
    if (a < 4) return '#06b6d4';
    if (a < 5) return '#10b981';
    if (a < 6.5) return '#f59e0b';
    return '#e11d48';
  }
  // utilization_heat
  const u = Math.max(0, node.utilization || 0);
  if (u <= 0.25) return '#0284c7';
  if (u <= 0.55) return '#10b981';
  if (u <= 0.8) return '#f59e0b';
  if (u <= 1.0) return '#f97316';
  return '#ef4444';
}

export function applyWeldMappingToNodes(
  rawNodes: WeldHeatNode[],
  config?: WeldMappingConfig,
  fallbackFiller: string = 'ER308LSi'
): {
  nodes: WeldHeatNode[];
  maxWeldUtilization: number;
  avgWeldUtilization: number;
  criticalWeldLabel: string;
  isWeldPass: boolean;
} {
  const defaultProcess: WeldProcessCode = config?.defaultProcess || '141_TIG_GTAW';
  const fillerGrade = config?.fillerGrade || fallbackFiller;
  const defaultNdt: WeldNdtMethod = config?.defaultNdt || 'VT_100';
  const baseResistance = rawNodes[0]?.resistanceMpa || 230;

  const customRawNodes: WeldHeatNode[] = (config?.additionalWelds || []).map((aw) => {
    const throat = Math.max(2, Math.min(20, aw.throatMm || 5));
    const length = Math.max(20, aw.weldLengthMm || 250);
    const demand = Math.max(0.5, aw.demandKn ?? 6.0);
    const stress = (demand * 1000) / Math.max(1, throat * length);
    const util = baseResistance > 0 ? stress / baseResistance : 0.1;
    return {
      id: aw.id,
      label: aw.label || 'Additional Custom Weld',
      category: aw.category || 'beam_to_leg',
      x: aw.x,
      y: aw.y,
      z: aw.z,
      weldLengthMm: length,
      throatMm: throat,
      pattern: aw.pattern,
      process: aw.process,
      ndt: aw.ndt,
      weldSymbol: aw.weldSymbol,
      note: aw.note,
      isCustomAdded: true,
      demandKn: Number(demand.toFixed(1)),
      stressMpa: Number(stress.toFixed(1)),
      resistanceMpa: baseResistance,
      utilization: Number(util.toFixed(3)),
    };
  });

  const combinedRawNodes = [...rawNodes, ...customRawNodes];

  const mappedNodes: WeldHeatNode[] = combinedRawNodes.map((node, idx) => {
    const weldCode = `W-${String(idx + 1).padStart(2, '0')}`;
    const catSpec: Partial<WeldCategorySpec> = config?.categorySpecs?.[node.category] || {};
    const jointOvr = config?.jointOverrides?.[node.id];

    const baseThroat = Math.max(2, node.throatMm || 4);
    const targetThroat = Math.max(
      2,
      Math.min(
        20,
        jointOvr?.throatMm ?? (node.isCustomAdded ? node.throatMm : catSpec.throatMm) ?? baseThroat
      )
    );
    const targetLengthMm = Math.max(
      20,
      jointOvr?.weldLengthMm ?? node.weldLengthMm ?? 200
    );
    const pattern: WeldPatternType =
      jointOvr?.pattern ?? node.pattern ?? catSpec.pattern ?? 'continuous_fillet';
    const process: WeldProcessCode =
      jointOvr?.process ?? node.process ?? catSpec.process ?? defaultProcess;
    const ndt: WeldNdtMethod = jointOvr?.ndt ?? node.ndt ?? catSpec.ndt ?? defaultNdt;
    const weldSymbol: WeldSymbolType =
      jointOvr?.weldSymbol ??
      node.weldSymbol ??
      catSpec.weldSymbol ??
      config?.defaultSymbol ??
      getDefaultSymbolForPattern(pattern, node.category);

    let effectiveRatio = 1.0;
    if (pattern === 'staggered_intermittent') {
      const stitch = Math.max(20, jointOvr?.stitchLengthMm ?? catSpec.stitchLengthMm ?? 50);
      const pitch = Math.max(stitch + 10, jointOvr?.pitchMm ?? catSpec.pitchMm ?? 150);
      effectiveRatio = Math.max(0.2, Math.min(1.0, stitch / pitch));
    }

    const baseLen = Math.max(20, node.weldLengthMm || 200);
    const lengthScale = baseLen / targetLengthMm;
    const throatScale = baseThroat / targetThroat;
    const patternFactor = pattern === 'full_pen_butt' ? 0.72 : 1 / effectiveRatio;
    const adjStress = node.stressMpa * throatScale * lengthScale * patternFactor;
    const adjUtil = node.resistanceMpa > 0 ? adjStress / node.resistanceMpa : node.utilization;
    const volumeCm3 = calculateNodeWeldVolumeCm3(
      targetThroat,
      targetLengthMm,
      pattern,
      weldSymbol,
      effectiveRatio
    );

    return {
      ...node,
      weldCode,
      weldLengthMm: Math.round(targetLengthMm),
      throatMm: Number(targetThroat.toFixed(1)),
      legSizeMm: Number((targetThroat * Math.SQRT2).toFixed(1)),
      pattern,
      process,
      fillerGrade,
      ndt,
      weldSymbol,
      effectiveRatio: Number(effectiveRatio.toFixed(2)),
      volumeCm3,
      note: jointOvr?.note ?? node.note,
      isOverridden: Boolean(
        jointOvr &&
          (jointOvr.throatMm !== undefined ||
            jointOvr.weldLengthMm !== undefined ||
            jointOvr.pattern !== undefined ||
            jointOvr.process !== undefined ||
            jointOvr.ndt !== undefined ||
            jointOvr.weldSymbol !== undefined ||
            (jointOvr.note && jointOvr.note.trim().length > 0))
      ),
      stressMpa: Number(adjStress.toFixed(1)),
      utilization: Number(adjUtil.toFixed(3)),
    };
  });

  let maxWeldUtilization = 0;
  let sumWeldUtil = 0;
  let criticalWeldLabel = mappedNodes[0]?.label || 'Beam-to-Leg Junction';

  for (const wn of mappedNodes) {
    sumWeldUtil += wn.utilization;
    if (wn.utilization > maxWeldUtilization) {
      maxWeldUtilization = wn.utilization;
      criticalWeldLabel = wn.weldCode ? `${wn.weldCode} · ${wn.label}` : wn.label;
    }
  }

  const avgWeldUtilization = mappedNodes.length > 0 ? sumWeldUtil / mappedNodes.length : 0;
  return {
    nodes: mappedNodes,
    maxWeldUtilization: Number(maxWeldUtilization.toFixed(3)),
    avgWeldUtilization: Number(avgWeldUtilization.toFixed(3)),
    criticalWeldLabel,
    isWeldPass: maxWeldUtilization <= 1.0,
  };
}

export function calculateWeldProcurementSummary(
  nodes: WeldHeatNode[],
  steelGrade: SteelGrade,
  fallbackFiller: string = 'ER308LSi'
): WeldProcurementTotals {
  const isStainless =
    steelGrade === '304' ||
    steelGrade === '304L' ||
    steelGrade === '316' ||
    steelGrade === '316L';
  const densityGPerCm3 = isStainless ? 7.9 : 7.85;
  const procurementWasteFactor = 1.15; // 15% stub, start/stop & spatter allowance

  const groupMap = new Map<string, WeldProcurementSummaryRow>();

  for (const n of nodes) {
    const proc = WELD_PROCESS_OPTIONS.find((p) => p.id === n.process)?.shortLabel || '141 TIG';
    const pat = WELD_PATTERN_OPTIONS.find((p) => p.id === n.pattern)?.symbol || 'FW';
    const sym = n.weldSymbol || getDefaultSymbolForPattern(n.pattern || 'continuous_fillet', n.category);
    const symOpt = WELD_SYMBOL_OPTIONS.find((s) => s.id === sym) || WELD_SYMBOL_OPTIONS[0];
    const filler = n.fillerGrade || fallbackFiller;
    const throat = Number((n.throatMm || 4).toFixed(1));
    const key = `${n.category}__${proc}__${filler}__${pat}__${sym}__${throat}`;

    const nomM = (n.weldLengthMm || 0) / 1000;
    const effM = nomM * (n.effectiveRatio ?? 1);
    const volCm3 =
      n.volumeCm3 ??
      calculateNodeWeldVolumeCm3(
        throat,
        n.weldLengthMm || 0,
        n.pattern || 'continuous_fillet',
        sym,
        n.effectiveRatio ?? 1
      );
    const massKg = (volCm3 * densityGPerCm3 * procurementWasteFactor) / 1000;

    const existing = groupMap.get(key);
    if (existing) {
      existing.jointCount += 1;
      existing.nominalLengthMeters += nomM;
      existing.effectiveLengthMeters += effM;
      existing.volumeCm3 += volCm3;
      existing.fillerMassKg += massKg;
    } else {
      groupMap.set(key, {
        key,
        category: n.category,
        categoryLabel: WELD_CATEGORY_META[n.category]?.label || n.category,
        processLabel: proc,
        fillerGrade: filler,
        patternLabel: pat,
        weldSymbol: sym,
        symbolGlyph: symOpt.glyph,
        throatMm: throat,
        legSizeMm: Number((throat * Math.SQRT2).toFixed(1)),
        jointCount: 1,
        nominalLengthMeters: nomM,
        effectiveLengthMeters: effM,
        volumeCm3: volCm3,
        fillerMassKg: massKg,
      });
    }
  }

  const rows = Array.from(groupMap.values()).map((r) => ({
    ...r,
    nominalLengthMeters: Number(r.nominalLengthMeters.toFixed(2)),
    effectiveLengthMeters: Number(r.effectiveLengthMeters.toFixed(2)),
    volumeCm3: Number(r.volumeCm3.toFixed(2)),
    fillerMassKg: Number(r.fillerMassKg.toFixed(3)),
  }));

  const totalNominalLengthMeters = Number(
    rows.reduce((s, r) => s + r.nominalLengthMeters, 0).toFixed(2)
  );
  const totalEffectiveLengthMeters = Number(
    rows.reduce((s, r) => s + r.effectiveLengthMeters, 0).toFixed(2)
  );
  const totalVolumeCm3 = Number(rows.reduce((s, r) => s + r.volumeCm3, 0).toFixed(2));
  const totalFillerMassKg = Number(rows.reduce((s, r) => s + r.fillerMassKg, 0).toFixed(3));

  return {
    totalJoints: nodes.length,
    totalNominalLengthMeters,
    totalEffectiveLengthMeters,
    totalVolumeCm3,
    totalVolumeMm3: Math.round(totalVolumeCm3 * 1000),
    totalFillerMassKg,
    recommendedSpoolCount15kg: Math.max(1, Math.ceil(totalFillerMassKg / 15)),
    rows,
  };
}

export function buildWeldMapAndProcurementCsv(
  nodes: WeldHeatNode[],
  procurement: WeldProcurementTotals,
  steelGrade: SteelGrade,
  fillerGrade: string
): string {
  const esc = (v: string | number) => `"${String(v ?? '').replace(/"/g, '""')}"`;

  const lines: string[] = [];
  lines.push(`"SYSPAL WELD PROCUREMENT SUMMARY & WELD MAP SCHEDULE (${steelGrade} / ${fillerGrade})"`);
  lines.push('');
  lines.push('"SECTION 1: MATERIAL PROCUREMENT SUMMARY TABLE"');
  lines.push(
    [
      'Category',
      'Process',
      'Filler Grade',
      'Pattern',
      'ISO 2553 Symbol',
      'Throat a (mm)',
      'Leg s (mm)',
      'Joint Count',
      'Nominal Length (m)',
      'Effective Length (m)',
      'Deposited Volume (cm3)',
      'Filler Mass incl 15% Allowance (kg)',
    ].join(',')
  );

  for (const r of procurement.rows) {
    lines.push(
      [
        esc(r.categoryLabel),
        esc(r.processLabel),
        esc(r.fillerGrade),
        esc(r.patternLabel),
        esc(r.symbolGlyph),
        r.throatMm.toFixed(1),
        r.legSizeMm.toFixed(1),
        String(r.jointCount),
        r.nominalLengthMeters.toFixed(2),
        r.effectiveLengthMeters.toFixed(2),
        r.volumeCm3.toFixed(2),
        r.fillerMassKg.toFixed(3),
      ].join(',')
    );
  }

  lines.push(
    [
      '"TOTAL PROCUREMENT"',
      '""',
      esc(fillerGrade),
      '""',
      '""',
      '""',
      '""',
      String(procurement.totalJoints),
      procurement.totalNominalLengthMeters.toFixed(2),
      procurement.totalEffectiveLengthMeters.toFixed(2),
      procurement.totalVolumeCm3.toFixed(2),
      procurement.totalFillerMassKg.toFixed(3),
    ].join(',')
  );

  lines.push('');
  lines.push('"SECTION 2: JOINT-BY-JOINT WELD MAP SCHEDULE"');
  lines.push(
    [
      'Weld ID',
      'Joint Location',
      'Source',
      'Category',
      'X (m)',
      'Y (m)',
      'Z (m)',
      'ISO 2553 Symbol',
      'Process (ISO 4063)',
      'Filler Grade',
      'Pattern',
      'Throat a (mm)',
      'Leg s (mm)',
      'Nominal Length (mm)',
      'Effective Ratio',
      'Volume (cm3)',
      'Demand (kN)',
      'Stress (MPa)',
      'Resistance fvw,d (MPa)',
      'Utilization (%)',
      'NDT Method',
      'Status',
      'Notes',
    ].join(',')
  );

  for (const n of nodes) {
    const symOpt =
      WELD_SYMBOL_OPTIONS.find((s) => s.id === n.weldSymbol) || WELD_SYMBOL_OPTIONS[0];
    lines.push(
      [
        esc(n.weldCode || n.id),
        esc(n.label),
        n.isCustomAdded ? 'Custom Added' : 'Auto Frame',
        esc(WELD_CATEGORY_META[n.category]?.label || n.category),
        n.x.toFixed(2),
        n.y.toFixed(2),
        n.z.toFixed(2),
        esc(formatWeldSymbolCallout(n) || symOpt.glyph),
        esc(WELD_PROCESS_OPTIONS.find((p) => p.id === n.process)?.shortLabel || n.process || ''),
        esc(n.fillerGrade || fillerGrade),
        esc(WELD_PATTERN_OPTIONS.find((p) => p.id === n.pattern)?.symbol || n.pattern || 'FW'),
        n.throatMm.toFixed(1),
        (n.legSizeMm ?? n.throatMm * Math.SQRT2).toFixed(1),
        String(n.weldLengthMm),
        (n.effectiveRatio ?? 1).toFixed(2),
        (n.volumeCm3 ?? 0).toFixed(2),
        n.demandKn.toFixed(1),
        n.stressMpa.toFixed(1),
        n.resistanceMpa.toFixed(1),
        (n.utilization * 100).toFixed(1),
        esc(WELD_NDT_OPTIONS.find((x) => x.id === n.ndt)?.shortLabel || n.ndt || 'VT 100%'),
        n.utilization <= 1.0 ? 'PASS' : 'FAIL',
        esc(n.note || ''),
      ].join(',')
    );
  }

  return lines.join('\n');
}
