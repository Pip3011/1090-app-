export type ConsequenceClass = 'CC1' | 'CC2' | 'CC3';
export type ServiceCategory = 'SC1' | 'SC2';
export type ProductionCategory = 'PC1' | 'PC2';
export type ExecutionClass = 'EXC1' | 'EXC2' | 'EXC3' | 'EXC4';

export type SteelGrade = 'S235' | 'S275' | 'S355' | 'S460' | '304' | '304L' | '316' | '316L';

export interface SteelSection {
  id: string;
  designation: string;
  category: 'UB' | 'UC' | 'PFC' | 'RHS' | 'SHS' | 'CHS' | 'CUSTOM';
  depth: number; // h in mm
  width: number; // b in mm
  webThickness: number; // tw in mm
  flangeThickness: number; // tf in mm
  massPerMeter: number; // kg/m
  area: number; // cm2
  secondMomentOfAreaY: number; // Iy in cm4
  plasticSectionModulusY: number; // Wpl,y in cm3
  elasticSectionModulusY: number; // Wel,y in cm3
}

export interface ShackleRating {
  wllTonnes: number; // WLL in metric tonnes
  pinDiameterMm: number; // d_pin in mm
  jawWidthMm: number; // b_jaw in mm
  bowDiameterMm: number;
  nominalSizeInch: string;
}

export type PartialSafetyPreset =
  | 'eurocode_standard'
  | 'uk_national_annex'
  | 'stainless_steel_en1993_1_4'
  | 'reused_steel_sci_p427'
  | 'offshore_dnv'
  | 'custom_override';

export interface PartialSafetyFactors {
  gammaM0: number; // Resistance of cross-sections to yielding (default: 1.00 per EN 1993-1-1 Cl. 6.1)
  gammaM1: number; // Resistance of members to instability/buckling (default: 1.00 per EN 1993-1-1 Cl. 6.1)
  gammaM2: number; // Resistance of cross-sections in tension to fracture and joints/welds (default: 1.25 per EN 1993-1-1 / EN 1993-1-8)
  isCustomOverride: boolean;
  preset: PartialSafetyPreset;
  customRationale?: string;
}

export type LoadInputMode = 'platform_people' | 'manual_kn_m';

export interface PlatformLoadConfig {
  loadInputMode: LoadInputMode;
  platformWeightKg: number; // Weight of platform deck/structure in kg
  numberOfPeople: number; // Number of people on the platform
  massPerPersonKg: number; // Mass per person in kg (e.g. 80kg person, 100kg person + tools/PPE)
  equipmentToolsAllowanceKg: number; // Extra loose tools/materials on platform (kg)
  supportingBeamsCount: number; // Number of beams sharing the platform weight & people (1 = 100%, 2 = 50% each)
  peopleLoadDistribution: 'uniform_udl' | 'grouped_point_load'; // Distributed along span or grouped as concentrated load
}

export interface LoadPathConfig {
  enabled: boolean;
  label: string;
  startMeters: number; // Distance from left support A where load path starts (m)
  endMeters: number; // Distance from left support A where load path ends (m)
  inputMode: 'area_pressure' | 'total_zone_load';
  areaPressureKnPerM2: number; // q_A in kN/m^2 over loaded area
  tributaryWidthMeters: number; // Loaded deck/area width carried by this beam (m)
  directZoneMassKg: number; // Total mass in kg spread over the load path segment
  loadCategory: 'live_qk' | 'dead_gk'; // Action type: 1.50 (Qk) or 1.35 (Gk)
}

export interface StructuralInputs {
  sectionId: string;
  customSection: SteelSection;
  steelGrade: SteelGrade;
  spanMeters: number;
  deadLoadGk: number; // kN/m (permanent action)
  liveLoadQk: number; // kN/m (variable action)
  pointLoadFk: number; // kN (concentrated load)
  pointLoadPositionMeters?: number; // Distance from left support A (m, defaults to span / 2)
  includeSelfWeight: boolean;
  deflectionLimitRatio: number; // e.g. 360 for L/360
  lateralRestraint: 'continuous' | 'ends_only' | 'intermediate_halves';
  partialSafetyFactors?: PartialSafetyFactors;
  platformLoadConfig?: PlatformLoadConfig;
  loadPathConfig?: LoadPathConfig;
}

export interface StructuralResults {
  effectiveDeadLoadGk: number; // Derived or manual Gk excluding self-weight (kN/m)
  effectiveLiveLoadQk: number; // Derived or manual Qk (kN/m)
  effectivePointLoadFk: number; // Derived or manual Fk (kN)
  selfWeightKnPerM: number; // Steel section self-weight (kN/m)
  platformDeadLoadKn: number; // Platform total characteristic dead force on this beam (kN)
  platformDeadLoadKnPerM: number; // Platform characteristic dead UDL (kN/m)
  peopleLiveLoadKn: number; // People + tools total characteristic live force on this beam (kN)
  peopleLiveLoadKnPerM: number; // People + tools characteristic live UDL (kN/m)
  factoredDeadLoad: number; // kN/m
  factoredLiveLoad: number; // kN/m
  totalUlsLoad: number; // kN/m
  totalSlsLoad: number; // kN/m
  designBendingMomentMed: number; // kNm
  designShearForceVed: number; // kN
  reactionRa: number; // Left support vertical reaction (kN)
  reactionRb: number; // Right support vertical reaction (kN)
  pointLoadLocationA: number; // Distance of point load from left support A (m)
  totalFactoredLoadKn: number; // Total downward factored load on beam (kN)
  yieldStrengthFy: number; // N/mm2
  plasticMomentResistanceMcRd: number; // kNm
  shearResistanceVcRd: number; // kN
  bendingUtilization: number; // Med / McRd
  shearUtilization: number; // Ved / VcRd
  highShearInteraction: boolean; // Ved > 0.5 * VcRd
  reducedMomentResistance?: number;
  actualDeflectionMm: number; // SLS deflection
  allowableDeflectionMm: number; // L / ratio
  deflectionUtilization: number;
  isBendingPass: boolean;
  isShearPass: boolean;
  isDeflectionPass: boolean;
  
  // Partial Area / Load Path Zone Outputs
  loadPathEnabled: boolean;
  loadPathStartMeters: number;
  loadPathEndMeters: number;
  loadPathLoadedLengthMeters: number;
  loadPathPatchUdlKnPerM: number; // Characteristic partial UDL over [x1, x2] (kN/m)
  loadPathFactoredPatchUdlKnPerM: number; // Factored partial UDL over [x1, x2] (kN/m)
  loadPathTotalCharacteristicKn: number; // Total load on the patch zone (kN)
  maxMomentPositionMeters: number; // Position along span where Med occurs (m)

  // Partial Safety Factors applied
  appliedGammaM0: number;
  appliedGammaM1: number;
  appliedGammaM2: number;
  isCustomSafetyFactorsActive: boolean;
  bucklingMomentResistanceMbRd?: number;
  bucklingUtilization?: number;
  isBucklingPass?: boolean;

  overallStatus: 'PASS' | 'FAIL';
}

export type RiggingMethod = 'crane_padeyes' | 'crane_slings_only' | 'forklift_slung' | 'lifting_beam_wrapped';
export type HitchType = 'straight' | 'choker' | 'basket';
export type ForkliftAttachment = 'fork_mounted_jib' | 'tines_slung' | 'direct_tines';

export interface LiftingBeamWrappedInputs {
  beamSpanMeters: number; // e.g. 4.0m
  beamSectionId: string; // e.g. 'ub-305-165-40' or custom
  beamSectionDesignation: string; // 'UB 305 × 165 × 40'
  beamSteelGrade: SteelGrade; // 'S355', 'S275', etc.
  beamSelfWeightKg: number; // Calculated from section mass * span
  topSuspensionType: 'central_hook' | 'two_leg_bridle';
  topBridleAngleDeg: number; // e.g. 30 deg
  slingSpacingAcrossBeamMeters: number; // Spacing of sling wrap points across lifting beam (m)
  slingAngleToVerticalDeg: number; // Sling angle to vertical (user can set to ANY angle)
  slingDropHeightMeters: number; // Vertical drop distance between beam and item (m)
  slingSpacingOnItemMeters: number; // Spacing of wraps on the lifting item below (m)
  autoCalculateAngleFromGeometry: boolean; // Auto calculate angle from beam spacing vs item spacing
  hitchOnBeam: 'choked_wrap' | 'basket_wrap' | 'double_wrap_choker';
  hitchOnItem: 'choked_wrap' | 'basket_wrap' | 'double_wrap_choker';
  itemType: 'pipe_cylinder' | 'steel_bundle' | 'structural_vessel' | 'fabricated_unit';
  itemDiameterOrWidthMm: number;
  itemLengthMeters: number;
  edgeProtectionBeam: 'softeners_fitted' | 'bare_steel_edges';
  edgeProtectionItem: 'softeners_fitted' | 'bare_steel_edges';
}

export interface LiftingInputs {
  riggingMethod: RiggingMethod;
  tareWeightKg: number; // Structural component weight
  riggingAccessoryWeightKg: number; // shackles, spreader, hooks
  dynamicAmplificationFactor: number; // DAF (1.15 to 1.50)
  centerOfGravityFactor: number; // k_CoG (1.10 to 1.25)
  consequenceFactor: number; // gamma_lift (1.20 to 1.50 per EN 13155 / Eurocode)
  slingConfiguration: '1-leg' | '2-leg' | '3-leg' | '4-leg';
  slingAngleToVerticalDeg: number; // theta (deg)
  slingMaterial: 'wire_rope' | 'grade_80_chain' | 'grade_100_chain' | 'polyester_webbing';
  
  // Direct Sling Only options
  numberOfSlings?: number; // User-specified number of slings for sling lifting calculations (e.g. 1, 2, 3, 4, etc.)
  userSlingWllTonnes: number; // Specified sling load capacity (e.g. 3.0t, 5.0t)
  slingLengthMeters: number; // Specified sling leg length (m)
  pickupPointsSpacingMeters: number; // Distance between sling wrap points on beam (m)
  hitchType: HitchType; // straight (1.0), choker (0.8), basket (1.4-2.0)
  useLengthToDeriveAngle: boolean;
  edgeProtection?: 'softeners_fitted' | 'bare_steel_edges';

  // Lifting Beam with Wrapped Slings (USER REQUESTED FEATURE: beam with sling wrapped round beam & item, any angle, custom space across beam)
  liftingBeamConfig?: LiftingBeamWrappedInputs;

  // Forklift Truck (FLT) options
  forkliftRatedCapacityTonnes: number; // e.g. 3.0t, 5.0t, 7.0t
  forkliftStandardLoadCenterMm: number; // standard manufacturer load center (typically 500mm or 600mm)
  actualLoadCenterMm: number; // actual pickup location distance from fork heel (mm)
  forkliftAttachment: ForkliftAttachment; // Jib arm vs Slung from tines vs Direct on tines
  pickupLocationFromCoGMm: number; // Offset from beam center of gravity (mm)
  fltGroundCondition: 'smooth_concrete' | 'rough_yard';

  // Pad-Eye / Lifting Lug details (for crane_padeyes mode)
  padEyeQuantity: number;
  padEyeSteelGrade: SteelGrade;
  lugThicknessMm: number; // t
  lugHoleDiameterMm: number; // dh
  lugHoleRadiusMm: number; // R (radius from hole center to edge)
  lugHeightFromBaseMm: number; // h_lug
  lugWeldLengthMm: number; // Lw
  lugWeldThroatMm: number; // a (fillet weld throat)
  shackleWllTonnes: number; // Selected shackle
}

export interface DetailedWeldStressCheck {
  weldLengthMm: number; // User-specified Lw
  weldThroatMm: number; // User-specified a
  effectiveLengthMm: number; // Lw_eff (e.g. accounting for craters or full nominal)
  totalThroatAreaMm2: number; // Aw = 2 * a * Lw_eff
  elasticSectionModulusMm3: number; // Ww = 2 * a * Lw^2 / 6
  
  // Forces acting at weld base (per pad-eye)
  verticalPullKn: number; // F_v = F_Ed * cos(theta) (direct tension)
  horizontalShearKn: number; // F_h = F_Ed * sin(theta) (longitudinal shear)
  lateralSideLoadKn: number; // F_z = 0.05 * F_Ed (accidental out-of-plane lateral)
  inPlaneBendingMomentKnM: number; // M_ip = F_h * h_lug
  outOfPlaneBendingMomentKnM: number; // M_op = F_z * h_lug

  // Throat plane stress components (MPa)
  directTensionStressMpa: number; // sigma_dir = F_v / Aw
  inPlaneBendingStressMpa: number; // sigma_bend_ip = M_ip / Ww
  outOfPlaneBendingStressMpa: number; // sigma_bend_op = M_op / Ww_op
  totalTensionStressMpa: number; // sigma_tension_max
  longitudinalShearStressMpa: number; // tau_parallel = F_h / Aw
  transverseShearStressMpa: number; // tau_transverse = F_z / Aw
  resultantShearStressMpa: number; // tau_shear = sqrt(tau_par^2 + tau_trans^2)

  // Eurocode 3 EN 1993-1-8 Cl. 4.5.3.2 Directional Method
  sigmaPerpMpa: number; // Normal stress perpendicular to throat plane
  tauPerpMpa: number; // Shear stress perpendicular to weld axis on throat
  tauParaMpa: number; // Shear stress parallel to weld axis on throat
  vonMisesStressMpa: number; // sqrt(sigma_perp^2 + 3 * (tau_perp^2 + tau_para^2))
  designWeldStrengthFwRdMpa: number; // fu / (beta_w * gamma_M2)
  directionalUtilization: number; // vonMises / FwRd
  normalStressLimitMpa: number; // 0.9 * fu / gamma_M2
  normalStressUtilization: number; // sigma_perp / (0.9 * fu / gamma_M2)
  isDirectionalPass: boolean;

  // Eurocode 3 EN 1993-1-8 Cl. 4.5.3.3 Simplified Method
  designShearStrengthFvwdMpa: number; // (fu / sqrt(3)) / (beta_w * gamma_M2)
  simplifiedResultantStressMpa: number; // sqrt(sigma_total^2 + tau_shear^2)
  simplifiedUtilization: number; // simplifiedResultantStress / Fvwd
  isSimplifiedPass: boolean;

  // Combined Interaction & Sizing Guidance
  interactionIndex: number; // (sigma_total / allowable_tension)^2 + (tau_shear / f_vwd)^2
  governingUtilization: number; // max(directional, normal, simplified)
  isWeldPass: boolean;
  correlationFactorBetaW: number;
  recommendedMinimumThroatMm: number; // Minimum recommended throat size for 100% capacity
}

export interface LiftingResults {
  grossStaticWeightKn: number;
  factoredDynamicLiftLoadKn: number;
  numberOfSlings: number; // Specified quantity of slings used
  effectiveLegs: number;
  slingTensionPerLegKn: number;
  slingTensionPerLegTonnes: number;
  recommendedMinimumSlingWllTonnes: number;
  recommendedShackle: ShackleRating;
  
  // Geometry from sling length & spacing
  calculatedSlingAngleDeg: number;
  calculatedHookHeightMeters: number;
  hitchDerationFactor: number;
  effectiveSlingCapacityTonnes: number;
  slingCapacityUtilization: number;
  isSlingCapacityPass: boolean;

  // Forklift results
  forkliftDeratedCapacityTonnes: number;
  forkliftAppliedTotalTonnes: number;
  forkliftUtilization: number;
  isForkliftPass: boolean;
  isLoadCenterSafe: boolean;

  // Pad-eye checks (when in crane_padeyes mode)
  appliedTensionPerPadEyeKn: number;
  pinBearingStressMpa: number;
  allowablePinBearingStressMpa: number;
  bearingUtilization: number;
  isBearingPass: boolean;
  
  tearOutResistanceKn: number;
  tearOutUtilization: number;
  isTearOutPass: boolean;
  
  netTensionResistanceKn: number;
  netTensionUtilization: number;
  isNetTensionPass: boolean;
  
  weldStressMpa: number;
  allowableWeldStressMpa: number;
  weldUtilization: number;
  isWeldPass: boolean;

  // Detailed Weld Stress Check (Shear / Tension Interaction per EN 1993-1-8)
  detailedWeldCheck: DetailedWeldStressCheck;
  
  // Lifting Beam with Wrapped Slings (USER REQUESTED FEATURE)
  liftingBeamResults?: LiftingBeamCheckResults;

  overallLiftingStatus: 'PASS' | 'FAIL';
}

export interface LiftingBeamCheckResults {
  beamSpanMeters: number;
  beamSectionDesignation: string;
  beamSteelGrade: SteelGrade;
  beamSelfWeightKn: number;
  tareWeightKn: number;
  totalLiftLoadOnHookKn: number;
  slingSpacingAcrossBeamMeters: number;
  slingAngleToVerticalDeg: number;
  numberOfSlings: number;
  slingTensionPerLegKn: number;
  slingTensionPerLegTonnes: number;
  slingHorizontalInwardForceKn: number; // Inward horizontal pinch on beam H = T * sin(theta)
  verticalReactionPerSlingKn: number; // V = T * cos(theta)
  leverArmAFromCenterM: number;
  maxBendingMomentMedKnM: number; // Design bending moment in the lifting beam
  momentResistanceMcRdKnM: number; // Plastic moment resistance of beam
  bendingUtilization: number;
  isBendingPass: boolean;
  maxShearForceVedKn: number; // Design shear force in beam
  shearResistanceVcRdKn: number;
  shearUtilization: number;
  isShearPass: boolean;
  axialCompressionNedKn: number; // Axial compression from inward angled slings
  axialResistanceNcRdKn: number;
  combinedUtilization: number;
  isCombinedPass: boolean;
  beamDeflectionMm: number; // Estimated beam deflection
  allowableDeflectionMm: number; // L / 500 per EN 13155
  isDeflectionPass: boolean;
  bendRadiusRatioDd: number; // D/d bend radius ratio
  isBendRadiusPass: boolean;
  wrapHitchDerationFactor: number;
  effectiveSlingWllTonnes: number;
  slingCapacityUtilization: number;
  isSlingCapacityPass: boolean;
  isAngleSafe: boolean; // theta <= 60 deg per EN 13414
  overallBeamLiftingStatus: 'PASS' | 'FAIL';
}

export interface ProjectMetadata {
  projectName: string;
  projectNumber: string;
  clientName: string;
  fabricatorName: string;
  responsibleWeldingCoordinator: string;
  fpcCertificateNumber: string;
  notifiedBodyNumber: string;
  consequenceClass: ConsequenceClass;
  serviceCategory: ServiceCategory;
  productionCategory: ProductionCategory;
  executionClass: ExecutionClass;
  executionStandard: string; // 'EN 1090-2:2018'
  declarationDate: string;
  componentMark: string;
  intendedUse: string;

  // Digital Signature & Authorization
  signatoryName: string;
  signatoryRole: string;
  signatoryCompany: string;
  signatoryRegistrationNo?: string;
  signatureDate: string;
  signatureDataUrl?: string;
  isDocumentSigned: boolean;
}

export interface MissingInfoItem {
  id: string;
  category: 'Classification' | 'Structural' | 'Lifting' | 'Fabrication & Welding' | 'Documentation';
  field: string;
  status: 'complete' | 'missing' | 'warning';
  importance: 'Mandatory for EN 1090' | 'Required for Eurocode Calcs' | 'Safety Critical (LOLER/EN 13155)';
  description: string;
  whyNeeded: string;
}

export interface AttachedPhoto {
  id: string;
  dataUrl: string; // Base64 image data URL
  name: string;
  caption: string;
  uploadedAt: string;
}

// =========================================================
// 3D 4-POST ACCESS PLATFORM & STAIRWAY CALCULATION TYPES
// =========================================================
export type StairPlacement = 'front_side' | 'rear_side' | 'left_end' | 'right_end';
export type StairEdgeAlignment = 'center' | 'start' | 'end';
export type StairFlightDirection = 'straight' | 'turn_neg' | 'turn_pos';
export type LandingSupportType = 'two_support_legs' | 'cantilever_brackets';

export interface RemoteMassConfig {
  enabled: boolean;
  label: string;
  massKg: number; // Point/localized equipment or remote load on platform (kg)
  positionXMeters: number; // Distance along platform length X from left edge (0 to Lx)
  positionZMeters: number; // Distance across platform depth Z from rear edge (0 to Dz)
  footprintXMeters: number; // Equipment footprint length along X (m)
  footprintZMeters: number; // Equipment footprint width along Z (m)
  loadCategory: 'dead_gk' | 'live_qk';
}

export interface CustomMaterialConfig {
  name: string;
  fyMpa: number;
  fuMpa: number;
  eModulusGpa: number;
  densityKgPerM3: number;
  gammaM0: number;
  gammaM1: number;
  isStainlessOrAlloy: boolean;
}

export interface AccessPlatform3DInputs {
  platformLengthMeters: number; // Lx: length between left and right post centerlines (m)
  platformDepthMeters: number; // Dz: width/depth between front and rear post centerlines (m)
  platformHeightMeters: number; // Hy: height from floor to top of platform deck (m)
  legsQuantity: number; // Total support legs (minimum 4, e.g. 4, 6, 8, 10, 12)
  perimeterBeamSectionId: string;
  columnSectionId: string;
  steelGrade: SteelGrade;
  useCustomMaterial: boolean;
  customMaterial: CustomMaterialConfig;
  deckPlateMassKgPerM2: number; // Grating or checker plate self-weight (e.g. 35 kg/m^2)
  numberOfPeople: number; // Personnel on platform
  massPerPersonKg: number; // Mass per person (e.g. 100 kg)
  extraUniformLiveLoadKnPerM2: number; // Optional additional UDL live load (kN/m^2)
  stairPlacement: StairPlacement;
  stairEdgeAlignment: StairEdgeAlignment;
  includeTopLanding: boolean;
  topLandingLengthMeters: number; // Projection out from platform edge (m)
  landingSupportType: LandingSupportType;
  stairFlightDirection: StairFlightDirection;
  stairWidthMeters: number; // Clear stair width (typically 0.8m - 1.2m)
  stairAngleDeg: number; // Pitch angle (30 to 45 deg per EN ISO 14122-3)
  handrailHeightMeters: number; // Typically 1.10 m per EN ISO 14122-3
  includeHandrails: boolean;
  deflectionLimitRatio: number; // e.g. 360 for L/360
  baseSupportType: 'bolted_baseplates' | 'heavy_duty_castors';
  cornerCapacityKg: number; // Anchor pad or castor rated load (kg)
  remoteMass: RemoteMassConfig;
}

export interface AccessPlatform3DResults {
  materialDisplayName: string;
  yieldStrengthFy: number;
  youngsModulusE: number;
  gammaM0: number;
  gammaM1: number;

  // Weights & Derived Eurocode Loads
  platformAreaM2: number;
  legsCount: number;
  baysAlongLength: number;
  effectiveBeamSpanMeters: number;
  steelFrameMassKg: number;
  deckAndHandrailMassKg: number;
  stairAssemblyMassKg: number;
  landingMassKg: number;
  totalDeadMassKg: number;
  personnelLiveMassKg: number;
  remoteMassKg: number;

  // Governing Main Edge Beam (Front vs Rear girder carrying deck + eccentric remote mass)
  governingBeamSide: 'Front Beam' | 'Rear Beam';
  beamUlsUdlKnPerM: number;
  beamRemotePointLoadUlsKn: number;
  beamDesignMomentMedKnM: number;
  beamMomentResistanceMcRdKnM: number;
  beamBucklingResistanceMbRdKnM: number;
  beamBendingUtilization: number;
  beamBucklingUtilization: number;
  beamDesignShearVedKn: number;
  beamShearResistanceVcRdKn: number;
  beamShearUtilization: number;
  beamDeflectionMm: number;
  beamAllowableDeflectionMm: number;
  beamDeflectionUtilization: number;
  isBeamPass: boolean;

  // Support Columns (Axial Compression + Handrail Sway Bending + Buckling EN 1993-1-1 Cl. 6.3.3)
  maxColumnAxialNedKn: number;
  columnMomentMedKnM: number;
  columnBucklingResistanceNbRdKn: number;
  columnCombinedUtilization: number;
  columnSlendernessLambdaBar: number;
  isColumnPass: boolean;

  // Corner & Intermediate Support Reactions (kN ULS)
  reactionFLKn: number; // Front-Left
  reactionFRKn: number; // Front-Right
  reactionRLKn: number; // Rear-Left
  reactionRRKn: number; // Rear-Right
  reactionIntermediateMaxKn: number; // Peak intermediate leg reaction when legsQuantity > 4
  stairFootReactionKn: number; // Vertical load at bottom of stair stringers on floor
  landingLegReactionKn: number; // Vertical load per landing support leg (if two_support_legs)
  maxCornerReactionKn: number;
  maxCornerReactionKg: number; // Serviceability unfactored kg per worst leg
  cornerCapacityUtilization: number;
  isBaseOrCastorPass: boolean;

  // Stairway Geometry & Compliance (EN ISO 14122-3)
  stairNumberOfSteps: number;
  stairStepRiseMm: number;
  stairStepGoingMm: number;
  stairHorizontalRunMeters: number;
  stairStringerLengthMeters: number;
  effectiveLandingDepthMeters: number;
  isStairGeometryCompliant: boolean; // 30-45 deg, 2*R + G check

  // 3D Overturning Stability Check
  overturningMomentKnM: number;
  restoringMomentKnM: number;
  overturningSafetyFactor: number;
  isStabilityPass: boolean;

  overallPlatformStatus: 'PASS' | 'FAIL';
}


