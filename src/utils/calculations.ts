import {
  ConsequenceClass,
  ServiceCategory,
  ProductionCategory,
  ExecutionClass,
  StructuralInputs,
  StructuralResults,
  LiftingInputs,
  LiftingResults,
  DetailedWeldStressCheck,
  LiftingBeamCheckResults,
  SteelSection
} from '../types';
import { STEEL_GRADES, STANDARD_SECTIONS, SHACKLE_CATALOG } from '../data/steelSections';

export function determineExecutionClass(
  cc: ConsequenceClass,
  sc: ServiceCategory,
  pc: ProductionCategory
): { executionClass: ExecutionClass; rationale: string } {
  if (cc === 'CC1') {
    if (sc === 'SC1' && pc === 'PC1') {
      return { executionClass: 'EXC1', rationale: 'Low consequence (CC1), quasi-static service (SC1), and standard non-welded or simple steel (PC1).' };
    }
    return { executionClass: 'EXC2', rationale: 'Low consequence (CC1) with dynamic actions (SC2) or welded fabrication (PC2).' };
  }

  if (cc === 'CC2') {
    if (sc === 'SC1') {
      return { executionClass: 'EXC2', rationale: 'Medium consequence (CC2) and quasi-static service (SC1). Standard commercial/residential building baseline.' };
    }
    return { executionClass: 'EXC3', rationale: 'Medium consequence (CC2) with fatigue/dynamic service (SC2 e.g. crane girders, moving loads).' };
  }

  // CC3
  if (sc === 'SC2' && pc === 'PC2') {
    return { executionClass: 'EXC4', rationale: 'High consequence (CC3), high-cycle fatigue/dynamic service (SC2), and welded execution (PC2). Extreme quality tier.' };
  }
  return { executionClass: 'EXC3', rationale: 'High consequence (CC3) with standard service/production. Bridges, grandstands, public infrastructure.' };
}

export function calculateStructuralBeam(inputs: StructuralInputs, customSectionsList: SteelSection[] = []): StructuralResults {
  const allSections = [...STANDARD_SECTIONS, ...customSectionsList];
  const section: SteelSection =
    allSections.find(s => s.id === inputs.sectionId) ||
    inputs.customSection ||
    STANDARD_SECTIONS[0];

  const gradeInfo = STEEL_GRADES[inputs.steelGrade] || STEEL_GRADES.S355;
  // Yield strength reduction for thickness > 16mm per EN 10025-2 (carbon steels)
  let fy = gradeInfo.fy;
  if (!gradeInfo.isStainless) {
    if (section.flangeThickness > 16 && section.flangeThickness <= 40) {
      fy = Math.max(215, fy - 10);
    } else if (section.flangeThickness > 40) {
      fy = Math.max(205, fy - 20);
    }
  }

  const span = Math.max(0.1, inputs.spanMeters);
  const selfWeightKnPerM = inputs.includeSelfWeight ? (section.massPerMeter * 9.81) / 1000 : 0;

  // Derive Eurocode Dead Load Gk (from platform weight in kg) & Live Load Qk (from number of people)
  const pCfg = inputs.platformLoadConfig;
  const isPlatformMode = pCfg?.loadInputMode === 'platform_people';

  let platformDeadLoadKn = 0;
  let platformDeadLoadKnPerM = 0;
  let peopleLiveLoadKn = 0;
  let peopleLiveLoadKnPerM = 0;
  let effectiveDeadLoadGk = inputs.deadLoadGk;
  let effectiveLiveLoadQk = inputs.liveLoadQk;
  let effectivePointLoadFk = inputs.pointLoadFk;

  if (isPlatformMode && pCfg) {
    const beamShare = 1 / Math.max(1, pCfg.supportingBeamsCount || 1);
    const platformKgOnBeam = Math.max(0, pCfg.platformWeightKg || 0) * beamShare;
    platformDeadLoadKn = (platformKgOnBeam * 9.81) / 1000;
    platformDeadLoadKnPerM = platformDeadLoadKn / span;

    const peopleCount = Math.max(0, pCfg.numberOfPeople || 0);
    const personMassKg = Math.max(0, pCfg.massPerPersonKg || 100);
    const toolsKg = Math.max(0, pCfg.equipmentToolsAllowanceKg || 0);
    const totalLiveMassOnBeamKg = (peopleCount * personMassKg + toolsKg) * beamShare;
    peopleLiveLoadKn = (totalLiveMassOnBeamKg * 9.81) / 1000;

    if (pCfg.peopleLoadDistribution === 'grouped_point_load') {
      peopleLiveLoadKnPerM = 0;
      effectiveDeadLoadGk = platformDeadLoadKnPerM;
      effectiveLiveLoadQk = 0;
      effectivePointLoadFk = peopleLiveLoadKn + Math.max(0, inputs.pointLoadFk || 0);
    } else {
      peopleLiveLoadKnPerM = peopleLiveLoadKn / span;
      effectiveDeadLoadGk = platformDeadLoadKnPerM;
      effectiveLiveLoadQk = peopleLiveLoadKnPerM;
      effectivePointLoadFk = Math.max(0, inputs.pointLoadFk || 0);
    }
  } else {
    platformDeadLoadKn = inputs.deadLoadGk * span;
    platformDeadLoadKnPerM = inputs.deadLoadGk;
    peopleLiveLoadKn = inputs.liveLoadQk * span;
    peopleLiveLoadKnPerM = inputs.liveLoadQk;
  }

  // Eurocode EN 1990 ULS combination: 1.35 Gk + 1.50 Qk
  const totalDeadLoad = effectiveDeadLoadGk + selfWeightKnPerM;
  const factoredDeadLoad = 1.35 * totalDeadLoad;
  const factoredLiveLoad = 1.50 * effectiveLiveLoadQk;
  const totalUlsLoad = factoredDeadLoad + factoredLiveLoad; // kN/m
  const factoredPointLoad = 1.50 * effectivePointLoadFk; // kN

  // Eurocode SLS combination: 1.00 Gk + 1.00 Qk
  const totalSlsLoad = totalDeadLoad + effectiveLiveLoadQk;

  // Point load position (distance from left support A)
  const a = inputs.pointLoadPositionMeters !== undefined && inputs.pointLoadPositionMeters >= 0 && inputs.pointLoadPositionMeters <= span
    ? inputs.pointLoadPositionMeters
    : span / 2;
  const b = span - a;

  // Partial Area / Load Path Zone on Beam [x1, x2]
  const lp = inputs.loadPathConfig;
  const loadPathEnabled = !!lp?.enabled;
  const lpStartRaw = loadPathEnabled ? Math.max(0, Math.min(span, lp.startMeters)) : 0;
  const lpEndRaw = loadPathEnabled ? Math.max(lpStartRaw, Math.min(span, lp.endMeters)) : 0;
  const loadPathLoadedLengthMeters = loadPathEnabled ? Math.max(0.05, lpEndRaw - lpStartRaw) : 0;
  const lpX1 = lpStartRaw;
  const lpX2 = loadPathEnabled ? Math.min(span, lpStartRaw + loadPathLoadedLengthMeters) : 0;
  const actualLpLen = Math.max(0, lpX2 - lpX1);

  let loadPathPatchUdlKnPerM = 0;
  let loadPathTotalCharacteristicKn = 0;
  if (loadPathEnabled && actualLpLen > 0) {
    if (lp.inputMode === 'total_zone_load') {
      loadPathTotalCharacteristicKn = (Math.max(0, lp.directZoneMassKg || 0) * 9.81) / 1000;
      loadPathPatchUdlKnPerM = loadPathTotalCharacteristicKn / actualLpLen;
    } else {
      loadPathPatchUdlKnPerM = Math.max(0, lp.areaPressureKnPerM2 || 0) * Math.max(0, lp.tributaryWidthMeters || 0);
      loadPathTotalCharacteristicKn = loadPathPatchUdlKnPerM * actualLpLen;
    }
  }
  const lpGamma = lp?.loadCategory === 'dead_gk' ? 1.35 : 1.50;
  const loadPathFactoredPatchUdlKnPerM = loadPathPatchUdlKnPerM * lpGamma;
  const lpFactoredTotalKn = loadPathFactoredPatchUdlKnPerM * actualLpLen;
  const lpCentroidX = (lpX1 + lpX2) / 2;

  // Support Reactions at ULS (EN 1990 Eq. 6.10)
  const raUdl = (totalUlsLoad * span) / 2;
  const raPoint = span > 0 ? (factoredPointLoad * b) / span : 0;
  const raPatch = span > 0 && loadPathEnabled ? (lpFactoredTotalKn * (span - lpCentroidX)) / span : 0;
  const reactionRa = raUdl + raPoint + raPatch; // kN

  const rbUdl = (totalUlsLoad * span) / 2;
  const rbPoint = span > 0 ? (factoredPointLoad * a) / span : 0;
  const rbPatch = span > 0 && loadPathEnabled ? (lpFactoredTotalKn * lpCentroidX) / span : 0;
  const reactionRb = rbUdl + rbPoint + rbPatch; // kN

  const totalFactoredLoadKn = totalUlsLoad * span + factoredPointLoad + lpFactoredTotalKn;

  // Maximum design shear force Ved = max(|Ra|, |Rb|)
  const designShearForceVed = Math.max(reactionRa, reactionRb);

  // Exact Bending Moment Evaluation along span (superposition of UDL + Point Load + Partial Area Patch)
  const momentUlsAt = (x: number): number => {
    const mUdl = raUdl * x - 0.5 * totalUlsLoad * x * x;
    const mPoint = x <= a ? raPoint * x : raPoint * x - factoredPointLoad * (x - a);
    let mPatch = 0;
    if (loadPathEnabled && actualLpLen > 0) {
      if (x <= lpX1) {
        mPatch = raPatch * x;
      } else if (x <= lpX2) {
        mPatch = raPatch * x - 0.5 * loadPathFactoredPatchUdlKnPerM * Math.pow(x - lpX1, 2);
      } else {
        mPatch = raPatch * x - lpFactoredTotalKn * (x - lpCentroidX);
      }
    }
    return Math.max(0, mUdl + mPoint + mPatch);
  };

  let designBendingMomentMed = 0;
  let maxMomentPositionMeters = span / 2;
  const sampleCount = 240;
  const candidateXs: number[] = [];
  for (let i = 0; i <= sampleCount; i++) {
    candidateXs.push((i / sampleCount) * span);
  }
  candidateXs.push(a, span / 2, lpX1, lpX2, lpCentroidX);
  for (const x of candidateXs) {
    const mVal = momentUlsAt(x);
    if (mVal > designBendingMomentMed) {
      designBendingMomentMed = mVal;
      maxMomentPositionMeters = x;
    }
  }

  // Eurocode EN 1993-1-1 Partial Safety Factors (gamma_M0, gamma_M1, gamma_M2)
  const psf = inputs.partialSafetyFactors;
  const gammaM0 = Math.max(0.5, psf?.gammaM0 ?? 1.00);
  const gammaM1 = Math.max(0.5, psf?.gammaM1 ?? 1.00);
  const gammaM2 = Math.max(0.5, psf?.gammaM2 ?? 1.25);
  const isCustomSafetyFactorsActive = !!psf?.isCustomOverride;

  // Cross-section yielding plastic moment resistance: Mc,Rd = (Wpl,y * fy) / gammaM0
  // Wpl,y in cm3 -> Wpl,y * 10^3 mm3 * fy N/mm2 * 10^-6 = Wpl,y * fy * 1e-3 kNm
  const plasticMomentResistanceMcRd = (section.plasticSectionModulusY * fy * 1e-3) / gammaM0;

  // Shear area Av (approximate for rolled I-section per Cl. 6.2.6)
  // Av = A - 2*b*tf + (tw + 2*r)*tf >= hw * tw
  const areaMm2 = section.area * 100;
  const bMm = section.width;
  const tfMm = section.flangeThickness;
  const twMm = section.webThickness;
  const hMm = section.depth;
  const hwMm = Math.max(10, hMm - 2 * tfMm);
  
  let shearAreaAvMm2 = areaMm2 - 2 * bMm * tfMm + (twMm + 2 * tfMm) * tfMm;
  if (shearAreaAvMm2 < hwMm * twMm || isNaN(shearAreaAvMm2)) {
    shearAreaAvMm2 = hwMm * twMm * 1.05;
  }
  
  // Vc,Rd = Av * (fy / sqrt(3)) / gammaM0
  const shearResistanceVcRd = (shearAreaAvMm2 * (fy / Math.sqrt(3))) / (gammaM0 * 1000); // kN

  const bendingUtilization = plasticMomentResistanceMcRd > 0 ? designBendingMomentMed / plasticMomentResistanceMcRd : 999;
  const shearUtilization = shearResistanceVcRd > 0 ? designShearForceVed / shearResistanceVcRd : 999;

  // High shear check (EN 1993-1-1 Cl. 6.2.8)
  const highShearInteraction = designShearForceVed > 0.50 * shearResistanceVcRd;
  let reducedMomentResistance: number | undefined = undefined;
  if (highShearInteraction && shearResistanceVcRd > 0) {
    const rho = Math.pow((2 * designShearForceVed) / shearResistanceVcRd - 1, 2);
    // reduced plastic moment
    reducedMomentResistance = plasticMomentResistanceMcRd * (1 - rho * 0.15);
  }

  // Member Buckling Resistance Mb,Rd with gammaM1 (EN 1993-1-1 Cl. 6.3.2 Lateral Torsional Buckling)
  let bucklingMomentResistanceMbRd: number | undefined = undefined;
  let bucklingUtilization: number | undefined = undefined;
  let isBucklingPass: boolean = true;

  if (inputs.lateralRestraint === 'continuous') {
    bucklingMomentResistanceMbRd = plasticMomentResistanceMcRd;
    bucklingUtilization = bendingUtilization;
    isBucklingPass = bendingUtilization <= 1.00;
  } else {
    // Unrestrained length L_cr
    const lCrMeters = inputs.lateralRestraint === 'intermediate_halves' ? span / 2 : span;
    const lCrMm = lCrMeters * 1000;
    
    // Approximate critical elastic moment Mcr for simply supported rolled beam with uniform load
    // Mcr ≈ (pi^2 * E * Iz / L_cr^2) * sqrt(Iw / Iz + L_cr^2 * G * It / (pi^2 * E * Iz))
    // We approximate standard reduction factor chi_LT per EN 1993-1-1 Cl. 6.3.2.3:
    const E = gradeInfo.E; // N/mm2 (210,000 Carbon, 200,000 Stainless EN 1993-1-4)
    const izMm4 = (section.secondMomentOfAreaY * 1e4) * 0.12; // approximate weak-axis Iz ≈ 0.12 * Iy
    const itMm4 = 2 * section.width * Math.pow(section.flangeThickness, 3) / 3;
    const iwMm6 = (izMm4 * Math.pow(hMm, 2)) / 4;
    const G = gradeInfo.isStainless ? 76900 : 81000;

    const term1 = (Math.PI * Math.PI * E * izMm4) / Math.pow(lCrMm, 2);
    const term2 = Math.sqrt((iwMm6 / Math.max(1, izMm4)) + (Math.pow(lCrMm, 2) * G * itMm4) / Math.max(1, Math.PI * Math.PI * E * izMm4));
    const mcrNmm = term1 * term2;
    const mcrKnm = mcrNmm * 1e-6;

    const lambdaLt = Math.sqrt(Math.max(0.1, (section.plasticSectionModulusY * fy * 1e-3) / Math.max(0.1, mcrKnm)));
    // Imperfection factor alpha_LT (Curve a=0.21, b=0.34, c=0.49, d=0.76)
    const alphaLt = gradeInfo.isStainless ? 0.49 : (hMm / bMm) > 1.2 ? 0.34 : 0.49;
    const phiLt = 0.5 * (1 + alphaLt * (lambdaLt - 0.2) + Math.pow(lambdaLt, 2));
    const chiLt = Math.min(1.0, 1.0 / (phiLt + Math.sqrt(Math.max(0.01, Math.pow(phiLt, 2) - Math.pow(lambdaLt, 2)))));

    // Mb,Rd = chi_LT * Wpl,y * fy / gammaM1
    bucklingMomentResistanceMbRd = Number(((chiLt * section.plasticSectionModulusY * fy * 1e-3) / gammaM1).toFixed(2));
    bucklingUtilization = Number((designBendingMomentMed / Math.max(0.1, bucklingMomentResistanceMbRd)).toFixed(3));
    isBucklingPass = bucklingUtilization <= 1.00;
  }

  // Deflection at SLS using Euler-Bernoulli double integration of M_SLS(x) / (E * Iy)
  // Handles UDL + arbitrary point load position + partial area load path [x1, x2]
  const E = gradeInfo.E; // N/mm2
  const spanMm = span * 1000;
  const iyMm4 = section.secondMomentOfAreaY * 1e4;
  const wSlsNPerMm = totalSlsLoad; // 1 kN/m = 1 N/mm
  const fSlsN = effectivePointLoadFk * 1000;

  let actualDeflectionMm = 0;
  if (!loadPathEnabled && Math.abs(a - span / 2) < 0.01) {
    const deltaUdl = (5 * wSlsNPerMm * Math.pow(spanMm, 4)) / (384 * E * iyMm4);
    const deltaPoint = (fSlsN * Math.pow(spanMm, 3)) / (48 * E * iyMm4);
    actualDeflectionMm = deltaUdl + deltaPoint;
  } else {
    const nSeg = 160;
    const dxMm = spanMm / nSeg;
    const dxM = span / nSeg;
    const raSlsUdl = (totalSlsLoad * span) / 2;
    const raSlsPt = span > 0 ? (effectivePointLoadFk * b) / span : 0;
    const raSlsPatch = span > 0 && loadPathEnabled ? (loadPathTotalCharacteristicKn * (span - lpCentroidX)) / span : 0;

    const kappa: number[] = new Array(nSeg + 1);
    for (let i = 0; i <= nSeg; i++) {
      const xM = i * dxM;
      const mUdlKnm = raSlsUdl * xM - 0.5 * totalSlsLoad * xM * xM;
      const mPtKnm = xM <= a ? raSlsPt * xM : raSlsPt * xM - effectivePointLoadFk * (xM - a);
      let mPatchKnm = 0;
      if (loadPathEnabled && actualLpLen > 0) {
        if (xM <= lpX1) {
          mPatchKnm = raSlsPatch * xM;
        } else if (xM <= lpX2) {
          mPatchKnm = raSlsPatch * xM - 0.5 * loadPathPatchUdlKnPerM * Math.pow(xM - lpX1, 2);
        } else {
          mPatchKnm = raSlsPatch * xM - loadPathTotalCharacteristicKn * (xM - lpCentroidX);
        }
      }
      const mTotalNmm = Math.max(0, mUdlKnm + mPtKnm + mPatchKnm) * 1e6;
      kappa[i] = mTotalNmm / (E * iyMm4);
    }
    const thetaRaw: number[] = new Array(nSeg + 1).fill(0);
    for (let i = 1; i <= nSeg; i++) {
      thetaRaw[i] = thetaRaw[i - 1] + 0.5 * (kappa[i - 1] + kappa[i]) * dxMm;
    }
    const yRaw: number[] = new Array(nSeg + 1).fill(0);
    for (let i = 1; i <= nSeg; i++) {
      yRaw[i] = yRaw[i - 1] + 0.5 * (thetaRaw[i - 1] + thetaRaw[i]) * dxMm;
    }
    const yEnd = yRaw[nSeg];
    for (let i = 0; i <= nSeg; i++) {
      const yTrue = Math.abs(yRaw[i] - (i / nSeg) * yEnd);
      if (yTrue > actualDeflectionMm) actualDeflectionMm = yTrue;
    }
  }

  const allowableDeflectionMm = spanMm / Math.max(10, inputs.deflectionLimitRatio);
  const deflectionUtilization = allowableDeflectionMm > 0 ? actualDeflectionMm / allowableDeflectionMm : 999;

  const isBendingPass = highShearInteraction && reducedMomentResistance
    ? designBendingMomentMed <= reducedMomentResistance
    : bendingUtilization <= 1.00;
  const isShearPass = shearUtilization <= 1.00;
  const isDeflectionPass = deflectionUtilization <= 1.00;

  return {
    effectiveDeadLoadGk: Number(effectiveDeadLoadGk.toFixed(2)),
    effectiveLiveLoadQk: Number(effectiveLiveLoadQk.toFixed(2)),
    effectivePointLoadFk: Number(effectivePointLoadFk.toFixed(2)),
    selfWeightKnPerM: Number(selfWeightKnPerM.toFixed(2)),
    platformDeadLoadKn: Number(platformDeadLoadKn.toFixed(2)),
    platformDeadLoadKnPerM: Number(platformDeadLoadKnPerM.toFixed(2)),
    peopleLiveLoadKn: Number(peopleLiveLoadKn.toFixed(2)),
    peopleLiveLoadKnPerM: Number(peopleLiveLoadKnPerM.toFixed(2)),
    factoredDeadLoad: Number(factoredDeadLoad.toFixed(2)),
    factoredLiveLoad: Number(factoredLiveLoad.toFixed(2)),
    totalUlsLoad: Number(totalUlsLoad.toFixed(2)),
    totalSlsLoad: Number(totalSlsLoad.toFixed(2)),
    designBendingMomentMed: Number(designBendingMomentMed.toFixed(2)),
    designShearForceVed: Number(designShearForceVed.toFixed(2)),
    reactionRa: Number(reactionRa.toFixed(2)),
    reactionRb: Number(reactionRb.toFixed(2)),
    pointLoadLocationA: Number(a.toFixed(2)),
    totalFactoredLoadKn: Number(totalFactoredLoadKn.toFixed(2)),
    yieldStrengthFy: fy,
    plasticMomentResistanceMcRd: Number(plasticMomentResistanceMcRd.toFixed(2)),
    shearResistanceVcRd: Number(shearResistanceVcRd.toFixed(2)),
    bendingUtilization: Number(bendingUtilization.toFixed(3)),
    shearUtilization: Number(shearUtilization.toFixed(3)),
    highShearInteraction,
    reducedMomentResistance: reducedMomentResistance ? Number(reducedMomentResistance.toFixed(2)) : undefined,
    actualDeflectionMm: Number(actualDeflectionMm.toFixed(2)),
    allowableDeflectionMm: Number(allowableDeflectionMm.toFixed(2)),
    deflectionUtilization: Number(deflectionUtilization.toFixed(3)),
    isBendingPass,
    isShearPass,
    isDeflectionPass,
    loadPathEnabled,
    loadPathStartMeters: Number(lpX1.toFixed(2)),
    loadPathEndMeters: Number(lpX2.toFixed(2)),
    loadPathLoadedLengthMeters: Number(actualLpLen.toFixed(2)),
    loadPathPatchUdlKnPerM: Number(loadPathPatchUdlKnPerM.toFixed(2)),
    loadPathFactoredPatchUdlKnPerM: Number(loadPathFactoredPatchUdlKnPerM.toFixed(2)),
    loadPathTotalCharacteristicKn: Number(loadPathTotalCharacteristicKn.toFixed(2)),
    maxMomentPositionMeters: Number(maxMomentPositionMeters.toFixed(2)),
    appliedGammaM0: gammaM0,
    appliedGammaM1: gammaM1,
    appliedGammaM2: gammaM2,
    isCustomSafetyFactorsActive,
    bucklingMomentResistanceMbRd,
    bucklingUtilization,
    isBucklingPass,
    overallStatus: isBendingPass && isShearPass && isDeflectionPass && isBucklingPass ? 'PASS' : 'FAIL',
  };
}

export function calculateSafeLifting(
  inputs: LiftingInputs,
  partialFactors?: { gammaM0?: number; gammaM2?: number }
): LiftingResults {
  const grossStaticWeightKg = inputs.tareWeightKg + inputs.riggingAccessoryWeightKg;
  const grossStaticWeightKn = (grossStaticWeightKg * 9.81) / 1000;

  // Number of slings used (User-configurable box on Slings Only & Lifting Beam Wrapped modes, default 2)
  const numberOfSlings = (inputs.riggingMethod === 'crane_slings_only' || inputs.riggingMethod === 'lifting_beam_wrapped')
    ? Math.max(1, inputs.numberOfSlings ?? 2)
    : (inputs.slingConfiguration === '1-leg' ? 1 : inputs.slingConfiguration === '3-leg' ? 3 : inputs.slingConfiguration === '4-leg' ? 4 : 2);

  // Geometry calculation from sling length and pickup point spacing
  let calculatedSlingAngleDeg = inputs.slingAngleToVerticalDeg;
  let calculatedHookHeightMeters = 0;
  const halfSpacing = Math.max(0.1, inputs.pickupPointsSpacingMeters / 2);

  if (inputs.riggingMethod === 'lifting_beam_wrapped') {
    const beamCfg = inputs.liftingBeamConfig;
    if (beamCfg?.autoCalculateAngleFromGeometry && (beamCfg.slingDropHeightMeters ?? 1.8) > 0) {
      const sBeam = beamCfg.slingSpacingAcrossBeamMeters ?? 2.5;
      const sItem = beamCfg.slingSpacingOnItemMeters ?? 2.0;
      const dropH = Math.max(0.2, beamCfg.slingDropHeightMeters ?? 1.8);
      const deltaHalf = Math.abs(sBeam - sItem) / 2;
      calculatedSlingAngleDeg = Math.min(65, Math.atan(deltaHalf / dropH) * (180 / Math.PI));
    } else {
      calculatedSlingAngleDeg = beamCfg?.slingAngleToVerticalDeg ?? inputs.slingAngleToVerticalDeg;
    }
    calculatedHookHeightMeters = beamCfg?.slingDropHeightMeters ?? 1.8;
  } else if (inputs.riggingMethod === 'crane_slings_only' && numberOfSlings === 1) {
    calculatedSlingAngleDeg = 0;
    calculatedHookHeightMeters = inputs.slingLengthMeters > 0 ? inputs.slingLengthMeters : 2.0;
  } else if (inputs.useLengthToDeriveAngle && inputs.slingLengthMeters > 0) {
    // sin(theta) = halfSpacing / slingLength
    if (inputs.slingLengthMeters > halfSpacing) {
      const ratio = Math.min(0.999, halfSpacing / inputs.slingLengthMeters);
      calculatedSlingAngleDeg = Math.asin(ratio) * (180 / Math.PI);
      calculatedHookHeightMeters = Math.sqrt(Math.max(0, Math.pow(inputs.slingLengthMeters, 2) - Math.pow(halfSpacing, 2)));
    } else {
      calculatedSlingAngleDeg = 65; // Geometry invalid: sling too short for spacing
      calculatedHookHeightMeters = 0;
    }
  } else {
    calculatedSlingAngleDeg = inputs.slingAngleToVerticalDeg;
    const thetaR = (calculatedSlingAngleDeg * Math.PI) / 180;
    calculatedHookHeightMeters = thetaR > 0 ? halfSpacing / Math.tan(thetaR) : inputs.slingLengthMeters;
  }

  // Adjust DAF for forklift transport if chosen
  let dynamicFactor = inputs.dynamicAmplificationFactor;
  if (inputs.riggingMethod === 'forklift_slung' && inputs.fltGroundCondition === 'rough_yard') {
    dynamicFactor = Math.max(dynamicFactor, 1.30);
  }

  // Factored dynamic lift load (EN 13155)
  // F_lift = W * g * DAF * k_CoG * gamma_lift
  const factoredDynamicLiftLoadKn =
    grossStaticWeightKn *
    dynamicFactor *
    inputs.centerOfGravityFactor *
    inputs.consequenceFactor;

  // Effective load-bearing legs (EN 13414 / LOLER)
  let effectiveLegs = 2.0;
  if (inputs.riggingMethod === 'crane_slings_only') {
    if (numberOfSlings === 1) effectiveLegs = 1.0;
    else if (numberOfSlings === 2) effectiveLegs = 2.0;
    else if (numberOfSlings === 3) effectiveLegs = 2.5; // EN 13414-1 Table 3
    else if (numberOfSlings === 4) effectiveLegs = 2.0; // Rigid steelwork 4-leg rule: 2 diagonally opposite legs carry load
    else effectiveLegs = Number((numberOfSlings * 0.70).toFixed(1)); // Multi-sling equalization deration
  } else {
    if (inputs.slingConfiguration === '1-leg') effectiveLegs = 1.0;
    else if (inputs.slingConfiguration === '2-leg') effectiveLegs = 2.0;
    else if (inputs.slingConfiguration === '3-leg') effectiveLegs = 2.5;
    else if (inputs.slingConfiguration === '4-leg') effectiveLegs = 2.0;
  }

  const thetaRad = (calculatedSlingAngleDeg * Math.PI) / 180;
  const cosTheta = Math.max(0.2, Math.cos(thetaRad));

  // Tension per sling leg
  const slingTensionPerLegKn = factoredDynamicLiftLoadKn / (effectiveLegs * cosTheta);
  const slingTensionPerLegTonnes = slingTensionPerLegKn / 9.81;

  // Recommend sling WLL with industry factor
  const recommendedMinimumSlingWllTonnes = Number((slingTensionPerLegTonnes * 1.05).toFixed(2));

  // Hitch factor deration (EN 1492 / EN 13414)
  let hitchDerationFactor = 1.00;
  if (inputs.hitchType === 'choker') {
    hitchDerationFactor = 0.80; // Choker hitch derated by 20%
  } else if (inputs.hitchType === 'basket') {
    hitchDerationFactor = Number((2.0 * cosTheta).toFixed(2)); // Basket hitch multiplies capacity by 2*cos(theta)
  }

  // Effective user sling capacity check
  const effectiveSlingCapacityTonnes = Number((inputs.userSlingWllTonnes * hitchDerationFactor).toFixed(2));
  const slingCapacityUtilization = effectiveSlingCapacityTonnes > 0
    ? Number((slingTensionPerLegTonnes / effectiveSlingCapacityTonnes).toFixed(3))
    : 999;
  const isSlingCapacityPass = slingCapacityUtilization <= 1.00;

  // Forklift calculations
  // Derated capacity based on load center (ISO 22915 standard formula)
  // Q_derated = Q_rated * (x + C_std) / (x + max(C_std, C_actual)) where x ≈ 450mm
  const xAxleMm = 450;
  const cStd = Math.max(100, inputs.forkliftStandardLoadCenterMm);
  const cAct = Math.max(cStd, inputs.actualLoadCenterMm);
  const fltDerationRatio = (xAxleMm + cStd) / (xAxleMm + cAct);
  const forkliftDeratedCapacityTonnes = Number((inputs.forkliftRatedCapacityTonnes * fltDerationRatio).toFixed(2));
  const forkliftAppliedTotalTonnes = Number((factoredDynamicLiftLoadKn / 9.81).toFixed(2));
  const forkliftUtilization = forkliftDeratedCapacityTonnes > 0
    ? Number((forkliftAppliedTotalTonnes / forkliftDeratedCapacityTonnes).toFixed(3))
    : 999;
  const isForkliftPass = forkliftUtilization <= 1.00;
  const isLoadCenterSafe = inputs.actualLoadCenterMm <= cStd * 2.2;

  // Pick suitable shackle from certified catalog
  let recommendedShackle = SHACKLE_CATALOG.find(
    s => s.wllTonnes >= slingTensionPerLegTonnes && s.jawWidthMm >= inputs.lugThicknessMm + 3
  );
  if (!recommendedShackle) {
    recommendedShackle = SHACKLE_CATALOG[SHACKLE_CATALOG.length - 1];
  }

  // Selected or assigned shackle pin diameter
  const selectedShackle = SHACKLE_CATALOG.find(s => s.wllTonnes === inputs.shackleWllTonnes) || recommendedShackle;
  const pinDiameter = selectedShackle.pinDiameterMm;

  // Pad-eye force per lifting point
  const padEyeCount = Math.max(1, inputs.padEyeQuantity);
  const appliedTensionPerPadEyeKn = factoredDynamicLiftLoadKn / (padEyeCount * cosTheta);

  const lugGradeInfo = STEEL_GRADES[inputs.padEyeSteelGrade];
  const fyLug = lugGradeInfo.fy;
  const fuLug = lugGradeInfo.fu;
  const gammaM0 = Math.max(0.5, partialFactors?.gammaM0 ?? 1.00);
  const gammaM2 = Math.max(0.5, partialFactors?.gammaM2 ?? 1.25);

  // 1. Shackle Pin Bearing Stress Check (EN 1993-1-8 Cl. 3.13)
  const pinContactAreaMm2 = pinDiameter * inputs.lugThicknessMm;
  const pinBearingStressMpa = (appliedTensionPerPadEyeKn * 1000) / pinContactAreaMm2;
  const allowablePinBearingStressMpa = (1.5 * fyLug) / gammaM0;
  const bearingUtilization = allowablePinBearingStressMpa > 0 ? pinBearingStressMpa / allowablePinBearingStressMpa : 999;
  const isBearingPass = bearingUtilization <= 1.00;

  // 2. Tear-out / Shear Pull-out Resistance (EN 1993-1-8 Cl. 3.13)
  const eNetMm = Math.max(2, inputs.lugHoleRadiusMm - inputs.lugHoleDiameterMm / 2);
  const tearOutResistanceKn =
    (2 * eNetMm * inputs.lugThicknessMm * (fyLug / Math.sqrt(3))) / (gammaM0 * 1000);
  const tearOutUtilization = tearOutResistanceKn > 0 ? appliedTensionPerPadEyeKn / tearOutResistanceKn : 999;
  const isTearOutPass = tearOutUtilization <= 1.00;

  // 3. Net Tension Cross-Section Resistance (EN 1993-1-8)
  const netTensionWidthMm = Math.max(2, 2 * inputs.lugHoleRadiusMm - inputs.lugHoleDiameterMm);
  const netTensionAreaMm2 = netTensionWidthMm * inputs.lugThicknessMm;
  const netTensionResistanceKn = (netTensionAreaMm2 * fyLug) / (gammaM0 * 1000);
  const netTensionUtilization = netTensionResistanceKn > 0 ? appliedTensionPerPadEyeKn / netTensionResistanceKn : 999;
  const isNetTensionPass = netTensionUtilization <= 1.00;

  // 4. Detailed Double Fillet Weld Stress Check & Interaction (EN 1993-1-8 Cl. 4.5.3)
  const weldThroat = Math.max(1, inputs.lugWeldThroatMm);
  const weldLength = Math.max(10, inputs.lugWeldLengthMm);
  const lugHeight = Math.max(10, inputs.lugHeightFromBaseMm);
  const lugThickness = Math.max(4, inputs.lugThicknessMm);
  
  // Effective length per run accounting for end craters: Leff = max(10, Lw - 2a) (EN 1993-1-8 Cl. 4.5.1)
  const effectiveLengthMm = Math.max(10, weldLength - 2 * weldThroat);
  const totalThroatAreaMm2 = 2 * weldThroat * effectiveLengthMm;
  const elasticSectionModulusMm3 = (2 * weldThroat * Math.pow(weldLength, 2)) / 6;
  const elasticSectionModulusOpMm3 = Math.max(100, 2 * (weldThroat * effectiveLengthMm) * (lugThickness / 2));

  // Resolved dynamic forces at base of pad-eye
  const verticalPullKn = appliedTensionPerPadEyeKn * cosTheta;
  const horizontalShearKn = appliedTensionPerPadEyeKn * Math.sin(thetaRad);
  const lateralSideLoadKn = 0.05 * appliedTensionPerPadEyeKn; // 5% accidental lateral load (DNV-ST-N001 / Eurocode)
  const inPlaneBendingMomentKnM = (horizontalShearKn * lugHeight) / 1000; // kN·m
  const outOfPlaneBendingMomentKnM = (lateralSideLoadKn * lugHeight) / 1000; // kN·m

  // Stresses on throat plane (MPa)
  const directTensionStressMpa = (verticalPullKn * 1000) / totalThroatAreaMm2;
  const inPlaneBendingStressMpa = (inPlaneBendingMomentKnM * 1e6) / elasticSectionModulusMm3;
  const outOfPlaneBendingStressMpa = (outOfPlaneBendingMomentKnM * 1e6) / elasticSectionModulusOpMm3;
  const totalTensionStressMpa = directTensionStressMpa + inPlaneBendingStressMpa + outOfPlaneBendingStressMpa;

  const longitudinalShearStressMpa = (horizontalShearKn * 1000) / totalThroatAreaMm2;
  const transverseShearStressMpa = (lateralSideLoadKn * 1000) / totalThroatAreaMm2;
  const resultantShearStressMpa = Math.sqrt(
    Math.pow(longitudinalShearStressMpa, 2) + Math.pow(transverseShearStressMpa, 2)
  );

  // Correlation factor beta_w (EN 1993-1-8 Table 4.1 / EN 1993-1-4 for stainless)
  const betaW = lugGradeInfo?.betaW ?? 0.85;

  // A. Directional Method (EN 1993-1-8 Cl. 4.5.3.2)
  const sigmaPerpMpa = totalTensionStressMpa / Math.SQRT2;
  const tauPerpMpa = totalTensionStressMpa / Math.SQRT2;
  const tauParaMpa = resultantShearStressMpa;
  const vonMisesStressMpa = Math.sqrt(
    Math.pow(sigmaPerpMpa, 2) + 3 * (Math.pow(tauPerpMpa, 2) + Math.pow(tauParaMpa, 2))
  );
  const designWeldStrengthFwRdMpa = fuLug / (betaW * gammaM2);
  const directionalUtilization = designWeldStrengthFwRdMpa > 0 ? vonMisesStressMpa / designWeldStrengthFwRdMpa : 999;
  
  const normalStressLimitMpa = (0.9 * fuLug) / gammaM2;
  const normalStressUtilization = normalStressLimitMpa > 0 ? sigmaPerpMpa / normalStressLimitMpa : 999;
  const isDirectionalPass = directionalUtilization <= 1.00 && normalStressUtilization <= 1.00;

  // B. Simplified Method (EN 1993-1-8 Cl. 4.5.3.3)
  const designShearStrengthFvwdMpa = (fuLug / Math.sqrt(3)) / (betaW * gammaM2);
  const simplifiedResultantStressMpa = Math.sqrt(
    Math.pow(totalTensionStressMpa, 2) + Math.pow(resultantShearStressMpa, 2)
  );
  const simplifiedUtilization = designShearStrengthFvwdMpa > 0
    ? simplifiedResultantStressMpa / designShearStrengthFvwdMpa
    : 999;
  const isSimplifiedPass = simplifiedUtilization <= 1.00;

  // C. Combined Shear/Tension Interaction Check
  const allowableTension = designWeldStrengthFwRdMpa / Math.SQRT2;
  const interactionIndex =
    Math.pow(totalTensionStressMpa / Math.max(1, allowableTension), 2) +
    Math.pow(resultantShearStressMpa / Math.max(1, designShearStrengthFvwdMpa), 2);

  const governingUtilization = Math.max(directionalUtilization, normalStressUtilization, simplifiedUtilization);
  const isWeldPass = governingUtilization <= 1.00;

  // Recommended minimum throat size to satisfy 100% capacity
  const recommendedMinimumThroatMm = Math.max(
    3.0,
    Number((weldThroat * Math.sqrt(governingUtilization)).toFixed(1))
  );

  const detailedWeldCheck: DetailedWeldStressCheck = {
    weldLengthMm: weldLength,
    weldThroatMm: weldThroat,
    effectiveLengthMm: Number(effectiveLengthMm.toFixed(1)),
    totalThroatAreaMm2: Number(totalThroatAreaMm2.toFixed(1)),
    elasticSectionModulusMm3: Number(elasticSectionModulusMm3.toFixed(1)),
    verticalPullKn: Number(verticalPullKn.toFixed(2)),
    horizontalShearKn: Number(horizontalShearKn.toFixed(2)),
    lateralSideLoadKn: Number(lateralSideLoadKn.toFixed(2)),
    inPlaneBendingMomentKnM: Number(inPlaneBendingMomentKnM.toFixed(3)),
    outOfPlaneBendingMomentKnM: Number(outOfPlaneBendingMomentKnM.toFixed(3)),
    directTensionStressMpa: Number(directTensionStressMpa.toFixed(1)),
    inPlaneBendingStressMpa: Number(inPlaneBendingStressMpa.toFixed(1)),
    outOfPlaneBendingStressMpa: Number(outOfPlaneBendingStressMpa.toFixed(1)),
    totalTensionStressMpa: Number(totalTensionStressMpa.toFixed(1)),
    longitudinalShearStressMpa: Number(longitudinalShearStressMpa.toFixed(1)),
    transverseShearStressMpa: Number(transverseShearStressMpa.toFixed(1)),
    resultantShearStressMpa: Number(resultantShearStressMpa.toFixed(1)),
    sigmaPerpMpa: Number(sigmaPerpMpa.toFixed(1)),
    tauPerpMpa: Number(tauPerpMpa.toFixed(1)),
    tauParaMpa: Number(tauParaMpa.toFixed(1)),
    vonMisesStressMpa: Number(vonMisesStressMpa.toFixed(1)),
    designWeldStrengthFwRdMpa: Number(designWeldStrengthFwRdMpa.toFixed(1)),
    directionalUtilization: Number(directionalUtilization.toFixed(3)),
    normalStressLimitMpa: Number(normalStressLimitMpa.toFixed(1)),
    normalStressUtilization: Number(normalStressUtilization.toFixed(3)),
    isDirectionalPass,
    designShearStrengthFvwdMpa: Number(designShearStrengthFvwdMpa.toFixed(1)),
    simplifiedResultantStressMpa: Number(simplifiedResultantStressMpa.toFixed(1)),
    simplifiedUtilization: Number(simplifiedUtilization.toFixed(3)),
    isSimplifiedPass,
    interactionIndex: Number(interactionIndex.toFixed(3)),
    governingUtilization: Number(governingUtilization.toFixed(3)),
    isWeldPass,
    correlationFactorBetaW: betaW,
    recommendedMinimumThroatMm,
  };

  // 5. Lifting Beam with Wrapped Slings (USER REQUESTED FEATURE: beam with sling wrapped round beam & item, any angle, custom space across beam)
  let liftingBeamResults: LiftingBeamCheckResults | undefined = undefined;
  if (inputs.riggingMethod === 'lifting_beam_wrapped' || inputs.liftingBeamConfig) {
    const beamCfg = inputs.liftingBeamConfig ?? {
      beamSpanMeters: 4.0,
      beamSectionId: 'ub-305-165-40',
      beamSectionDesignation: 'UB 305 × 165 × 40',
      beamSteelGrade: 'S355',
      beamSelfWeightKg: 160,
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
    };

    // Lookup beam section
    const section = STANDARD_SECTIONS.find(s => s.id === beamCfg.beamSectionId) ||
      STANDARD_SECTIONS.find(s => s.designation === beamCfg.beamSectionDesignation) ||
      STANDARD_SECTIONS[3]; // default UB 305x165x40

    const beamSpanM = Math.max(1.0, beamCfg.beamSpanMeters);
    const beamMassKg = beamCfg.beamSelfWeightKg > 0 ? beamCfg.beamSelfWeightKg : (section.massPerMeter * beamSpanM);
    const beamSelfWeightKn = (beamMassKg * 9.81) / 1000;
    const tareWeightKn = (inputs.tareWeightKg * 9.81) / 1000;
    const gearWeightKn = (inputs.riggingAccessoryWeightKg * 9.81) / 1000;

    // Total hook load including lifting beam self-weight
    const totalGrossLoadKn = tareWeightKn + beamSelfWeightKn + gearWeightKn;
    const totalLiftLoadOnHookKn = totalGrossLoadKn * dynamicFactor * inputs.centerOfGravityFactor * inputs.consequenceFactor;

    // Spacing across beam & center lever arm
    const slingSpacingAcrossBeamMeters = Math.min(beamSpanM, Math.max(0.2, beamCfg.slingSpacingAcrossBeamMeters));
    const leverArmAFromCenterM = slingSpacingAcrossBeamMeters / 2;

    const nBeamSlings = Math.max(1, inputs.numberOfSlings ?? 2);

    // Sling angle
    let beamSlingAngleDeg = beamCfg.slingAngleToVerticalDeg;
    if (beamCfg.autoCalculateAngleFromGeometry && (beamCfg.slingDropHeightMeters ?? 1.8) > 0) {
      const deltaHalf = Math.abs(slingSpacingAcrossBeamMeters - (beamCfg.slingSpacingOnItemMeters ?? 2.0)) / 2;
      beamSlingAngleDeg = Math.min(65, Math.atan(deltaHalf / Math.max(0.2, beamCfg.slingDropHeightMeters ?? 1.8)) * (180 / Math.PI));
    }
    const beamThetaRad = (beamSlingAngleDeg * Math.PI) / 180;
    const beamCosTheta = Math.max(0.15, Math.cos(beamThetaRad));
    const beamSinTheta = Math.sin(beamThetaRad);

    // Dynamic load of the suspended item & gear
    const dynamicItemLoadKn = (tareWeightKn + gearWeightKn) * dynamicFactor * inputs.centerOfGravityFactor * inputs.consequenceFactor;
    
    // Sling tension per leg
    const verticalReactionPerSlingKn = dynamicItemLoadKn / nBeamSlings;
    const beamSlingTensionPerLegKn = verticalReactionPerSlingKn / beamCosTheta;
    const beamSlingTensionPerLegTonnes = beamSlingTensionPerLegKn / 9.81;

    // Inward horizontal squeeze on beam: H = T * sin(theta)
    const slingHorizontalInwardForceKn = beamSlingTensionPerLegKn * beamSinTheta;

    // Bending moment Med on lifting beam
    const qBeamDynKnPerM = (beamSelfWeightKn * dynamicFactor * inputs.consequenceFactor) / beamSpanM;
    const beamSelfWeightMomentKnM = (qBeamDynKnPerM * Math.pow(beamSpanM, 2)) / 8;
    const slingPointLoadMomentKnM = verticalReactionPerSlingKn * leverArmAFromCenterM;
    const maxBendingMomentMedKnM = Number((slingPointLoadMomentKnM + beamSelfWeightMomentKnM).toFixed(2));

    // Shear force Ved on lifting beam
    const maxShearForceVedKn = Number((verticalReactionPerSlingKn + (qBeamDynKnPerM * beamSpanM) / 2).toFixed(2));

    // Material yield & resistance
    const beamGradeInfo = STEEL_GRADES[beamCfg.beamSteelGrade || 'S355'];
    const fyBeam = beamGradeInfo.fy;
    const gM0 = Math.max(0.5, partialFactors?.gammaM0 ?? 1.00);

    // Moment resistance McRd = Wpl * fy / gammaM0
    const momentResistanceMcRdKnM = Number(((section.plasticSectionModulusY * 1e-3 * fyBeam) / gM0).toFixed(2));
    const bendingUtilization = momentResistanceMcRdKnM > 0 ? Number((maxBendingMomentMedKnM / momentResistanceMcRdKnM).toFixed(3)) : 999;
    const isBendingPass = bendingUtilization <= 1.00;

    // Shear resistance VcRd = Av * (fy / sqrt(3)) / gammaM0
    const shearAreaMm2 = Math.max(100, section.depth * section.webThickness);
    const shearResistanceVcRdKn = Number(((shearAreaMm2 * (fyBeam / Math.sqrt(3))) / (gM0 * 1000)).toFixed(2));
    const shearUtilization = shearResistanceVcRdKn > 0 ? Number((maxShearForceVedKn / shearResistanceVcRdKn).toFixed(3)) : 999;
    const isShearPass = shearUtilization <= 1.00;

    // Axial compression Ned & NcRd
    const axialCompressionNedKn = Number(slingHorizontalInwardForceKn.toFixed(2));
    const grossAreaMm2 = section.area * 100;
    const axialResistanceNcRdKn = Number(((grossAreaMm2 * fyBeam) / (gM0 * 1000)).toFixed(2));
    const combinedUtilization = axialResistanceNcRdKn > 0 && momentResistanceMcRdKnM > 0
      ? Number(((axialCompressionNedKn / axialResistanceNcRdKn) + (maxBendingMomentMedKnM / momentResistanceMcRdKnM)).toFixed(3))
      : bendingUtilization;
    const isCombinedPass = combinedUtilization <= 1.00;

    // Deflection under service load (unfactored SLS)
    const E = beamGradeInfo?.E ?? 210000; // MPa
    const I = section.secondMomentOfAreaY * 1e4; // mm4
    const P_sls_N = (tareWeightKn * 1000) / nBeamSlings;
    const a_mm = leverArmAFromCenterM * 1000;
    const L_mm = beamSpanM * 1000;
    const beamDeflectionMm = I > 0
      ? Number((((P_sls_N * Math.pow(a_mm, 2) * Math.max(10, 3 * L_mm - 4 * a_mm)) / (24 * E * I))).toFixed(2))
      : 1.0;
    const allowableDeflectionMm = Number((L_mm / 500).toFixed(2)); // L/500 per EN 13155
    const isDeflectionPass = beamDeflectionMm <= allowableDeflectionMm;

    // Hitch deration for wrap around beam & item
    let wrapHitchDerationFactor = 0.80; // default choker wrap
    if (beamCfg.hitchOnBeam === 'basket_wrap' && beamCfg.hitchOnItem === 'basket_wrap') {
      wrapHitchDerationFactor = Number((2.0 * beamCosTheta).toFixed(2));
    } else if (beamCfg.hitchOnBeam === 'double_wrap_choker' || beamCfg.hitchOnItem === 'double_wrap_choker') {
      wrapHitchDerationFactor = 0.80;
    } else {
      wrapHitchDerationFactor = 0.80;
    }

    const effectiveSlingWllTonnes = Number((inputs.userSlingWllTonnes * wrapHitchDerationFactor).toFixed(2));
    const slingCapacityUtilization = effectiveSlingWllTonnes > 0
      ? Number((beamSlingTensionPerLegTonnes / effectiveSlingWllTonnes).toFixed(3))
      : 999;
    const isSlingCapacityPass = slingCapacityUtilization <= 1.00;

    // Bend radius D/d ratio check
    const minD = Math.min(section.width, beamCfg.itemDiameterOrWidthMm || 400);
    const slingDiameterMm = 20; // 20mm nominal
    const bendRadiusRatioDd = Number((minD / slingDiameterMm).toFixed(1));
    const minRequiredDd = beamCfg.edgeProtectionBeam === 'bare_steel_edges' ? 2.5 : 1.0;
    const isBendRadiusPass = bendRadiusRatioDd >= minRequiredDd;

    // Angle safety limit: <= 60 deg per EN 13414
    const isAngleSafe = beamSlingAngleDeg <= 60;

    const overallBeamLiftingStatus: 'PASS' | 'FAIL' =
      isBendingPass && isShearPass && isCombinedPass && isDeflectionPass && isSlingCapacityPass && isAngleSafe && isBendRadiusPass
        ? 'PASS'
        : 'FAIL';

    liftingBeamResults = {
      beamSpanMeters: beamSpanM,
      beamSectionDesignation: section.designation,
      beamSteelGrade: beamCfg.beamSteelGrade || 'S355',
      beamSelfWeightKn: Number(beamSelfWeightKn.toFixed(2)),
      tareWeightKn: Number(tareWeightKn.toFixed(2)),
      totalLiftLoadOnHookKn: Number(totalLiftLoadOnHookKn.toFixed(2)),
      slingSpacingAcrossBeamMeters,
      slingAngleToVerticalDeg: Number(beamSlingAngleDeg.toFixed(1)),
      numberOfSlings: nBeamSlings,
      slingTensionPerLegKn: Number(beamSlingTensionPerLegKn.toFixed(2)),
      slingTensionPerLegTonnes: Number(beamSlingTensionPerLegTonnes.toFixed(2)),
      slingHorizontalInwardForceKn: Number(slingHorizontalInwardForceKn.toFixed(2)),
      verticalReactionPerSlingKn: Number(verticalReactionPerSlingKn.toFixed(2)),
      leverArmAFromCenterM: Number(leverArmAFromCenterM.toFixed(2)),
      maxBendingMomentMedKnM,
      momentResistanceMcRdKnM,
      bendingUtilization,
      isBendingPass,
      maxShearForceVedKn,
      shearResistanceVcRdKn,
      shearUtilization,
      isShearPass,
      axialCompressionNedKn,
      axialResistanceNcRdKn,
      combinedUtilization,
      isCombinedPass,
      beamDeflectionMm,
      allowableDeflectionMm,
      isDeflectionPass,
      bendRadiusRatioDd,
      isBendRadiusPass,
      wrapHitchDerationFactor,
      effectiveSlingWllTonnes,
      slingCapacityUtilization,
      isSlingCapacityPass,
      isAngleSafe,
      overallBeamLiftingStatus,
    };
  }

  // Determine Overall Status based on active rigging method
  let overallLiftingStatus: 'PASS' | 'FAIL' = 'PASS';
  if (inputs.riggingMethod === 'crane_slings_only') {
    overallLiftingStatus = isSlingCapacityPass ? 'PASS' : 'FAIL';
  } else if (inputs.riggingMethod === 'forklift_slung') {
    overallLiftingStatus = isForkliftPass && isSlingCapacityPass ? 'PASS' : 'FAIL';
  } else if (inputs.riggingMethod === 'lifting_beam_wrapped') {
    overallLiftingStatus = liftingBeamResults?.overallBeamLiftingStatus ?? (isSlingCapacityPass ? 'PASS' : 'FAIL');
  } else {
    // crane_padeyes
    overallLiftingStatus = isBearingPass && isTearOutPass && isNetTensionPass && isWeldPass ? 'PASS' : 'FAIL';
  }

  return {
    grossStaticWeightKn: Number(grossStaticWeightKn.toFixed(2)),
    factoredDynamicLiftLoadKn: Number(factoredDynamicLiftLoadKn.toFixed(2)),
    numberOfSlings,
    effectiveLegs,
    slingTensionPerLegKn: Number(slingTensionPerLegKn.toFixed(2)),
    slingTensionPerLegTonnes: Number(slingTensionPerLegTonnes.toFixed(2)),
    recommendedMinimumSlingWllTonnes,
    recommendedShackle,
    calculatedSlingAngleDeg: Number(calculatedSlingAngleDeg.toFixed(1)),
    calculatedHookHeightMeters: Number(calculatedHookHeightMeters.toFixed(2)),
    hitchDerationFactor,
    effectiveSlingCapacityTonnes,
    slingCapacityUtilization,
    isSlingCapacityPass,
    forkliftDeratedCapacityTonnes,
    forkliftAppliedTotalTonnes,
    forkliftUtilization,
    isForkliftPass,
    isLoadCenterSafe,
    appliedTensionPerPadEyeKn: Number(appliedTensionPerPadEyeKn.toFixed(2)),
    pinBearingStressMpa: Number(pinBearingStressMpa.toFixed(1)),
    allowablePinBearingStressMpa: Number(allowablePinBearingStressMpa.toFixed(1)),
    bearingUtilization: Number(bearingUtilization.toFixed(3)),
    isBearingPass,
    tearOutResistanceKn: Number(tearOutResistanceKn.toFixed(2)),
    tearOutUtilization: Number(tearOutUtilization.toFixed(3)),
    isTearOutPass,
    netTensionResistanceKn: Number(netTensionResistanceKn.toFixed(2)),
    netTensionUtilization: Number(netTensionUtilization.toFixed(3)),
    isNetTensionPass,
    weldStressMpa: detailedWeldCheck.vonMisesStressMpa,
    allowableWeldStressMpa: detailedWeldCheck.designWeldStrengthFwRdMpa,
    weldUtilization: detailedWeldCheck.governingUtilization,
    isWeldPass: detailedWeldCheck.isWeldPass,
    detailedWeldCheck,
    liftingBeamResults,
    overallLiftingStatus,
  };
}
