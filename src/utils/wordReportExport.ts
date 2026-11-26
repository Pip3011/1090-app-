import {
  AlignmentType,
  BorderStyle,
  Document,
  Footer,
  Header,
  Packer,
  PageNumber,
  Paragraph,
  ShadingType,
  Table,
  TableCell,
  TableLayoutType,
  TableRow,
  TextRun,
  VerticalAlign,
  WidthType,
} from 'docx';
import {
  AccessPlatform3DInputs,
  AccessPlatform3DResults,
  LiftingInputs,
  LiftingResults,
  ProjectMetadata,
  SteelSection,
  StructuralInputs,
  StructuralResults,
} from '../types';
import { STANDARD_SECTIONS, STEEL_GRADES } from '../data/steelSections';
import { resolveHollowBoxSection } from './platform3dCalculations';

// SYSPAL Corporate Palette (Hex without #)
const SYSPAL_RED = 'D4142A';
const SYSPAL_DARK = '18181B';
const SLATE_900 = '0F172A';
const SLATE_700 = '334155';
const SLATE_600 = '475569';
const SLATE_200 = 'E2E8F0';
const SLATE_50 = 'F8FAFC';
const TINT_BG = 'FDF2F4';
const TINT_BORDER = 'F9D0D7';
const PASS_BG = 'ECFDF5';
const PASS_TEXT = '047857';
const PASS_BORDER = '6EE7B7';
const FAIL_BG = 'FEF2F2';
const FAIL_TEXT = 'B91C1C';
const FAIL_BORDER = 'FCA5A5';

// A4 Page Width = 11906 twips; 0.75" (1080 twips) L/R margins => 9746 twips content width
const CONTENT_W = 9746;

const DEFAULT_METADATA: ProjectMetadata = {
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
  declarationDate: new Date().toISOString().split('T')[0],
  componentMark: 'SYS-PF-101',
  intendedUse: 'Load-bearing hygienic stainless & structural access steelwork',
  signatoryName: 'Neil Biggs',
  signatoryRole: 'Responsible Welding Coordinator (ISO 14731 / RWC)',
  signatoryCompany: 'SYSPAL Ltd',
  signatureDate: new Date().toISOString().split('T')[0],
  isDocumentSigned: false,
};

function resolveMetadata(metadata?: ProjectMetadata): ProjectMetadata {
  return metadata ? { ...DEFAULT_METADATA, ...metadata } : DEFAULT_METADATA;
}

function triggerBlobDownload(blob: Blob, filename: string) {
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = filename;
  document.body.appendChild(anchor);
  anchor.click();
  document.body.removeChild(anchor);
  setTimeout(() => URL.revokeObjectURL(url), 1500);
}

function sanitizeFileSlug(raw: string): string {
  return (raw || 'SYSPAL_Report')
    .replace(/[^a-zA-Z0-9_-]+/g, '_')
    .replace(/^_+|_+$/g, '')
    .slice(0, 48);
}

function pct(util: number): string {
  return `${(util * 100).toFixed(1)}%`;
}

function marginPct(util: number): string {
  const rem = (1 - util) * 100;
  return rem >= 0 ? `${rem.toFixed(1)}% reserve` : `${Math.abs(rem).toFixed(1)}% over capacity`;
}

function cellBorders(color = SLATE_200, size = 4) {
  return {
    top: { style: BorderStyle.SINGLE, size, color },
    bottom: { style: BorderStyle.SINGLE, size, color },
    left: { style: BorderStyle.SINGLE, size, color },
    right: { style: BorderStyle.SINGLE, size, color },
  };
}

function createHeaderFooter(meta: ProjectMetadata, docTitle: string) {
  const header = new Header({
    children: [
      new Paragraph({
        border: {
          bottom: { style: BorderStyle.SINGLE, size: 12, color: SYSPAL_RED },
        },
        spacing: { after: 80 },
        children: [
          new TextRun({
            text: 'SYSPAL LTD',
            bold: true,
            size: 18,
            color: SYSPAL_RED,
            font: 'Calibri',
          }),
          new TextRun({
            text: `   |   ${docTitle}   |   Ref: ${meta.projectNumber} (${meta.componentMark})`,
            size: 16,
            color: SLATE_600,
            font: 'Calibri',
          }),
        ],
      }),
    ],
  });

  const footer = new Footer({
    children: [
      new Paragraph({
        alignment: AlignmentType.RIGHT,
        border: {
          top: { style: BorderStyle.SINGLE, size: 6, color: SLATE_200 },
        },
        spacing: { before: 80 },
        children: [
          new TextRun({
            text: `${meta.fabricatorName} · ${meta.executionStandard} (${meta.executionClass}) · Calculation Date: ${meta.declarationDate}   |   Page `,
            size: 16,
            color: SLATE_600,
            font: 'Calibri',
          }),
          new TextRun({
            children: [PageNumber.CURRENT],
            bold: true,
            size: 16,
            color: SYSPAL_DARK,
            font: 'Calibri',
          }),
          new TextRun({
            text: ' of ',
            size: 16,
            color: SLATE_600,
            font: 'Calibri',
          }),
          new TextRun({
            children: [PageNumber.TOTAL_PAGES],
            bold: true,
            size: 16,
            color: SYSPAL_DARK,
            font: 'Calibri',
          }),
        ],
      }),
    ],
  });

  return { header, footer };
}

function buildMasthead(reportTitle: string, subtitle: string, standardsBanner: string, meta: ProjectMetadata): (Paragraph | Table)[] {
  const bannerTable = new Table({
    width: { size: CONTENT_W, type: WidthType.DXA },
    columnWidths: [7246, 2500],
    layout: TableLayoutType.FIXED,
    rows: [
      new TableRow({
        children: [
          new TableCell({
            width: { size: 7246, type: WidthType.DXA },
            shading: { type: ShadingType.CLEAR, color: 'auto', fill: SYSPAL_RED },
            margins: { top: 180, bottom: 180, left: 220, right: 160 },
            borders: cellBorders(SYSPAL_RED, 6),
            verticalAlign: VerticalAlign.CENTER,
            children: [
              new Paragraph({
                spacing: { after: 40 },
                children: [
                  new TextRun({
                    text: 'SYSPAL  ',
                    bold: true,
                    size: 32,
                    color: 'FFFFFF',
                    font: 'Calibri',
                  }),
                  new TextRun({
                    text: 'TECHNICAL ENGINEERING REPORT',
                    bold: true,
                    size: 22,
                    color: 'FCE7EA',
                    font: 'Calibri',
                  }),
                ],
              }),
              new Paragraph({
                spacing: { after: 20 },
                children: [
                  new TextRun({
                    text: reportTitle,
                    bold: true,
                    size: 26,
                    color: 'FFFFFF',
                    font: 'Calibri',
                  }),
                ],
              }),
              new Paragraph({
                children: [
                  new TextRun({
                    text: subtitle,
                    size: 18,
                    color: 'FCE7EA',
                    font: 'Calibri',
                  }),
                ],
              }),
            ],
          }),
          new TableCell({
            width: { size: 2500, type: WidthType.DXA },
            shading: { type: ShadingType.CLEAR, color: 'auto', fill: SYSPAL_DARK },
            margins: { top: 180, bottom: 180, left: 160, right: 180 },
            borders: cellBorders(SYSPAL_DARK, 6),
            verticalAlign: VerticalAlign.CENTER,
            children: [
              new Paragraph({
                alignment: AlignmentType.RIGHT,
                spacing: { after: 40 },
                children: [
                  new TextRun({
                    text: 'DOCUMENT REF',
                    bold: true,
                    size: 14,
                    color: 'A1A1AA',
                    font: 'Calibri',
                  }),
                ],
              }),
              new Paragraph({
                alignment: AlignmentType.RIGHT,
                spacing: { after: 60 },
                children: [
                  new TextRun({
                    text: meta.projectNumber,
                    bold: true,
                    size: 20,
                    color: 'FFFFFF',
                    font: 'Consolas',
                  }),
                ],
              }),
              new Paragraph({
                alignment: AlignmentType.RIGHT,
                spacing: { after: 20 },
                children: [
                  new TextRun({
                    text: `Mark: ${meta.componentMark}`,
                    size: 16,
                    color: 'E4E4E7',
                    font: 'Consolas',
                  }),
                ],
              }),
              new Paragraph({
                alignment: AlignmentType.RIGHT,
                children: [
                  new TextRun({
                    text: `${meta.executionClass} · ${meta.consequenceClass}`,
                    bold: true,
                    size: 16,
                    color: 'FCA5A5',
                    font: 'Consolas',
                  }),
                ],
              }),
            ],
          }),
        ],
      }),
      new TableRow({
        children: [
          new TableCell({
            columnSpan: 2,
            width: { size: CONTENT_W, type: WidthType.DXA },
            shading: { type: ShadingType.CLEAR, color: 'auto', fill: SLATE_50 },
            margins: { top: 90, bottom: 90, left: 220, right: 220 },
            borders: cellBorders(SLATE_200, 4),
            children: [
              new Paragraph({
                children: [
                  new TextRun({
                    text: 'Governing Standards: ',
                    bold: true,
                    size: 17,
                    color: SYSPAL_DARK,
                    font: 'Calibri',
                  }),
                  new TextRun({
                    text: standardsBanner,
                    size: 17,
                    color: SLATE_700,
                    font: 'Calibri',
                  }),
                ],
              }),
            ],
          }),
        ],
      }),
    ],
  });

  const metaTable = new Table({
    width: { size: CONTENT_W, type: WidthType.DXA },
    columnWidths: [1800, 3073, 1800, 3073],
    layout: TableLayoutType.FIXED,
    rows: [
      buildMetaRow('Project Title', meta.projectName, 'Client / End User', meta.clientName),
      buildMetaRow('Fabricator', meta.fabricatorName, 'RWC / Engineer', meta.responsibleWeldingCoordinator),
      buildMetaRow('Execution Class', `${meta.executionClass} (${meta.consequenceClass}/${meta.serviceCategory}/${meta.productionCategory})`, 'Calculation Date', meta.declarationDate),
      buildMetaRow('FPC Certificate', `${meta.fpcCertificateNumber} (NB ${meta.notifiedBodyNumber})`, 'Intended Use', meta.intendedUse),
    ],
  });

  return [
    bannerTable,
    new Paragraph({ spacing: { after: 140 }, children: [] }),
    metaTable,
    new Paragraph({ spacing: { after: 180 }, children: [] }),
  ];
}

function buildMetaRow(l1: string, v1: string, l2: string, v2: string): TableRow {
  return new TableRow({
    children: [
      new TableCell({
        width: { size: 1800, type: WidthType.DXA },
        shading: { type: ShadingType.CLEAR, color: 'auto', fill: SLATE_50 },
        margins: { top: 70, bottom: 70, left: 120, right: 100 },
        borders: cellBorders(SLATE_200, 4),
        children: [
          new Paragraph({
            children: [new TextRun({ text: l1, bold: true, size: 17, color: SLATE_600, font: 'Calibri' })],
          }),
        ],
      }),
      new TableCell({
        width: { size: 3073, type: WidthType.DXA },
        margins: { top: 70, bottom: 70, left: 120, right: 100 },
        borders: cellBorders(SLATE_200, 4),
        children: [
          new Paragraph({
            children: [new TextRun({ text: v1, size: 17, color: SLATE_900, font: 'Calibri' })],
          }),
        ],
      }),
      new TableCell({
        width: { size: 1800, type: WidthType.DXA },
        shading: { type: ShadingType.CLEAR, color: 'auto', fill: SLATE_50 },
        margins: { top: 70, bottom: 70, left: 120, right: 100 },
        borders: cellBorders(SLATE_200, 4),
        children: [
          new Paragraph({
            children: [new TextRun({ text: l2, bold: true, size: 17, color: SLATE_600, font: 'Calibri' })],
          }),
        ],
      }),
      new TableCell({
        width: { size: 3073, type: WidthType.DXA },
        margins: { top: 70, bottom: 70, left: 120, right: 100 },
        borders: cellBorders(SLATE_200, 4),
        children: [
          new Paragraph({
            children: [new TextRun({ text: v2, size: 17, color: SLATE_900, font: 'Calibri' })],
          }),
        ],
      }),
    ],
  });
}

function buildVerdictBanner(isPass: boolean, headline: string, summaryNarrative: string): (Paragraph | Table)[] {
  const fill = isPass ? PASS_BG : FAIL_BG;
  const textCol = isPass ? PASS_TEXT : FAIL_TEXT;
  const borderCol = isPass ? PASS_BORDER : FAIL_BORDER;

  const box = new Table({
    width: { size: CONTENT_W, type: WidthType.DXA },
    columnWidths: [CONTENT_W],
    layout: TableLayoutType.FIXED,
    rows: [
      new TableRow({
        children: [
          new TableCell({
            width: { size: CONTENT_W, type: WidthType.DXA },
            shading: { type: ShadingType.CLEAR, color: 'auto', fill },
            margins: { top: 140, bottom: 140, left: 180, right: 180 },
            borders: {
              top: { style: BorderStyle.SINGLE, size: 8, color: borderCol },
              bottom: { style: BorderStyle.SINGLE, size: 8, color: borderCol },
              left: { style: BorderStyle.SINGLE, size: 36, color: textCol },
              right: { style: BorderStyle.SINGLE, size: 8, color: borderCol },
            },
            children: [
              new Paragraph({
                spacing: { after: 60 },
                children: [
                  new TextRun({
                    text: isPass ? 'VERIFICATION RESULT: PASS  —  ' : 'VERIFICATION RESULT: FAIL  —  ',
                    bold: true,
                    size: 22,
                    color: textCol,
                    font: 'Calibri',
                  }),
                  new TextRun({
                    text: headline,
                    bold: true,
                    size: 22,
                    color: SLATE_900,
                    font: 'Calibri',
                  }),
                ],
              }),
              new Paragraph({
                children: [
                  new TextRun({
                    text: summaryNarrative,
                    size: 19,
                    color: SLATE_700,
                    font: 'Calibri',
                  }),
                ],
              }),
            ],
          }),
        ],
      }),
    ],
  });

  return [box, new Paragraph({ spacing: { after: 200 }, children: [] })];
}

function buildSectionHeading(sectionNo: string, title: string, clauseNote?: string): Paragraph {
  return new Paragraph({
    spacing: { before: 180, after: 100 },
    shading: { type: ShadingType.CLEAR, color: 'auto', fill: SLATE_50 },
    border: {
      left: { style: BorderStyle.SINGLE, size: 28, color: SYSPAL_RED },
      bottom: { style: BorderStyle.SINGLE, size: 6, color: SLATE_200 },
    },
    children: [
      new TextRun({
        text: `  ${sectionNo}. ${title}`,
        bold: true,
        size: 22,
        color: SYSPAL_DARK,
        font: 'Calibri',
      }),
      ...(clauseNote
        ? [
            new TextRun({
              text: `   [${clauseNote}]`,
              size: 17,
              color: SYSPAL_RED,
              font: 'Calibri',
            }),
          ]
        : []),
    ],
  });
}

function buildKeyValueTable(rows: { label: string; value: string }[]): Table {
  const tableRows: TableRow[] = [];
  for (let i = 0; i < rows.length; i += 2) {
    const left = rows[i];
    const right = rows[i + 1];
    tableRows.push(
      new TableRow({
        children: [
          new TableCell({
            width: { size: 2100, type: WidthType.DXA },
            shading: { type: ShadingType.CLEAR, color: 'auto', fill: SLATE_50 },
            margins: { top: 65, bottom: 65, left: 100, right: 90 },
            borders: cellBorders(SLATE_200, 4),
            children: [
              new Paragraph({
                children: [new TextRun({ text: left.label, bold: true, size: 17, color: SLATE_600, font: 'Calibri' })],
              }),
            ],
          }),
          new TableCell({
            width: { size: 2773, type: WidthType.DXA },
            margins: { top: 65, bottom: 65, left: 100, right: 90 },
            borders: cellBorders(SLATE_200, 4),
            children: [
              new Paragraph({
                children: [new TextRun({ text: left.value, size: 17, color: SLATE_900, font: 'Consolas' })],
              }),
            ],
          }),
          new TableCell({
            width: { size: 2100, type: WidthType.DXA },
            shading: { type: ShadingType.CLEAR, color: 'auto', fill: SLATE_50 },
            margins: { top: 65, bottom: 65, left: 100, right: 90 },
            borders: cellBorders(SLATE_200, 4),
            children: [
              new Paragraph({
                children: [new TextRun({ text: right ? right.label : '', bold: true, size: 17, color: SLATE_600, font: 'Calibri' })],
              }),
            ],
          }),
          new TableCell({
            width: { size: 2773, type: WidthType.DXA },
            margins: { top: 65, bottom: 65, left: 100, right: 90 },
            borders: cellBorders(SLATE_200, 4),
            children: [
              new Paragraph({
                children: [new TextRun({ text: right ? right.value : '', size: 17, color: SLATE_900, font: 'Consolas' })],
              }),
            ],
          }),
        ],
      })
    );
  }
  return new Table({
    width: { size: CONTENT_W, type: WidthType.DXA },
    columnWidths: [2100, 2773, 2100, 2773],
    layout: TableLayoutType.FIXED,
    rows: tableRows,
  });
}

function buildGenericDataTable(headers: string[], colWidths: number[], dataRows: string[][]): Table {
  return new Table({
    width: { size: CONTENT_W, type: WidthType.DXA },
    columnWidths: colWidths,
    layout: TableLayoutType.FIXED,
    rows: [
      new TableRow({
        tableHeader: true,
        children: headers.map((h, i) =>
          new TableCell({
            width: { size: colWidths[i], type: WidthType.DXA },
            shading: { type: ShadingType.CLEAR, color: 'auto', fill: SYSPAL_DARK },
            margins: { top: 80, bottom: 80, left: 100, right: 100 },
            borders: cellBorders(SYSPAL_DARK, 4),
            children: [
              new Paragraph({
                children: [new TextRun({ text: h, bold: true, size: 17, color: 'FFFFFF', font: 'Calibri' })],
              }),
            ],
          })
        ),
      }),
      ...dataRows.map((row, rIdx) =>
        new TableRow({
          children: row.map((val, cIdx) =>
            new TableCell({
              width: { size: colWidths[cIdx], type: WidthType.DXA },
              shading: { type: ShadingType.CLEAR, color: 'auto', fill: rIdx % 2 === 1 ? SLATE_50 : 'FFFFFF' },
              margins: { top: 65, bottom: 65, left: 100, right: 100 },
              borders: cellBorders(SLATE_200, 4),
              children: [
                new Paragraph({
                  children: [
                    new TextRun({
                      text: val,
                      size: 17,
                      color: SLATE_900,
                      font: cIdx === 0 ? 'Calibri' : 'Consolas',
                      bold: cIdx === 0,
                    }),
                  ],
                }),
              ],
            })
          ),
        })
      ),
    ],
  });
}

function buildCheckExplanationCard(opts: {
  title: string;
  clause: string;
  formula: string;
  substitution: string;
  utilization: number | null;
  isPass: boolean;
  howItPasses: string;
}): (Paragraph | Table)[] {
  const statusFill = opts.isPass ? PASS_BG : FAIL_BG;
  const statusColor = opts.isPass ? PASS_TEXT : FAIL_TEXT;
  const badgeLabel =
    opts.utilization !== null
      ? `${opts.isPass ? 'PASS' : 'FAIL'} · ${pct(opts.utilization)} (${marginPct(opts.utilization)})`
      : opts.isPass
      ? 'PASS · COMPLIANT'
      : 'FAIL · NON-COMPLIANT';

  const card = new Table({
    width: { size: CONTENT_W, type: WidthType.DXA },
    columnWidths: [6546, 3200],
    layout: TableLayoutType.FIXED,
    rows: [
      new TableRow({
        children: [
          new TableCell({
            width: { size: 6546, type: WidthType.DXA },
            shading: { type: ShadingType.CLEAR, color: 'auto', fill: SLATE_50 },
            margins: { top: 85, bottom: 85, left: 140, right: 100 },
            borders: cellBorders(SLATE_200, 4),
            children: [
              new Paragraph({
                children: [
                  new TextRun({ text: opts.title, bold: true, size: 19, color: SYSPAL_DARK, font: 'Calibri' }),
                  new TextRun({ text: `   [${opts.clause}]`, size: 16, color: SLATE_600, font: 'Calibri' }),
                ],
              }),
            ],
          }),
          new TableCell({
            width: { size: 3200, type: WidthType.DXA },
            shading: { type: ShadingType.CLEAR, color: 'auto', fill: statusFill },
            margins: { top: 85, bottom: 85, left: 100, right: 140 },
            borders: cellBorders(SLATE_200, 4),
            verticalAlign: VerticalAlign.CENTER,
            children: [
              new Paragraph({
                alignment: AlignmentType.RIGHT,
                children: [
                  new TextRun({
                    text: badgeLabel,
                    bold: true,
                    size: 16,
                    color: statusColor,
                    font: 'Consolas',
                  }),
                ],
              }),
            ],
          }),
        ],
      }),
      new TableRow({
        children: [
          new TableCell({
            columnSpan: 2,
            width: { size: CONTENT_W, type: WidthType.DXA },
            shading: { type: ShadingType.CLEAR, color: 'auto', fill: TINT_BG },
            margins: { top: 75, bottom: 75, left: 140, right: 140 },
            borders: cellBorders(TINT_BORDER, 4),
            children: [
              new Paragraph({
                spacing: { after: 30 },
                children: [
                  new TextRun({ text: 'Governing Equation: ', bold: true, size: 16, color: SYSPAL_RED, font: 'Calibri' }),
                  new TextRun({ text: opts.formula, size: 16, color: SYSPAL_DARK, font: 'Consolas' }),
                ],
              }),
              new Paragraph({
                children: [
                  new TextRun({ text: 'Substituted Values: ', bold: true, size: 16, color: SYSPAL_DARK, font: 'Calibri' }),
                  new TextRun({ text: opts.substitution, size: 16, color: SLATE_900, font: 'Consolas' }),
                ],
              }),
            ],
          }),
        ],
      }),
      new TableRow({
        children: [
          new TableCell({
            columnSpan: 2,
            width: { size: CONTENT_W, type: WidthType.DXA },
            shading: { type: ShadingType.CLEAR, color: 'auto', fill: 'FFFFFF' },
            margins: { top: 90, bottom: 90, left: 140, right: 140 },
            borders: cellBorders(SLATE_200, 4),
            children: [
              new Paragraph({
                children: [
                  new TextRun({
                    text: opts.isPass ? 'Why Calculation Passes: ' : 'Why Calculation Fails / Action Required: ',
                    bold: true,
                    size: 17,
                    color: opts.isPass ? PASS_TEXT : FAIL_TEXT,
                    font: 'Calibri',
                  }),
                  new TextRun({
                    text: opts.howItPasses,
                    size: 17,
                    color: SLATE_700,
                    font: 'Calibri',
                  }),
                ],
              }),
            ],
          }),
        ],
      }),
    ],
  });

  return [card, new Paragraph({ spacing: { after: 120 }, children: [] })];
}

function buildComplianceMatrix(
  rows: { check: string; clause: string; comparison: string; utilText: string; isPass: boolean }[]
): Table {
  const colWidths = [2700, 2000, 3246, 1800];
  return new Table({
    width: { size: CONTENT_W, type: WidthType.DXA },
    columnWidths: colWidths,
    layout: TableLayoutType.FIXED,
    rows: [
      new TableRow({
        tableHeader: true,
        children: ['Verification Check', 'Standard / Clause', 'Design Action vs Resistance', 'Result & Util.'].map(
          (h, i) =>
            new TableCell({
              width: { size: colWidths[i], type: WidthType.DXA },
              shading: { type: ShadingType.CLEAR, color: 'auto', fill: SYSPAL_DARK },
              margins: { top: 80, bottom: 80, left: 100, right: 100 },
              borders: cellBorders(SYSPAL_DARK, 4),
              children: [
                new Paragraph({
                  alignment: i === 3 ? AlignmentType.RIGHT : AlignmentType.LEFT,
                  children: [new TextRun({ text: h, bold: true, size: 17, color: 'FFFFFF', font: 'Calibri' })],
                }),
              ],
            })
        ),
      }),
      ...rows.map((r, idx) => {
        const bg = idx % 2 === 1 ? SLATE_50 : 'FFFFFF';
        return new TableRow({
          children: [
            new TableCell({
              width: { size: colWidths[0], type: WidthType.DXA },
              shading: { type: ShadingType.CLEAR, color: 'auto', fill: bg },
              margins: { top: 65, bottom: 65, left: 100, right: 90 },
              borders: cellBorders(SLATE_200, 4),
              children: [
                new Paragraph({
                  children: [new TextRun({ text: r.check, bold: true, size: 16, color: SLATE_900, font: 'Calibri' })],
                }),
              ],
            }),
            new TableCell({
              width: { size: colWidths[1], type: WidthType.DXA },
              shading: { type: ShadingType.CLEAR, color: 'auto', fill: bg },
              margins: { top: 65, bottom: 65, left: 90, right: 90 },
              borders: cellBorders(SLATE_200, 4),
              children: [
                new Paragraph({
                  children: [new TextRun({ text: r.clause, size: 16, color: SLATE_600, font: 'Calibri' })],
                }),
              ],
            }),
            new TableCell({
              width: { size: colWidths[2], type: WidthType.DXA },
              shading: { type: ShadingType.CLEAR, color: 'auto', fill: bg },
              margins: { top: 65, bottom: 65, left: 90, right: 90 },
              borders: cellBorders(SLATE_200, 4),
              children: [
                new Paragraph({
                  children: [new TextRun({ text: r.comparison, size: 16, color: SLATE_900, font: 'Consolas' })],
                }),
              ],
            }),
            new TableCell({
              width: { size: colWidths[3], type: WidthType.DXA },
              shading: { type: ShadingType.CLEAR, color: 'auto', fill: r.isPass ? PASS_BG : FAIL_BG },
              margins: { top: 65, bottom: 65, left: 90, right: 100 },
              borders: cellBorders(SLATE_200, 4),
              children: [
                new Paragraph({
                  alignment: AlignmentType.RIGHT,
                  children: [
                    new TextRun({
                      text: `${r.isPass ? 'PASS' : 'FAIL'} (${r.utilText})`,
                      bold: true,
                      size: 16,
                      color: r.isPass ? PASS_TEXT : FAIL_TEXT,
                      font: 'Consolas',
                    }),
                  ],
                }),
              ],
            }),
          ],
        });
      }),
    ],
  });
}

function buildSignOffBlock(meta: ProjectMetadata): (Paragraph | Table)[] {
  return [
    new Paragraph({ spacing: { after: 140 }, children: [] }),
    buildSectionHeading('Z', 'Engineering Sign-Off & EN 1090 Factory Production Control Authorization'),
    buildKeyValueTable([
      { label: 'Prepared / Checked By', value: meta.signatoryName },
      { label: 'Role / Qualification', value: meta.signatoryRole },
      { label: 'Organization', value: meta.signatoryCompany },
      { label: 'Registration / Cert', value: meta.signatoryRegistrationNo || meta.fpcCertificateNumber },
      { label: 'Execution Standard', value: `${meta.executionStandard} (${meta.executionClass})` },
      { label: 'Authorization Status', value: meta.isDocumentSigned ? `Signed on ${meta.signatureDate}` : 'Issued for Engineering Review' },
    ]),
  ];
}

// =========================================================================
// SECTION BUILDERS FOR EACH DISCIPLINE
// =========================================================================

function buildPlatform3DBody(
  inputs: AccessPlatform3DInputs,
  results: AccessPlatform3DResults,
  customSections: SteelSection[]
): (Paragraph | Table)[] {
  const allSections = [...STANDARD_SECTIONS, ...customSections];
  const beamSec = allSections.find((s) => s.id === inputs.perimeterBeamSectionId) || STANDARD_SECTIONS[4];
  const colSec = resolveHollowBoxSection(allSections, inputs.columnSectionId, inputs.verticalSupportSpec);
  const beamMaxUtil = Math.max(
    results.beamBendingUtilization,
    results.beamBucklingUtilization,
    results.beamShearUtilization,
    results.beamDeflectionUtilization
  );
  const twoRPlusG = 2 * results.stairStepRiseMm + results.stairStepGoingMm;
  const minFos = inputs.baseSupportType === 'bolted_baseplates' ? 1.2 : 1.5;
  const stabUtil = minFos / Math.max(0.01, results.overturningSafetyFactor);
  const isPass = results.overallPlatformStatus === 'PASS';

  const rawRemote =
    inputs.remoteMasses && inputs.remoteMasses.length > 0
      ? inputs.remoteMasses
      : inputs.remoteMass
      ? [inputs.remoteMass]
      : [];
  const activeRemote = rawRemote.filter((m) => !!m?.enabled && (m.massKg || 0) > 0);

  const failingChecks: string[] = [];
  if (!results.isBeamPass) failingChecks.push(`Main Beam (${pct(beamMaxUtil)})`);
  if (!results.isColumnPass) failingChecks.push(`Support Columns (${pct(results.columnCombinedUtilization)})`);
  if (!results.isBaseOrCastorPass) failingChecks.push(`Base Support Foot (${pct(results.cornerCapacityUtilization)})`);
  if (!results.isStabilityPass) failingChecks.push(`Overturning Stability (${results.overturningSafetyFactor.toFixed(2)}x < ${minFos.toFixed(2)}x)`);
  if (!results.isStairGeometryCompliant) failingChecks.push('Stair Geometry (EN ISO 14122-3)');
  if (!results.isBoxSupportPass) failingChecks.push(`Top Frame Supporting Box Sections (${pct(results.boxSupportUtilization)})`);
  if (inputs.floorStringerConfig?.enabled && !results.isStringerAndTreadPass) {
    failingChecks.push(`Stringers / Tread Plate (${pct(Math.max(results.stringerUtilization, results.treadPlateUtilization))})`);
  }
  if (!results.isBoltPlatesPass) {
    failingChecks.push(`Bolted Plate Connections (${pct(results.worstBoltPlateUtilization)})`);
  }
  if (!results.isModularSplitPass) {
    failingChecks.push(`Modular Bolted Flange Splices (${pct(results.modularSplitResult?.overallSpliceUtilization ?? 0)})`);
  }
  if (results.isWeldPass === false) {
    failingChecks.push(`Weld Throat Stress (${pct(results.maxWeldUtilization ?? 0)})`);
  }

  const resolvedCutouts = results.resolvedCutouts || [];
  const zPositions = results.resolvedZSupportPositionsMeters ?? [];
  const xPositions = results.resolvedXSupportPositionsMeters ?? [];
  const zUtil = results.zSupportUtilization ?? 0;
  const xUtil = results.xSupportUtilization ?? 0;
  const zMed = results.zSupportMomentMedKnM ?? 0;
  const zMcRd = results.zSupportMomentMcRdKnM ?? 0;
  const xMed = results.xSupportMomentMedKnM ?? 0;
  const xMcRd = results.xSupportMomentMcRdKnM ?? 0;

  const zPosText =
    zPositions.length > 0
      ? zPositions.map((p) => `${p.toFixed(2)}m`).join(', ')
      : 'End Crossbeams Only';
  const xPosText =
    xPositions.length > 0
      ? xPositions.map((p) => `${p.toFixed(2)}m`).join(', ')
      : 'Perimeter Side Girders Only';

  const cutoutFramingSummary =
    resolvedCutouts.length > 0
      ? ` ${resolvedCutouts.length} cutout opening(s) (${resolvedCutouts.map((c) => `${c.label} [H=${c.equipmentHeightMeters.toFixed(2)}m, Layers ${c.breachedStories.join(',')}]`).join('; ')}) are boxed round with structural header & trimmer beams, omitting interior deck supports, ${results.omittedPerimeterLegsCount > 0 ? `omitting ${results.omittedPerimeterLegsCount} perimeter leg(s) inside openings, and ` : ''}adding ${results.cutoutSupportLegsCount} corner support leg(s) stopping at each cutout's breached layer.`
      : '';

  const crossSummaryText = [
    zPositions.length > 0 ? `Z-Supports (${results.zSupportSectionSummary || ''}: ${pct(zUtil)})` : null,
    xPositions.length > 0 ? `X-Supports (${results.xSupportSectionSummary || ''}: ${pct(xUtil)})` : null,
  ]
    .filter(Boolean)
    .join(' and ');

  const execNarrative = isPass
    ? `All structural, stability, foundation, and access ergonomics checks for this ${results.storiesCount}-story ${results.legsCount}-leg access platform PASS with zero non-conformances. Governing main beam demand utilizes ${pct(beamMaxUtil)} of design capacity, ${crossSummaryText || `top-frame box supports (${results.zSupportSectionSummary || ''})`} reach ${pct(results.boxSupportUtilization)} (max clear span ${results.topFrameBoxMaxClearSpanMeters.toFixed(2)} m), multi-leg column buckling interaction reaches ${pct(results.columnCombinedUtilization)}, worst leg service load is ${results.maxCornerReactionKg} kg against the ${results.effectiveCornerCapacityKg} kg limit (${pct(results.cornerCapacityUtilization)}), global overturning safety factor is ${results.overturningSafetyFactor.toFixed(2)}x (minimum ${minFos.toFixed(2)}x required), and EN ISO 14122-3 stair geometry is fully compliant.${cutoutFramingSummary}${inputs.floorStringerConfig?.enabled ? ` The ${inputs.floorStringerConfig.floorAngleDeg}° sloped tread plate deck (+${results.floorSlopeRiseMeters.toFixed(2)} m rise) is supported on ${results.stringerCount} inclined ${results.stringerSectionSummary} floor stringers at ${inputs.floorStringerConfig.stringerSpacingMeters.toFixed(2)} m centers (${pct(results.stringerUtilization)} stringer utilization, ${pct(results.treadPlateUtilization)} plate span utilization).` : ''}${inputs.includeTopLanding && inputs.stairFlightDirection !== 'straight' ? ` The 90° side-by-side top landing is widened to ${results.effectiveLandingWidthMeters.toFixed(2)} m × ${results.effectiveLandingDepthMeters.toFixed(2)} m with setback landing support framing to ensure clash-free clearance between main legs, landing columns, and stair stringers.` : ''}`
    : `Design verification indicates capacity or geometric non-compliance in: ${failingChecks.join(', ')}. Increase steel section depth, increase leg quantity, adjust top-frame X/Z box support spacing or wall thickness, reduce equipment eccentricity, or adjust stair pitch angle as detailed in Section 3 below.`;

  const elements: (Paragraph | Table)[] = [];

  elements.push(
    ...buildVerdictBanner(
      isPass,
      `${results.storiesCount}-Story ${results.legsCount}-Leg Access Platform (${inputs.platformLengthMeters.toFixed(2)}m × ${inputs.platformDepthMeters.toFixed(2)}m × ${results.totalPlatformHeightMeters.toFixed(2)}m)`,
      execNarrative
    )
  );

  const storyAreaNote =
    results.storyAreasM2 && results.storyAreasM2.length > 1
      ? ` [${results.storyAreasM2.map((a, idx) => `L${idx + 1}: ${a} m²`).join(', ')}]`
      : '';

  elements.push(buildSectionHeading('1', 'Platform Geometry, Material Specification & Framing', 'EN 1993-1-1 / EN 1993-1-4 / EN ISO 14122'));
  elements.push(
    buildKeyValueTable([
      { label: 'Plan Envelope (Lx × Dz)', value: `${inputs.platformLengthMeters.toFixed(2)} m × ${inputs.platformDepthMeters.toFixed(2)} m` },
      { label: 'Stories & Total Height', value: `${results.storiesCount} Story(s) · ${results.totalPlatformHeightMeters.toFixed(2)} m total (${inputs.platformHeightMeters.toFixed(2)} m/tier)` },
      { label: 'Net Walkable Area', value: `${results.platformAreaM2} m²/tier (${results.totalWalkableAreaM2} m² total)${storyAreaNote}` },
      {
        label: 'Support Legs & Spacing',
        value: `${results.legsCount} Posts · ${results.baysAlongLength} bay(s) @ ${results.effectiveBeamSpanMeters.toFixed(2)} m${results.endCantileverOverhangMeters > 0.01 ? ` (Overhang ${results.endCantileverOverhangMeters.toFixed(2)} m/end)` : ''}`,
      },
      { label: 'Perimeter Beam Profile', value: `${beamSec.designation} (${beamSec.massPerMeter} kg/m)` },
      { label: 'Vertical Support (Leg) Profile', value: `${results.verticalSupportSummary || colSec.designation} (${colSec.massPerMeter} kg/m)` },
      {
        label: 'Z Cross Supports (Across Z @ X)',
        value:
          zPositions.length > 0
            ? `${zPositions.length}× ${results.zSupportSectionSummary || ''} @ [${zPosText}] · Max clear span ${results.topFrameBoxMaxClearSpanMeters.toFixed(2)} m`
            : 'Disabled (End Crossbeams Only)',
      },
      {
        label: 'X Cross Supports (Along X @ Z)',
        value:
          xPositions.length > 0
            ? `${xPositions.length}× ${results.xSupportSectionSummary || ''} @ [${xPosText}]`
            : 'Disabled (Perimeter Side Girders Only)',
      },
      ...(inputs.floorStringerConfig?.enabled
        ? [
            {
              label: 'Angled Tread Plate Deck',
              value: `${inputs.floorStringerConfig.floorAngleDeg}° slope (${inputs.floorStringerConfig.slopeDirection.replace('_', ' ')}, +${results.floorSlopeRiseMeters.toFixed(2)} m rise, ${inputs.floorStringerConfig.treadPlateThicknessMm} mm plate)`,
            },
            {
              label: 'Floor Support Stringers',
              value: `${results.stringerCount}× ${results.stringerSectionSummary} @ ${inputs.floorStringerConfig.stringerSpacingMeters.toFixed(2)} m pitch (${results.stringerMassKg} kg)`,
            },
          ]
        : []),
      { label: 'Structural Material', value: `${results.materialDisplayName} (fy = ${results.yieldStrengthFy} MPa)` },
      { label: 'Elastic Modulus & γM', value: `E = ${(results.youngsModulusE / 1000).toFixed(0)} GPa · γM0=${results.gammaM0.toFixed(2)}, γM1=${results.gammaM1.toFixed(2)}` },
      { label: 'Base Support Type', value: inputs.baseSupportType === 'bolted_baseplates' ? `Bolted Baseplates (${results.effectiveCornerCapacityKg} kg/leg${results.calculatedBaseplateLoadKg ? ` — Calc: ${results.baseplateGoverningMode}` : ''})` : `Heavy-Duty Castors (${results.effectiveCornerCapacityKg} kg/leg)` },
      { label: 'Stair & Landing Layout', value: inputs.includeTopLanding ? `${inputs.stairPlacement.replace('_', ' ')} · ${inputs.stairFlightDirection === 'straight' ? '0° Straight' : '90° Side-by-Side'} (${results.effectiveLandingWidthMeters.toFixed(2)}m × ${results.effectiveLandingDepthMeters.toFixed(2)}m)` : `${inputs.stairPlacement.replace('_', ' ')} (Direct Stair)` },
      ...(resolvedCutouts.length > 0
        ? [
            {
              label: `Platform Cutouts (${resolvedCutouts.length} Active)`,
              value: resolvedCutouts
                .map((c) => {
                  const dims = c.shape === 'circular' ? `Ø${(c.radius * 2).toFixed(2)}m` : `${(c.openX2 - c.openX1).toFixed(2)}m×${(c.openZ2 - c.openZ1).toFixed(2)}m`;
                  const breachTag = c.breachedStories.length === results.storiesCount ? 'All Layers' : `Layer ${c.breachedStories.join(', ')}`;
                  return `${c.label} (${dims}, H=${c.equipmentHeightMeters.toFixed(2)}m, ${breachTag}, Rails ${c.includeGuardrails ? 'On' : 'Off'})`;
                })
                .join(' · '),
            },
            {
              label: 'Boxed Cutout Framing',
              value: `${results.cutoutPerimeterMeters.toFixed(2)} m boxed frame · +${results.cutoutSupportLegsCount} cutout leg(s)${results.omittedPerimeterLegsCount > 0 ? ` (${results.omittedPerimeterLegsCount} omitted)` : ''}`,
            },
          ]
        : []),
    ])
  );

  elements.push(buildSectionHeading('2', 'Mass Schedule & Applied Actions (ULS 1.35 Gk + 1.50 Qk)', 'EN 1990'));
  elements.push(
    buildKeyValueTable([
      { label: 'Steel Frame Self-Weight', value: `${results.steelFrameMassKg} kg` },
      { label: 'Deck Grating & Handrails', value: `${results.deckAndHandrailMassKg} kg (${inputs.deckPlateMassKgPerM2} kg/m² deck)` },
      { label: 'Stair & Landing Steel', value: `${(results.stairAssemblyMassKg + results.landingMassKg).toFixed(1)} kg (Landing ${results.landingMassKg} kg)` },
      { label: 'Total Dead Mass (Gk)', value: `${results.totalDeadMassKg} kg` },
      { label: 'Personnel Live Load (Qk)', value: `${results.personnelLiveMassKg} kg (${inputs.numberOfPeople} × ${inputs.massPerPersonKg} kg/tier)` },
      { label: 'Remote Equipment Mass', value: `${results.remoteMassKg} kg across ${results.activeRemoteMassCount} unit(s)` },
      { label: 'Governing Beam UDL (ULS)', value: `${results.beamUlsUdlKnPerM} kN/m (${results.governingBeamSide})` },
      { label: 'Governing Point Share', value: `${results.beamRemotePointLoadUlsKn} kN ULS on ${results.governingBeamSide}` },
    ])
  );

  if (activeRemote.length > 0) {
    elements.push(new Paragraph({ spacing: { after: 80 }, children: [] }));
    elements.push(
      buildGenericDataTable(
        ['Remote Equipment Tag', 'Mass / Action', 'Story & Center (X, Z)', 'Support Frame / Footprint'],
        [2446, 1700, 2100, 3500],
        activeRemote.map((m, idx) => {
          const actionText = `${m.massKg} kg (${m.loadCategory === 'dead_gk' ? '1.35× Gk' : '1.50× Qk'})`;
          const posText = `Tier ${m.storyLevel || 1} @ X=${m.positionXMeters.toFixed(2)}m, Z=${m.positionZMeters.toFixed(2)}m`;
          let supportText = `Solid Pad ${m.footprintXMeters.toFixed(2)}m × ${m.footprintZMeters.toFixed(2)}m`;
          if (m.frameConfig?.enabled) {
            const fc = m.frameConfig;
            const dyn = Math.max(1.0, fc.dynamicVibrationFactor || 1.25);
            const biasL = Math.max(0.2, Math.min(0.8, (fc.longitudinalBiasPct ?? 55) / 100));
            const gamma = m.loadCategory === 'dead_gk' ? 1.35 : 1.50;
            const totUlsKn = ((m.massKg * dyn * 9.81) / 1000) * gamma;
            const pL = (totUlsKn * 0.5 * biasL).toFixed(2);
            const pR = (totUlsKn * 0.5 * (1 - biasL)).toFixed(2);
            supportText = `4-Leg Frame (${m.footprintXMeters.toFixed(2)}×${m.footprintZMeters.toFixed(2)}m, H=${fc.frameHeightMeters.toFixed(2)}m, Dyn ×${dyn.toFixed(2)}): Legs [${fc.legShapes.join(', ')}] · Point Loads ${pL}/${pR} kN`;
          }
          return [
            m.label || `Remote Skid #${idx + 1}`,
            actionText,
            posText,
            supportText,
          ];
        })
      )
    );
  }

  elements.push(buildSectionHeading('3', 'Detailed Engineering Calculations & Why Each Check Passes', 'Clause-by-Clause Justification'));

  elements.push(
    ...buildCheckExplanationCard({
      title: `Main Edge Girder — Flexural Yielding (${results.governingBeamSide})`,
      clause: 'EN 1993-1-1 Cl. 6.2.5 / EN 1993-1-4',
      formula: 'M_Ed <= M_c,Rd = (W_pl,y × fy) / γM0',
      substitution: `M_Ed = ${results.beamDesignMomentMedKnM} kNm  vs  M_c,Rd = (${beamSec.plasticSectionModulusY} cm³ × ${results.yieldStrengthFy} MPa × 10⁻³) / ${results.gammaM0.toFixed(2)} = ${results.beamMomentResistanceMcRdKnM} kNm`,
      utilization: results.beamBendingUtilization,
      isPass: results.beamBendingUtilization <= 1.0,
      howItPasses:
        results.beamBendingUtilization <= 1.0
          ? `The governing ${results.governingBeamSide} carries factored distributed deck/personnel loads (w_Ed = ${results.beamUlsUdlKnPerM} kN/m) plus its proportional Z-lever share of eccentric remote equipment (${results.beamRemotePointLoadUlsKn} kN) over the bay span L_eff = ${results.effectiveBeamSpanMeters.toFixed(2)} m. The peak bending moment M_Ed = ${results.beamDesignMomentMedKnM} kNm is strictly below the plastic moment capacity M_c,Rd = ${results.beamMomentResistanceMcRdKnM} kNm, utilizing only ${pct(results.beamBendingUtilization)} of cross-section flexural resistance (${marginPct(results.beamBendingUtilization)}).`
          : `Peak factored bending moment (${results.beamDesignMomentMedKnM} kNm) exceeds plastic resistance (${results.beamMomentResistanceMcRdKnM} kNm). Upgrade the perimeter beam profile, add intermediate support legs to shorten L_eff, or reposition remote masses closer to columns.`,
    })
  );

  elements.push(
    ...buildCheckExplanationCard({
      title: `Main Edge Girder — Lateral-Torsional Buckling (${results.governingBeamSide})`,
      clause: 'EN 1993-1-1 Cl. 6.3.2 / EN 1993-1-4 Cl. 5.4.3',
      formula: 'M_Ed <= M_b,Rd = (χ_LT × W_pl,y × fy) / γM1',
      substitution: `M_Ed = ${results.beamDesignMomentMedKnM} kNm  vs  M_b,Rd = ${results.beamBucklingResistanceMbRdKnM} kNm  (γM1 = ${results.gammaM1.toFixed(2)})`,
      utilization: results.beamBucklingUtilization,
      isPass: results.beamBucklingUtilization <= 1.0,
      howItPasses:
        results.beamBucklingUtilization <= 1.0
          ? `Floor joists restrain the compression flange at discrete intervals along the ${results.effectiveBeamSpanMeters.toFixed(2)} m span, raising the elastic critical moment M_cr and yielding buckling resistance M_b,Rd = ${results.beamBucklingResistanceMbRdKnM} kNm. Because M_Ed (${results.beamDesignMomentMedKnM} kNm) <= M_b,Rd at ${pct(results.beamBucklingUtilization)} utilization, lateral-torsional instability cannot occur.`
          : `Unrestrained compression flange buckling resistance (${results.beamBucklingResistanceMbRdKnM} kNm) is exceeded by M_Ed (${results.beamDesignMomentMedKnM} kNm). Select a stiffer flange profile or hollow box section (SHS/RHS).`,
    })
  );

  elements.push(
    ...buildCheckExplanationCard({
      title: `Main Edge Girder — Vertical Shear Resistance (${results.governingBeamSide})`,
      clause: 'EN 1993-1-1 Cl. 6.2.6',
      formula: 'V_Ed <= V_c,Rd = A_v × (fy / √3) / γM0',
      substitution: `V_Ed = ${results.beamDesignShearVedKn} kN  vs  V_c,Rd = ${results.beamShearResistanceVcRdKn} kN`,
      utilization: results.beamShearUtilization,
      isPass: results.beamShearUtilization <= 1.0,
      howItPasses:
        results.beamShearUtilization <= 1.0
          ? `Maximum support shear force V_Ed = ${results.beamDesignShearVedKn} kN is well below the plastic shear area capacity V_c,Rd = ${results.beamShearResistanceVcRdKn} kN (${pct(results.beamShearUtilization)} utilization, < 50% threshold so no shear-moment reduction is triggered).`
          : `Support shear V_Ed (${results.beamDesignShearVedKn} kN) exceeds web shear resistance V_c,Rd (${results.beamShearResistanceVcRdKn} kN).`,
    })
  );

  elements.push(
    ...buildCheckExplanationCard({
      title: 'Main Edge Girder — Serviceability Vertical Deflection (SLS)',
      clause: `EN 1993-1-1 Cl. 7.2.1 (Limit L/${inputs.deflectionLimitRatio})`,
      formula: 'δ_max (integrated curvature κ = M_SLS / E·I_y) <= δ_lim = L_eff / ratio',
      substitution: `δ_max = ${results.beamDeflectionMm} mm  vs  δ_lim = ${(results.effectiveBeamSpanMeters * 1000).toFixed(0)} / ${inputs.deflectionLimitRatio} = ${results.beamAllowableDeflectionMm} mm`,
      utilization: results.beamDeflectionUtilization,
      isPass: results.beamDeflectionUtilization <= 1.0,
      howItPasses:
        results.beamDeflectionUtilization <= 1.0
          ? `Using double numerical curvature integration under unfactored characteristic loads (1.0 Gk + 1.0 Qk) and Young's modulus E = ${(results.youngsModulusE / 1000).toFixed(0)} GPa, peak mid-bay deflection is ${results.beamDeflectionMm} mm. This is within the allowable L/${inputs.deflectionLimitRatio} limit of ${results.beamAllowableDeflectionMm} mm (${pct(results.beamDeflectionUtilization)}), ensuring stiff, vibration-free operator footing.`
          : `Calculated SLS deflection (${results.beamDeflectionMm} mm) exceeds the L/${inputs.deflectionLimitRatio} allowance (${results.beamAllowableDeflectionMm} mm). Increase beam second moment of area Iy or add posts.`,
    })
  );

  elements.push(
    ...buildCheckExplanationCard({
      title: `${results.legsCount} Support Posts — Axial Buckling + Handrail Sway Interaction`,
      clause: 'EN 1993-1-1 Cl. 6.3.1 & Cl. 6.3.3',
      formula: '(N_Ed / N_b,Rd) + (M_Ed,sway / M_c,Rd) <= 1.00',
      substitution: `N_Ed = ${results.maxColumnAxialNedKn} kN / N_b,Rd = ${results.columnBucklingResistanceNbRdKn} kN (λ̄ = ${results.columnSlendernessLambdaBar}) + M_Ed = ${results.columnMomentMedKnM} kNm → Combined = ${pct(results.columnCombinedUtilization)}`,
      utilization: results.columnCombinedUtilization,
      isPass: results.isColumnPass,
      howItPasses:
        results.isColumnPass
          ? `The worst-loaded post carries cumulative multi-story axial force N_Ed = ${results.maxColumnAxialNedKn} kN (including eccentric equipment distribution and stair/landing edge transfer) simultaneously with handrail horizontal sway bending M_Ed = ${results.columnMomentMedKnM} kNm. With slenderness λ̄ = ${results.columnSlendernessLambdaBar}, flexural buckling resistance N_b,Rd = ${results.columnBucklingResistanceNbRdKn} kN comfortably exceeds axial demand, keeping the combined Eurocode 3 stability interaction index at ${pct(results.columnCombinedUtilization)} <= 100%.`
          : `Combined column buckling and handrail sway interaction (${pct(results.columnCombinedUtilization)}) exceeds 100%. Choose a larger column profile or add more legs.`,
    })
  );

  elements.push(
    ...buildCheckExplanationCard({
      title: inputs.baseSupportType === 'bolted_baseplates' ? 'Bolted Baseplate Anchor Foot Load Check' : 'Lockable Heavy-Duty Castor Wheel Capacity Check',
      clause: results.calculatedBaseplateLoadKg ? `EN 1993-1-8 Cl. 6.2.5 Baseplate Bearing & Slab Punching (${results.baseplateGoverningMode})` : 'Serviceability Support Reaction Verification',
      formula: 'R_foot,max (unfactored serviceability mass) <= R_allowable,foot',
      substitution: `Worst Leg Service Load = ${results.maxCornerReactionKg} kg  vs  Rated Foot Capacity = ${results.effectiveCornerCapacityKg} kg  (Peak ULS = ${results.maxCornerReactionKn} kN; Stair Foot = ${results.stairFootReactionKn} kN)`,
      utilization: results.cornerCapacityUtilization,
      isPass: results.isBaseOrCastorPass,
      howItPasses:
        results.isBaseOrCastorPass
          ? `Evaluating all ${results.legsCount} platform posts (Corner reactions: FL=${results.reactionFLKn} kN, FR=${results.reactionFRKn} kN, RL=${results.reactionRLKn} kN, RR=${results.reactionRRKn} kN${results.legsCount > 4 ? `, Mid-Leg Max=${results.reactionIntermediateMaxKn} kN` : ''}), the highest unfactored foot load is ${results.maxCornerReactionKg} kg. This is safely below the ${results.effectiveCornerCapacityKg} kg baseplate/foot capacity (${pct(results.cornerCapacityUtilization)}), guaranteeing slab anchor / castor wheel safety.`
          : `Worst unfactored leg load (${results.maxCornerReactionKg} kg) exceeds the baseplate/foot capacity (${results.effectiveCornerCapacityKg} kg). Increase baseplate size/thickness or distribute loads over more posts.`,
    })
  );

  elements.push(
    ...buildCheckExplanationCard({
      title: 'Global 3D Overturning Stability Check (EQU)',
      clause: `EN 1990 Static Equilibrium (Min FOS = ${minFos.toFixed(2)}x)`,
      formula: 'FOS = M_restoring / M_overturning >= FOS_min',
      substitution: `M_rest = ${results.restoringMomentKnM} kNm / M_ovt = ${results.overturningMomentKnM} kNm = ${results.overturningSafetyFactor.toFixed(2)}× (Required >= ${minFos.toFixed(2)}×)`,
      utilization: stabUtil,
      isPass: results.isStabilityPass,
      howItPasses:
        results.isStabilityPass
          ? `Cumulative horizontal handrail crowd loads across ${results.storiesCount} story level(s) generate an overturning moment M_ovt = ${results.overturningMomentKnM} kNm about the narrowest platform edge. The permanent dead weight of steelwork, grating, and permanent fixed skids produces a stabilizing restoring moment M_rest = ${results.restoringMomentKnM} kNm, achieving a safety factor of ${results.overturningSafetyFactor.toFixed(2)}× against the minimum required ${minFos.toFixed(2)}× threshold.`
          : `Overturning factor of safety (${results.overturningSafetyFactor.toFixed(2)}×) falls below ${minFos.toFixed(2)}×. Widen the footprint Dz or use bolted floor anchors.`,
    })
  );

  elements.push(
    ...buildCheckExplanationCard({
      title: 'Access Stairway & Wider Top Landing Ergonomics',
      clause: 'EN ISO 14122-3 (30°–45° Pitch, R <= 210 mm, G >= 210 mm, 2R+G = 540–700 mm)',
      formula: '2R + G ∈ [540, 700] mm  &  Landing Clash Setback = LandD - StairW >= 0.45 m (90° Turn)',
      substitution: `${results.stairNumberOfSteps} steps · Pitch ${inputs.stairAngleDeg}° · Rise R=${results.stairStepRiseMm}mm · Going G=${results.stairStepGoingMm}mm · 2R+G=${twoRPlusG.toFixed(0)}mm · Run=${results.stairHorizontalRunMeters}m${inputs.includeTopLanding ? ` · Landing ${results.effectiveLandingWidthMeters.toFixed(2)}m × ${results.effectiveLandingDepthMeters.toFixed(2)}m` : ''}`,
      utilization: null,
      isPass: results.isStairGeometryCompliant,
      howItPasses:
        results.isStairGeometryCompliant
          ? `At ${inputs.stairAngleDeg}° pitch over story height ${inputs.platformHeightMeters.toFixed(2)} m, the stair divides cleanly into ${results.stairNumberOfSteps} equal steps with Rise R = ${results.stairStepRiseMm} mm (<= 210 mm), Going G = ${results.stairStepGoingMm} mm (>= 210 mm), and Blondel comfort value 2R + G = ${twoRPlusG.toFixed(0)} mm (inside 540–700 mm).${inputs.includeTopLanding && inputs.stairFlightDirection !== 'straight' ? ` For the 90° turned stair arrangement, the top landing spans ${results.effectiveLandingWidthMeters.toFixed(2)} m wide × ${results.effectiveLandingDepthMeters.toFixed(2)} m outward projection, providing ${(results.effectiveLandingDepthMeters - inputs.stairWidthMeters).toFixed(2)} m of setback clearance past platform corner columns and shifting the exit-side landing post behind the inner stair stringer so zero member collision occurs.` : ''}`
          : `Current pitch angle (${inputs.stairAngleDeg}°) or step dimensions fall outside EN ISO 14122-3 limits (30°–45° pitch, R <= 210 mm, G >= 210 mm, 2R+G within 540–700 mm).`,
    })
  );

  if (zPositions.length > 0) {
    elements.push(
      ...buildCheckExplanationCard({
        title: `Z Cross Supports — Transverse @ X Stations (${results.zSupportSectionSummary || ''})`,
        clause: 'EN 1993-1-1 Cl. 6.2.5 (Tributary Deck & Stringer Support Framing)',
        formula: 'M_Ed,z <= M_c,Rd,z = (W_pl,y × fy) / γM0',
        substitution: `${zPositions.length}× ${results.zSupportSectionSummary || ''} @ [${zPosText}] (Max X clear span ${results.topFrameBoxMaxClearSpanMeters.toFixed(2)} m) · M_Ed = ${zMed} kNm vs M_c,Rd = ${zMcRd} kNm`,
        utilization: zUtil,
        isPass: zUtil <= 1.0,
        howItPasses: zUtil <= 1.0
          ? `Z cross supports (${results.zSupportSectionSummary || ''}) spanning across platform depth at X stations [${zPosText}] transfer tributary deck, stringer, and equipment loads to perimeter girders at ${pct(zUtil)} bending utilization (${marginPct(zUtil)}).`
          : `Z cross support bending moment (${zMed} kNm) exceeds plastic resistance (${zMcRd} kNm). Increase width/depth/wall thickness or reduce spacing.`,
      })
    );
  }
  if (xPositions.length > 0) {
    elements.push(
      ...buildCheckExplanationCard({
        title: `X Cross Supports — Longitudinal @ Z Stations (${results.xSupportSectionSummary || ''})`,
        clause: 'EN 1993-1-1 Cl. 6.2.5 (Tributary Deck & Equipment Support Framing)',
        formula: 'M_Ed,x <= M_c,Rd,x = (W_pl,y × fy) / γM0',
        substitution: `${xPositions.length}× ${results.xSupportSectionSummary || ''} @ [${xPosText}] · M_Ed = ${xMed} kNm vs M_c,Rd = ${xMcRd} kNm`,
        utilization: xUtil,
        isPass: xUtil <= 1.0,
        howItPasses: xUtil <= 1.0
          ? `X cross supports (${results.xSupportSectionSummary || ''}) spanning along platform length at Z stations [${xPosText}] distribute two-way Grashof slab and equipment loads to end crossbeams at ${pct(xUtil)} bending utilization (${marginPct(xUtil)}).`
          : `X cross support bending moment (${xMed} kNm) exceeds plastic resistance (${xMcRd} kNm). Increase profile dimensions/thickness or add another X support line.`,
      })
    );
  }

  if (inputs.floorStringerConfig?.enabled) {
    const fsc = inputs.floorStringerConfig;
    elements.push(
      ...buildCheckExplanationCard({
        title: `Inclined Floor Stringers (${results.stringerSectionSummary}) & ${fsc.treadPlateThicknessMm} mm Angled Tread Plate`,
        clause: 'EN 1993-1-1 Cl. 6.2.5 (Stringer Bending & Plate Span)',
        formula: 'M_Ed,str <= M_c,Rd,str  &  M_Ed,plate <= M_Rd,plate',
        substitution: `Angle = ${fsc.floorAngleDeg}° (+${results.floorSlopeRiseMeters.toFixed(2)} m rise) · ${results.stringerCount}× ${results.stringerSectionSummary} @ ${fsc.stringerSpacingMeters.toFixed(2)} m centers · Stringer M_Ed=${results.stringerMomentMedKnM}/${results.stringerMomentMcRdKnM} kNm (${pct(results.stringerUtilization)}) · Tread Plate (${fsc.treadPlateThicknessMm}mm) = ${pct(results.treadPlateUtilization)}`,
        utilization: Math.max(results.stringerUtilization, results.treadPlateUtilization),
        isPass: results.isStringerAndTreadPass,
        howItPasses: results.isStringerAndTreadPass
          ? `The ${fsc.floorAngleDeg}° sloped checker/tread plate deck is supported by ${results.stringerCount} parallel inclined ${results.stringerSectionSummary} stringers spaced at ${fsc.stringerSpacingMeters.toFixed(2)} m centers and propped via riser stools directly onto the top-frame supporting box sections (${results.topFrameBoxMaxClearSpanMeters.toFixed(2)} m max clear span). Each stringer reaches only ${pct(results.stringerUtilization)} of its plastic moment capacity (${results.stringerMomentMcRdKnM} kNm) and the ${fsc.treadPlateThicknessMm} mm tread plate spans across stringers at ${pct(results.treadPlateUtilization)} utilization.`
          : `Stringer bending (${pct(results.stringerUtilization)}) or tread plate span index (${pct(results.treadPlateUtilization)}) exceeds 100%. Increase stringer steel thickness/depth, add a top-frame supporting box section to shorten clear span, or reduce stringer spacing.`,
      })
    );
  }

  if ((results.boltConnectionResults || []).length > 0) {
    for (const bp of results.boltConnectionResults) {
      elements.push(
        ...buildCheckExplanationCard({
          title: `Bolted Plate Connection: ${bp.label} (${bp.plateSizeSummary} ${bp.plateGradeLabel.split(' ')[0]})`,
          clause: 'EN 1993-1-8 Cl. 3.6 & EN 1993-1-4 (Stainless Bolts & Bearing)',
          formula: 'Fv,Ed/Fv,Rd + Ft,Ed/(1.4·Ft,Rd) <= 1.0  &  Fv,Ed <= Fb,Rd  &  Plate Bending <= MRd',
          substitution: `${bp.holeCount}× ${bp.defaultBoltSummary} · Ned=${bp.appliedAxialKn} kN, Ved=${bp.appliedShearKn} kN, Med=${bp.appliedMomentKnM} kNm · Bolt V+T=${pct(bp.boltCombinedUtilization)}, Bearing=${pct(bp.plateBearingUtilization)}, Plate Bend=${pct(bp.plateBendingUtilization)} · Min Bolt: ${bp.recommendedBoltLabel}`,
          utilization: bp.overallUtilization,
          isPass: bp.isPass,
          howItPasses: bp.isPass
            ? `The ${bp.plateSizeSummary} ${bp.plateGradeLabel} plate with ${bp.holeCount} bolt(s) (${bp.defaultBoltSummary}) satisfies EN 1993-1-8 combined shear/tension interaction (${pct(bp.boltCombinedUtilization)}), stainless bearing (${pct(bp.plateBearingUtilization)}), plate bending (${pct(bp.plateBendingUtilization)}), and minimum edge/pitch geometry (${bp.minEdgeDistanceMm} mm edge >= ${bp.requiredMinEdgeMm} mm required).`
            : `Connection utilization reaches ${pct(bp.overallUtilization)} or violates minimum edge/spacing (${bp.minEdgeDistanceMm} mm vs ${bp.requiredMinEdgeMm} mm). Recommended minimum bolt: ${bp.recommendedBoltLabel}.`,
        })
      );
    }
  }

  if (
    results.modularSplitResult?.enabled &&
    (results.modularSplitResult.spliceCountX > 0 || results.modularSplitResult.spliceCountZ > 0)
  ) {
    const ms = results.modularSplitResult;
    elements.push(
      ...buildCheckExplanationCard({
        title: `Modular Section Splits & Bolted Flange Splices (${ms.totalModules} Modules)`,
        clause: 'EN 1993-1-8 / EN 1993-1-4 (End-Plate Splice Bolts, Plate Bending & Flange Welds)',
        formula: 'Max(Bolt V+T, Flange Bending/Bearing, Flange Perimeter Fillet Weld) <= 1.0',
        substitution: `${ms.sectionsAlongX}× along X, ${ms.sectionsAlongZ}× along Z · ${ms.totalFlangePairs} flange pairs · ${ms.totalSpliceBolts}× ${inputs.modularSplitConfig?.boltSize || 'M12'} ${inputs.modularSplitConfig?.boltGrade || 'A4-70'} · M_Ed=${ms.governingSpliceMomentKnM} kNm, V_Ed=${ms.governingSpliceShearKn} kN · +${ms.spliceMassAdditionKg} kg`,
        utilization: ms.overallSpliceUtilization,
        isPass: ms.isSplicePass,
        howItPasses: ms.isSplicePass
          ? `The modular bolted flange joints across ${ms.totalFlangePairs} beam/cross-support splice pairs safely transfer bending moment (${ms.governingSpliceMomentKnM} kNm) and shear (${ms.governingSpliceShearKn} kN) with bolt utilization ${pct(ms.flangeBoltUtilization)}, plate utilization ${pct(ms.flangePlateUtilization)}, and perimeter fillet weld utilization ${pct(ms.flangeWeldUtilization)}.`
          : `Modular splice demand (${pct(ms.overallSpliceUtilization)}) exceeds bolted flange plate or weld capacity. Increase flange plate thickness, upgrade bolt diameter/grade, or add bolts per flange.`,
      })
    );
  }

  if ((results.weldHeatNodes || []).length > 0) {
    elements.push(
      ...buildCheckExplanationCard({
        title: `3D Weld Heat Map & Joint Throat Stress (${results.weldHeatNodes?.length || 0} Joints)`,
        clause: 'EN 1993-1-8 Cl. 4.5.3.3 (Directional / Simplified Fillet Weld Resistance)',
        formula: 'f_vw,d = (f_u / sqrt(3)) / (beta_w * gamma_M2)',
        substitution: `Peak Utilization = ${pct(results.maxWeldUtilization ?? 0)} at ${results.criticalWeldLabel || 'Governing Joint'} · Mean Utilization = ${pct(results.avgWeldUtilization ?? 0)} · Design Resistance f_vw,d = ${results.weldResistanceMpa ?? 0} MPa`,
        utilization: results.maxWeldUtilization ?? 0,
        isPass: results.isWeldPass !== false,
        howItPasses:
          results.isWeldPass !== false
            ? `All ${results.weldHeatNodes?.length || 0} evaluated welded joints (baseplate collars, beam-to-leg connections, X/Z cross supports, cutout boxing corners, flange splices, and stair header welds) remain below 100% of f_vw,d = ${results.weldResistanceMpa ?? 0} MPa (peak ${pct(results.maxWeldUtilization ?? 0)}).`
            : `Peak welded joint stress at ${results.criticalWeldLabel || 'critical joint'} reaches ${pct(results.maxWeldUtilization ?? 0)}, exceeding f_vw,d = ${results.weldResistanceMpa ?? 0} MPa. Increase weld throat thickness or upgrade parent/weld grade.`,
      })
    );
  }

  elements.push(buildSectionHeading('4', 'Summary Compliance Verification Matrix'));
  elements.push(
    buildComplianceMatrix([
      {
        check: `Main Beam Bending (${results.governingBeamSide})`,
        clause: 'EN 1993-1-1 Cl. 6.2.5',
        comparison: `${results.beamDesignMomentMedKnM} / ${results.beamMomentResistanceMcRdKnM} kNm`,
        utilText: pct(results.beamBendingUtilization),
        isPass: results.beamBendingUtilization <= 1.0,
      },
      {
        check: `Main Beam LTB Buckling`,
        clause: 'EN 1993-1-1 Cl. 6.3.2',
        comparison: `${results.beamDesignMomentMedKnM} / ${results.beamBucklingResistanceMbRdKnM} kNm`,
        utilText: pct(results.beamBucklingUtilization),
        isPass: results.beamBucklingUtilization <= 1.0,
      },
      {
        check: `Main Beam Shear`,
        clause: 'EN 1993-1-1 Cl. 6.2.6',
        comparison: `${results.beamDesignShearVedKn} / ${results.beamShearResistanceVcRdKn} kN`,
        utilText: pct(results.beamShearUtilization),
        isPass: results.beamShearUtilization <= 1.0,
      },
      {
        check: `Beam Deflection (SLS)`,
        clause: `EN 1993-1-1 Cl. 7.2.1`,
        comparison: `${results.beamDeflectionMm} / ${results.beamAllowableDeflectionMm} mm`,
        utilText: pct(results.beamDeflectionUtilization),
        isPass: results.beamDeflectionUtilization <= 1.0,
      },
      {
        check: `${results.legsCount} Posts Buckling + Sway`,
        clause: 'EN 1993-1-1 Cl. 6.3.3',
        comparison: `N_Ed ${results.maxColumnAxialNedKn} / N_b,Rd ${results.columnBucklingResistanceNbRdKn} kN`,
        utilText: pct(results.columnCombinedUtilization),
        isPass: results.isColumnPass,
      },
      {
        check: 'Baseplate / Castor Foot Load',
        clause: 'Foundation Service Check',
        comparison: `${results.maxCornerReactionKg} / ${results.effectiveCornerCapacityKg} kg`,
        utilText: pct(results.cornerCapacityUtilization),
        isPass: results.isBaseOrCastorPass,
      },
      {
        check: '3D Overturning Stability',
        clause: 'EN 1990 EQU',
        comparison: `FOS ${results.overturningSafetyFactor.toFixed(2)}x >= ${minFos.toFixed(2)}x`,
        utilText: pct(stabUtil),
        isPass: results.isStabilityPass,
      },
      {
        check: 'Stair & Landing Geometry',
        clause: 'EN ISO 14122-3',
        comparison: `R=${results.stairStepRiseMm}, G=${results.stairStepGoingMm}, 2R+G=${twoRPlusG.toFixed(0)}`,
        utilText: results.isStairGeometryCompliant ? 'OK' : 'CHECK',
        isPass: results.isStairGeometryCompliant,
      },
      ...(results.boltConnectionResults || []).map((bp) => ({
        check: `Bolt Plate: ${bp.label}`,
        clause: 'EN 1993-1-8 / -1-4',
        comparison: `${bp.holeCount}× ${bp.defaultBoltSummary} on ${bp.plateSizeSummary} (${bp.plateGradeLabel.split(' ')[0]})`,
        utilText: pct(bp.overallUtilization),
        isPass: bp.isPass,
      })),
      ...(zPositions.length > 0
        ? [
            {
              check: `Z Cross Supports (${zPositions.length}×)`,
              clause: `EN 1993-1-1 (${results.zSupportSectionSummary || ''})`,
              comparison: `${zMed} / ${zMcRd} kNm`,
              utilText: pct(zUtil),
              isPass: zUtil <= 1.0,
            },
          ]
        : []),
      ...(xPositions.length > 0
        ? [
            {
              check: `X Cross Supports (${xPositions.length}×)`,
              clause: `EN 1993-1-1 (${results.xSupportSectionSummary || ''})`,
              comparison: `${xMed} / ${xMcRd} kNm`,
              utilText: pct(xUtil),
              isPass: xUtil <= 1.0,
            },
          ]
        : []),
      ...(inputs.floorStringerConfig?.enabled
        ? [
            {
              check: `Floor Stringers (${results.stringerSectionSummary})`,
              clause: 'EN 1993-1-1 Cl. 6.2.5',
              comparison: `${results.stringerMomentMedKnM} / ${results.stringerMomentMcRdKnM} kNm`,
              utilText: pct(results.stringerUtilization),
              isPass: results.stringerUtilization <= 1.0,
            },
            {
              check: `Angled Tread Plate (${inputs.floorStringerConfig.treadPlateThicknessMm}mm)`,
              clause: `${inputs.floorStringerConfig.floorAngleDeg}° @ ${inputs.floorStringerConfig.stringerSpacingMeters.toFixed(2)}m pitch`,
              comparison: `Span ${inputs.floorStringerConfig.stringerSpacingMeters.toFixed(2)}m (+${results.floorSlopeRiseMeters.toFixed(2)}m rise)`,
              utilText: pct(results.treadPlateUtilization),
              isPass: results.treadPlateUtilization <= 1.0,
            },
          ]
        : []),
      ...(results.modularSplitResult?.enabled &&
      (results.modularSplitResult.spliceCountX > 0 || results.modularSplitResult.spliceCountZ > 0)
        ? [
            {
              check: `Modular Flange Splices (${results.modularSplitResult.totalModules} modules, ${results.modularSplitResult.totalFlangePairs} pairs)`,
              clause: 'EN 1993-1-8 / EN 1993-1-4',
              comparison: `M_Ed ${results.modularSplitResult.governingSpliceMomentKnM} kNm · ${results.modularSplitResult.totalSpliceBolts}× ${inputs.modularSplitConfig?.boltSize || 'M12'}`,
              utilText: pct(results.modularSplitResult.overallSpliceUtilization),
              isPass: results.modularSplitResult.isSplicePass,
            },
          ]
        : []),
      ...((results.weldHeatNodes || []).length > 0
        ? [
            {
              check: `Weld Heat Map Peak (${results.criticalWeldLabel || 'Joints'})`,
              clause: 'EN 1993-1-8 Cl. 4.5.3.3',
              comparison: `f_vw,d = ${results.weldResistanceMpa ?? 0} MPa (${results.weldHeatNodes?.length || 0} joints)`,
              utilText: pct(results.maxWeldUtilization ?? 0),
              isPass: results.isWeldPass !== false,
            },
          ]
        : []),
    ])
  );

  return elements;
}

function buildStructuralBody(
  inputs: StructuralInputs,
  results: StructuralResults,
  customSections: SteelSection[]
): (Paragraph | Table)[] {
  const allSections = [...STANDARD_SECTIONS, ...customSections];
  const sec =
    inputs.sectionId === 'custom'
      ? inputs.customSection
      : allSections.find((s) => s.id === inputs.sectionId) || STANDARD_SECTIONS[0];
  const grade = STEEL_GRADES[inputs.steelGrade] || STEEL_GRADES.S355;
  const isPass = results.overallStatus === 'PASS';
  const maxUtil = Math.max(
    results.bendingUtilization,
    results.shearUtilization,
    results.deflectionUtilization,
    results.bucklingUtilization ?? 0
  );

  const elements: (Paragraph | Table)[] = [];
  elements.push(
    ...buildVerdictBanner(
      isPass,
      `${sec.designation} (${grade.name}) over ${inputs.spanMeters.toFixed(2)} m Span`,
      isPass
        ? `The ${sec.designation} beam in ${grade.name} (fy = ${results.yieldStrengthFy} MPa) satisfies all Ultimate Limit State (ULS) flexural, shear, and lateral-torsional buckling checks as well as Serviceability Limit State (SLS) L/${inputs.deflectionLimitRatio} deflection criteria. Peak governing utilization is ${pct(maxUtil)}, leaving ${marginPct(maxUtil)} against Eurocode 3 failure.`
        : `Structural capacity is exceeded in one or more limit states (peak utilization ${pct(maxUtil)}). Increase the section depth/modulus, upgrade steel grade, or add intermediate lateral restraint.`
    )
  );

  elements.push(buildSectionHeading('1', 'Member Section, Material & Partial Safety Factors', 'EN 1993-1-1 / EN 1993-1-4'));
  elements.push(
    buildKeyValueTable([
      { label: 'Section Profile', value: `${sec.designation} (${sec.massPerMeter} kg/m)` },
      { label: 'Dimensions (h × b)', value: `${sec.depth} × ${sec.width} mm (tw=${sec.webThickness}, tf=${sec.flangeThickness})` },
      { label: 'Plastic Modulus Wpl,y', value: `${sec.plasticSectionModulusY} cm³ (Iy = ${sec.secondMomentOfAreaY} cm⁴)` },
      { label: 'Steel Grade & Yield', value: `${grade.name} (fy = ${results.yieldStrengthFy} MPa)` },
      { label: 'Effective Span L', value: `${inputs.spanMeters.toFixed(2)} m` },
      { label: 'Lateral Restraint', value: inputs.lateralRestraint.replace('_', ' ') },
      { label: 'Partial Safety γM0 / γM1', value: `γM0 = ${results.appliedGammaM0.toFixed(2)} · γM1 = ${results.appliedGammaM1.toFixed(2)}` },
      { label: 'Deflection Limit', value: `L / ${inputs.deflectionLimitRatio} = ${results.allowableDeflectionMm} mm` },
    ])
  );

  elements.push(buildSectionHeading('2', 'Eurocode Load Schedule & Support Reactions', 'EN 1990 (1.35 Gk + 1.50 Qk)'));
  elements.push(
    buildKeyValueTable([
      { label: 'Dead UDL Gk (excl. SW)', value: `${results.effectiveDeadLoadGk} kN/m (Self-wt ${results.selfWeightKnPerM} kN/m)` },
      { label: 'Live UDL Qk', value: `${results.effectiveLiveLoadQk} kN/m` },
      { label: 'Total ULS / SLS UDL', value: `ULS ${results.totalUlsLoad} kN/m · SLS ${results.totalSlsLoad} kN/m` },
      { label: 'Concentrated Load Fk', value: `${results.effectivePointLoadFk} kN @ a = ${results.pointLoadLocationA} m` },
      { label: 'Left Support Ra (ULS)', value: `${results.reactionRa} kN` },
      { label: 'Right Support Rb (ULS)', value: `${results.reactionRb} kN` },
      { label: 'Total Factored Load', value: `${results.totalFactoredLoadKn} kN (Peak M_Ed @ x=${results.maxMomentPositionMeters}m)` },
      { label: 'Partial Load Path Patch', value: results.loadPathEnabled ? `${results.loadPathStartMeters}m–${results.loadPathEndMeters}m (${results.loadPathFactoredPatchUdlKnPerM} kN/m ULS)` : 'None active' },
    ])
  );

  elements.push(buildSectionHeading('3', 'Detailed Limit State Calculations & Why Each Check Passes', 'Eurocode 3 Justification'));

  elements.push(
    ...buildCheckExplanationCard({
      title: 'ULS Plastic Bending Resistance',
      clause: 'EN 1993-1-1 Cl. 6.2.5',
      formula: 'M_Ed <= M_c,Rd = (W_pl,y × fy) / γM0',
      substitution: `M_Ed = ${results.designBendingMomentMed} kNm  vs  M_c,Rd = ${results.plasticMomentResistanceMcRd} kNm`,
      utilization: results.bendingUtilization,
      isPass: results.isBendingPass,
      howItPasses: results.isBendingPass
        ? `Under the 1.35 Gk + 1.50 Qk factored combination, maximum bending moment M_Ed = ${results.designBendingMomentMed} kNm occurs at x = ${results.maxMomentPositionMeters} m. This stays comfortably below the cross-section plastic moment resistance M_c,Rd = ${results.plasticMomentResistanceMcRd} kNm (${pct(results.bendingUtilization)}, ${marginPct(results.bendingUtilization)}).`
        : `Design bending moment M_Ed (${results.designBendingMomentMed} kNm) exceeds M_c,Rd (${results.plasticMomentResistanceMcRd} kNm). Select a deeper section with higher W_pl,y.`,
    })
  );

  if (results.bucklingMomentResistanceMbRd !== undefined && results.bucklingUtilization !== undefined) {
    elements.push(
      ...buildCheckExplanationCard({
        title: 'Lateral-Torsional Buckling (LTB) Resistance',
        clause: 'EN 1993-1-1 Cl. 6.3.2',
        formula: 'M_Ed <= M_b,Rd = χ_LT × W_pl,y × fy / γM1',
        substitution: `M_Ed = ${results.designBendingMomentMed} kNm  vs  M_b,Rd = ${results.bucklingMomentResistanceMbRd} kNm`,
        utilization: results.bucklingUtilization,
        isPass: results.isBucklingPass ?? results.bucklingUtilization <= 1.0,
        howItPasses:
          results.isBucklingPass !== false
            ? `Accounting for the unrestrained compression flange length (${inputs.lateralRestraint.replace('_', ' ')}), the buckling reduction curve limits flexural instability capacity to M_b,Rd = ${results.bucklingMomentResistanceMbRd} kNm. Applied moment M_Ed = ${results.designBendingMomentMed} kNm remains within capacity at ${pct(results.bucklingUtilization)}.`
            : `Buckling moment M_b,Rd (${results.bucklingMomentResistanceMbRd} kNm) is insufficient for M_Ed (${results.designBendingMomentMed} kNm). Add mid-span restraint or choose a heavier section.`,
      })
    );
  }

  elements.push(
    ...buildCheckExplanationCard({
      title: 'ULS Vertical Shear Resistance',
      clause: 'EN 1993-1-1 Cl. 6.2.6',
      formula: 'V_Ed <= V_c,Rd = A_v × (fy / √3) / γM0',
      substitution: `V_Ed = ${results.designShearForceVed} kN  vs  V_c,Rd = ${results.shearResistanceVcRd} kN  (High shear interaction: ${results.highShearInteraction ? 'Yes' : 'No'})`,
      utilization: results.shearUtilization,
      isPass: results.isShearPass,
      howItPasses: results.isShearPass
        ? `Governing end support shear V_Ed = max(Ra, Rb) = ${results.designShearForceVed} kN utilizes ${pct(results.shearUtilization)} of plastic web shear capacity V_c,Rd = ${results.shearResistanceVcRd} kN. ${results.highShearInteraction ? 'High-shear moment reduction has been accounted for.' : 'Since V_Ed <= 0.5 V_c,Rd, no moment-shear interaction penalty applies.'}`
        : `Support shear V_Ed (${results.designShearForceVed} kN) exceeds V_c,Rd (${results.shearResistanceVcRd} kN).`,
    })
  );

  elements.push(
    ...buildCheckExplanationCard({
      title: 'SLS Vertical Deflection Verification',
      clause: `EN 1993-1-1 Cl. 7.2.1 (L/${inputs.deflectionLimitRatio})`,
      formula: 'δ_actual <= δ_allow = L / deflectionLimitRatio',
      substitution: `δ_actual = ${results.actualDeflectionMm} mm  vs  δ_allow = ${results.allowableDeflectionMm} mm`,
      utilization: results.deflectionUtilization,
      isPass: results.isDeflectionPass,
      howItPasses: results.isDeflectionPass
        ? `Under unfactored serviceability actions (Gk + Qk), peak vertical sag is ${results.actualDeflectionMm} mm, safely within the ${results.allowableDeflectionMm} mm allowable deflection limit (${pct(results.deflectionUtilization)} utilization).`
        : `Serviceability sag (${results.actualDeflectionMm} mm) exceeds the allowable limit (${results.allowableDeflectionMm} mm).`,
    })
  );

  elements.push(buildSectionHeading('4', 'Summary Compliance Verification Matrix'));
  elements.push(
    buildComplianceMatrix([
      {
        check: 'ULS Bending Moment',
        clause: 'EN 1993-1-1 Cl. 6.2.5',
        comparison: `${results.designBendingMomentMed} / ${results.plasticMomentResistanceMcRd} kNm`,
        utilText: pct(results.bendingUtilization),
        isPass: results.isBendingPass,
      },
      ...(results.bucklingMomentResistanceMbRd !== undefined && results.bucklingUtilization !== undefined
        ? [
            {
              check: 'LTB Buckling Stability',
              clause: 'EN 1993-1-1 Cl. 6.3.2',
              comparison: `${results.designBendingMomentMed} / ${results.bucklingMomentResistanceMbRd} kNm`,
              utilText: pct(results.bucklingUtilization),
              isPass: results.isBucklingPass ?? true,
            },
          ]
        : []),
      {
        check: 'ULS Shear Capacity',
        clause: 'EN 1993-1-1 Cl. 6.2.6',
        comparison: `${results.designShearForceVed} / ${results.shearResistanceVcRd} kN`,
        utilText: pct(results.shearUtilization),
        isPass: results.isShearPass,
      },
      {
        check: `SLS Deflection (L/${inputs.deflectionLimitRatio})`,
        clause: 'EN 1993-1-1 Cl. 7.2.1',
        comparison: `${results.actualDeflectionMm} / ${results.allowableDeflectionMm} mm`,
        utilText: pct(results.deflectionUtilization),
        isPass: results.isDeflectionPass,
      },
    ])
  );

  return elements;
}

function buildLiftingBody(inputs: LiftingInputs, results: LiftingResults): (Paragraph | Table)[] {
  const isPass = results.overallLiftingStatus === 'PASS';
  const methodLabel: Record<LiftingInputs['riggingMethod'], string> = {
    crane_slings_only: 'Direct Crane Slings (Wrapped / Choker / Basket)',
    crane_padeyes: 'Welded Structural Pad-Eyes & Bow Shackles',
    forklift_slung: 'Forklift Truck (Derated Load Center Handling)',
    lifting_beam_wrapped: 'Spreader / Lifting Beam with Wrapped Slings',
  };

  const elements: (Paragraph | Table)[] = [];
  elements.push(
    ...buildVerdictBanner(
      isPass,
      `${methodLabel[inputs.riggingMethod]} (${(inputs.tareWeightKg + inputs.riggingAccessoryWeightKg).toLocaleString()} kg Gross)`,
      isPass
        ? `Dynamic factored lift load F_Ed = ${results.factoredDynamicLiftLoadKn} kN (incorporating DAF=${inputs.dynamicAmplificationFactor}, k_CoG=${inputs.centerOfGravityFactor}, γ_lift=${inputs.consequenceFactor}) is safely resisted by the specified ${methodLabel[inputs.riggingMethod].toLowerCase()}. Every rigging element, sling leg, weld throat, or derated truck capacity passes EN 13155 / EN 13414 / LOLER 1998 requirements.`
        : `One or more rigging or connection checks exceed safe working limits. Review the failing checks in Section 3 below and increase sling WLL, reduce sling angle, or reinforce weld/lug geometry.`
    )
  );

  elements.push(buildSectionHeading('1', 'Rigging Configuration & Dynamic Lift Factors', 'EN 13155 / LOLER 1998'));
  elements.push(
    buildKeyValueTable([
      { label: 'Rigging Method', value: methodLabel[inputs.riggingMethod] },
      { label: 'Tare + Rigging Mass', value: `${inputs.tareWeightKg} + ${inputs.riggingAccessoryWeightKg} kg (Gross ${results.grossStaticWeightKn} kN)` },
      { label: 'Dynamic Factors', value: `DAF=${inputs.dynamicAmplificationFactor} · k_CoG=${inputs.centerOfGravityFactor} · γ_lift=${inputs.consequenceFactor}` },
      { label: 'Factored Lift Load F_Ed', value: `${results.factoredDynamicLiftLoadKn} kN` },
      { label: 'Sling Quantity / Effective', value: `${results.numberOfSlings} slings (${results.effectiveLegs} effective load legs)` },
      { label: 'Sling Angle & Tension', value: `θ = ${results.calculatedSlingAngleDeg}° · T_leg = ${results.slingTensionPerLegKn} kN (${results.slingTensionPerLegTonnes} t)` },
      { label: 'Hitch & Derated WLL', value: `${inputs.hitchType} (×${results.hitchDerationFactor}) · Eff WLL = ${results.effectiveSlingCapacityTonnes} t` },
      { label: 'Recommended Shackle', value: `${results.recommendedShackle.wllTonnes} t Bow Shackle (${results.recommendedShackle.nominalSizeInch})` },
    ])
  );

  elements.push(buildSectionHeading('2', 'Detailed Lifting Checks & Why Each Calculation Passes', 'Clause-by-Clause Justification'));

  elements.push(
    ...buildCheckExplanationCard({
      title: 'Dynamic Sling Leg Tension vs Derated Sling WLL',
      clause: 'EN 13414 / EN 1492 / EN 13155',
      formula: 'T_leg = F_Ed / (n_eff × cos θ) <= WLL_eff = WLL_nom × k_hitch',
      substitution: `T_leg = ${results.slingTensionPerLegTonnes} t (${results.slingTensionPerLegKn} kN)  vs  WLL_eff = ${results.effectiveSlingCapacityTonnes} t (Angle ${results.calculatedSlingAngleDeg}° <= 60°)`,
      utilization: results.slingCapacityUtilization,
      isPass: results.isSlingCapacityPass && results.calculatedSlingAngleDeg <= 60,
      howItPasses:
        results.isSlingCapacityPass && results.calculatedSlingAngleDeg <= 60
          ? `Applying the ${inputs.hitchType} hitch deration factor (${results.hitchDerationFactor}) to the specified ${inputs.userSlingWllTonnes} t sling yields an effective working limit of ${results.effectiveSlingCapacityTonnes} t per leg. At sling angle θ = ${results.calculatedSlingAngleDeg}° to vertical, dynamic leg tension is ${results.slingTensionPerLegTonnes} t, utilizing ${pct(results.slingCapacityUtilization)} of effective WLL (${marginPct(results.slingCapacityUtilization)}).`
          : `Sling tension (${results.slingTensionPerLegTonnes} t) or included angle (${results.calculatedSlingAngleDeg}°) exceeds allowable EN 13414 / EN 1492 limits.`,
    })
  );

  const summaryRows: { check: string; clause: string; comparison: string; utilText: string; isPass: boolean }[] = [
    {
      check: 'Sling Leg Tension vs WLL',
      clause: 'EN 13414 / EN 1492',
      comparison: `${results.slingTensionPerLegTonnes} t / ${results.effectiveSlingCapacityTonnes} t (θ=${results.calculatedSlingAngleDeg}°)`,
      utilText: pct(results.slingCapacityUtilization),
      isPass: results.isSlingCapacityPass && results.calculatedSlingAngleDeg <= 60,
    },
  ];

  if (inputs.riggingMethod === 'crane_padeyes') {
    const w = results.detailedWeldCheck;
    elements.push(
      ...buildCheckExplanationCard({
        title: 'Pad-Eye Pin Bearing, Tear-Out & Net Section Tension',
        clause: 'EN 1993-1-1 Cl. 6.2.3 & EN 1993-1-8 Cl. 3.13',
        formula: 'σ_bear <= 1.5·fy/γM0 ;  F_Ed <= R_tearout ;  F_Ed <= N_net,Rd',
        substitution: `Bearing ${results.pinBearingStressMpa}/${results.allowablePinBearingStressMpa} MPa (${pct(results.bearingUtilization)}) · Tear-Out ${pct(results.tearOutUtilization)} · Net Tension ${pct(results.netTensionUtilization)}`,
        utilization: Math.max(results.bearingUtilization, results.tearOutUtilization, results.netTensionUtilization),
        isPass: results.isBearingPass && results.isTearOutPass && results.isNetTensionPass,
        howItPasses:
          results.isBearingPass && results.isTearOutPass && results.isNetTensionPass
            ? `Each of the ${inputs.padEyeQuantity} lug plates (${inputs.lugThicknessMm} mm thick, ${inputs.padEyeSteelGrade}, dh=${inputs.lugHoleDiameterMm} mm, R=${inputs.lugHoleRadiusMm} mm) resists the applied lug pull F_Ed,lug = ${results.appliedTensionPerPadEyeKn} kN with bearing utilization ${pct(results.bearingUtilization)}, shear tear-out utilization ${pct(results.tearOutUtilization)}, and net-section tension utilization ${pct(results.netTensionUtilization)}.`
            : `Pad-eye plate thickness, edge radius R, or grade is insufficient for ${results.appliedTensionPerPadEyeKn} kN pull.`,
      })
    );

    elements.push(
      ...buildCheckExplanationCard({
        title: 'Pad-Eye Fillet Weld Throat Combined Stress (Directional & Simplified)',
        clause: 'EN 1993-1-8 Cl. 4.5.3.2 & Cl. 4.5.3.3',
        formula: '√(σ_⊥² + 3(τ_⊥² + τ_∥²)) <= fu / (βw·γM2)',
        substitution: `Von Mises σ_w = ${w.vonMisesStressMpa} MPa <= F_w,Rd = ${w.designWeldStrengthFwRdMpa} MPa (Weld a=${w.weldThroatMm}mm, L=${w.weldLengthMm}mm, Rec a_min=${w.recommendedMinimumThroatMm}mm)`,
        utilization: w.governingUtilization,
        isPass: w.isWeldPass,
        howItPasses: w.isWeldPass
          ? `Resolving vertical pull (${w.verticalPullKn} kN), horizontal shear (${w.horizontalShearKn} kN), and induced eccentricity moments onto the double fillet weld throat area (Aw = ${w.totalThroatAreaMm2} mm²), the directional Von Mises throat stress is ${w.vonMisesStressMpa} MPa, remaining below EN 1993-1-8 design weld strength ${w.designWeldStrengthFwRdMpa} MPa (${pct(w.governingUtilization)}).`
          : `Fillet weld throat stress (${w.vonMisesStressMpa} MPa) exceeds design weld strength (${w.designWeldStrengthFwRdMpa} MPa). Increase weld throat to >= ${w.recommendedMinimumThroatMm} mm.`,
      })
    );

    summaryRows.push(
      {
        check: 'Pad-Eye Bearing / Tear-Out / Tension',
        clause: 'EN 1993-1-8 Cl. 3.13',
        comparison: `Bear ${pct(results.bearingUtilization)} / Tear ${pct(results.tearOutUtilization)} / Net ${pct(results.netTensionUtilization)}`,
        utilText: pct(Math.max(results.bearingUtilization, results.tearOutUtilization, results.netTensionUtilization)),
        isPass: results.isBearingPass && results.isTearOutPass && results.isNetTensionPass,
      },
      {
        check: 'Pad-Eye Fillet Weld Throat',
        clause: 'EN 1993-1-8 Cl. 4.5.3',
        comparison: `${w.vonMisesStressMpa} / ${w.designWeldStrengthFwRdMpa} MPa`,
        utilText: pct(w.governingUtilization),
        isPass: w.isWeldPass,
      }
    );
  }

  if (inputs.riggingMethod === 'forklift_slung') {
    elements.push(
      ...buildCheckExplanationCard({
        title: 'Forklift Derated Load-Center Capacity Check',
        clause: 'ISO 22915 / LOLER 1998 Forklift Deration',
        formula: 'Q_derated = Q_rated × (LC_std + d_heel) / (LC_actual + d_heel) >= Q_applied',
        substitution: `Applied = ${results.forkliftAppliedTotalTonnes} t  vs  Derated FLT Capacity = ${results.forkliftDeratedCapacityTonnes} t @ LC = ${inputs.actualLoadCenterMm} mm`,
        utilization: results.forkliftUtilization,
        isPass: results.isForkliftPass && results.isLoadCenterSafe,
        howItPasses:
          results.isForkliftPass && results.isLoadCenterSafe
            ? `Accounting for the actual load center (${inputs.actualLoadCenterMm} mm vs rated ${inputs.forkliftStandardLoadCenterMm} mm) and attachment mode (${inputs.forkliftAttachment.replace('_', ' ')}), the truck's derated safe capacity is ${results.forkliftDeratedCapacityTonnes} t. Total applied mass (${results.forkliftAppliedTotalTonnes} t) utilizes ${pct(results.forkliftUtilization)}, preventing longitudinal tipping.`
            : `Forklift tipping stability / derated capacity (${results.forkliftDeratedCapacityTonnes} t) is exceeded at load center ${inputs.actualLoadCenterMm} mm.`,
      })
    );

    summaryRows.push({
      check: 'Forklift Derated Capacity',
      clause: 'ISO 22915 / LOLER',
      comparison: `${results.forkliftAppliedTotalTonnes} / ${results.forkliftDeratedCapacityTonnes} t`,
      utilText: pct(results.forkliftUtilization),
      isPass: results.isForkliftPass && results.isLoadCenterSafe,
    });
  }

  if (inputs.riggingMethod === 'lifting_beam_wrapped' && results.liftingBeamResults) {
    const b = results.liftingBeamResults;
    elements.push(
      ...buildCheckExplanationCard({
        title: `Wrapped Lifting Beam Combined Compression + Bending (${b.beamSectionDesignation})`,
        clause: 'EN 13155 & EN 1993-1-1 Cl. 6.2.9',
        formula: 'M_Ed/M_c,Rd + N_Ed/N_c,Rd <= 1.00  &  δ <= L/500',
        substitution: `M_Ed=${b.maxBendingMomentMedKnM}/${b.momentResistanceMcRdKnM} kNm · N_Ed=${b.axialCompressionNedKn}/${b.axialResistanceNcRdKn} kN · δ=${b.beamDeflectionMm}/${b.allowableDeflectionMm} mm · D/d=${b.bendRadiusRatioDd}`,
        utilization: b.combinedUtilization,
        isPass: b.overallBeamLiftingStatus === 'PASS',
        howItPasses:
          b.overallBeamLiftingStatus === 'PASS'
            ? `The wrapped spreader beam (${b.beamSectionDesignation} in ${b.beamSteelGrade}) resists both bending from sling spacing (${b.slingSpacingAcrossBeamMeters} m) and inward horizontal compression (${b.axialCompressionNedKn} kN) at ${pct(b.combinedUtilization)} combined utilization, with deflection ${b.beamDeflectionMm} mm <= ${b.allowableDeflectionMm} mm (L/500) and sling bend ratio D/d = ${b.bendRadiusRatioDd}.`
            : `Lifting beam bending, axial pinch, deflection, or bend-radius ratio D/d exceeds EN 13155 limits.`,
      })
    );

    summaryRows.push({
      check: 'Wrapped Spreader Beam EN 13155',
      clause: 'EN 13155 / EN 1993-1-1',
      comparison: `Comb ${pct(b.combinedUtilization)} · Defl ${b.beamDeflectionMm}/${b.allowableDeflectionMm}mm`,
      utilText: pct(b.combinedUtilization),
      isPass: b.overallBeamLiftingStatus === 'PASS',
    });
  }

  elements.push(buildSectionHeading('3', 'Summary Lifting Compliance Verification Matrix'));
  elements.push(buildComplianceMatrix(summaryRows));

  return elements;
}

// =========================================================================
// PUBLIC WORD (.DOCX) EXPORT API
// =========================================================================

export async function exportPlatform3DWordReport(params: {
  inputs: AccessPlatform3DInputs;
  results: AccessPlatform3DResults;
  customSections: SteelSection[];
  metadata?: ProjectMetadata;
}): Promise<void> {
  const meta = resolveMetadata(params.metadata);
  const { header, footer } = createHeaderFooter(meta, '3D Access Platform Technical Report');

  const doc = new Document({
    creator: meta.fabricatorName,
    title: `${meta.projectName} — 3D Access Platform Engineering Report`,
    description: 'SYSPAL Certified Eurocode 3 & EN ISO 14122 Structural Calculation Report',
    sections: [
      {
        properties: {
          page: {
            size: { width: 11906, height: 16838 },
            margin: { top: 1080, bottom: 1080, left: 1080, right: 1080 },
          },
        },
        headers: { default: header },
        footers: { default: footer },
        children: [
          ...buildMasthead(
            '3D Access Platform & Stairway Verification Report',
            'Full Multi-Story Frame, Eccentric Remote Mass, Cutout & EN ISO 14122-3 Justification',
            'EN 1993-1-1 · EN 1993-1-4 · EN 1990 · EN 1090-2 · EN ISO 14122-2 / -3',
            meta
          ),
          ...buildPlatform3DBody(params.inputs, params.results, params.customSections),
          ...buildSignOffBlock(meta),
        ],
      },
    ],
  });

  const blob = await Packer.toBlob(doc);
  triggerBlobDownload(blob, `SYSPAL_3D_Platform_Report_${sanitizeFileSlug(meta.componentMark)}.docx`);
}

export async function exportStructuralWordReport(params: {
  inputs: StructuralInputs;
  results: StructuralResults;
  customSections: SteelSection[];
  metadata?: ProjectMetadata;
}): Promise<void> {
  const meta = resolveMetadata(params.metadata);
  const { header, footer } = createHeaderFooter(meta, 'Structural Steelwork Technical Report');

  const doc = new Document({
    creator: meta.fabricatorName,
    title: `${meta.projectName} — Structural Beam Engineering Report`,
    description: 'SYSPAL Certified Eurocode 3 Structural Beam Verification Report',
    sections: [
      {
        properties: {
          page: {
            size: { width: 11906, height: 16838 },
            margin: { top: 1080, bottom: 1080, left: 1080, right: 1080 },
          },
        },
        headers: { default: header },
        footers: { default: footer },
        children: [
          ...buildMasthead(
            'Structural Steel Beam Verification Report',
            'Eurocode 3 ULS Bending, Shear, LTB Buckling & SLS Deflection Justification',
            'EN 1993-1-1 · EN 1993-1-4 · EN 1990 · EN 1090-2',
            meta
          ),
          ...buildStructuralBody(params.inputs, params.results, params.customSections),
          ...buildSignOffBlock(meta),
        ],
      },
    ],
  });

  const blob = await Packer.toBlob(doc);
  triggerBlobDownload(blob, `SYSPAL_Structural_Report_${sanitizeFileSlug(meta.componentMark)}.docx`);
}

export async function exportLiftingWordReport(params: {
  inputs: LiftingInputs;
  results: LiftingResults;
  metadata?: ProjectMetadata;
}): Promise<void> {
  const meta = resolveMetadata(params.metadata);
  const { header, footer } = createHeaderFooter(meta, 'Safe Lifting & Rigging Technical Report');

  const doc = new Document({
    creator: meta.fabricatorName,
    title: `${meta.projectName} — Safe Lifting & Rigging Engineering Report`,
    description: 'SYSPAL Certified EN 13155 / LOLER / EN 1993-1-8 Lifting Verification Report',
    sections: [
      {
        properties: {
          page: {
            size: { width: 11906, height: 16838 },
            margin: { top: 1080, bottom: 1080, left: 1080, right: 1080 },
          },
        },
        headers: { default: header },
        footers: { default: footer },
        children: [
          ...buildMasthead(
            'Safe Lifting, Rigging & Pad-Eye Verification Report',
            'Dynamic Amplification, Sling Tension, Forklift Deration & Weld Throat Justification',
            'EN 13155 · EN 13414 · EN 1492 · EN 1993-1-8 · ISO 22915 · LOLER 1998',
            meta
          ),
          ...buildLiftingBody(params.inputs, params.results),
          ...buildSignOffBlock(meta),
        ],
      },
    ],
  });

  const blob = await Packer.toBlob(doc);
  triggerBlobDownload(blob, `SYSPAL_Lifting_Report_${sanitizeFileSlug(meta.componentMark)}.docx`);
}

export async function exportCompleteEngineeringWordReport(params: {
  metadata?: ProjectMetadata;
  structuralInputs: StructuralInputs;
  structuralResults: StructuralResults;
  liftingInputs: LiftingInputs;
  liftingResults: LiftingResults;
  platform3dInputs: AccessPlatform3DInputs;
  platform3dResults: AccessPlatform3DResults;
  customSections: SteelSection[];
}): Promise<void> {
  const meta = resolveMetadata(params.metadata);
  const { header, footer } = createHeaderFooter(meta, 'Complete Engineering Pass Dossier');
  const allPass =
    params.structuralResults.overallStatus === 'PASS' &&
    params.liftingResults.overallLiftingStatus === 'PASS' &&
    params.platform3dResults.overallPlatformStatus === 'PASS';

  const doc = new Document({
    creator: meta.fabricatorName,
    title: `${meta.projectName} — Complete SYSPAL Engineering Pass Dossier`,
    description: 'Combined EN 1090, Eurocode 3, Safe Lifting & 3D Platform Verification Report',
    sections: [
      {
        properties: {
          page: {
            size: { width: 11906, height: 16838 },
            margin: { top: 1080, bottom: 1080, left: 1080, right: 1080 },
          },
        },
        headers: { default: header },
        footers: { default: footer },
        children: [
          ...buildMasthead(
            'Complete Technical Engineering Verification Dossier',
            'Integrated 3D Platform, Structural Steel Beam & Safe Lifting Pass Justification',
            'EN 1090-1/2 · EN 1993-1-1/4/8 · EN 1990 · EN ISO 14122 · EN 13155 · LOLER',
            meta
          ),
          ...buildVerdictBanner(
            allPass,
            `Combined Engineering Suite Status: ${allPass ? 'ALL DISCIPLINES PASS' : 'ACTION REQUIRED'}`,
            `Discipline Roll-up: 3D Access Platform [${params.platform3dResults.overallPlatformStatus}] · Structural Beam [${params.structuralResults.overallStatus}] · Safe Lifting [${params.liftingResults.overallLiftingStatus}]. Full step-by-step equations and engineering pass justifications follow below.`
          ),
          buildSectionHeading('A', '3D Access Platform & Stairway Engineering Verification'),
          ...buildPlatform3DBody(params.platform3dInputs, params.platform3dResults, params.customSections),
          new Paragraph({ pageBreakBefore: true, children: [] }),
          buildSectionHeading('B', 'Primary Structural Steel Beam Verification'),
          ...buildStructuralBody(params.structuralInputs, params.structuralResults, params.customSections),
          new Paragraph({ pageBreakBefore: true, children: [] }),
          buildSectionHeading('C', 'Safe Lifting, Rigging & Connection Verification'),
          ...buildLiftingBody(params.liftingInputs, params.liftingResults),
          ...buildSignOffBlock(meta),
        ],
      },
    ],
  });

  const blob = await Packer.toBlob(doc);
  triggerBlobDownload(blob, `SYSPAL_Complete_Engineering_Report_${sanitizeFileSlug(meta.projectNumber)}.docx`);
}
