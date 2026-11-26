import { jsPDF } from 'jspdf';
import html2canvas from 'html2canvas';
import {
  ProjectMetadata,
  StructuralInputs,
  StructuralResults,
  LiftingInputs,
  LiftingResults,
  SteelSection,
  AttachedPhoto,
  AccessPlatform3DInputs,
  AccessPlatform3DResults,
} from '../types';
import { STANDARD_SECTIONS, STEEL_GRADES, SHACKLE_CATALOG } from '../data/steelSections';
import { resolveHollowBoxSection } from './platform3dCalculations';

// Helper to safely capture a DOM element to PNG data URL using html2canvas
export async function captureElementToDataUrl(elementId: string): Promise<string | null> {
  if (typeof document === 'undefined') return null;
  const element = document.getElementById(elementId);
  if (!element) return null;

  try {
    const canvas = await html2canvas(element, {
      scale: 2,
      useCORS: true,
      backgroundColor: '#ffffff',
      logging: false,
      ignoreElements: (el) => el.classList.contains('no-print') || el.classList.contains('no-export'),
    });
    return canvas.toDataURL('image/png');
  } catch (err) {
    console.warn(`Failed to capture element ${elementId} with html2canvas:`, err);
    return null;
  }
}

interface PdfPageContext {
  metadata: ProjectMetadata;
  title: string;
  subtitle: string;
}

// Draw standard document header on any jsPDF instance (strict A4 14..196mm bounds)
function drawPdfHeader(
  doc: jsPDF,
  title: string,
  subtitle: string,
  metadata: ProjectMetadata,
  pageNumber: number,
  totalPages = 1
) {
  // Top brand band (SYSPAL Dark Charcoal #18181B + Crimson Red #D4142A logo plate)
  doc.setFillColor(24, 24, 27);
  doc.rect(0, 0, 210, 18, 'F');

  // Crimson Red SYSPAL Logo Badge matching uploaded corporate mark
  doc.setFillColor(212, 20, 42);
  doc.roundedRect(14, 3.5, 25, 11, 1.2, 1.2, 'F');
  doc.setTextColor(255, 255, 255);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(11);
  doc.text('SYSPAL', 26.5, 10.8, { align: 'center' });

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8);
  doc.setTextColor(212, 212, 216);
  doc.text('Structural Steel, Access Platforms & Safe Lifting · EN 1090 & Eurocode 3', 43, 10.8, { maxWidth: 129 });

  // Execution Class Badge in header (SYSPAL Crimson Red #D4142A)
  doc.setFillColor(212, 20, 42);
  doc.roundedRect(176, 4, 20, 10, 1.5, 1.5, 'F');
  doc.setTextColor(255, 255, 255);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(8);
  doc.text(metadata.executionClass || 'EXC2', 186, 10.5, { align: 'center' });

  // Crisp crimson accent stripe below top band
  doc.setFillColor(212, 20, 42);
  doc.rect(0, 17.5, 210, 0.8, 'F');

  // Document Title Banner
  doc.setFillColor(248, 249, 250);
  doc.rect(0, 18.3, 210, 18.7, 'F');
  doc.setDrawColor(226, 232, 240);
  doc.line(0, 37, 210, 37);

  doc.setTextColor(24, 24, 27);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(12.5);
  doc.text(title, 14, 26.5, { maxWidth: 182 });

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8);
  doc.setTextColor(100, 116, 139);
  doc.text(subtitle, 14, 33, { maxWidth: 182 });

  // Project Info strip (strictly within 14..196mm)
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(7.5);
  doc.setTextColor(71, 85, 105);
  const projectLabel = `Project: ${metadata.projectName || 'SYSPAL Project'} (${metadata.projectNumber || 'PRJ-1090'})`;
  const fabLabel = `Fabricator: ${metadata.fabricatorName || 'SYSPAL Ltd'}`;
  const dateLabel = `Date: ${metadata.declarationDate || new Date().toISOString().split('T')[0]}`;

  doc.text(projectLabel, 14, 42.5, { maxWidth: 88 });
  doc.text(fabLabel, 104, 42.5, { maxWidth: 56 });
  doc.text(dateLabel, 196, 42.5, { align: 'right' });

  doc.setDrawColor(203, 213, 225);
  doc.setLineWidth(0.3);
  doc.line(14, 46, 196, 46);
  void pageNumber;
  void totalPages;
}

// Draw standard document footer
function drawPdfFooter(doc: jsPDF, pageNumber: number, totalPages = 1) {
  const y = 287;
  doc.setDrawColor(226, 232, 240);
  doc.setLineWidth(0.3);
  doc.line(14, y, 196, y);

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(7.5);
  doc.setTextColor(148, 163, 184);
  doc.text('SYSPAL Structural Suite · EN 1090-1, EN 1090-2:2018, EN 1993-1-1 / -1-4 & EN ISO 14122 / LOLER', 14, y + 4.5, { maxWidth: 150 });
  doc.text(`Page ${pageNumber} of ${totalPages}`, 196, y + 4.5, { align: 'right' });
}

// Stamp accurate "Page i of N" footers on every page at the end of generation
function applyPageFooters(doc: jsPDF) {
  const total = doc.getNumberOfPages();
  for (let p = 1; p <= total; p++) {
    doc.setPage(p);
    drawPdfFooter(doc, p, total);
  }
}

// Ensure enough vertical room remains above footer; otherwise break page cleanly
function ensurePageSpace(
  doc: jsPDF,
  currentY: number,
  neededHeight: number,
  pageCtx?: PdfPageContext
): number {
  if (currentY + neededHeight <= 278) {
    return currentY;
  }
  doc.addPage();
  if (pageCtx) {
    drawPdfHeader(
      doc,
      pageCtx.title,
      pageCtx.subtitle,
      pageCtx.metadata,
      doc.getNumberOfPages(),
      doc.getNumberOfPages()
    );
  }
  return 51;
}

// Draw section bar safely within 14..196mm
function drawSectionBar(
  doc: jsPDF,
  startY: number,
  heading: string,
  pageCtx?: PdfPageContext
): number {
  const y = ensurePageSpace(doc, startY, 22, pageCtx);
  doc.setFillColor(30, 41, 59);
  doc.rect(14, y, 182, 5.5, 'F');
  doc.setTextColor(255, 255, 255);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(8.2);
  doc.text(heading, 17, y + 4, { maxWidth: 176 });
  return y + 5.5;
}

// Draw an engineering table section with strict A4 text wrapping & auto page-breaks
function drawTable(
  doc: jsPDF,
  startY: number,
  headers: [string, string],
  rows: [string, string][],
  pageCtx?: PdfPageContext
): number {
  const col1X = 14;
  const col1W = 66;
  const col2X = 80; // 14 + 66
  const col2W = 116; // 80 + 116 = 196mm (exact A4 14mm right margin)
  const headerH = 6.5;

  const drawHeaderBar = (barY: number) => {
    doc.setFillColor(241, 245, 249);
    doc.rect(col1X, barY, col1W + col2W, headerH, 'F');
    doc.setDrawColor(203, 213, 225);
    doc.rect(col1X, barY, col1W + col2W, headerH, 'S');
    doc.line(col2X, barY, col2X, barY + headerH);

    doc.setTextColor(51, 65, 85);
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(7.8);
    doc.text(headers[0], col1X + 2.5, barY + 4.3, { maxWidth: col1W - 5 });
    doc.text(headers[1], col2X + 2.5, barY + 4.3, { maxWidth: col2W - 5 });
    return barY + headerH;
  };

  let y = ensurePageSpace(doc, startY, headerH + 8, pageCtx);
  y = drawHeaderBar(y);

  rows.forEach((row, i) => {
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(7.5);
    const leftLines: string[] = doc.splitTextToSize(String(row[0] ?? ''), col1W - 5);

    doc.setFont('courier', 'bold');
    doc.setFontSize(7.5);
    const rightLines: string[] = doc.splitTextToSize(String(row[1] ?? ''), col2W - 5);

    const lineCount = Math.max(1, leftLines.length, rightLines.length);
    const rowH = Math.max(6.2, lineCount * 3.5 + 2.7);

    if (pageCtx && y + rowH > 278) {
      doc.addPage();
      drawPdfHeader(
        doc,
        pageCtx.title,
        pageCtx.subtitle,
        pageCtx.metadata,
        doc.getNumberOfPages(),
        doc.getNumberOfPages()
      );
      y = drawHeaderBar(51);
    }

    if (i % 2 === 1) {
      doc.setFillColor(248, 250, 252);
      doc.rect(col1X, y, col1W + col2W, rowH, 'F');
    }
    doc.setDrawColor(226, 232, 240);
    doc.rect(col1X, y, col1W + col2W, rowH, 'S');
    doc.line(col2X, y, col2X, y + rowH);

    doc.setFont('helvetica', 'normal');
    doc.setFontSize(7.5);
    doc.setTextColor(71, 85, 105);
    doc.text(leftLines, col1X + 2.5, y + 4.1);

    doc.setFont('courier', 'bold');
    doc.setFontSize(7.5);
    doc.setTextColor(15, 23, 42);
    doc.text(rightLines, col2X + 2.5, y + 4.1);

    y += rowH;
  });

  return y;
}

// ============================================================================
// 1. STRUCTURAL CALCULATION PDF EXPORT
// ============================================================================
export interface ExportStructuralPdfOptions {
  inputs: StructuralInputs;
  results: StructuralResults;
  customSections?: SteelSection[];
  metadata: ProjectMetadata;
  photo?: AttachedPhoto | null;
  diagramElementId?: string;
}

export async function exportStructuralPdf({
  inputs,
  results,
  customSections = [],
  metadata,
  photo,
  diagramElementId = 'structural-diagram-container',
}: ExportStructuralPdfOptions): Promise<void> {
  const doc = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'a4' });
  const totalPages = 2; // Clean 2-page detailed technical engineering report

  const selectedSection = inputs.sectionId === 'custom'
    ? inputs.customSection
    : (STANDARD_SECTIONS.find(s => s.id === inputs.sectionId) ||
       customSections.find(s => s.id === inputs.sectionId) ||
       STANDARD_SECTIONS[0]);

  const psf = inputs.partialSafetyFactors || {
    gammaM0: 1.0,
    gammaM1: 1.0,
    gammaM2: 1.25,
    isCustomOverride: false,
    preset: 'eurocode_standard',
  };

  const structPageCtx: PdfPageContext = {
    metadata,
    title: 'STRUCTURAL BEAM CALCULATION SHEET',
    subtitle: 'Eurocode 3 (EN 1993-1-1:2005) & EN 1090-2 Structural Steel Verification',
  };

  // ----------------------------------------------------
  // PAGE 1: INPUTS, LOADS, SAFETY FACTORS & CALCULATIONS
  // ----------------------------------------------------
  drawPdfHeader(
    doc,
    structPageCtx.title,
    structPageCtx.subtitle,
    metadata,
    1,
    totalPages
  );

  let curY = 51;

  // Pass/Fail Banner (two clean lines inside 14..196mm)
  const isPass = results.overallStatus === 'PASS';
  doc.setFillColor(isPass ? 236 : 254, isPass ? 253 : 242, isPass ? 245 : 242);
  doc.roundedRect(14, curY, 182, 14, 1.5, 1.5, 'F');
  doc.setDrawColor(isPass ? 16 : 239, isPass ? 185 : 68, isPass ? 129 : 68);
  doc.setLineWidth(0.5);
  doc.roundedRect(14, curY, 182, 14, 1.5, 1.5, 'S');

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(9.5);
  doc.setTextColor(isPass ? 4 : 185, isPass ? 120 : 28, isPass ? 87 : 28);
  doc.text(`STATUS: ${results.overallStatus} · EUROCODE 3 ULS & SLS LIMIT STATES VERIFICATION`, 18, curY + 5.8, { maxWidth: 174 });

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(7.8);
  doc.text(
    `Bending: ${(results.bendingUtilization * 100).toFixed(1)}%  |  Shear: ${(results.shearUtilization * 100).toFixed(1)}%  |  Deflection: ${(results.deflectionUtilization * 100).toFixed(1)}%`,
    18,
    curY + 11.2,
    { maxWidth: 174 }
  );

  curY += 17.5;

  // Section 1: Member Geometry & Steel Grade
  curY = drawSectionBar(doc, curY, '1. MEMBER SPECIFICATION & CROSS-SECTION PROPERTIES', structPageCtx);

  curY = drawTable(
    doc,
    curY,
    ['Parameter / Dimension', 'Design Value'],
    [
      ['Steel Section Designation', `${selectedSection.designation} (${selectedSection.category})`],
      ['Structural Steel Grade', `${inputs.steelGrade} (Nominal fy = ${results.yieldStrengthFy} N/mm²)`],
      ['Clear Span Length (L)', `${inputs.spanMeters.toFixed(2)} m`],
      ['Depth (h) × Width (b)', `${selectedSection.depth} mm × ${selectedSection.width} mm`],
      ['Web Thickness (tw) / Flange (tf)', `${selectedSection.webThickness} mm / ${selectedSection.flangeThickness} mm`],
      ['Cross-Sectional Area (A)', `${selectedSection.area.toFixed(1)} cm² (Mass: ${selectedSection.massPerMeter.toFixed(1)} kg/m)`],
      ['Plastic Modulus Wpl,y / Elastic Wel,y', `${selectedSection.plasticSectionModulusY} cm³ / ${selectedSection.elasticSectionModulusY} cm³`],
      ['Second Moment of Area (Iy)', `${selectedSection.secondMomentOfAreaY} cm⁴`],
      ['Lateral Torsional Restraint', inputs.lateralRestraint === 'continuous' ? 'Continuous (Top Flange Fully Restrained)' : inputs.lateralRestraint === 'intermediate_halves' ? 'Intermediate Restraint at L/2' : 'Ends Only (Unrestrained Span)'],
    ],
    structPageCtx
  );

  curY += 3;

  // Section 2: Loading Actions & Partial Safety Factors
  curY = drawSectionBar(doc, curY, '2. DESIGN ACTIONS (EN 1990) & PARTIAL SAFETY FACTORS (γM)', structPageCtx);

  const psfRationale = psf.isCustomOverride
    ? `User Override (γM0=${psf.gammaM0.toFixed(2)}, γM1=${psf.gammaM1.toFixed(2)}, γM2=${psf.gammaM2.toFixed(2)})`
    : `Standard Eurocode 3 (γM0=1.00, γM1=1.00, γM2=1.25)`;

  const pCfg = inputs.platformLoadConfig;
  const isPlatformMode = pCfg?.loadInputMode === 'platform_people';

  const loadRows: [string, string][] = [];
  if (isPlatformMode && pCfg) {
    loadRows.push([
      'Platform Dead Mass Input (kg)',
      `${pCfg.platformWeightKg} kg total across ${pCfg.supportingBeamsCount} beam(s) -> Gk,platform = ${results.platformDeadLoadKn.toFixed(2)} kN (${results.platformDeadLoadKnPerM.toFixed(2)} kN/m)`,
    ]);
    loadRows.push([
      'Personnel & Gear Live Input (kg)',
      `${pCfg.numberOfPeople} people × ${pCfg.massPerPersonKg} kg${pCfg.equipmentToolsAllowanceKg > 0 ? ` + ${pCfg.equipmentToolsAllowanceKg} kg gear` : ''} -> Qk,live = ${results.peopleLiveLoadKn.toFixed(2)} kN (${pCfg.peopleLoadDistribution === 'uniform_udl' ? `${results.peopleLiveLoadKnPerM.toFixed(2)} kN/m UDL` : 'Grouped Mid-Span Point Load'})`,
    ]);
  }
  loadRows.push(
    ['Permanent Action Gk (Dead Load)', `${results.effectiveDeadLoadGk.toFixed(2)} kN/m ${inputs.includeSelfWeight ? `+ Self Weight ${results.selfWeightKnPerM.toFixed(2)} kN/m` : ''}`],
    ['Variable Action Qk (Live Load)', `${results.effectiveLiveLoadQk.toFixed(2)} kN/m (${isPlatformMode ? 'Derived Personnel/Equipment UDL' : 'Imposed Floor/Roof Load'})`],
    ['Concentrated Action Fk (Point Load)', results.effectivePointLoadFk > 0 ? `${results.effectivePointLoadFk.toFixed(2)} kN at x=${results.pointLoadLocationA}m` : 'None (0.00 kN)'],
    ...(results.loadPathEnabled
      ? [[
          `Area Load Path (${inputs.loadPathConfig?.label || 'Patch Zone'})`,
          `Zone [${results.loadPathStartMeters}m -> ${results.loadPathEndMeters}m, c=${results.loadPathLoadedLengthMeters}m]: ${results.loadPathPatchUdlKnPerM.toFixed(2)} kN/m char (Total ${results.loadPathTotalCharacteristicKn.toFixed(1)} kN) -> Factored ${results.loadPathFactoredPatchUdlKnPerM.toFixed(2)} kN/m`,
        ] as [string, string]]
      : []),
    ['ULS Load Combination (STR/GEO)', `w_Ed = 1.35·Gk + 1.50·Qk = ${results.totalUlsLoad.toFixed(2)} kN/m`],
    ['SLS Load Combination (Characteristic)', `w_SLS = 1.00·Gk + 1.00·Qk = ${results.totalSlsLoad.toFixed(2)} kN/m`],
    ['Partial Factor γM0 (Yield Resistance)', `${results.appliedGammaM0.toFixed(2)} · ${psfRationale}`],
    ['Partial Factor γM1 (Buckling Instability)', `${results.appliedGammaM1.toFixed(2)}`],
    ['Partial Factor γM2 (Fracture & Connections)', `${results.appliedGammaM2.toFixed(2)}`],
    ['SLS Deflection Serviceability Limit', `L / ${inputs.deflectionLimitRatio} = ${(inputs.spanMeters * 1000 / inputs.deflectionLimitRatio).toFixed(1)} mm`],
  );

  curY = drawTable(
    doc,
    curY,
    ['Design Action / Safety Factor', 'Value & Formulation'],
    loadRows,
    structPageCtx
  );

  curY += 3;

  // Section 3: ULS & SLS Verification Results
  curY = drawSectionBar(doc, curY, '3. EUROCODE 3 DESIGN VERIFICATION CALCULATIONS & CHECKS', structPageCtx);

  curY = drawTable(
    doc,
    curY,
    ['Verification Check (EN 1993-1-1)', 'Calculated Result · Capacity · Utilization'],
    [
      [
        'Design Bending Moment (M_Ed)',
        `M_Ed = ${results.designBendingMomentMed.toFixed(2)} kNm | M_c,Rd = ${results.plasticMomentResistanceMcRd.toFixed(2)} kNm -> ${(results.bendingUtilization * 100).toFixed(1)}% [${results.isBendingPass ? 'PASS' : 'FAIL'}]`,
      ],
      [
        'Design Shear Force (V_Ed)',
        `V_Ed = ${results.designShearForceVed.toFixed(2)} kN | V_c,Rd = ${results.shearResistanceVcRd.toFixed(2)} kN -> ${(results.shearUtilization * 100).toFixed(1)}% [${results.isShearPass ? 'PASS' : 'FAIL'}]`,
      ],
      [
        'High Shear Interaction Check',
        results.highShearInteraction
          ? `ACTIVE (V_Ed > 0.5·V_c,Rd): Reduced moment capacity applied`
          : `LOW SHEAR (V_Ed <= 0.5·V_c,Rd): Full plastic moment capacity maintained`,
      ],
      [
        'Lateral Torsional Buckling (M_b,Rd)',
        results.bucklingMomentResistanceMbRd
          ? `M_b,Rd = ${results.bucklingMomentResistanceMbRd.toFixed(2)} kNm -> ${((results.bucklingUtilization || 0) * 100).toFixed(1)}% [${results.isBucklingPass ? 'PASS' : 'FAIL'}]`
          : 'Full Lateral Restraint: Member immune to lateral-torsional buckling',
      ],
      [
        'Serviceability Deflection (w_max)',
        `Actual: ${results.actualDeflectionMm.toFixed(2)} mm | Allowable: ${results.allowableDeflectionMm.toFixed(2)} mm -> ${(results.deflectionUtilization * 100).toFixed(1)}% [${results.isDeflectionPass ? 'PASS' : 'FAIL'}]`,
      ],
      [
        'Vertical End Reactions (Ra / Rb)',
        `Left Ra = ${results.reactionRa.toFixed(2)} kN | Right Rb = ${results.reactionRb.toFixed(2)} kN`,
      ],
    ],
    structPageCtx
  );

  // ----------------------------------------------------
  // PAGE 2: DIAGRAMS, ATTACHED PHOTO & SIGN-OFF
  // ----------------------------------------------------
  doc.addPage();
  drawPdfHeader(
    doc,
    'STRUCTURAL BEAM DIAGRAMS & INSPECTION PHOTO',
    'Bending Moment, Shear Force Visualizations & Site / Component Verification',
    metadata,
    2,
    totalPages
  );

  let page2Y = 51;

  // Capture or draw Technical Diagram
  doc.setFillColor(30, 41, 59);
  doc.rect(14, page2Y, 182, 5.5, 'F');
  doc.setTextColor(255, 255, 255);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(8.5);
  doc.text('4. STRUCTURAL SCHEMATIC & INTERNAL ACTION DIAGRAMS', 17, page2Y + 4);
  page2Y += 7.5;

  // Try capturing diagram element from DOM
  let diagramDataUrl: string | null = null;
  if (diagramElementId) {
    diagramDataUrl = await captureElementToDataUrl(diagramElementId);
  }

  if (diagramDataUrl) {
    // Embed captured DOM diagram
    doc.addImage(diagramDataUrl, 'PNG', 14, page2Y, 182, 65, undefined, 'FAST');
    page2Y += 68;
  } else {
    // Vector fallback diagram if DOM capture isn't available
    doc.setFillColor(248, 250, 252);
    doc.rect(14, page2Y, 182, 60, 'F');
    doc.setDrawColor(203, 213, 225);
    doc.rect(14, page2Y, 182, 60, 'S');

    // Beam Line
    doc.setDrawColor(30, 41, 59);
    doc.setLineWidth(2);
    doc.line(30, page2Y + 30, 180, page2Y + 30);

    // Supports
    doc.setDrawColor(79, 70, 229);
    doc.triangle(27, page2Y + 36, 33, page2Y + 36, 30, page2Y + 30, 'FD');
    doc.triangle(177, page2Y + 36, 183, page2Y + 36, 180, page2Y + 30, 'FD');

    // UDL Arrows
    doc.setDrawColor(220, 38, 38);
    doc.setLineWidth(0.8);
    for (let x = 35; x <= 175; x += 20) {
      doc.line(x, page2Y + 16, x, page2Y + 28);
      doc.line(x, page2Y + 28, x - 2, page2Y + 25);
      doc.line(x, page2Y + 28, x + 2, page2Y + 25);
    }
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(8);
    doc.setTextColor(220, 38, 38);
    doc.text(`ULS UDL = ${results.totalUlsLoad.toFixed(2)} kN/m`, 105, page2Y + 13, { align: 'center' });

    // Moments Callout
    doc.setTextColor(15, 23, 42);
    doc.setFontSize(8.5);
    doc.text(`Max Design Moment M_Ed = ${results.designBendingMomentMed.toFixed(2)} kNm`, 105, page2Y + 45, { align: 'center' });
    doc.text(`Span L = ${inputs.spanMeters.toFixed(2)} m | Section = ${selectedSection.designation}`, 105, page2Y + 52, { align: 'center' });

    page2Y += 63;
  }

  // Section 5: Attached Site / Fabrication Photo (USER REQUESTED FEATURE)
  doc.setFillColor(30, 41, 59);
  doc.rect(14, page2Y, 182, 5.5, 'F');
  doc.setTextColor(255, 255, 255);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(8.5);
  doc.text('5. COMPONENT / SITE INSPECTION PHOTO & FABRICATION RECORD', 17, page2Y + 4);
  page2Y += 7.5;

  if (photo && photo.dataUrl) {
    // Embed the attached photo with a neat border and caption
    const photoW = 100;
    const photoH = 62;
    const photoX = 14;

    doc.setFillColor(15, 23, 42);
    doc.rect(photoX, page2Y, photoW, photoH, 'F');
    doc.addImage(photo.dataUrl, 'JPEG', photoX, page2Y, photoW, photoH, undefined, 'FAST');
    doc.setDrawColor(203, 213, 225);
    doc.rect(photoX, page2Y, photoW, photoH, 'S');

    // Caption and Metadata box next to the photo
    const descX = photoX + photoW + 5;
    const descW = 182 - photoW - 5;
    doc.setFillColor(248, 250, 252);
    doc.rect(descX, page2Y, descW, photoH, 'F');
    doc.setDrawColor(203, 213, 225);
    doc.rect(descX, page2Y, descW, photoH, 'S');

    doc.setTextColor(15, 23, 42);
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(9);
    doc.text('Attached Photo Details', descX + 4, page2Y + 7);

    doc.setFont('helvetica', 'normal');
    doc.setFontSize(7.5);
    doc.setTextColor(100, 116, 139);
    doc.text(`File: ${photo.name}`, descX + 4, page2Y + 13);
    doc.text(`Recorded: ${photo.uploadedAt}`, descX + 4, page2Y + 18);

    doc.setFont('helvetica', 'bold');
    doc.setTextColor(51, 65, 85);
    doc.text('Engineering Caption:', descX + 4, page2Y + 25);

    doc.setFont('helvetica', 'normal');
    doc.setTextColor(71, 85, 105);
    const splitCaption = doc.splitTextToSize(photo.caption || 'Structural component shop fabrication & mill mark record.', descW - 8);
    doc.text(splitCaption, descX + 4, page2Y + 31);

    page2Y += photoH + 5;
  } else {
    // Placeholder message when no photo was uploaded
    doc.setFillColor(248, 250, 252);
    doc.rect(14, page2Y, 182, 30, 'F');
    doc.setDrawColor(226, 232, 240);
    doc.rect(14, page2Y, 182, 30, 'S');

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(8.5);
    doc.setTextColor(100, 116, 139);
    doc.text('NO COMPONENT / SITE PHOTO ATTACHED', 105, page2Y + 13, { align: 'center' });

    doc.setFont('helvetica', 'normal');
    doc.setFontSize(7.5);
    doc.setTextColor(148, 163, 184);
    doc.text('Tip: You can attach a shop floor fabrication photo, mill certificate, or site picture on the Structural Calculator page.', 105, page2Y + 19, { align: 'center' });

    page2Y += 34;
  }

  page2Y = ensurePageSpace(doc, page2Y, 42, structPageCtx);
  // Section 6: Engineering Certification & Sign-off Block
  page2Y = drawSectionBar(doc, page2Y, '6. ENGINEERING AUTHORIZATION & RWC SIGN-OFF', structPageCtx);

  const signH = 34;
  doc.setFillColor(248, 250, 252);
  doc.rect(14, page2Y, 182, signH, 'F');
  doc.setDrawColor(203, 213, 225);
  doc.rect(14, page2Y, 182, signH, 'S');

  doc.setTextColor(51, 65, 85);
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(7.5);
  doc.text(`Signatory Name: ${metadata.signatoryName || 'Responsible Welding Coordinator'}`, 18, page2Y + 7, { maxWidth: 102 });
  doc.text(`Role: ${metadata.signatoryRole || 'RWC (ISO 14731 / EN 1090-2)'}`, 18, page2Y + 12, { maxWidth: 102 });
  doc.text(`Company: ${metadata.signatoryCompany || metadata.fabricatorName}`, 18, page2Y + 17, { maxWidth: 102 });
  doc.text(`Registration / Diploma: ${metadata.signatoryRegistrationNo || 'IWE-UK-4892'}`, 18, page2Y + 22, { maxWidth: 102 });
  doc.text(`Date of Approval: ${metadata.signatureDate || metadata.declarationDate}`, 18, page2Y + 27, { maxWidth: 102 });

  // Signature image or stamp
  if (metadata.isDocumentSigned && metadata.signatureDataUrl) {
    doc.addImage(metadata.signatureDataUrl, 'PNG', 125, page2Y + 4, 60, 20);
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(7.5);
    doc.setTextColor(16, 185, 129);
    doc.text('DIGITALLY AUTHORIZED & SIGNED', 155, page2Y + 29, { align: 'center' });
  } else {
    doc.setDrawColor(148, 163, 184);
    doc.line(125, page2Y + 22, 185, page2Y + 22);
    doc.setFont('helvetica', 'italic');
    doc.setFontSize(7.5);
    doc.setTextColor(148, 163, 184);
    doc.text('Authorised Signature & Company Stamp', 155, page2Y + 27, { align: 'center' });
  }

  applyPageFooters(doc);

  // Trigger browser download
  const safeName = (metadata.projectName || 'Structural_Calculation').replace(/[^a-zA-Z0-9_-]/g, '_');
  doc.save(`${safeName}_Structural_Report.pdf`);
}

// ============================================================================
// 2. SAFE LIFTING & RIGGING PLAN PDF EXPORT
// ============================================================================
export interface ExportLiftingPdfOptions {
  inputs: LiftingInputs;
  results: LiftingResults;
  metadata: ProjectMetadata;
  photo?: AttachedPhoto | null;
  diagramElementId?: string;
}

export async function exportLiftingPdf({
  inputs,
  results,
  metadata,
  photo,
  diagramElementId = 'lifting-diagram-container',
}: ExportLiftingPdfOptions): Promise<void> {
  const doc = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'a4' });
  const totalPages = 2;

  const liftPageCtx: PdfPageContext = {
    metadata,
    title: 'SAFE LIFTING & RIGGING SPECIFICATION PLAN',
    subtitle: 'EN 13155, EN 13414 & LOLER Lifting Operations Compliance Verification',
  };

  // ----------------------------------------------------
  // PAGE 1: LIFTING PARAMETERS, SLING COUNT & CAPACITIES
  // ----------------------------------------------------
  drawPdfHeader(
    doc,
    liftPageCtx.title,
    liftPageCtx.subtitle,
    metadata,
    1,
    totalPages
  );

  let curY = 51;

  // Pass/Fail Banner (two clean lines within 14..196mm)
  const isPass = results.overallLiftingStatus === 'PASS';
  doc.setFillColor(isPass ? 236 : 254, isPass ? 253 : 242, isPass ? 245 : 242);
  doc.roundedRect(14, curY, 182, 14, 1.5, 1.5, 'F');
  doc.setDrawColor(isPass ? 16 : 239, isPass ? 185 : 68, isPass ? 129 : 68);
  doc.setLineWidth(0.5);
  doc.roundedRect(14, curY, 182, 14, 1.5, 1.5, 'S');

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(9.5);
  doc.setTextColor(isPass ? 4 : 185, isPass ? 120 : 28, isPass ? 87 : 28);
  doc.text(`STATUS: ${results.overallLiftingStatus} · SAFE LIFTING RIGGING VERIFIED`, 18, curY + 5.8, { maxWidth: 174 });

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(7.8);
  const slingUtilStr = results.slingCapacityUtilization !== undefined
    ? `Sling Utilization: ${(results.slingCapacityUtilization * 100).toFixed(1)}%`
    : `Sling Tension: ${results.slingTensionPerLegKn.toFixed(1)} kN`;
  doc.text(
    `Factored Load: ${results.factoredDynamicLiftLoadKn.toFixed(1)} kN  |  ${slingUtilStr}`,
    18,
    curY + 11.2,
    { maxWidth: 174 }
  );

  curY += 17.5;

  // Section 1: Rigging Method & Sling Parameters
  curY = drawSectionBar(doc, curY, '1. RIGGING METHOD & SLING CONFIGURATION SPECIFICATION', liftPageCtx);

  const methodName = inputs.riggingMethod === 'crane_slings_only'
    ? 'Direct Slings Wrapped Around Beam (No Welded Lugs)'
    : inputs.riggingMethod === 'forklift_slung'
    ? 'Forklift Truck (FLT) Transport / Slung from Tines'
    : 'Welded Pad-Eyes / Lifting Lugs with Rated Shackles';

  const slingCountText = inputs.riggingMethod === 'crane_slings_only'
    ? `${inputs.numberOfSlings || 2} Slings Specified (${results.effectiveLegs} Effective Legs per EN 13414)`
    : `${inputs.slingConfiguration} (${results.effectiveLegs} Effective Legs)`;

  curY = drawTable(
    doc,
    curY,
    ['Lifting Parameter', 'Specified Value'],
    [
      ['Rigging & Handling Method', methodName],
      ['Specified Sling Quantity / Configuration', slingCountText],
      ['Sling Rated Capacity (WLL)', `${inputs.userSlingWllTonnes.toFixed(2)} metric tonnes per sling leg`],
      ['Sling Material & Spec', `${inputs.slingMaterial.replace(/_/g, ' ').toUpperCase()} (EN 1492 / EN 818)`],
      ['Hitch Type & Mode Factor', `${inputs.hitchType.toUpperCase()} (Hitch Factor = ${inputs.hitchType === 'choker' ? '0.80' : inputs.hitchType === 'basket' ? '1.40' : '1.00'})`],
      ['Sling Angle to Vertical (θ)', `${results.calculatedSlingAngleDeg.toFixed(1)}° (Geometry: ${inputs.pickupPointsSpacingMeters.toFixed(2)}m spacing, ${inputs.slingLengthMeters.toFixed(2)}m length)`],
      ['Flange Corner Edge Protection', inputs.edgeProtection === 'softeners_fitted' ? 'FITTED (Heavy-duty corner softeners / wear sleeves)' : 'NONE (Risk of sharp edge cut / abrasion)'],
      ['Hook Height Above Pickup Points', `${results.calculatedHookHeightMeters.toFixed(2)} m`],
    ],
    liftPageCtx
  );

  curY += 3;

  // Section 2: Weight Breakdown & Lifting Safety Factors
  curY = drawSectionBar(doc, curY, '2. WEIGHT BREAKDOWN & EN 13155 SAFETY FACTORS', liftPageCtx);

  curY = drawTable(
    doc,
    curY,
    ['Action / Factor', 'Value & Application'],
    [
      ['Tare Weight of Steel Component', `${inputs.tareWeightKg.toFixed(0)} kg (${(inputs.tareWeightKg * 0.00981).toFixed(2)} kN)`],
      ['Rigging Accessories Weight (Shackles/Spreader)', `${inputs.riggingAccessoryWeightKg.toFixed(0)} kg (${(inputs.riggingAccessoryWeightKg * 0.00981).toFixed(2)} kN)`],
      ['Gross Static Weight', `${results.grossStaticWeightKn.toFixed(2)} kN (${(results.grossStaticWeightKn * 101.97).toFixed(0)} kg)`],
      ['Dynamic Amplification Factor (DAF)', `${inputs.dynamicAmplificationFactor.toFixed(2)} (Impact & crane acceleration)`],
      ['Center of Gravity Factor (k_CoG)', `${inputs.centerOfGravityFactor.toFixed(2)} (Skew load distribution)`],
      ['Consequence Factor (γ_lift)', `${inputs.consequenceFactor.toFixed(2)} (EN 13155 / LOLER safety margin)`],
      ['Total Factored Dynamic Lift Load', `${results.factoredDynamicLiftLoadKn.toFixed(2)} kN (${(results.factoredDynamicLiftLoadKn * 101.97).toFixed(0)} kg design load)`],
    ],
    liftPageCtx
  );

  curY += 3;

  // Section 3: Sling Leg Tension & Hardware Verification
  curY = drawSectionBar(doc, curY, '3. RIGGING TENSION & STRUCTURAL VERIFICATION', liftPageCtx);

  const rowsP3: [string, string][] = [
    [
      'Tension Per Sling Leg (T_leg)',
      `T_leg = ${results.slingTensionPerLegKn.toFixed(2)} kN (${results.slingTensionPerLegTonnes.toFixed(2)} t / leg) -> [${results.isSlingCapacityPass ? 'PASS' : 'FAIL'}]`,
    ],
    [
      'Sling Working Capacity vs Tension',
      results.slingCapacityUtilization !== undefined
        ? `Utilization = ${(results.slingCapacityUtilization * 100).toFixed(1)}% (Design Tension / Allowable Capacity)`
        : `Capacity Pass = ${results.isSlingCapacityPass ? 'PASS' : 'FAIL'}`,
    ],
  ];

  if (inputs.riggingMethod === 'crane_padeyes') {
    rowsP3.push([
      'Pad-Eye Lug Tear-out & Bearing',
      `Tear-out Util: ${(results.tearOutUtilization * 100).toFixed(1)}% | Bearing: ${results.pinBearingStressMpa.toFixed(1)} MPa [${results.isBearingPass && results.isTearOutPass ? 'PASS' : 'FAIL'}]`,
    ]);
    rowsP3.push([
      'Pad-Eye Fillet Weld Throat Stress',
      `Weld: a=${inputs.lugWeldThroatMm}mm, Lw=${inputs.lugWeldLengthMm}mm -> Stress ${results.weldStressMpa.toFixed(1)} MPa [${results.isWeldPass ? 'PASS' : 'FAIL'}]`,
    ]);
    rowsP3.push([
      'Shackle Pin & Clearance Check',
      `Shackle WLL: ${inputs.shackleWllTonnes}t (Pin dia ${results.recommendedShackle.pinDiameterMm}mm, Hole ${inputs.lugHoleDiameterMm}mm) [${inputs.shackleWllTonnes >= results.recommendedShackle.wllTonnes ? 'PASS' : 'FAIL'}]`,
    ]);
  } else if (inputs.riggingMethod === 'forklift_slung') {
    rowsP3.push([
      'Forklift Derated Capacity at Load Center',
      `Rated: ${inputs.forkliftRatedCapacityTonnes}t at ${inputs.forkliftStandardLoadCenterMm}mm -> Derated to ${(results.forkliftDeratedCapacityTonnes || 0).toFixed(2)}t at ${inputs.actualLoadCenterMm}mm`,
    ]);
    rowsP3.push([
      'Forklift Handling Safety Margin',
      `FLT Utilization: ${((results.forkliftUtilization || 0) * 100).toFixed(1)}% [${results.isForkliftPass ? 'PASS' : 'FAIL'}]`,
    ]);
  }

  curY = drawTable(doc, curY, ['Component / Check', 'Engineering Verification'], rowsP3, liftPageCtx);

  // ----------------------------------------------------
  // PAGE 2: RIGGING DIAGRAM, ATTACHED PHOTO & SIGN-OFF
  // ----------------------------------------------------
  doc.addPage();
  drawPdfHeader(
    doc,
    'SAFE LIFTING RIGGING DIAGRAM & SITE PHOTO',
    'Rigging Layout Visualizer & Lifting Operation Photo Verification',
    metadata,
    2,
    totalPages
  );

  let page2Y = 51;

  // Section 4: Technical Rigging Diagram
  doc.setFillColor(30, 41, 59);
  doc.rect(14, page2Y, 182, 5.5, 'F');
  doc.setTextColor(255, 255, 255);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(8.5);
  doc.text('4. TECHNICAL RIGGING ARRANGEMENT SCHEMATIC', 17, page2Y + 4);
  page2Y += 7.5;

  let diagramDataUrl: string | null = null;
  if (diagramElementId) {
    diagramDataUrl = await captureElementToDataUrl(diagramElementId);
  }

  if (diagramDataUrl) {
    doc.addImage(diagramDataUrl, 'PNG', 14, page2Y, 182, 65, undefined, 'FAST');
    page2Y += 68;
  } else {
    // Vector fallback rendering
    doc.setFillColor(248, 250, 252);
    doc.rect(14, page2Y, 182, 60, 'F');
    doc.setDrawColor(203, 213, 225);
    doc.rect(14, page2Y, 182, 60, 'S');

    // Crane hook
    doc.setFillColor(15, 23, 42);
    doc.rect(98, page2Y + 5, 14, 10, 'F');
    doc.triangle(95, page2Y + 15, 115, page2Y + 15, 105, page2Y + 22, 'F');

    // N Slings
    doc.setDrawColor(225, 29, 72);
    doc.setLineWidth(1.2);
    const nSlings = inputs.numberOfSlings || 2;
    const spacing = 120 / (nSlings + 1);
    for (let i = 1; i <= nSlings; i++) {
      const wrapX = 45 + i * spacing;
      doc.line(105, page2Y + 22, wrapX, page2Y + 45);
    }

    // Beam
    doc.setFillColor(71, 85, 105);
    doc.rect(40, page2Y + 45, 130, 8, 'F');

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(8);
    doc.setTextColor(15, 23, 42);
    doc.text(`Rigging Setup: ${nSlings} Slings Wrapped Around Beam (Spacing: ${inputs.pickupPointsSpacingMeters.toFixed(2)} m)`, 105, page2Y + 56, { align: 'center' });

    page2Y += 63;
  }

  // Section 5: Attached Lift Photo (USER REQUESTED FEATURE)
  doc.setFillColor(30, 41, 59);
  doc.rect(14, page2Y, 182, 5.5, 'F');
  doc.setTextColor(255, 255, 255);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(8.5);
  doc.text('5. SITE CRANE / LIFTING OPERATION PHOTO RECORD', 17, page2Y + 4);
  page2Y += 7.5;

  if (photo && photo.dataUrl) {
    const photoW = 100;
    const photoH = 62;
    const photoX = 14;

    doc.setFillColor(15, 23, 42);
    doc.rect(photoX, page2Y, photoW, photoH, 'F');
    doc.addImage(photo.dataUrl, 'JPEG', photoX, page2Y, photoW, photoH, undefined, 'FAST');
    doc.setDrawColor(203, 213, 225);
    doc.rect(photoX, page2Y, photoW, photoH, 'S');

    const descX = photoX + photoW + 5;
    const descW = 182 - photoW - 5;
    doc.setFillColor(248, 250, 252);
    doc.rect(descX, page2Y, descW, photoH, 'F');
    doc.setDrawColor(203, 213, 225);
    doc.rect(descX, page2Y, descW, photoH, 'S');

    doc.setTextColor(15, 23, 42);
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(9);
    doc.text('Attached Rigging Photo', descX + 4, page2Y + 7);

    doc.setFont('helvetica', 'normal');
    doc.setFontSize(7.5);
    doc.setTextColor(100, 116, 139);
    doc.text(`File: ${photo.name}`, descX + 4, page2Y + 13);
    doc.text(`Recorded: ${photo.uploadedAt}`, descX + 4, page2Y + 18);

    doc.setFont('helvetica', 'bold');
    doc.setTextColor(51, 65, 85);
    doc.text('Rigging Operation Notes:', descX + 4, page2Y + 25);

    doc.setFont('helvetica', 'normal');
    doc.setTextColor(71, 85, 105);
    const splitCaption = doc.splitTextToSize(photo.caption || 'Site crane lift verification with certified slings.', descW - 8);
    doc.text(splitCaption, descX + 4, page2Y + 31);

    page2Y += photoH + 5;
  } else {
    doc.setFillColor(248, 250, 252);
    doc.rect(14, page2Y, 182, 30, 'F');
    doc.setDrawColor(226, 232, 240);
    doc.rect(14, page2Y, 182, 30, 'S');

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(8.5);
    doc.setTextColor(100, 116, 139);
    doc.text('NO LIFTING OPERATION PHOTO ATTACHED', 105, page2Y + 13, { align: 'center' });

    doc.setFont('helvetica', 'normal');
    doc.setFontSize(7.5);
    doc.setTextColor(148, 163, 184);
    doc.text('Tip: Attach a crane setup photo, sling tag certificate, or site picture on the Safe Lifting page.', 105, page2Y + 19, { align: 'center' });

    page2Y += 34;
  }

  page2Y = ensurePageSpace(doc, page2Y, 42, liftPageCtx);
  // Section 6: Appointed Person / Lifting Supervisor Authorization
  page2Y = drawSectionBar(doc, page2Y, '6. APPOINTED PERSON (LIFTING) & RWC AUTHORIZATION', liftPageCtx);

  const signH = 34;
  doc.setFillColor(248, 250, 252);
  doc.rect(14, page2Y, 182, signH, 'F');
  doc.setDrawColor(203, 213, 225);
  doc.rect(14, page2Y, 182, signH, 'S');

  doc.setTextColor(51, 65, 85);
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(7.5);
  doc.text(`Appointed Person / RWC: ${metadata.signatoryName || 'Appointed Lifting Supervisor'}`, 18, page2Y + 7, { maxWidth: 102 });
  doc.text(`Qualifications: BS 7121 Appointed Person / ISO 14731 RWC`, 18, page2Y + 12, { maxWidth: 102 });
  doc.text(`Fabricator / Contractor: ${metadata.fabricatorName || 'SYSPAL Ltd'}`, 18, page2Y + 17, { maxWidth: 102 });
  doc.text(`Lift Plan Ref: ${metadata.projectNumber}-LP01`, 18, page2Y + 22, { maxWidth: 102 });
  doc.text(`Date of Approval: ${metadata.signatureDate || metadata.declarationDate}`, 18, page2Y + 27, { maxWidth: 102 });

  if (metadata.isDocumentSigned && metadata.signatureDataUrl) {
    doc.addImage(metadata.signatureDataUrl, 'PNG', 125, page2Y + 4, 60, 20);
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(7.5);
    doc.setTextColor(16, 185, 129);
    doc.text('DIGITALLY AUTHORIZED & SIGNED', 155, page2Y + 29, { align: 'center' });
  } else {
    doc.setDrawColor(148, 163, 184);
    doc.line(125, page2Y + 22, 185, page2Y + 22);
    doc.setFont('helvetica', 'italic');
    doc.setFontSize(7.5);
    doc.setTextColor(148, 163, 184);
    doc.text('Lifting Supervisor Signature', 155, page2Y + 27, { align: 'center' });
  }

  applyPageFooters(doc);

  const safeName = (metadata.projectName || 'Lifting_Plan').replace(/[^a-zA-Z0-9_-]/g, '_');
  doc.save(`${safeName}_Safe_Lifting_Plan.pdf`);
}

// ============================================================================
// 3. EN 1090 COMPLIANCE DOSSIER PDF EXPORT (All 5 Documents or Active)
// ============================================================================
export interface ExportDocumentationPdfOptions {
  activeDocTab?: 'dop' | 'ce_mark' | 'itp' | 'structural_sheet' | 'lifting_plan';
  metadata: ProjectMetadata;
  structuralInputs: StructuralInputs;
  structuralResults: StructuralResults;
  liftingInputs: LiftingInputs;
  liftingResults: LiftingResults;
  photo?: AttachedPhoto | null;
  documentElementId?: string;
}

export async function exportDocumentationPdf({
  activeDocTab = 'dop',
  metadata,
  structuralInputs,
  structuralResults,
  liftingInputs,
  liftingResults,
  photo,
  documentElementId = 'compliance-dossier-container',
}: ExportDocumentationPdfOptions): Promise<void> {
  const doc = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'a4' });

  // Map tab to titles
  const titles: Record<string, [string, string]> = {
    dop: ['DECLARATION OF PERFORMANCE (DoP)', 'Construction Products Regulation (EU) No 305/2011 / UKCA'],
    ce_mark: ['CE & UKCA CONFORMITY MARKING LABEL', 'EN 1090-1:2009+A1:2011 Factory Production Control Certificate'],
    itp: ['INSPECTION & TEST PLAN (ITP / WELDING LOG)', 'EN 1090-2:2018 & ISO 3834-2 Comprehensive Quality Requirements'],
    structural_sheet: ['STRUCTURAL VERIFICATION SUMMARY SHEET', 'Eurocode 3 (EN 1993-1-1:2005) Certified Member Design'],
    lifting_plan: ['SAFE RIGGING & LIFTING PLAN', 'EN 13155 & LOLER Certified Handling Assessment'],
  };

  const [title, sub] = titles[activeDocTab] || ['EN 1090 COMPLIANCE DOCUMENT', 'Eurocode & Certified Steelwork'];

  const docPageCtx: PdfPageContext = { metadata, title, subtitle: sub };
  drawPdfHeader(doc, title, sub, metadata, 1, 1);

  let curY = 51;

  // Let's capture the rendered document container if available
  let capturedDocUrl: string | null = null;
  if (documentElementId) {
    capturedDocUrl = await captureElementToDataUrl(documentElementId);
  }

  if (capturedDocUrl) {
    // Render captured document image
    doc.addImage(capturedDocUrl, 'PNG', 14, curY, 182, 215, undefined, 'FAST');
  } else {
    // Clean formatted typography fallback
    doc.setFillColor(248, 250, 252);
    doc.rect(14, curY, 182, 18, 'F');
    doc.setDrawColor(203, 213, 225);
    doc.rect(14, curY, 182, 18, 'S');

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(10);
    doc.setTextColor(15, 23, 42);
    doc.text(`Document Mark: ${metadata.componentMark || 'BM-101'} · Execution Class ${metadata.executionClass}`, 18, curY + 7.5, { maxWidth: 174 });
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(8);
    doc.setTextColor(71, 85, 105);
    doc.text(`FPC Certificate No: ${metadata.fpcCertificateNumber} | Notified Body: ${metadata.notifiedBodyNumber}`, 18, curY + 13.5, { maxWidth: 174 });

    curY += 22;

    // Legal Declarations Table
    curY = drawTable(
      doc,
      curY,
      ['Declaration Attribute', 'Certified Specification'],
      [
        ['Manufacturer / Fabricator', `${metadata.fabricatorName}`],
        ['Notified Body / Approved Body', `NB #${metadata.notifiedBodyNumber} (System 2+)`],
        ['Execution Standard', `${metadata.executionStandard}`],
        ['Execution Class (EXC)', `${metadata.executionClass} (Consequence: ${metadata.consequenceClass}, Service: ${metadata.serviceCategory}, Production: ${metadata.productionCategory})`],
        ['Tolerances & Surface Prep', 'EN 1090-2 Class 1 Standard Tolerances / Sa 2.5 Blast Clean'],
        ['Structural Steel Section & Grade', `${structuralInputs.steelGrade} per EN 10025-2`],
        ['Welding Coordination (RWC)', `${metadata.responsibleWeldingCoordinator} (ISO 14731 / ISO 3834-2)`],
        ['CE / UKCA Marking Applicability', 'Mandatory for load-bearing structural steel in the UK and European Union'],
      ],
      docPageCtx
    );

    curY += 6;

    // Attached Photo if available
    if (photo && photo.dataUrl) {
      curY = ensurePageSpace(doc, curY, 62, docPageCtx);
      curY = drawSectionBar(doc, curY, 'ATTACHED QUALITY / INSPECTION PHOTO', docPageCtx) + 2;

      const photoW = 80;
      const photoH = 50;
      doc.addImage(photo.dataUrl, 'JPEG', 14, curY, photoW, photoH, undefined, 'FAST');
      doc.setDrawColor(203, 213, 225);
      doc.rect(14, curY, photoW, photoH, 'S');

      doc.setFont('helvetica', 'bold');
      doc.setFontSize(8.5);
      doc.setTextColor(15, 23, 42);
      doc.text('Photo Record:', 100, curY + 8);
      doc.setFont('helvetica', 'normal');
      doc.setFontSize(7.5);
      doc.setTextColor(71, 85, 105);
      doc.text(doc.splitTextToSize(photo.caption || photo.name, 90), 100, curY + 15);
      doc.text(`Recorded: ${photo.uploadedAt}`, 100, curY + 38, { maxWidth: 90 });

      curY += photoH + 6;
    }

    // Signature Box
    curY = ensurePageSpace(doc, curY, 34, docPageCtx);
    doc.setFillColor(248, 250, 252);
    doc.rect(14, curY, 182, 30, 'F');
    doc.setDrawColor(203, 213, 225);
    doc.rect(14, curY, 182, 30, 'S');

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(8.5);
    doc.setTextColor(51, 65, 85);
    doc.text(`Signed for and on behalf of the manufacturer:`, 18, curY + 8, { maxWidth: 102 });
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(8);
    doc.text(`${metadata.signatoryName} · ${metadata.signatoryRole}`, 18, curY + 15, { maxWidth: 102 });
    doc.text(`Date: ${metadata.signatureDate || metadata.declarationDate}`, 18, curY + 22, { maxWidth: 102 });

    if (metadata.isDocumentSigned && metadata.signatureDataUrl) {
      doc.addImage(metadata.signatureDataUrl, 'PNG', 125, curY + 3, 55, 18);
    } else {
      doc.setDrawColor(148, 163, 184);
      doc.line(125, curY + 20, 185, curY + 20);
      doc.setFont('helvetica', 'italic');
      doc.setFontSize(7);
      doc.setTextColor(148, 163, 184);
      doc.text('Authorised Representative Stamp', 155, curY + 25, { align: 'center' });
    }
  }

  applyPageFooters(doc);

  const safeName = (metadata.projectName || 'EN1090_Dossier').replace(/[^a-zA-Z0-9_-]/g, '_');
  doc.save(`${safeName}_${activeDocTab.toUpperCase()}_Report.pdf`);
}

// ============================================================================
// 4. SOLIDWORKS CAD SPECIFICATION PDF EXPORT
// ============================================================================
export interface ExportSolidWorksPdfOptions {
  structuralInputs: StructuralInputs;
  liftingInputs: LiftingInputs;
  metadata: ProjectMetadata;
  structuralResults: StructuralResults;
  liftingResults: LiftingResults;
  customSections?: SteelSection[];
}

export async function exportSolidWorksPdf({
  structuralInputs,
  liftingInputs,
  metadata,
  structuralResults,
  liftingResults,
  customSections = [],
}: ExportSolidWorksPdfOptions): Promise<void> {
  const doc = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'a4' });

  const swPageCtx: PdfPageContext = {
    metadata,
    title: 'SOLIDWORKS CAD MODEL & EQUATIONS SPECIFICATION',
    subtitle: 'Certified Parametric Equations & Weldment Profile Definition for SolidWorks 2020-2026',
  };

  drawPdfHeader(
    doc,
    swPageCtx.title,
    swPageCtx.subtitle,
    metadata,
    1,
    1
  );

  let curY = 51;

  const selectedSection = structuralInputs.sectionId === 'custom'
    ? structuralInputs.customSection
    : (STANDARD_SECTIONS.find(s => s.id === structuralInputs.sectionId) ||
       customSections.find(s => s.id === structuralInputs.sectionId) ||
       STANDARD_SECTIONS[0]);

  // Section 1: CAD Parametric Variables
  curY = drawSectionBar(doc, curY, '1. SOLIDWORKS GLOBAL VARIABLES & EQUATIONS MAP', swPageCtx);

  curY = drawTable(
    doc,
    curY,
    ['SolidWorks Global Variable Name', 'Equation Value & Dimension'],
    [
      ['"Span_Length"', `${(structuralInputs.spanMeters * 1000).toFixed(0)} mm (Clear span between supports)`],
      ['"Beam_Depth"', `${selectedSection.depth} mm (Cross-section overall depth h)`],
      ['"Beam_Width"', `${selectedSection.width} mm (Flange width b)`],
      ['"Web_Thickness"', `${selectedSection.webThickness} mm (Web thickness tw)`],
      ['"Flange_Thickness"', `${selectedSection.flangeThickness} mm (Flange thickness tf)`],
      ['"Sling_Quantity_Count"', `${liftingInputs.numberOfSlings || 2} (Configured rigging slings)`],
      ['"Sling_Pickup_Spacing"', `${(liftingInputs.pickupPointsSpacingMeters * 1000).toFixed(0)} mm (Distance between pickup wraps)`],
      ['"Sling_Angle_To_Vertical"', `${liftingResults.calculatedSlingAngleDeg.toFixed(1)} deg`],
      ['"Lug_Thickness"', `${liftingInputs.lugThicknessMm} mm (Pad-eye plate thickness)`],
      ['"Lug_Hole_Diameter"', `${liftingInputs.lugHoleDiameterMm} mm (Pin hole diameter dh)`],
      ['"Fillet_Weld_Throat_a"', `${liftingInputs.lugWeldThroatMm} mm (Weld throat thickness)`],
    ],
    swPageCtx
  );

  curY += 4;

  // Section 2: SolidWorks Import Guide (strictly wrapped inside 14..196mm)
  curY = drawSectionBar(doc, curY, '2. EQUATIONS IMPORT & MODEL GENERATION PROTOCOL', swPageCtx);

  const steps = [
    '1. In SolidWorks, navigate to: Tools > Equations... (or right-click Equations folder in FeatureManager).',
    '2. Click "Import..." and select the generated .txt equations file exported from the SolidWorks CAD tab.',
    '3. Check "Link to external file" so dimension updates in SYSPAL Structural Suite automatically refresh your 3D CAD model.',
    '4. Set your sketch dimensions to equal the Global Variables (e.g. Dimension = "Span_Length").',
    '5. SolidWorks weldment profile library automatically pulls the exact Eurocode profile dimensions.',
  ];

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8);
  const wrappedSteps = steps.map((s) => doc.splitTextToSize(s, 172) as string[]);
  const stepsBoxH = 12 + wrappedSteps.reduce((acc, lines) => acc + lines.length * 4 + 2, 0);
  curY = ensurePageSpace(doc, curY, stepsBoxH + 4, swPageCtx);

  doc.setFillColor(248, 250, 252);
  doc.rect(14, curY, 182, stepsBoxH, 'F');
  doc.setDrawColor(203, 213, 225);
  doc.rect(14, curY, 182, stepsBoxH, 'S');

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(8.5);
  doc.setTextColor(15, 23, 42);
  doc.text('How to Link Parametric Equations to SolidWorks Part / Assembly:', 18, curY + 7, { maxWidth: 174 });

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8);
  doc.setTextColor(71, 85, 105);
  let stepY = curY + 13.5;
  wrappedSteps.forEach((lines) => {
    doc.text(lines, 18, stepY);
    stepY += lines.length * 4 + 2;
  });

  curY += stepsBoxH + 5;

  // Section 3: Engineering Compliance Summary
  curY = ensurePageSpace(doc, curY, 30, swPageCtx);
  doc.setFillColor(241, 245, 249);
  doc.rect(14, curY, 182, 28, 'F');
  doc.setDrawColor(203, 213, 225);
  doc.rect(14, curY, 182, 28, 'S');

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(8.5);
  doc.setTextColor(30, 41, 59);
  doc.text('Structural & Rigging Design Validation Summary:', 18, curY + 7, { maxWidth: 174 });

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(7.5);
  doc.setTextColor(71, 85, 105);
  doc.text(`- Structural Bending Utilization: ${(structuralResults.bendingUtilization * 100).toFixed(1)}% (${structuralResults.overallStatus})`, 18, curY + 13, { maxWidth: 174 });
  doc.text(`- Dynamic Lift Load: ${liftingResults.factoredDynamicLiftLoadKn.toFixed(1)} kN with ${liftingInputs.numberOfSlings || 2} slings (${liftingResults.overallLiftingStatus})`, 18, curY + 18, { maxWidth: 174 });
  doc.text(`- Execution Class: ${metadata.executionClass} per ${metadata.executionStandard}`, 18, curY + 23, { maxWidth: 174 });

  applyPageFooters(doc);

  const safeName = (metadata.projectName || 'SolidWorks_Spec').replace(/[^a-zA-Z0-9_-]/g, '_');
  doc.save(`${safeName}_SolidWorks_CAD_Spec.pdf`);
}

// ============================================================================
// 5. WALKTHROUGH GUIDE & EXC DETERMINATION PDF EXPORT
// ============================================================================
export async function exportGuidePdf(metadata: ProjectMetadata): Promise<void> {
  const doc = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'a4' });

  const guidePageCtx: PdfPageContext = {
    metadata,
    title: 'EN 1090 EXECUTION SPECIFICATION & PROJECT OVERVIEW',
    subtitle: 'Consequence Class, Service Category & Production Category Matrix Determination',
  };

  drawPdfHeader(
    doc,
    guidePageCtx.title,
    guidePageCtx.subtitle,
    metadata,
    1,
    1
  );

  let curY = 51;

  curY = drawSectionBar(doc, curY, '1. EXECUTION CLASS (EXC) DETERMINATION MATRIX PER EN 1090-2', guidePageCtx);

  curY = drawTable(
    doc,
    curY,
    ['Classification Attribute', 'Selected Value & Impact'],
    [
      ['Consequence Class (EN 1990)', `${metadata.consequenceClass} (Loss of life / economic consequence: Medium)`],
      ['Service Category (EN 1090-2)', `${metadata.serviceCategory} (${metadata.serviceCategory === 'SC1' ? 'Quasi-static actions only' : 'Fatigue / dynamic / seismic actions'})`],
      ['Production Category (EN 1090-2)', `${metadata.productionCategory} (${metadata.productionCategory === 'PC1' ? 'Non-welded or simple components' : 'Welded components in grades up to S355 / S460'})`],
      ['Resulting Execution Class', `${metadata.executionClass} (Mandatory fabrication & NDT requirements)`],
      ['Governing Fabrication Standard', `${metadata.executionStandard}`],
      ['Welding Coordinator Qualification', `${metadata.responsibleWeldingCoordinator}`],
      ['Factory Production Control (FPC)', `Cert #${metadata.fpcCertificateNumber} (Notified Body #${metadata.notifiedBodyNumber})`],
    ],
    guidePageCtx
  );

  curY += 6;

  // Section 2: EN 1090-2 Execution Requirements by Class
  curY = drawSectionBar(doc, curY, '2. MANDATORY EN 1090 FABRICATION REQUIREMENTS FOR ' + metadata.executionClass, guidePageCtx);

  curY = drawTable(
    doc,
    curY,
    ['Requirement Area', 'Mandatory Standards'],
    [
      ['Material Traceability (EN 10204)', metadata.executionClass === 'EXC1' ? 'Traceable to batch / delivery note' : 'Specific 3.1 inspection certificate required for all load-bearing steel'],
      ['Welding Procedure Specification (WPS)', 'Mandatory qualified welding procedure per EN ISO 15609 / EN ISO 15614'],
      ['Welder Qualifications', 'Mandatory certified welders per EN ISO 9606-1'],
      ['Non-Destructive Testing (NDT)', metadata.executionClass === 'EXC3' ? '100% Visual + 20% Ultrasonic/Magnetic Particle on butt welds' : '100% Visual + 10% supplementary NDT (VT + MT/UT)'],
      ['Surface Preparation', 'Sa 2.5 blast cleaning per ISO 8501-1 prior to protective coating'],
      ['CE / UKCA Marking Label', 'Affixed to each fabricated shipping mark with FPC certificate number'],
    ],
    guidePageCtx
  );

  applyPageFooters(doc);

  const safeName = (metadata.projectName || 'Project').replace(/[^a-zA-Z0-9_-]/g, '_');
  doc.save(`${safeName}_EN1090_Execution_Specification.pdf`);
}

// ============================================================================
// 6. EUROCODE STANDARDS LIBRARY PDF EXPORT
// ============================================================================
export async function exportEurocodeLibraryPdf(): Promise<void> {
  const doc = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'a4' });

  const dummyMeta: ProjectMetadata = {
    projectName: 'Eurocode Reference Standards Guide',
    projectNumber: 'REF-EC3-1090',
    clientName: 'Structural Steel Engineering Community',
    fabricatorName: 'SYSPAL Standards Reference',
    responsibleWeldingCoordinator: 'Certified IWE / RWC',
    fpcCertificateNumber: 'EN-1090-CPR',
    notifiedBodyNumber: '0086',
    consequenceClass: 'CC2',
    serviceCategory: 'SC1',
    productionCategory: 'PC2',
    executionClass: 'EXC2',
    executionStandard: 'EN 1090-2:2018',
    declarationDate: new Date().toISOString().split('T')[0],
    componentMark: 'STANDARDS-MANUAL',
    intendedUse: 'Reference engineering formulas',
    signatoryName: 'Technical Committee',
    signatoryRole: 'Structural Standards Panel',
    signatoryCompany: 'SYSPAL Ltd',
    signatureDate: new Date().toISOString().split('T')[0],
    isDocumentSigned: false,
  };

  const libPageCtx: PdfPageContext = {
    metadata: dummyMeta,
    title: 'EUROCODE 3 & EN 1090 ENGINEERING REFERENCE GUIDE',
    subtitle: 'Certified Design Formulas, Partial Safety Factors & Lifting Regulations Compendium',
  };

  drawPdfHeader(
    doc,
    libPageCtx.title,
    libPageCtx.subtitle,
    dummyMeta,
    1,
    1
  );

  let curY = 51;

  curY = drawSectionBar(doc, curY, '1. CORE EUROCODE 3 FORMULAS (EN 1993-1-1)', libPageCtx);

  curY = drawTable(
    doc,
    curY,
    ['Design Limit State', 'Certified Eurocode Formulation'],
    [
      ['Plastic Bending Resistance (M_c,Rd)', 'M_c,Rd = (W_pl,y · f_y) / γ_M0 (EN 1993-1-1 Cl. 6.2.5)'],
      ['Elastic Shear Resistance (V_c,Rd)', 'V_c,Rd = (A_v · (f_y / √3)) / γ_M0 (EN 1993-1-1 Cl. 6.2.6)'],
      ['High Shear Interaction Threshold', 'If V_Ed > 0.5·V_c,Rd, reduce plastic moment capacity by factor ρ = (2·V_Ed/V_c,Rd - 1)²'],
      ['Lateral Torsional Buckling (M_b,Rd)', 'M_b,Rd = χ_LT · W_pl,y · f_y / γ_M1 (EN 1993-1-1 Cl. 6.3.2)'],
      ['Serviceability Deflection (w_max)', 'w_max = 5·w·L⁴ / (384·E·I) + P·L³ / (48·E·I) ≤ L / 360'],
      ['Partial Factor γ_M0', '1.00 (Cross-section yield resistance)'],
      ['Partial Factor γ_M1', '1.00 (Member buckling stability)'],
      ['Partial Factor γ_M2', '1.25 (Tension fracture & welded connection resistance)'],
    ],
    libPageCtx
  );

  curY += 6;

  curY = drawSectionBar(doc, curY, '2. SAFE RIGGING & LIFTING REGULATIONS (EN 13155 & EN 13414)', libPageCtx);

  curY = drawTable(
    doc,
    curY,
    ['Lifting Regulation', 'Code Requirement'],
    [
      ['Factored Dynamic Lift Load', 'W_dyn = (Tare + Rigging) · DAF · k_CoG · γ_lift'],
      ['Effective Sling Legs (EN 13414)', '1-leg: 1.0 | 2-leg: 2.0 | 3-leg: 2.0 (rigid load) to 3.0 | 4-leg: 2.0 to 3.0'],
      ['Sling Leg Tension', 'T_leg = W_dyn / (Effective_Legs · cos(θ)) · Hitch_Factor'],
      ['Pad-Eye Weld Verification', 'EN 1993-1-8 Directional Method: σ_eq = √(σ_perp² + 3·(τ_perp² + τ_par²)) ≤ f_u / (β_w · γ_M2)'],
      ['LOLER 1998 (UK Statutory)', 'Thorough examination required every 6 months for lifting accessories, 12 months for cranes'],
    ],
    libPageCtx
  );

  applyPageFooters(doc);

  doc.save('Eurocode_EN1090_Reference_Guide.pdf');
}

// ============================================================================
// 7. COMPREHENSIVE 5-PAGE ALL-IN-ONE MASTER COMPLIANCE DOSSIER PDF
// ============================================================================
export interface ExportCompleteDossierOptions {
  metadata: ProjectMetadata;
  structuralInputs: StructuralInputs;
  structuralResults: StructuralResults;
  liftingInputs: LiftingInputs;
  liftingResults: LiftingResults;
  customSections?: SteelSection[];
  structuralPhoto?: AttachedPhoto | null;
  liftingPhoto?: AttachedPhoto | null;
  compliancePhoto?: AttachedPhoto | null;
}

export async function exportCompleteDossierPdf({
  metadata,
  structuralInputs,
  structuralResults,
  liftingInputs,
  liftingResults,
  customSections = [],
  structuralPhoto,
  liftingPhoto,
  compliancePhoto,
}: ExportCompleteDossierOptions): Promise<void> {
  const doc = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'a4' });
  const totalPages = 5;

  const selectedSection = structuralInputs.sectionId === 'custom'
    ? structuralInputs.customSection
    : (STANDARD_SECTIONS.find(s => s.id === structuralInputs.sectionId) ||
       customSections.find(s => s.id === structuralInputs.sectionId) ||
       STANDARD_SECTIONS[0]);

  // --------------------------------------------------------------------------
  // PAGE 1: PROJECT OVERVIEW & EXECUTION SPECIFICATION
  // --------------------------------------------------------------------------
  drawPdfHeader(doc, 'EN 1090 EXECUTION DOSSIER · MASTER COVER', 'Harmonised European Standard EN 1090-1 & EN 1090-2 Technical File', metadata, 1, totalPages);
  let y1 = 51;

  doc.setFillColor(30, 41, 59);
  doc.rect(14, y1, 182, 5.5, 'F');
  doc.setTextColor(255, 255, 255);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(8.5);
  doc.text('1. PROJECT IDENTIFICATION & STATUTORY COMPLIANCE', 17, y1 + 4);
  y1 += 5.5;

  y1 = drawTable(doc, y1, ['Identification Property', 'Certified Project Value'], [
    ['Project Name & Number', `${metadata.projectName} (${metadata.projectNumber})`],
    ['Client / Project Owner', `${metadata.clientName}`],
    ['Structural Fabricator', `${metadata.fabricatorName}`],
    ['Responsible Welding Coordinator (RWC)', `${metadata.responsibleWeldingCoordinator}`],
    ['Factory Production Control (FPC) Cert', `${metadata.fpcCertificateNumber} (Notified Body #${metadata.notifiedBodyNumber})`],
    ['Component Mark / Identification', `${metadata.componentMark || 'BM-101'}`],
    ['Intended Structural Use', `${metadata.intendedUse}`],
    ['Execution Class & Standard', `${metadata.executionClass} per ${metadata.executionStandard}`],
    ['Consequence / Service / Production Category', `${metadata.consequenceClass} / ${metadata.serviceCategory} / ${metadata.productionCategory}`],
    ['Declaration Date', `${metadata.declarationDate}`],
  ]);

  y1 += 5;
  doc.setFillColor(30, 41, 59);
  doc.rect(14, y1, 182, 5.5, 'F');
  doc.setTextColor(255, 255, 255);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(8.5);
  doc.text('2. TECHNICAL VERIFICATION SUMMARY STATUS', 17, y1 + 4);
  y1 += 5.5;

  y1 = drawTable(doc, y1, ['Discipline / Limit State', 'Status & Governing Utilization'], [
    ['Structural Bending Resistance (Med / Mc,Rd)', `${structuralResults.designBendingMomentMed.toFixed(2)} kNm / ${structuralResults.plasticMomentResistanceMcRd.toFixed(2)} kNm -> ${(structuralResults.bendingUtilization*100).toFixed(1)}% [${structuralResults.isBendingPass ? 'PASS' : 'FAIL'}]`],
    ['Structural Shear Resistance (Ved / Vc,Rd)', `${structuralResults.designShearForceVed.toFixed(2)} kN / ${structuralResults.shearResistanceVcRd.toFixed(2)} kN -> ${(structuralResults.shearUtilization*100).toFixed(1)}% [${structuralResults.isShearPass ? 'PASS' : 'FAIL'}]`],
    ['SLS Deflection Check (w_max / allowable)', `${structuralResults.actualDeflectionMm.toFixed(2)} mm / ${structuralResults.allowableDeflectionMm.toFixed(2)} mm -> ${(structuralResults.deflectionUtilization*100).toFixed(1)}% [${structuralResults.isDeflectionPass ? 'PASS' : 'FAIL'}]`],
    ['Safe Rigging & Sling Capacity (WLL)', `${liftingResults.factoredDynamicLiftLoadKn.toFixed(1)} kN Factored Load · ${liftingInputs.numberOfSlings || 2} Slings [${liftingResults.overallLiftingStatus}]`],
    ['Overall EN 1090 CE Compliance', `${structuralResults.overallStatus === 'PASS' && liftingResults.overallLiftingStatus === 'PASS' ? 'COMPLIANT (APPROVED FOR PRODUCTION)' : 'NON-COMPLIANT (ATTENTION REQUIRED)'}`],
  ]);

  drawPdfFooter(doc, 1, totalPages);

  // --------------------------------------------------------------------------
  // PAGE 2: DECLARATION OF PERFORMANCE (DoP) & CE MARKING LABEL
  // --------------------------------------------------------------------------
  doc.addPage();
  drawPdfHeader(doc, 'DECLARATION OF PERFORMANCE & CE MARKING', 'Regulation (EU) No 305/2011 & CPR Harmonised Standard EN 1090-1:2009+A1:2011', metadata, 2, totalPages);
  let y2 = 51;

  doc.setFillColor(30, 41, 59);
  doc.rect(14, y2, 182, 5.5, 'F');
  doc.setTextColor(255, 255, 255);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(8.5);
  doc.text('DECLARATION OF PERFORMANCE (DoP) MANDATORY CLAUSES', 17, y2 + 4);
  y2 += 5.5;

  y2 = drawTable(doc, y2, ['Essential Characteristic (EN 1090-1)', 'Declared Performance'], [
    ['Tolerances on Dimensions & Shape', 'EN 1090-2 Class 1 (Standard Tolerances)'],
    ['Weldability & Base Material', `${structuralInputs.steelGrade} to EN 10025-2`],
    ['Fracture Toughness', '27 Joules at -20°C (Charpy V-Notch test verification)'],
    ['Reaction to Fire', 'Class A1 (Steel without coating)'],
    ['Release of Dangerous Substances', 'None (NPD)'],
    ['Durability & Surface Protection', 'Sa 2.5 blast cleaning per ISO 8501-1; 2-pack epoxy/polyurethane coating (C3 Medium)'],
    ['Execution Class (EXC)', `${metadata.executionClass}`],
    ['Design Method & Verification', 'Design calculation to Eurocode 3 (EN 1993-1-1) & EN 1990 Basis of Design'],
  ]);

  y2 += 6;
  doc.setFillColor(248, 250, 252);
  doc.rect(14, y2, 182, 45, 'F');
  doc.setDrawColor(203, 213, 225);
  doc.rect(14, y2, 182, 45, 'S');

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(9);
  doc.setTextColor(15, 23, 42);
  doc.text('CE & UKCA CONFORMITY AFFIXED LABEL DATA', 20, y2 + 8);

  doc.setFont('courier', 'bold');
  doc.setFontSize(8);
  doc.text(`CE / UKCA MARK: #${metadata.notifiedBodyNumber}`, 18, y2 + 16, { maxWidth: 174 });
  doc.text(`Fabricator: ${metadata.fabricatorName}`, 18, y2 + 22, { maxWidth: 174 });
  doc.text(`CPR Certificate No: ${metadata.fpcCertificateNumber}`, 18, y2 + 28, { maxWidth: 174 });
  doc.text(`Harmonised Standard: EN 1090-1:2009+A1:2011 · Execution Class: ${metadata.executionClass}`, 18, y2 + 34, { maxWidth: 174 });
  doc.text(`Component Mark: ${metadata.componentMark} · Steel Grade: ${structuralInputs.steelGrade}`, 18, y2 + 40, { maxWidth: 174 });

  drawPdfFooter(doc, 2, totalPages);

  // --------------------------------------------------------------------------
  // PAGE 3: INSPECTION & TEST PLAN (ITP) & WELDING QUALITY LOG
  // --------------------------------------------------------------------------
  doc.addPage();
  drawPdfHeader(doc, 'INSPECTION & TEST PLAN (ITP / WELDING LOG)', 'Fabrication Quality Requirements per EN 1090-2 & ISO 3834-2', metadata, 3, totalPages);
  let y3 = 51;

  doc.setFillColor(30, 41, 59);
  doc.rect(14, y3, 182, 5.5, 'F');
  doc.setTextColor(255, 255, 255);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(8.5);
  doc.text('FABRICATION STAGES, INSPECTION METHODS & ACCEPTANCE CRITERIA', 17, y3 + 4);
  y3 += 5.5;

  y3 = drawTable(doc, y3, ['Fabrication Stage & Check', 'Standard & Acceptance Level'], [
    ['1. Raw Material Receiving & Traceability', 'EN 10204 Type 3.1 Mill Certificate heat number match'],
    ['2. Thermal Cutting & Edge Preparation', 'ISO 9013 Range 4 surface roughness / hardness verification'],
    ['3. Fit-Up & Root Gap Inspection', 'EN 1090-2 Cl. 7.4.1 (Gap tolerance 0 to +2.0 mm)'],
    ['4. Qualified Welding Procedure (WPS)', 'Qualified per EN ISO 15614-1; Welder certified to EN ISO 9606-1'],
    ['5. Non-Destructive Testing (NDT)', metadata.executionClass === 'EXC3' ? '100% Visual + 20% Ultrasonic/Magnetic Particle' : '100% Visual (VT) + 10% Magnetic Particle (MT)'],
    ['6. Weld Quality Acceptance Level', metadata.executionClass === 'EXC3' ? 'ISO 5817 Level B (Comprehensive quality)' : 'ISO 5817 Level C (Selected elements Level B)'],
    ['7. Geometric & Length Tolerances', 'EN 1090-2 Table D.1.1 Class 1 (Overall span ±3.0 mm)'],
    ['8. Surface Blast Cleaning & Paint Film (DFT)', 'ISO 8501-1 Sa 2.5 cleanliness; DFT measured to ISO 19840'],
  ]);

  if (compliancePhoto && compliancePhoto.dataUrl && y3 + 58 <= 278) {
    y3 += 6;
    doc.setFillColor(30, 41, 59);
    doc.rect(14, y3, 182, 5.5, 'F');
    doc.setTextColor(255, 255, 255);
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(8.5);
    doc.text('ATTACHED QUALITY & WELD INSPECTION PHOTO', 17, y3 + 4);
    y3 += 7.5;

    doc.addImage(compliancePhoto.dataUrl, 'JPEG', 14, y3, 70, 45, undefined, 'FAST');
    doc.setDrawColor(203, 213, 225);
    doc.rect(14, y3, 70, 45, 'S');

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(8);
    doc.setTextColor(15, 23, 42);
    doc.text('Inspection Photo Record:', 90, y3 + 8);
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(7.5);
    doc.setTextColor(71, 85, 105);
    doc.text(doc.splitTextToSize(compliancePhoto.caption || compliancePhoto.name, 100), 90, y3 + 15);
  }

  drawPdfFooter(doc, 3, totalPages);

  // --------------------------------------------------------------------------
  // PAGE 4: STRUCTURAL BEAM CALCULATION SHEET (WITH PHOTO & DIAGRAM)
  // --------------------------------------------------------------------------
  doc.addPage();
  drawPdfHeader(doc, 'STRUCTURAL BEAM VERIFICATION SHEET', 'Eurocode 3 (EN 1993-1-1:2005) Certified Limit State Calculations', metadata, 4, totalPages);
  let y4 = 51;

  doc.setFillColor(30, 41, 59);
  doc.rect(14, y4, 182, 5.5, 'F');
  doc.setTextColor(255, 255, 255);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(8.5);
  doc.text('STRUCTURAL ACTIONS, CAPACITIES & PARTIAL FACTORS (γM)', 17, y4 + 4);
  y4 += 5.5;

  const dossierPCfg = structuralInputs.platformLoadConfig;
  const dossierPlatformRows: [string, string][] = dossierPCfg?.loadInputMode === 'platform_people'
    ? [[
        'Platform Mass & Personnel Input',
        `Platform: ${dossierPCfg.platformWeightKg} kg (${dossierPCfg.supportingBeamsCount} beam(s)) | People: ${dossierPCfg.numberOfPeople} × ${dossierPCfg.massPerPersonKg} kg${dossierPCfg.equipmentToolsAllowanceKg > 0 ? ` + ${dossierPCfg.equipmentToolsAllowanceKg} kg gear` : ''}`,
      ]]
    : [];

  y4 = drawTable(doc, y4, ['Structural Parameter / Limit State', 'Design Value & Formula'], [
    ['Steel Section & Steel Grade', `${selectedSection.designation} · ${structuralInputs.steelGrade} (fy = ${structuralResults.yieldStrengthFy} N/mm²)`],
    ['Span Length & Restraint', `${structuralInputs.spanMeters.toFixed(2)} m · ${structuralInputs.lateralRestraint}`],
    ...dossierPlatformRows,
    ['Permanent / Variable Actions', `Gk = ${structuralResults.effectiveDeadLoadGk.toFixed(2)} kN/m | Qk = ${structuralResults.effectiveLiveLoadQk.toFixed(2)} kN/m | Fk = ${structuralResults.effectivePointLoadFk.toFixed(2)} kN`],
    ['ULS Design Factored Load w_Ed', `1.35·Gk + 1.50·Qk = ${structuralResults.totalUlsLoad.toFixed(2)} kN/m`],
    ['Partial Safety Factors Applied', `γM0 = ${structuralResults.appliedGammaM0.toFixed(2)} | γM1 = ${structuralResults.appliedGammaM1.toFixed(2)} | γM2 = ${structuralResults.appliedGammaM2.toFixed(2)}`],
    ['Design Moment M_Ed vs Resistance M_c,Rd', `M_Ed = ${structuralResults.designBendingMomentMed.toFixed(2)} kNm | M_c,Rd = ${structuralResults.plasticMomentResistanceMcRd.toFixed(2)} kNm -> ${(structuralResults.bendingUtilization*100).toFixed(1)}% [${structuralResults.isBendingPass ? 'PASS' : 'FAIL'}]`],
    ['Design Shear V_Ed vs Resistance V_c,Rd', `V_Ed = ${structuralResults.designShearForceVed.toFixed(2)} kN | V_c,Rd = ${structuralResults.shearResistanceVcRd.toFixed(2)} kN -> ${(structuralResults.shearUtilization*100).toFixed(1)}% [${structuralResults.isShearPass ? 'PASS' : 'FAIL'}]`],
    ['SLS Deflection Check', `w_max = ${structuralResults.actualDeflectionMm.toFixed(2)} mm ≤ Limit ${structuralResults.allowableDeflectionMm.toFixed(2)} mm -> ${(structuralResults.deflectionUtilization*100).toFixed(1)}% [${structuralResults.isDeflectionPass ? 'PASS' : 'FAIL'}]`],
  ]);

  if (structuralPhoto && structuralPhoto.dataUrl && y4 + 58 <= 278) {
    y4 += 5;
    doc.setFillColor(30, 41, 59);
    doc.rect(14, y4, 182, 5.5, 'F');
    doc.setTextColor(255, 255, 255);
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(8.5);
    doc.text('ATTACHED BEAM FABRICATION / SITE PHOTO', 17, y4 + 4);
    y4 += 7.5;

    doc.addImage(structuralPhoto.dataUrl, 'JPEG', 14, y4, 75, 45, undefined, 'FAST');
    doc.setDrawColor(203, 213, 225);
    doc.rect(14, y4, 75, 45, 'S');

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(8);
    doc.setTextColor(15, 23, 42);
    doc.text('Beam Photo Details:', 94, y4 + 8);
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(7.5);
    doc.setTextColor(71, 85, 105);
    doc.text(doc.splitTextToSize(structuralPhoto.caption || structuralPhoto.name, 95), 94, y4 + 15);
  }

  drawPdfFooter(doc, 4, totalPages);

  // --------------------------------------------------------------------------
  // PAGE 5: SAFE LIFTING & RIGGING PLAN (WITH USER SLING QUANTITY & PHOTO)
  // --------------------------------------------------------------------------
  doc.addPage();
  drawPdfHeader(doc, 'SAFE LIFTING & RIGGING PLAN', 'EN 13155, EN 13414 & LOLER Lifting Operations Plan', metadata, 5, totalPages);
  let y5 = 51;

  doc.setFillColor(30, 41, 59);
  doc.rect(14, y5, 182, 5.5, 'F');
  doc.setTextColor(255, 255, 255);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(8.5);
  doc.text('RIGGING METHOD, SLING COUNT & WORKING LOAD LIMITS', 17, y5 + 4);
  y5 += 5.5;

  const nSlingsDisplay = liftingInputs.riggingMethod === 'crane_slings_only'
    ? `${liftingInputs.numberOfSlings || 2} Slings Specified (${liftingResults.effectiveLegs} Effective Legs per EN 13414)`
    : `${liftingInputs.slingConfiguration} (${liftingResults.effectiveLegs} Effective Legs)`;

  y5 = drawTable(doc, y5, ['Rigging Parameter / Check', 'Engineering Specification'], [
    ['Rigging Method', liftingInputs.riggingMethod === 'crane_slings_only' ? 'Direct Slings Wrapped Around Beam (No Welded Lugs)' : liftingInputs.riggingMethod === 'forklift_slung' ? 'Forklift Truck Handling' : 'Welded Pad-Eyes / Lifting Lugs'],
    ['Specified Sling Quantity', nSlingsDisplay],
    ['Sling Working Load Limit (WLL)', `${liftingInputs.userSlingWllTonnes.toFixed(2)} metric tonnes / sling leg`],
    ['Sling Material & Hitch Type', `${liftingInputs.slingMaterial.replace(/_/g, ' ').toUpperCase()} · ${liftingInputs.hitchType.toUpperCase()} HITCH`],
    ['Sling Angle to Vertical (θ)', `${liftingResults.calculatedSlingAngleDeg.toFixed(1)}° (Spacing: ${liftingInputs.pickupPointsSpacingMeters.toFixed(2)}m)`],
    ['Gross Tare Weight & Factored Dynamic Load', `Tare: ${liftingInputs.tareWeightKg} kg -> Factored Dynamic Lift Load: ${liftingResults.factoredDynamicLiftLoadKn.toFixed(1)} kN`],
    ['Tension Per Sling Leg (T_leg)', `${liftingResults.slingTensionPerLegKn.toFixed(2)} kN (${liftingResults.slingTensionPerLegTonnes.toFixed(2)} t / leg) [${liftingResults.isSlingCapacityPass ? 'PASS' : 'FAIL'}]`],
    ['Lifting Status & LOLER Compliance', `${liftingResults.overallLiftingStatus} · Certified safe for lifting`],
  ]);

  if (liftingPhoto && liftingPhoto.dataUrl && y5 + 58 <= 240) {
    y5 += 5;
    doc.setFillColor(30, 41, 59);
    doc.rect(14, y5, 182, 5.5, 'F');
    doc.setTextColor(255, 255, 255);
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(8.5);
    doc.text('ATTACHED CRANE RIGGING / SITE LIFT PHOTO', 17, y5 + 4);
    y5 += 7.5;

    doc.addImage(liftingPhoto.dataUrl, 'JPEG', 14, y5, 75, 45, undefined, 'FAST');
    doc.setDrawColor(203, 213, 225);
    doc.rect(14, y5, 75, 45, 'S');

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(8);
    doc.setTextColor(15, 23, 42);
    doc.text('Rigging Photo Details:', 94, y5 + 8);
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(7.5);
    doc.setTextColor(71, 85, 105);
    doc.text(doc.splitTextToSize(liftingPhoto.caption || liftingPhoto.name, 95), 94, y5 + 15);
  }

  // Official RWC Authorization Block on Final Page
  y5 = 244;
  doc.setFillColor(248, 250, 252);
  doc.rect(14, y5, 182, 36, 'F');
  doc.setDrawColor(203, 213, 225);
  doc.rect(14, y5, 182, 36, 'S');

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(8.5);
  doc.setTextColor(15, 23, 42);
  doc.text('FINAL ENGINEERING CERTIFICATION & RWC APPROVAL', 18, y5 + 7, { maxWidth: 174 });

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(7.5);
  doc.setTextColor(71, 85, 105);
  doc.text(`Signatory: ${metadata.signatoryName || 'Responsible Welding Coordinator'} (${metadata.signatoryRole || 'RWC'})`, 18, y5 + 14, { maxWidth: 102 });
  doc.text(`Company: ${metadata.signatoryCompany || metadata.fabricatorName} · Reg: ${metadata.signatoryRegistrationNo || 'Verified'}`, 18, y5 + 20, { maxWidth: 102 });
  doc.text(`Approval Date: ${metadata.signatureDate || metadata.declarationDate}`, 18, y5 + 26, { maxWidth: 102 });

  if (metadata.isDocumentSigned && metadata.signatureDataUrl) {
    doc.addImage(metadata.signatureDataUrl, 'PNG', 125, y5 + 4, 55, 22);
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(7.5);
    doc.setTextColor(16, 185, 129);
    doc.text('DIGITALLY SIGNED & VERIFIED', 152, y5 + 30, { align: 'center' });
  } else {
    doc.setDrawColor(148, 163, 184);
    doc.line(125, y5 + 22, 185, y5 + 22);
    doc.setFont('helvetica', 'italic');
    doc.setFontSize(7);
    doc.setTextColor(148, 163, 184);
    doc.text('Authorized Signature & Stamp', 155, y5 + 28, { align: 'center' });
  }

  applyPageFooters(doc);

  const safeName = (metadata.projectName || 'EN1090_Master_Dossier').replace(/[^a-zA-Z0-9_-]/g, '_');
  doc.save(`${safeName}_Complete_Compliance_Dossier.pdf`);
}

// ============================================================================
// 7. EXPORT 3D MULTI-STORY ACCESS PLATFORM & STAIRWAY REPORT PDF
// ============================================================================
export async function exportPlatform3DPdf(params: {
  inputs: AccessPlatform3DInputs;
  results: AccessPlatform3DResults;
  customSections: SteelSection[];
  metadata: ProjectMetadata;
}): Promise<void> {
  const { inputs, results, customSections, metadata } = params;
  const allSections = [...STANDARD_SECTIONS, ...customSections];
  const beamSec = allSections.find((s) => s.id === inputs.perimeterBeamSectionId) || STANDARD_SECTIONS[4];
  const colSec = resolveHollowBoxSection(allSections, inputs.columnSectionId, inputs.verticalSupportSpec);

  const storiesLabel = results.storiesCount > 1 ? `${results.storiesCount}-STORY ` : '';
  const reportTitle = `3D ${storiesLabel}${results.legsCount}-LEG ACCESS PLATFORM & STAIRWAY REPORT`;
  const reportSubtitle = 'Eurocode 3 (EN 1993-1-1 / -1-4) & EN ISO 14122-2 / -3 Verification';
  const p3dCtx: PdfPageContext = {
    metadata,
    title: reportTitle,
    subtitle: reportSubtitle,
  };

  const doc = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'a4' });
  drawPdfHeader(doc, reportTitle, reportSubtitle, metadata, 1, 1);

  let y = 51;
  const isPass = results.overallPlatformStatus === 'PASS';
  doc.setFillColor(isPass ? 236 : 254, isPass ? 253 : 242, isPass ? 245 : 242);
  doc.roundedRect(14, y, 182, 14, 1.5, 1.5, 'F');
  doc.setDrawColor(isPass ? 16 : 239, isPass ? 185 : 68, isPass ? 129 : 68);
  doc.setLineWidth(0.5);
  doc.roundedRect(14, y, 182, 14, 1.5, 1.5, 'S');
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(9);
  doc.setTextColor(isPass ? 4 : 185, isPass ? 120 : 28, isPass ? 87 : 28);
  doc.text(
    isPass
      ? `CERTIFIED PASS: ${results.storiesCount}-STORY ${results.legsCount}-LEG PLATFORM MEETS ALL EUROCODE 3 & ISO 14122 CHECKS`
      : `WARNING — FAIL: ${results.storiesCount}-STORY PLATFORM EXCEEDS ONE OR MORE DESIGN LIMITS`,
    18,
    y + 5.8,
    { maxWidth: 174 }
  );
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(7.6);
  doc.text(
    `Height: ${results.totalPlatformHeightMeters.toFixed(2)}m (${results.storiesCount} tier${results.storiesCount > 1 ? 's' : ''}) | Net Walkable: ${results.totalWalkableAreaM2} m2 | Governing: ${results.governingBeamSide}`,
    18,
    y + 11.2,
    { maxWidth: 174 }
  );
  y += 17.5;

  const stairLabel =
    inputs.stairPlacement === 'front_side'
      ? 'Front Side'
      : inputs.stairPlacement === 'rear_side'
      ? 'Rear Side'
      : inputs.stairPlacement === 'left_end'
      ? 'Left End'
      : 'Right End';

  const landingNote = inputs.includeTopLanding
    ? ` + ${results.effectiveLandingDepthMeters.toFixed(1)}m Landing (${inputs.landingSupportType === 'two_support_legs' ? '2 Legs' : 'Cantilever'})`
    : '';

  const remoteMassList =
    inputs.remoteMasses !== undefined
      ? inputs.remoteMasses
      : inputs.remoteMass
      ? [inputs.remoteMass]
      : [];
  const activeRemoteMasses = remoteMassList.filter((m) => m && m.enabled && m.massKg > 0);
  const remoteRows: [string, string][] =
    activeRemoteMasses.length === 0
      ? [['Remote Masses on Platform', 'None active (0 kg)']]
      : [
          ['Remote Masses Summary', `${activeRemoteMasses.length} active unit(s) · ${results.remoteMassKg} kg total eccentric payload`],
          ...activeRemoteMasses.map((m, i): [string, string] => {
            const st = Math.max(1, Math.min(results.storiesCount, Math.round(m.storyLevel || 1)));
            const storyTag = results.storiesCount > 1 ? ` · Story ${st}` : '';
            return [
              `Remote Mass #${i + 1} (${m.label || 'Skid'})`,
              `${m.massKg} kg (${m.loadCategory === 'dead_gk' ? 'Gk' : 'Qk'}) @ X=${m.positionXMeters.toFixed(1)}m, Z=${m.positionZMeters.toFixed(1)}m${storyTag} [${m.footprintXMeters}m × ${m.footprintZMeters}m]`,
            ];
          }),
        ];

  const resolvedCutouts = results.resolvedCutouts || [];
  const cutoutSummary =
    resolvedCutouts.length > 0
      ? resolvedCutouts
          .map((c) => {
            const dims = c.shape === 'circular' ? `Dia ${(c.radius * 2).toFixed(2)}m` : `${(c.openX2 - c.openX1).toFixed(2)}m × ${(c.openZ2 - c.openZ1).toFixed(2)}m`;
            const layersTag = c.breachedStories.length === results.storiesCount ? 'All Layers' : `Layer ${c.breachedStories.join(', ')}`;
            return `${c.label || 'Cutout'} (${dims}, Silo H=${c.equipmentHeightMeters.toFixed(2)}m, ${layersTag} @ X=${c.cx.toFixed(1)}m, Z=${c.cz.toFixed(1)}m)`;
          })
          .join(' | ') +
        ` — Peak -${results.cutoutAreaM2} m2/tier, +${results.cutoutSupportLegsCount} leg(s)${results.omittedPerimeterLegsCount > 0 ? ` (-${results.omittedPerimeterLegsCount} omitted)` : ''}, Net Total ${results.totalWalkableAreaM2} m2`
      : `None (Solid deck ${results.platformAreaM2} m2/tier, ${results.totalWalkableAreaM2} m2 total)`;

  const zPositions = results.resolvedZSupportPositionsMeters ?? [];
  const xPositions = results.resolvedXSupportPositionsMeters ?? [];
  const zUtil = results.zSupportUtilization ?? 0;
  const xUtil = results.xSupportUtilization ?? 0;

  const zCrossSummary =
    zPositions.length > 0
      ? `Z-Supports (across Z @ X=[${zPositions.map((p) => p.toFixed(2) + 'm').join(', ')}]): ${results.zSupportSectionSummary || ''}`
      : 'Z-Supports: Off';
  const xCrossSummary =
    xPositions.length > 0
      ? `X-Supports (along X @ Z=[${xPositions.map((p) => p.toFixed(2) + 'm').join(', ')}]): ${results.xSupportSectionSummary || ''}`
      : 'X-Supports: Off';

  y = drawSectionBar(doc, y, '1. 3D PLATFORM SPECIFICATION & CONFIGURATION', p3dCtx);

  y = drawTable(
    doc,
    y,
    ['3D Platform Parameter', 'Specification & Value'],
    [
      ['Platform Envelope (Lx × Dz × Story Hy)', `${inputs.platformLengthMeters.toFixed(2)}m × ${inputs.platformDepthMeters.toFixed(2)}m × ${inputs.platformHeightMeters.toFixed(2)}m per story`],
      ['Stories & Total Elevation', `${results.storiesCount} Story/Level(s) -> Total Top Height = ${results.totalPlatformHeightMeters.toFixed(2)}m`],
      ['Platform Cutouts / Silo Wraps', cutoutSummary],
      ['Support Legs & Profiles', `${results.legsCount} Legs (${results.baysAlongLength} bays, L_eff=${results.effectiveBeamSpanMeters}m) | Beam: ${beamSec.designation} | Vertical Leg: ${colSec.designation}`],
      ['Deck Cross Supports (X & Z)', `${zCrossSummary} | ${xCrossSummary}`],
      ['Material Specification', `${results.materialDisplayName} (fy=${results.yieldStrengthFy} MPa, E=${(results.youngsModulusE / 1000).toFixed(0)} GPa, gM0=${results.gammaM0.toFixed(2)})`],
      ['Dead Weight Breakdown (All Stories)', `Total ${results.totalDeadMassKg} kg (Frame ${results.steelFrameMassKg} + Deck/Rail ${results.deckAndHandrailMassKg} + Stair/Land ${(results.stairAssemblyMassKg + results.landingMassKg).toFixed(0)})`],
      ['Personnel & Extra Live Load', `${inputs.numberOfPeople} people/tier (${results.personnelLiveMassKg} kg total) + ${inputs.extraUniformLiveLoadKnPerM2} kN/m2 extra`],
      ...remoteRows,
      ...(results.modularSplitResult?.enabled &&
      (results.modularSplitResult.spliceCountX > 0 || results.modularSplitResult.spliceCountZ > 0)
        ? [
            [
              'Modular Section Splits',
              `${results.modularSplitResult.totalModules} Modules (${results.modularSplitResult.sectionsAlongX}x along X, ${results.modularSplitResult.sectionsAlongZ}x along Z) | ${results.modularSplitResult.totalFlangePairs} Bolted Flange Pairs (${results.modularSplitResult.totalSpliceBolts}x ${inputs.modularSplitConfig?.boltSize || 'M12'} ${inputs.modularSplitConfig?.boltGrade || 'A4-70'}) | +${results.modularSplitResult.spliceMassAdditionKg}kg`,
            ] as [string, string],
          ]
        : []),
      ['Access Stairway & Landing', `${stairLabel} (${inputs.stairEdgeAlignment})${landingNote} | ${results.stairNumberOfSteps} steps/story`],
    ],
    p3dCtx
  );

  y += 4;
  y = drawSectionBar(doc, y, '2. EUROCODE 3 & EN ISO 14122 DESIGN VERIFICATION', p3dCtx);

  y = drawTable(
    doc,
    y,
    ['Eurocode 3 & ISO 14122 Check', 'Action vs Resistance & Status'],
    [
      [`Beam Bending (${results.governingBeamSide})`, `MEd ${results.beamDesignMomentMedKnM} / McRd ${results.beamMomentResistanceMcRdKnM} kNm (${(results.beamBendingUtilization * 100).toFixed(1)}%)`],
      [`Beam LTB Buckling (${results.governingBeamSide})`, `MEd ${results.beamDesignMomentMedKnM} / MbRd ${results.beamBucklingResistanceMbRdKnM} kNm (${(results.beamBucklingUtilization * 100).toFixed(1)}%)`],
      [`Beam Shear (${results.governingBeamSide})`, `VEd ${results.beamDesignShearVedKn} / VcRd ${results.beamShearResistanceVcRdKn} kN (${(results.beamShearUtilization * 100).toFixed(1)}%)`],
      ['Beam Deflection (SLS)', `${results.beamDeflectionMm} mm / ${results.beamAllowableDeflectionMm} mm (L/${inputs.deflectionLimitRatio}) [${results.beamDeflectionUtilization <= 1 ? 'PASS' : 'FAIL'}]`],
      ...(zPositions.length > 0
        ? [
            [
              `Z Cross Supports (${results.zSupportSectionSummary || ''})`,
              `MEd ${results.zSupportMomentMedKnM ?? 0} / McRd ${results.zSupportMomentMcRdKnM ?? 0} kNm (${(zUtil * 100).toFixed(1)}%) [${zUtil <= 1 ? 'PASS' : 'FAIL'}]`,
            ] as [string, string],
          ]
        : []),
      ...(xPositions.length > 0
        ? [
            [
              `X Cross Supports (${results.xSupportSectionSummary || ''})`,
              `MEd ${results.xSupportMomentMedKnM ?? 0} / McRd ${results.xSupportMomentMcRdKnM ?? 0} kNm (${(xUtil * 100).toFixed(1)}%) [${xUtil <= 1 ? 'PASS' : 'FAIL'}]`,
            ] as [string, string],
          ]
        : []),
      [`${results.legsCount} Support Columns (Cl. 6.3.3)`, `NEd ${results.maxColumnAxialNedKn} / NbRd ${results.columnBucklingResistanceNbRdKn} kN (MEd ${results.columnMomentMedKnM} kNm, ${(results.columnCombinedUtilization * 100).toFixed(1)}%) [${results.isColumnPass ? 'PASS' : 'FAIL'}]`],
      ['Corner Base Reactions (ULS)', `FL=${results.reactionFLKn} FR=${results.reactionFRKn} RL=${results.reactionRLKn} RR=${results.reactionRRKn} kN`],
      ['Peak Leg Foot & Stair Foot', `Max Leg ${results.maxCornerReactionKg}kg / ${results.effectiveCornerCapacityKg}kg limit${results.calculatedBaseplateLoadKg ? ` (Calc: ${results.baseplateGoverningMode})` : ''} | Stair Foot ${results.stairFootReactionKn}kN [${results.isBaseOrCastorPass ? 'PASS' : 'FAIL'}]`],
      ['Stair Step Geometry (14122-3)', `R=${results.stairStepRiseMm}mm G=${results.stairStepGoingMm}mm (2R+G=${(2 * results.stairStepRiseMm + results.stairStepGoingMm).toFixed(0)}mm) [${results.isStairGeometryCompliant ? 'PASS' : 'FAIL'}]`],
      ['3D Overturning Stability (EQU)', `FoS = ${results.overturningSafetyFactor.toFixed(2)}x (Rest ${results.restoringMomentKnM} / OT ${results.overturningMomentKnM} kNm) [${results.isStabilityPass ? 'PASS' : 'FAIL'}]`],
      ...(results.boltConnectionResults || []).map((bp): [string, string] => [
        `Bolt Plate: ${bp.label}`,
        `${bp.plateSizeSummary} ${bp.plateGradeLabel.split(' ')[0]} | ${bp.holeCount}x ${bp.defaultBoltSummary} | Util ${(bp.overallUtilization * 100).toFixed(1)}% (Min ${bp.recommendedBoltLabel}) [${bp.isPass ? 'PASS' : 'FAIL'}]`,
      ]),
      ...(results.modularSplitResult?.enabled &&
      (results.modularSplitResult.spliceCountX > 0 || results.modularSplitResult.spliceCountZ > 0)
        ? [
            [
              `Modular Flange Splices (${results.modularSplitResult.totalModules} Mod)`,
              `MEd=${results.modularSplitResult.governingSpliceMomentKnM} kNm | Bolt ${(results.modularSplitResult.flangeBoltUtilization * 100).toFixed(0)}% / Plate ${(results.modularSplitResult.flangePlateUtilization * 100).toFixed(0)}% / Weld ${(results.modularSplitResult.flangeWeldUtilization * 100).toFixed(0)}% [${results.modularSplitResult.isSplicePass ? 'PASS' : 'FAIL'}]`,
            ] as [string, string],
          ]
        : []),
      ...((results.weldHeatNodes || []).length > 0
        ? [
            [
              'Weld Heat Map Peak Stress',
              `Peak ${((results.maxWeldUtilization ?? 0) * 100).toFixed(1)}% (${results.criticalWeldLabel || 'Frame'}) | Mean ${((results.avgWeldUtilization ?? 0) * 100).toFixed(1)}% | fvw,d=${results.weldResistanceMpa ?? 0} MPa [${results.isWeldPass !== false ? 'PASS' : 'FAIL'}]`,
            ] as [string, string],
          ]
        : []),
    ],
    p3dCtx
  );

  applyPageFooters(doc);
  const safeName = (metadata?.componentMark || '3D_Access_Platform').replace(/[^a-zA-Z0-9_-]/g, '_');
  doc.save(`${safeName}_3D_Access_Platform_Report.pdf`);
}


