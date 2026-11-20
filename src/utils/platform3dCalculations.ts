import {
  AccessPlatform3DInputs,
  AccessPlatform3DResults,
  SteelSection,
} from '../types';
import { STANDARD_SECTIONS, STEEL_GRADES } from '../data/steelSections';

export function calculateAccessPlatform3D(
  inputs: AccessPlatform3DInputs,
  customSectionsList: SteelSection[] = []
): AccessPlatform3DResults {
  const allSections = [...STANDARD_SECTIONS, ...customSectionsList];
  const beamSec =
    allSections.find((s) => s.id === inputs.perimeterBeamSectionId) || STANDARD_SECTIONS[4]; // UB 254x146x31
  const colSec =
    allSections.find((s) => s.id === inputs.columnSectionId) || STANDARD_SECTIONS[8]; // SHS 150x150x6.3

  // Material Properties (Standard Grade or User Custom Material)
  const useCustomMat = !!inputs.useCustomMaterial && !!inputs.customMaterial;
  const gradeInfo = STEEL_GRADES[inputs.steelGrade] || STEEL_GRADES.S355;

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
  const platformAreaM2 = Lx * Dz;

  // Support Legs Quantity & Multi-Bay Span Geometry
  const legsCount = Math.max(4, Math.min(100, Math.round(inputs.legsQuantity || 4)));
  const frontLegsCount = Math.ceil(legsCount / 2);
  const rearLegsCount = Math.floor(legsCount / 2);
  const baysAlongLength = Math.max(1, rearLegsCount - 1);
  const effectiveBeamSpanMeters = Lx / baysAlongLength;

  // 1. Stairway Geometry per EN ISO 14122-3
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

  // 2. Structural Frame & Access Component Dead Masses (kg)
  const numJoists = Math.max(0, Math.floor(Lx / 1.2) - 1);
  const perimeterBeamsKg = (2 * Lx + 2 * Dz) * beamSec.massPerMeter * densityFactor;
  const internalJoistsKg = numJoists * Dz * (beamSec.massPerMeter * 0.65) * densityFactor;
  const columnsMassKg = legsCount * Hy * colSec.massPerMeter * densityFactor;
  const steelFrameMassKg = perimeterBeamsKg + internalJoistsKg + columnsMassKg;

  const perimeterLenM = 2 * Lx + 2 * Dz;
  const handrailRunM = inputs.includeHandrails ? Math.max(0, perimeterLenM - inputs.stairWidthMeters) : 0;
  const handrailMassKg = handrailRunM * 16 * Math.max(0.45, Math.min(1.0, densityFactor));
  const deckPlateMassKg = platformAreaM2 * Math.max(5, inputs.deckPlateMassKgPerM2 || 35);
  const deckAndHandrailMassKg = deckPlateMassKg + handrailMassKg;

  const stairW = Math.max(0.6, Math.min(2.0, inputs.stairWidthMeters || 1.0));
  const stairStringersKg = 2 * stairStringerLengthMeters * 18 * densityFactor;
  const stairTreadsKg = stairNumberOfSteps * stairW * 14 * Math.max(0.45, Math.min(1.0, densityFactor));
  const stairRailsKg = inputs.includeHandrails
    ? 2 * stairStringerLengthMeters * 10 * Math.max(0.45, Math.min(1.0, densityFactor))
    : 0;
  const stairAssemblyMassKg = stairStringersKg + stairTreadsKg + stairRailsKg;

  // Optional Top Landing at Step Entry
  const hasLanding = !!inputs.includeTopLanding;
  const flightDir = inputs.stairFlightDirection || 'straight';
  const effectiveLandingDepthMeters = hasLanding
    ? Math.max(flightDir === 'straight' ? 0.6 : stairW, inputs.topLandingLengthMeters || 1.0)
    : 0;
  const landingAreaM2 = hasLanding ? stairW * effectiveLandingDepthMeters : 0;
  const landingFrameKg = hasLanding
    ? ((2 * effectiveLandingDepthMeters + stairW) * (beamSec.massPerMeter * 0.65) +
        (inputs.landingSupportType === 'two_support_legs' ? 2 * Hy * (colSec.massPerMeter * 0.6) : 24)) *
      densityFactor
    : 0;
  const landingDeckKg = landingAreaM2 * Math.max(5, inputs.deckPlateMassKgPerM2 || 35);
  const landingRailLenM = hasLanding ? 2 * effectiveLandingDepthMeters : 0;
  const landingRailsKg =
    hasLanding && inputs.includeHandrails
      ? landingRailLenM * 16 * Math.max(0.45, Math.min(1.0, densityFactor))
      : 0;
  const landingMassKg = landingFrameKg + landingDeckKg + landingRailsKg;

  const totalDeadMassKg = steelFrameMassKg + deckAndHandrailMassKg + stairAssemblyMassKg + landingMassKg;

  // 3. Personnel & Uniform Live Loads on Platform
  const personnelLiveMassKg = Math.max(0, inputs.numberOfPeople || 0) * Math.max(50, inputs.massPerPersonKg || 100);
  const personnelCharKn = (personnelLiveMassKg * 9.81) / 1000;
  const extraLiveCharKn = Math.max(0, inputs.extraUniformLiveLoadKnPerM2 || 0) * platformAreaM2;
  const totalUniformLiveCharKn = personnelCharKn + extraLiveCharKn;

  const deckDeadCharKn = (deckPlateMassKg * 9.81) / 1000 + (internalJoistsKg * 9.81) / 1000;
  const beamDeadCharPerM = ((beamSec.massPerMeter * densityFactor + (inputs.includeHandrails ? 16 : 0)) * 9.81) / 1000;

  // Distributed UDL per Front or Rear main longitudinal beam (evaluated over effective clear span between legs)
  const beamDeadUdlChar = beamDeadCharPerM + (0.5 * deckDeadCharKn) / Lx;
  const beamLiveUdlChar = (0.5 * totalUniformLiveCharKn) / Lx;
  const beamUlsUdlKnPerM = 1.35 * beamDeadUdlChar + 1.50 * beamLiveUdlChar;
  const beamSlsUdlKnPerM = beamDeadUdlChar + beamLiveUdlChar;

  // 4. Remote Mass on Platform (Eccentric 3D Position x_m, z_m)
  const rm = inputs.remoteMass;
  const rmEnabled = !!rm?.enabled && rm.massKg > 0;
  const remoteMassKg = rmEnabled ? Math.max(0, rm.massKg) : 0;
  const rmX = rmEnabled ? Math.max(0, Math.min(Lx, rm.positionXMeters)) : Lx / 2;
  const rmZ = rmEnabled ? Math.max(0, Math.min(Dz, rm.positionZMeters)) : Dz / 2;
  const rmFootX = rmEnabled ? Math.max(0.05, Math.min(Lx, rm.footprintXMeters || 0.6)) : 0.6;

  const rmCharKn = (remoteMassKg * 9.81) / 1000;
  const rmGamma = rm?.loadCategory === 'dead_gk' ? 1.35 : 1.50;
  const rmUlsKn = rmCharKn * rmGamma;

  // Z-lever distribution to Front vs Rear Longitudinal Beam
  const zShareFront = Dz > 0 ? rmZ / Dz : 0.5;
  const zShareRear = 1 - zShareFront;
  const governingBeamSide: 'Front Beam' | 'Rear Beam' = zShareFront >= zShareRear ? 'Front Beam' : 'Rear Beam';
  const maxZShare = Math.max(zShareFront, zShareRear);

  const beamRemotePointLoadUlsKn = rmEnabled ? rmUlsKn * maxZShare : 0;
  const beamRemotePointLoadSlsKn = rmEnabled ? rmCharKn * maxZShare : 0;

  // Map Remote Mass into its local bay along the effective span L_eff = Lx / baysAlongLength
  const L_eff = effectiveBeamSpanMeters;
  const bayIdx = Math.min(baysAlongLength - 1, Math.floor(rmX / Math.max(0.01, L_eff)));
  const bayStartX = bayIdx * L_eff;
  const localRmX = Math.max(0, Math.min(L_eff, rmX - bayStartX));

  const lpX1 = Math.max(0, localRmX - rmFootX / 2);
  const lpX2 = Math.min(L_eff, localRmX + rmFootX / 2);
  const lpLen = Math.max(0.05, lpX2 - lpX1);
  const lpCentroidX = (lpX1 + lpX2) / 2;
  const lpPatchUlsKnPerM = beamRemotePointLoadUlsKn / lpLen;
  const lpPatchSlsKnPerM = beamRemotePointLoadSlsKn / lpLen;

  // Governing Main Longitudinal Beam Bay ULS Reactions, Shear & Peak Moment
  const raUdl = (beamUlsUdlKnPerM * L_eff) / 2;
  const rbUdl = raUdl;
  const raPatch = rmEnabled ? (beamRemotePointLoadUlsKn * (L_eff - lpCentroidX)) / L_eff : 0;
  const rbPatch = rmEnabled ? (beamRemotePointLoadUlsKn * lpCentroidX) / L_eff : 0;
  const beamDesignShearVedKn = Math.max(raUdl + raPatch, rbUdl + rbPatch);

  const momentAtX = (x: number) => {
    const mUdl = raUdl * x - 0.5 * beamUlsUdlKnPerM * x * x;
    let mPatch = 0;
    if (rmEnabled) {
      if (x <= lpX1) mPatch = raPatch * x;
      else if (x <= lpX2) mPatch = raPatch * x - 0.5 * lpPatchUlsKnPerM * Math.pow(x - lpX1, 2);
      else mPatch = raPatch * x - beamRemotePointLoadUlsKn * (x - lpCentroidX);
    }
    return Math.max(0, mUdl + mPatch);
  };

  let beamDesignMomentMedKnM = 0;
  for (let i = 0; i <= 120; i++) {
    const x = (i / 120) * L_eff;
    const m = momentAtX(x);
    if (m > beamDesignMomentMedKnM) beamDesignMomentMedKnM = m;
  }

  // Beam Resistances (Mc,Rd, Mb,Rd, Vc,Rd)
  const beamMomentResistanceMcRdKnM = (beamSec.plasticSectionModulusY * fy * 1e-3) / gammaM0;
  const beamBendingUtilization =
    beamMomentResistanceMcRdKnM > 0 ? beamDesignMomentMedKnM / beamMomentResistanceMcRdKnM : 999;

  const joistsPerBay = Math.max(0, Math.floor(numJoists / baysAlongLength));
  const lCrBeamMm = (joistsPerBay > 0 ? L_eff / (joistsPerBay + 1) : L_eff) * 1000;
  const izBeamMm4 = beamSec.secondMomentOfAreaY * 1e4 * 0.12;
  const itBeamMm4 = (2 * beamSec.width * Math.pow(beamSec.flangeThickness, 3)) / 3;
  const iwBeamMm6 = (izBeamMm4 * Math.pow(beamSec.depth, 2)) / 4;
  const G = E / (2 * 1.3);
  const mcrNmm =
    ((Math.PI * Math.PI * E * izBeamMm4) / (lCrBeamMm * lCrBeamMm)) *
    Math.sqrt(iwBeamMm6 / Math.max(1, izBeamMm4) + (lCrBeamMm * lCrBeamMm * G * itBeamMm4) / Math.max(1, Math.PI * Math.PI * E * izBeamMm4));
  const lambdaLt = Math.sqrt(Math.max(0.1, (beamSec.plasticSectionModulusY * fy * 1e-3) / Math.max(0.1, mcrNmm * 1e-6)));
  const alphaLt = isAlloyOrStainless ? 0.49 : beamSec.depth / beamSec.width > 1.2 ? 0.34 : 0.49;
  const phiLt = 0.5 * (1 + alphaLt * (lambdaLt - 0.2) + lambdaLt * lambdaLt);
  const chiLt = Math.min(1.0, 1.0 / (phiLt + Math.sqrt(Math.max(0.01, phiLt * phiLt - lambdaLt * lambdaLt))));
  const beamBucklingResistanceMbRdKnM = (chiLt * beamSec.plasticSectionModulusY * fy * 1e-3) / gammaM1;
  const beamBucklingUtilization =
    beamBucklingResistanceMbRdKnM > 0 ? beamDesignMomentMedKnM / beamBucklingResistanceMbRdKnM : 999;

  const hwBeam = Math.max(10, beamSec.depth - 2 * beamSec.flangeThickness);
  let avBeam = beamSec.area * 100 - 2 * beamSec.width * beamSec.flangeThickness + (beamSec.webThickness + 2 * beamSec.flangeThickness) * beamSec.flangeThickness;
  if (avBeam < hwBeam * beamSec.webThickness) avBeam = hwBeam * beamSec.webThickness * 1.05;
  const beamShearResistanceVcRdKn = (avBeam * (fy / Math.sqrt(3))) / (gammaM0 * 1000);
  const beamShearUtilization =
    beamShearResistanceVcRdKn > 0 ? beamDesignShearVedKn / beamShearResistanceVcRdKn : 999;

  // Beam SLS Deflection via double integration over effective bay span L_eff
  const spanMm = L_eff * 1000;
  const iyBeamMm4 = beamSec.secondMomentOfAreaY * 1e4;
  const nSeg = 100;
  const dxMm = spanMm / nSeg;
  const dxM = L_eff / nSeg;
  const raSlsUdl = (beamSlsUdlKnPerM * L_eff) / 2;
  const raSlsPatch = rmEnabled ? (beamRemotePointLoadSlsKn * (L_eff - lpCentroidX)) / L_eff : 0;

  const kappa: number[] = new Array(nSeg + 1);
  for (let i = 0; i <= nSeg; i++) {
    const xM = i * dxM;
    const mUdl = raSlsUdl * xM - 0.5 * beamSlsUdlKnPerM * xM * xM;
    let mPatch = 0;
    if (rmEnabled) {
      if (xM <= lpX1) mPatch = raSlsPatch * xM;
      else if (xM <= lpX2) mPatch = raSlsPatch * xM - 0.5 * lpPatchSlsKnPerM * Math.pow(xM - lpX1, 2);
      else mPatch = raSlsPatch * xM - beamRemotePointLoadSlsKn * (xM - lpCentroidX);
    }
    kappa[i] = (Math.max(0, mUdl + mPatch) * 1e6) / (E * iyBeamMm4);
  }
  const thetaRaw = new Array(nSeg + 1).fill(0);
  const yRaw = new Array(nSeg + 1).fill(0);
  for (let i = 1; i <= nSeg; i++) thetaRaw[i] = thetaRaw[i - 1] + 0.5 * (kappa[i - 1] + kappa[i]) * dxMm;
  for (let i = 1; i <= nSeg; i++) yRaw[i] = yRaw[i - 1] + 0.5 * (thetaRaw[i - 1] + thetaRaw[i]) * dxMm;
  let beamDeflectionMm = 0;
  for (let i = 0; i <= nSeg; i++) {
    const yTrue = Math.abs(yRaw[i] - (i / nSeg) * yRaw[nSeg]);
    if (yTrue > beamDeflectionMm) beamDeflectionMm = yTrue;
  }
  const beamAllowableDeflectionMm = spanMm / Math.max(100, inputs.deflectionLimitRatio || 360);
  const beamDeflectionUtilization =
    beamAllowableDeflectionMm > 0 ? beamDeflectionMm / beamAllowableDeflectionMm : 999;

  const isBeamPass =
    beamBendingUtilization <= 1.0 &&
    beamBucklingUtilization <= 1.0 &&
    beamShearUtilization <= 1.0 &&
    beamDeflectionUtilization <= 1.0;

  // 5. Stairway & Top Landing Reactions + All-Leg Base Reactions
  const stairDeadCharKn = (stairAssemblyMassKg * 9.81) / 1000;
  const stairLiveCharKn = 2.0 * (stairW * stairStringerLengthMeters);
  const stairTotalUlsKn = 1.35 * stairDeadCharKn + 1.50 * stairLiveCharKn;
  const stairFootReactionKn = stairTotalUlsKn * 0.5;
  const stairTopReactionKn = stairTotalUlsKn * 0.5;

  const landingDeadCharKn = (landingMassKg * 9.81) / 1000;
  const landingLiveCharKn = hasLanding ? 2.0 * landingAreaM2 : 0;
  const landingTotalUlsKn = 1.35 * landingDeadCharKn + 1.50 * landingLiveCharKn;

  let edgeTransferUlsKn = stairTopReactionKn;
  let edgeTransferCharKn = (stairDeadCharKn + stairLiveCharKn) * 0.5;
  let landingLegReactionKn = 0;

  if (hasLanding) {
    if (inputs.landingSupportType === 'two_support_legs') {
      const outerSupportTotalUlsKn = 0.5 * landingTotalUlsKn + stairTopReactionKn;
      landingLegReactionKn = outerSupportTotalUlsKn / 2;
      edgeTransferUlsKn = 0.5 * landingTotalUlsKn;
      edgeTransferCharKn = 0.5 * (landingDeadCharKn + landingLiveCharKn);
    } else {
      edgeTransferUlsKn = landingTotalUlsKn + stairTopReactionKn;
      edgeTransferCharKn = landingDeadCharKn + landingLiveCharKn + (stairDeadCharKn + stairLiveCharKn) * 0.5;
    }
  }

  // Uniform platform load distributed across all legsCount legs
  const uniformDeadUlsKn = 1.35 * (((steelFrameMassKg + deckAndHandrailMassKg) * 9.81) / 1000);
  const uniformLiveUlsKn = 1.50 * totalUniformLiveCharKn;
  const perLegUniformUlsKn = (uniformDeadUlsKn + uniformLiveUlsKn) / legsCount;
  const perLegUniformCharKn = (((steelFrameMassKg + deckAndHandrailMassKg) * 9.81) / 1000 + totalUniformLiveCharKn) / legsCount;

  // Piecewise linear X weights for a row of `count` evenly spaced posts along 0..Lx
  const computeRowXWeights = (count: number, xPos: number): number[] => {
    const weights = new Array(count).fill(0);
    if (count <= 1) {
      weights[0] = 1;
      return weights;
    }
    const step = Lx / (count - 1);
    const idx = Math.min(count - 2, Math.max(0, Math.floor(xPos / Math.max(0.001, step))));
    const localT = Math.min(1, Math.max(0, (xPos - idx * step) / Math.max(0.001, step)));
    weights[idx] = 1 - localT;
    weights[idx + 1] = localT;
    return weights;
  };

  const frontXWeights = computeRowXWeights(frontLegsCount, rmX);
  const rearXWeights = computeRowXWeights(rearLegsCount, rmX);

  const align = inputs.stairEdgeAlignment || 'center';
  const wStart = align === 'start' ? 0.78 : align === 'end' ? 0.22 : 0.5;
  const wEnd = 1 - wStart;

  const frontLegUls: number[] = frontXWeights.map((wx) => perLegUniformUlsKn + (rmEnabled ? rmUlsKn * zShareFront * wx : 0));
  const rearLegUls: number[] = rearXWeights.map((wx) => perLegUniformUlsKn + (rmEnabled ? rmUlsKn * zShareRear * wx : 0));
  const frontLegChar: number[] = frontXWeights.map((wx) => perLegUniformCharKn + (rmEnabled ? rmCharKn * zShareFront * wx : 0));
  const rearLegChar: number[] = rearXWeights.map((wx) => perLegUniformCharKn + (rmEnabled ? rmCharKn * zShareRear * wx : 0));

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

  const reactionFLKn = frontLegUls[0];
  const reactionFRKn = frontLegUls[frontLegsCount - 1];
  const reactionRLKn = rearLegUls[0];
  const reactionRRKn = rearLegUls[rearLegsCount - 1];

  let reactionIntermediateMaxKn = 0;
  for (let i = 1; i < frontLegsCount - 1; i++) {
    if (frontLegUls[i] > reactionIntermediateMaxKn) reactionIntermediateMaxKn = frontLegUls[i];
  }
  for (let i = 1; i < rearLegsCount - 1; i++) {
    if (rearLegUls[i] > reactionIntermediateMaxKn) reactionIntermediateMaxKn = rearLegUls[i];
  }

  const maxCornerReactionKn = Math.max(...frontLegUls, ...rearLegUls);
  const maxLegServiceKn = Math.max(...frontLegChar, ...rearLegChar);
  const maxCornerReactionKg = (maxLegServiceKn * 1000) / 9.81;
  const cornerCapacityUtilization =
    inputs.cornerCapacityKg > 0 ? maxCornerReactionKg / inputs.cornerCapacityKg : 999;
  const isBaseOrCastorPass = cornerCapacityUtilization <= 1.0;

  // 6. Column Axial Compression + Handrail Sway Buckling (EN 1993-1-1 Cl. 6.3.1 & 6.3.3)
  const maxColumnAxialNedKn = maxCornerReactionKn;
  const horizRailLoadUlsKn = inputs.includeHandrails ? 1.50 * (0.3 * Math.max(Lx, Dz)) : 1.50 * 0.5;
  const columnMomentMedKnM =
    (horizRailLoadUlsKn * (Hy + (inputs.includeHandrails ? inputs.handrailHeightMeters : 0))) / legsCount;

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

  // 7. 3D Overturning Stability Check
  const deadCharKn = ((steelFrameMassKg + deckAndHandrailMassKg + stairAssemblyMassKg * 0.5) * 9.81) / 1000;
  const minEdgeLeverZ = rmEnabled ? Math.max(0.02, Math.min(rmZ, Dz - rmZ)) : Dz / 2;
  const minEdgeLeverX = rmEnabled ? Math.max(0.02, Math.min(rmX, Lx - rmX)) : Lx / 2;
  const minRestoringArm = Math.min(Dz / 2, Lx / 2);

  const restoringMomentKnM =
    deadCharKn * minRestoringArm +
    (rmEnabled && rm?.loadCategory === 'dead_gk' ? rmCharKn * Math.min(minEdgeLeverX, minEdgeLeverZ) : 0);
  const charHorizPushKn = inputs.includeHandrails ? 0.3 * Math.max(Lx, Dz) : 0.4;
  const overturningMomentKnM = charHorizPushKn * (Hy + (inputs.includeHandrails ? inputs.handrailHeightMeters : 0));
  const overturningSafetyFactor =
    overturningMomentKnM > 0.01 ? restoringMomentKnM / overturningMomentKnM : 99.0;
  const isStabilityPass =
    inputs.baseSupportType === 'bolted_baseplates' ? overturningSafetyFactor >= 1.20 : overturningSafetyFactor >= 1.50;

  const overallPlatformStatus: 'PASS' | 'FAIL' =
    isBeamPass && isColumnPass && isBaseOrCastorPass && isStabilityPass && isStairGeometryCompliant
      ? 'PASS'
      : 'FAIL';

  return {
    materialDisplayName,
    yieldStrengthFy: fy,
    youngsModulusE: E,
    gammaM0,
    gammaM1,
    platformAreaM2: Number(platformAreaM2.toFixed(2)),
    legsCount,
    baysAlongLength,
    effectiveBeamSpanMeters: Number(effectiveBeamSpanMeters.toFixed(2)),
    steelFrameMassKg: Number(steelFrameMassKg.toFixed(1)),
    deckAndHandrailMassKg: Number(deckAndHandrailMassKg.toFixed(1)),
    stairAssemblyMassKg: Number(stairAssemblyMassKg.toFixed(1)),
    landingMassKg: Number(landingMassKg.toFixed(1)),
    totalDeadMassKg: Number(totalDeadMassKg.toFixed(1)),
    personnelLiveMassKg: Number(personnelLiveMassKg.toFixed(1)),
    remoteMassKg: Number(remoteMassKg.toFixed(1)),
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
    cornerCapacityUtilization: Number(cornerCapacityUtilization.toFixed(3)),
    isBaseOrCastorPass,
    stairNumberOfSteps,
    stairStepRiseMm: Number(stairStepRiseMm.toFixed(1)),
    stairStepGoingMm: Number(stairStepGoingMm.toFixed(1)),
    stairHorizontalRunMeters: Number(stairHorizontalRunMeters.toFixed(2)),
    stairStringerLengthMeters: Number(stairStringerLengthMeters.toFixed(2)),
    effectiveLandingDepthMeters: Number(effectiveLandingDepthMeters.toFixed(2)),
    isStairGeometryCompliant,
    overturningMomentKnM: Number(overturningMomentKnM.toFixed(2)),
    restoringMomentKnM: Number(restoringMomentKnM.toFixed(2)),
    overturningSafetyFactor: Number(overturningSafetyFactor.toFixed(2)),
    isStabilityPass,
    overallPlatformStatus,
  };
}
