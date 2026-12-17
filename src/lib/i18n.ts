/**
 * Bilingual DE/EN copy for demo.klaracase.de.
 *
 * Strict editorial rules:
 * - Always lowercase 'klaracase'
 * - No em dashes or spaced en dashes anywhere
 */

import type { Locale } from './verify.ts';

export type NoticeTone = 'warning' | 'info' | 'success' | 'danger';

export interface AppCopy {
  locale: Locale;
  altLocale: Locale;
  altLabel: string;
  klaracaseUrl: string;
  oemUrl: string;
  supportUrl: string;
  hfUrl: string;
  githubDemoUrl: string;
  githubErechnungUrl: string;
  imprintUrl: string;
  privacyUrl: string;
  navDemos: string;
  navOcr: string;
  navErechnung: string;
  navOem: string;
  navHf: string;
  themeLight: string;
  themeDark: string;
  // Hub
  hubKicker: string;
  hubH1: string;
  hubLead: string;
  hubCtaOpen: string;
  hubCtaErechnung: string;
  hubCtaOem: string;
  hubCtaHf: string;
  hubCardBadge: string;
  hubCardTitle: string;
  hubCardDesc: string;
  hubErechnungBadge: string;
  hubErechnungTitle: string;
  hubErechnungDesc: string;
  hubChatDemoUrl: string;
  hubChatBadge: string;
  hubChatTitle: string;
  hubChatDesc: string;
  hubCtaChat: string;
  hubUpcomingKicker: string;
  hubUpcomingItems: readonly { tag: string; title: string; body: string }[];
  // E-Rechnung & Fake-IBAN Checker
  erechnung: {
    kicker: string;
    title: string;
    subtitle: string;
    bmfCitation: string;
    privacyBadge: string;
    wasmReady: string;
    wasmLoading: string;
    wasmError: string;
    samplesLabel: string;
    sampleFakeIban: string;
    sampleValidZugferd: string;
    sampleXrechnung: string;
    downloadSampleBtn: string;
    downloadSampleHint: string;
    dropTitle: string;
    dropSub: string;
    chooseFileBtn: string;
    anotherFileBtn: string;
    checkingStatus: string;
    unsupportedFile: string;
    // Verdict banners
    verdictFraudTitle: string;
    verdictFraudIbanLead: string;
    verdictFraudGenericLead: string;
    verdictGreenTitle: string;
    verdictGreenHybridLead: string;
    verdictGreenXmlLead: string;
    verdictAmberTitle: string;
    verdictAmberLead: string;
    verdictRedTitle: string;
    verdictRedLead: string;
    timingBadge: (ms: string) => string;
    // No embedded XML -> OCR handoff
    noXmlTitle: string;
    noXmlBody: string;
    noXmlCta: string;
    // Error code translations
    errorMessages: Record<string, string>;
    // Side-by-side PDF vs XML diff
    diffTitle: string;
    diffSubtitle: string;
    diffPdfHeading: string;
    diffPdfSub: string;
    diffXmlHeading: string;
    diffXmlSub: string;
    diffVisibleIban: string;
    diffVisibleGross: string;
    diffVisibleNet: string;
    diffVisibleVat: string;
    diffVisibleCurrency: string;
    diffVisibleInvoiceNumber: string;
    diffVisibleDate: string;
    diffVisibleUstId: string;
    diffXmlIban: string;
    diffXmlGross: string;
    diffXmlNet: string;
    diffXmlVat: string;
    diffXmlCurrency: string;
    diffXmlInvoiceNumber: string;
    diffXmlDate: string;
    diffXmlUstId: string;
    diffXmlAttachment: string;
    diffEn16931Status: string;
    diffEn16931Valid: string;
    diffEn16931Invalid: string;
    diffMatchBadge: string;
    diffMismatchBadge: string;
    diffNotDetected: string;
    diffPageCount: (n: number) => string;
    diffCanvasUnavailable: string;
    // Scope & BMF precision note
    scopeTitle: string;
    scopeRulesNote: string;
    scopeLimitsNote: string;
    scopeConstructionNote: string;
    // Accounting breakdown
    breakdownTitle: string;
    metaFormat: string;
    metaDueDate: string;
    metaBuyerRef: string;
    metaTypeCode: string;
    creditNoteBadge: string;
    tamperIbanBadge: string;
    findingsHeading: string;
    errorsHeading: string;
    warningsHeading: string;
    infoHeading: string;
    visualWarningsHeading: string;
    // Raw JSON viewer
    rawJsonToggleShow: string;
    rawJsonToggleHide: string;
    copyJsonBtn: string;
    copiedJsonBtn: string;
    downloadJsonBtn: string;
    // Dual license & ecosystem footer card
    licenseKicker: string;
    licenseTitle: string;
    licenseUiLabel: string;
    licenseUiBody: string;
    licenseEngineLabel: string;
    licenseEngineBody: string;
    licenseOemLabel: string;
    licenseOemBody: string;
    licenseGithubDemoCta: string;
    licenseGithubEngineCta: string;
    licenseOemCta: string;
    licenseSupportCta: string;
  };
  // OCR First-load landing (model NOT downloaded)
  ocrKicker: string;
  ocrTitle: string;
  ocrPromise: string;
  downloadBtn: string;
  resumeBtn: (storedMiB: string, totalMiB: string) => string;
  viewDemoReport: string;
  downloadDisclaimerBadge: string;
  downloadDisclaimerTitle: string;
  downloadDisclaimerSub: string;
  downloadDisclaimerItems: readonly {
    title: string;
    body: string;
    tone: NoticeTone;
  }[];
  downloadDisclaimerConfirmBtn: string;
  downloadDisclaimerCancelBtn: string;
  downloadingFile: (idx: number, total: number, name: string) => string;
  verifyingFile: (name: string) => string;
  pauseBtn: string;
  continueBtn: string;
  cancelBtn: string;
  pausedLabel: (storedMiB: string, totalMiB: string) => string;
  storageMetaOpfs: string;
  storageMetaFallback: string;
  // OCR Ready workspace (model downloaded)
  modelSlugLabel: string;
  runtimeLabels: {
    webgpu: string;
    'wasm-mt': string;
    'wasm-st': string;
  };
  readyStatus: (sizeMiB: string) => string;
  runningOemSpeedNote: string;
  runningOemSpeedLink: string;
  demoReportLink: string;
  deleteModelBtn: string;
  confirmDeleteText: string;
  confirmDeleteYes: string;
  confirmDeleteNo: string;
  // Document library switcher
  newDocumentBtn: string;
  clearAllDocsBtn: string;
  confirmClearDocsText: string;
  deleteDocAria: (name: string) => string;
  docStatusPending: string;
  docStatusDone: string;
  docStatusError: string;
  dropTitle: string;
  dropSub: string;
  chooseFileBtn: string;
  takePhotoBtn: string;
  changeFileBtn: string;
  modeJson: string;
  modeMarkdown: string;
  runOcrBtn: string;
  rerunOcrBtn: string;
  stopOcrBtn: string;
  readyToScanHint: string;
  loadingModelStatus: string;
  encodingImageStatus: string;
  generatingStatus: (tokens: number) => string;
  runningOcrStatus: (page: number, total: number) => string;
  ocrStageLoading: string;
  ocrStageEncoding: string;
  ocrStageGenerating: string;
  formatOcrProgress: (
    percent: number,
    stageLabel: string,
    elapsedSec: number,
    page?: number,
    totalPages?: number,
  ) => string;
  previewHeading: string;
  resultHeading: string;
  tabSummary: string;
  tabJson: string;
  tabMarkdown: string;
  zoomFit: string;
  zoomOutAria: string;
  zoomInAria: string;
  panHint: string;
  resultPlaceholder: string;
  copyBtn: string;
  copiedBtn: string;
  clickToCopyHint: string;
  downloadResultBtn: string;
  pageLabel: (n: number, total: number) => string;
  pdfTruncatedNote: (shown: number, total: number) => string;
  unsupportedFileError: string;
  badgeVerified: string;
  badgeNeutral: string;
  badgeMismatch: string;
  badgeMarkdown: string;
  // Summary view labels
  docTypeLabels: Record<string, string>;
  summaryLabels: {
    issuer: string;
    customer: string;
    employer: string;
    employee: string;
    bank: string;
    accountHolder: string;
    date: string;
    servicePeriod: string;
    period: string;
    payrollMonth: string;
    invoiceNumber: string;
    receiptNumber: string;
    statementNumber: string;
    personalNumber: string;
    taxId: string;
    taxNumber: string;
    taxClass: string;
    svNumber: string;
    healthInsurer: string;
    iban: string;
    ibanValid: string;
    ibanInvalid: string;
    bic: string;
    paymentMethod: string;
    tseSerial: string;
    skonto: string;
    reverseCharge: string;
    reverseChargeYes: string;
    occasion: string;
    attendees: string;
    netTotal: string;
    vatTotal: string;
    grossTotal: string;
    tip: string;
    totalWithTip: string;
    openingBalance: string;
    closingBalance: string;
    grossSalary: string;
    taxesTotal: string;
    socialTotal: string;
    netPayout: string;
    vatBreakdown: string;
    lineItems: string;
    transactions: string;
    earnings: string;
    deductions: string;
    colPos: string;
    colDesc: string;
    colQty: string;
    colUnitPrice: string;
    colVat: string;
    colAmount: string;
    colDate: string;
    colCounterparty: string;
    colPurpose: string;
    colCode: string;
    debitTag: string;
    creditTag: string;
    checksHeading: string;
    noStructuredSummary: string;
    category: string;
    summary: string;
  };
  // Demo report modal
  demoModalTitle: string;
  demoModalSub: string;
  closeBtn: string;
  // Footer + Good to know + PWA install + Analytics opt-out
  footerGoodToKnowTitle: string;
  footerGoodToKnowItems: readonly {
    title: string;
    body: string;
    tone: NoticeTone;
    linkLabel?: string;
    linkHref?: string;
  }[];
  footerPrivacyNote: string;
  footerPrivacyNoteErechnung: string;
  optOutCountingLabel: string;
  optOutByBrowserSignalHint: string;
  installAppBtn: string;
  iosInstallTitle: string;
  iosInstallBody: string;
  genericInstallBody: string;
  footerImprint: string;
  footerPrivacy: string;
}

export function getCopy(locale: Locale): AppCopy {
  if (locale === 'en') {
    return {
      locale: 'en',
      altLocale: 'de',
      altLabel: 'DE',
      klaracaseUrl: 'https://klaracase.de/en',
      oemUrl: 'https://klaracase.de/en/modelle/beleg-ocr',
      supportUrl: 'https://klaracase.de/en/support',
      hfUrl: 'https://huggingface.co/klaracase/beleg-ocr-0.8b',
      githubDemoUrl: 'https://github.com/klaracase/demo',
      githubErechnungUrl: 'https://github.com/klaracase/klaracase-erechnung',
      imprintUrl: 'https://klaracase.de/en/imprint',
      privacyUrl: 'https://klaracase.de/en/privacy',
      navDemos: 'Demos',
      navOcr: 'Beleg OCR',
      navErechnung: 'E-Rechnung',
      navOem: 'OEM SDK',
      navHf: 'Hugging Face',
      themeLight: 'Light',
      themeDark: 'Dark',
      hubKicker: 'klaracase browser demos',
      hubH1: 'Offline German document AI & E-Rechnung, running in your browser.',
      hubLead:
        'Open-source WebAssembly demos by klaracase. Everything executes locally on your device, and your invoices or receipts never leave your browser.',
      hubCtaOpen: 'Open Beleg OCR 0.8B',
      hubCtaErechnung: 'Check E-Rechnung now',
      hubCtaOem: 'Commercial OEM SDK',
      hubCtaHf: 'Weights on Hugging Face',
      hubCardBadge: 'PWA · 711 MiB · Apache-2.0 · 100% local',
      hubCardTitle: 'klaracase Beleg OCR 0.8B',
      hubCardDesc:
        'Extracts structured German accounting JSON or clean Markdown from invoices, Sparkasse S/H bank statements, hospitality receipts, and payroll slips directly on your device.',
      hubErechnungBadge: '~900 KB WASM · <2 ms · 8 EN 16931 rules + XML-vs-PDF check · AGPLv3',
      hubErechnungTitle: 'E-Rechnung & ZUGFeRD Checker',
      hubErechnungDesc:
        'Instant pure-Rust WebAssembly screener for ZUGFeRD, Factur-X, and XRechnung (CII & UBL 2.1). Runs 8 core EN 16931 rules plus an XML-vs-PDF consistency check on IBAN, amounts, invoice number, date, and VAT ID.',
      hubChatDemoUrl: 'https://klaracase.de/en/demo',
      hubChatBadge: 'MCP Apps · 15 areas of law · Citation graph',
      hubChatTitle: 'Interactive MCP AI Chat Demo',
      hubChatDesc:
        'See how klaracase verifies brief citations, loads real German rulings and BMF guidance inside interactive MCP cards (List, Graph, Timeline), and hands off into the Research Map on klaracase.de.',
      hubCtaChat: 'Open interactive chat demo',
      hubUpcomingKicker: 'UPCOMING DEMOS',
      hubUpcomingItems: [
        {
          tag: 'Upcoming',
          title: 'German Legal Retrieval & Reranker',
          body: 'Interactive citation search across German case law and statutes.',
        },
      ],
      erechnung: {
        kicker: 'klaracase-erechnung · EN 16931 & XML-vs-PDF consistency check',
        title: 'E-Rechnung & XML-vs-PDF Checker',
        subtitle:
          'Verify ZUGFeRD, Factur-X, and XRechnung XML or hybrid PDFs deterministically in your browser with 8 core EN 16931 rules and an XML-vs-PDF consistency check.',
        bmfCitation:
          'Under German VAT guidance (BMF 15.10.2024, Rn. 31–32), input VAT follows only the embedded XML when XML and PDF differ, while staff review the PDF.',
        privacyBadge: '~900 KB WASM · <2 ms · 0 bytes uploaded · Works offline',
        wasmReady: 'Rust/WASM ready',
        wasmLoading: 'Loading WASM...',
        wasmError: 'WASM engine failed to initialize',
        samplesLabel: '1-click synthetic samples:',
        sampleFakeIban: 'Test Fake-IBAN sample',
        sampleValidZugferd: 'Valid ZUGFeRD invoice',
        sampleXrechnung: 'XRechnung XML',
        downloadSampleBtn: 'Download test file (test in your own ERP)',
        downloadSampleHint:
          'Drop this synthetic Fake-IBAN PDF into your own ERP or accounting software to check whether your importer catches XML-vs-PDF IBAN mismatches.',
        dropTitle: 'Drop ZUGFeRD PDF or XRechnung XML here',
        dropSub: 'PDF (ZUGFeRD / Factur-X) or XML (CII / UBL 2.1) · stays 100% in browser RAM',
        chooseFileBtn: 'Choose PDF or XML',
        anotherFileBtn: 'Check another file',
        checkingStatus: 'Validating locally in Rust/WASM...',
        unsupportedFile: 'Unsupported file format. Please choose a ZUGFeRD PDF or XRechnung XML file.',
        verdictFraudTitle: 'ALERT: XML-vs-PDF mismatch detected',
        verdictFraudIbanLead:
          'EN 16931 XML is formally valid: standard validators show GREEN. However, the ERP pays the different XML IBAN!',
        verdictFraudGenericLead:
          'The embedded XML differs from the visible PDF page. Under German VAT guidance (BMF 15.10.2024, Rn. 31–32), input VAT follows only the embedded XML when XML and PDF differ. Verify the invoice before paying.',
        verdictGreenTitle: 'VERIFIED (GREEN)',
        verdictGreenHybridLead:
          '8 core EN 16931 checks passed · XML & PDF visual page match · IBAN Mod-97 OK',
        verdictGreenXmlLead:
          '8 core EN 16931 checks passed · Standalone E-Rechnung XML verified · IBAN Mod-97 OK',
        verdictAmberTitle: 'WARNING (AMBER)',
        verdictAmberLead:
          'XML parsed successfully, but EN 16931 advisory checks raised warnings.',
        verdictRedTitle: 'VALIDATION FAILED (RED)',
        verdictRedLead:
          'EN 16931 validation or XML/PDF security checks rejected this file.',
        timingBadge: (ms) => `${ms} ms · 0 bytes uploaded`,
        noXmlTitle: 'No embedded ZUGFeRD / Factur-X XML found',
        noXmlBody:
          'This PDF contains no embedded E-Rechnung XML attachment (it looks like a regular PDF or scan). Extract its fields 100% locally with our browser vision model instead.',
        noXmlCta: 'No ZUGFeRD XML embedded: extract locally with klaracase/beleg-ocr-0.8b',
        errorMessages: {
          EmptyInput: 'The file is empty (0 bytes).',
          PayloadTooLarge: 'XML payload exceeds the 10 MB security limit.',
          UnsafeXmlDeclaration:
            'Unsafe XML rejected: DOCTYPE or ENTITY declaration detected (XXE protection).',
          InvalidUtf8: 'XML payload is not valid UTF-8.',
          XmlParseError: 'XML syntax error while parsing the invoice.',
          UnsupportedFormat:
            'Unsupported XML root element: expected CrossIndustryInvoice (CII) or UBL Invoice/CreditNote.',
          MissingRequiredElement: 'Required EN 16931 structural element is missing in XML.',
          InvalidPdf: 'Invalid or corrupted PDF structure.',
          NoEmbeddedXmlFound: 'No valid E-Rechnung XML attachment found in this PDF.',
          SerializationError: 'Internal WASM response error.',
        },
        diffTitle: 'XML-vs-PDF Consistency Check',
        diffSubtitle:
          'Under German VAT guidance (BMF 15.10.2024, Rn. 31–32), input VAT follows only the embedded XML when XML and PDF differ, while staff review the PDF.',
        diffPdfHeading: 'Visible PDF Layer',
        diffPdfSub: 'What humans see on screen or paper',
        diffXmlHeading: 'Embedded XML (BMF 15.10.2024, Rn. 31–32)',
        diffXmlSub: 'Legally authoritative payload processed by ERPs',
        diffVisibleIban: 'Visible PDF IBAN',
        diffVisibleGross: 'Visible PDF Gross',
        diffVisibleNet: 'Visible PDF Net',
        diffVisibleVat: 'Visible PDF VAT',
        diffVisibleCurrency: 'Visible Currency',
        diffVisibleInvoiceNumber: 'Visible Invoice No.',
        diffVisibleDate: 'Visible Issue Date',
        diffVisibleUstId: 'Visible VAT ID',
        diffXmlIban: 'XML IBAN (<ram:IBANID>)',
        diffXmlGross: 'XML Gross (<ram:GrandTotalAmount>)',
        diffXmlNet: 'XML Net (<ram:TaxBasisTotalAmount>)',
        diffXmlVat: 'XML VAT (<ram:TaxTotalAmount>)',
        diffXmlCurrency: 'XML Currency',
        diffXmlInvoiceNumber: 'XML Invoice No. (BT-1)',
        diffXmlDate: 'XML Issue Date (BT-2)',
        diffXmlUstId: 'XML VAT ID (BT-31)',
        diffXmlAttachment: 'Embedded Attachment',
        diffEn16931Status: '8 Core EN 16931 Checks',
        diffEn16931Valid: 'Formally valid',
        diffEn16931Invalid: 'Formal errors',
        diffMatchBadge: 'MATCH',
        diffMismatchBadge: 'MISMATCH',
        diffNotDetected: 'Not found in PDF text',
        diffPageCount: (n) => (n === 1 ? '1 page' : `${n} pages`),
        diffCanvasUnavailable: 'PDF preview rendered in browser only.',
        scopeTitle: 'Validation Scope & Legal Context',
        scopeRulesNote:
          'Runs 8 core EN 16931 rules (BT-1, BT-2, BT-27, BR-CO-15, BR-CO-13, BR-CO-10, BT-84, BR-DE-15) plus XML-vs-PDF consistency checks in under 2 ms. This is fast local screening and does not replace the full 200+ rule KoSIT Schematron validator.',
        scopeLimitsNote:
          'Consistency check scope: detects mismatches between the embedded XML and the visible PDF layer. It cannot detect a forged document where both layers were altered identically.',
        scopeConstructionNote:
          'Note on attachments: legitimate differences between PDF attachments and structured invoice data can occur on construction or final invoices (BMF 15.10.2026, Rn. 4 & 14).',
        breakdownTitle: 'Structured Invoice Data (XML)',
        metaFormat: 'Format & Profile',
        metaDueDate: 'Due Date',
        metaBuyerRef: 'Buyer Ref / Leitweg-ID',
        metaTypeCode: 'Type Code',
        creditNoteBadge: 'Credit Note',
        tamperIbanBadge: 'Differs from PDF',
        findingsHeading: 'Validation Findings',
        errorsHeading: 'EN 16931 Errors',
        warningsHeading: 'EN 16931 Warnings',
        infoHeading: 'Informational Notes (BMF / EN 16931)',
        visualWarningsHeading: 'XML-vs-PDF Consistency Alerts',
        rawJsonToggleShow: 'Show raw report JSON',
        rawJsonToggleHide: 'Hide raw report JSON',
        copyJsonBtn: 'Copy JSON',
        copiedJsonBtn: 'Copied',
        downloadJsonBtn: 'Download JSON',
        licenseKicker: 'OPEN SOURCE & COMMERCIAL OEM',
        licenseTitle: 'Dual-licensed Rust/WASM engine, MIT browser UI',
        licenseUiLabel: 'Browser UI (MIT)',
        licenseUiBody:
          'This offline demo app is MIT-licensed and open source on GitHub.',
        licenseEngineLabel: 'klaracase-erechnung (AGPLv3)',
        licenseEngineBody:
          'Pure-Rust 8-rule EN 16931 screener & XML-vs-PDF consistency engine compiled to ~900 KB WebAssembly.',
        licenseOemLabel: 'Commercial OEM License',
        licenseOemBody:
          'Embed zero-copyleft native C-ABI, Rust, or WASM binaries in proprietary ERP, DMS, or banking software.',
        licenseGithubDemoCta: 'github.com/klaracase/demo',
        licenseGithubEngineCta: 'github.com/klaracase/klaracase-erechnung',
        licenseOemCta: 'OEM SDK & Licensing',
        licenseSupportCta: 'Contact klaracase support',
      },
      ocrKicker: 'klaracase beleg-ocr-0.8b · local browser app',
      ocrTitle: 'Beleg OCR 0.8B',
      ocrPromise:
        'Processes invoices, bank statements, and receipts 100% locally in your browser with zero server uploads.',
      downloadBtn: 'Download model (711 MiB)',
      resumeBtn: (stored, total) => `Resume download (${stored} / ${total} MiB)`,
      viewDemoReport: 'View demo report',
      downloadDisclaimerBadge: 'Important notice',
      downloadDisclaimerTitle: 'Before you download (Browser Demo)',
      downloadDisclaimerSub:
        'A quick heads-up before saving the 711 MiB model locally to your browser.',
      downloadDisclaimerItems: [
        {
          title: 'This will be slow',
          body: 'Expect roughly 30 seconds to a few minutes per page depending on your phone or laptop.',
          tone: 'warning',
        },
        {
          title: 'Why this is expected',
          body: 'The full 711 MiB model runs 100% locally inside your browser WebAssembly sandbox on your device CPU, with zero server uploads and no GPU batching.',
          tone: 'info',
        },
        {
          title: 'Production speed',
          body: 'In production, running the Apache-2.0 weights natively on multi-core server CPUs or a single GPU (e.g. L4, RTX 4090, or A100 via vLLM) drops processing time to roughly 0.3 to 0.6 seconds per page (10 to 30 pages/s batched at 0.00 EUR/page), and ZUGFeRD/XRechnung e-invoices parse in under 2 ms with the klaracase Beleg OCR SDK.',
          tone: 'success',
        },
        {
          title: 'This is a demo',
          body: 'Built for privacy-first hands-on evaluation on your own device, not as a production runtime.',
          tone: 'danger',
        },
      ],
      downloadDisclaimerConfirmBtn: 'OK, start download',
      downloadDisclaimerCancelBtn: 'Cancel',
      downloadingFile: (idx, total, name) => `File ${idx}/${total}: ${name}`,
      verifyingFile: (name) => `Verifying SHA-256: ${name}`,
      pauseBtn: 'Pause',
      continueBtn: 'Resume',
      cancelBtn: 'Cancel',
      pausedLabel: (stored, total) => `Paused at ${stored} / ${total} MiB (saved on device)`,
      storageMetaOpfs: 'Stored locally in browser OPFS · Apache-2.0 · Works offline after download',
      storageMetaFallback: 'Stored locally in browser storage · Apache-2.0 · Resumable download',
      modelSlugLabel: 'klaracase/beleg-ocr-0.8b (Apache-2.0 · 711 MiB)',
      runtimeLabels: {
        webgpu: 'WebGPU',
        'wasm-mt': 'Multi-Thread WASM',
        'wasm-st': 'Single-Thread WASM',
      },
      readyStatus: (size) => `Ready · klaracase/beleg-ocr-0.8b (Apache-2.0 · ${size} MiB)`,
      runningOemSpeedNote:
        'In the browser, klaracase/beleg-ocr-0.8b runs locally via WebAssembly. In native production, klaracase Beleg OCR SDK processes scans in a few seconds and e-invoices (ZUGFeRD/XRechnung) in under 2 ms.',
      runningOemSpeedLink: 'Explore the OEM SDK',
      demoReportLink: 'Demo report',
      deleteModelBtn: 'Delete model',
      confirmDeleteText: 'Remove 711 MiB model from this device?',
      confirmDeleteYes: 'Delete',
      confirmDeleteNo: 'Keep',
      newDocumentBtn: '+ New document',
      clearAllDocsBtn: 'Clear all',
      confirmClearDocsText: 'Delete all local documents?',
      deleteDocAria: (name) => `Delete ${name}`,
      docStatusPending: 'Ready to scan',
      docStatusDone: 'Extracted',
      docStatusError: 'Error',
      dropTitle: 'Drop invoice, receipt, bank statement, or PDF',
      dropSub: 'PNG, JPG, WebP, or PDF (up to 3 pages) · stays 100% on your device',
      chooseFileBtn: 'Choose file',
      takePhotoBtn: 'Take photo',
      changeFileBtn: 'Other file',
      modeJson: 'Accounting JSON',
      modeMarkdown: 'Markdown',
      runOcrBtn: 'Run OCR',
      rerunOcrBtn: 'Re-run OCR',
      stopOcrBtn: 'Stop',
      readyToScanHint: 'Document loaded locally. Choose output mode and run OCR.',
      loadingModelStatus: 'Loading 711 MiB model into browser memory...',
      encodingImageStatus: 'Analyzing document image locally...',
      generatingStatus: (tokens) => `Extracting fields (${tokens} tokens)...`,
      runningOcrStatus: (page, total) =>
        total > 1
          ? `Running local OCR on page ${page} of ${total}...`
          : 'Running local OCR in browser...',
      ocrStageLoading: 'Loading model',
      ocrStageEncoding: 'Analyzing document',
      ocrStageGenerating: 'Extracting fields',
      formatOcrProgress: (percent, stageLabel, elapsedSec, page, totalPages) =>
        totalPages && totalPages > 1 && page
          ? `${percent}% · Page ${page}/${totalPages} · ${stageLabel} · ${elapsedSec}s`
          : `${percent}% · ${stageLabel} · ${elapsedSec}s`,
      previewHeading: 'Document',
      resultHeading: 'Result',
      tabSummary: 'Summary',
      tabJson: 'JSON',
      tabMarkdown: 'Markdown',
      zoomFit: 'Fit',
      zoomOutAria: 'Zoom out',
      zoomInAria: 'Zoom in',
      panHint: 'Drag to pan',
      resultPlaceholder: 'Click "Run OCR" below to extract structured values locally.',
      copyBtn: 'Copy',
      copiedBtn: 'Copied',
      clickToCopyHint: 'Click any value to copy',
      downloadResultBtn: 'Download',
      pageLabel: (n, total) => `Page ${n}/${total}`,
      pdfTruncatedNote: (shown, total) => `Showing first ${shown} of ${total} PDF pages.`,
      unsupportedFileError: 'Unsupported file format. Please choose PNG, JPG, WebP, or PDF.',
      badgeVerified: 'Verified · Math reconciled',
      badgeNeutral: 'Non-booking document',
      badgeMismatch: 'Review needed',
      badgeMarkdown: 'Clean Markdown OCR',
      docTypeLabels: {
        rechnung: 'Invoice',
        kassenbon: 'Receipt',
        bewirtungsbeleg: 'Hospitality Receipt',
        kontoauszug: 'Bank Statement',
        lohnabrechnung: 'Payroll Slip',
        other: 'Other Document',
      },
      summaryLabels: {
        issuer: 'Vendor / Merchant',
        customer: 'Customer',
        employer: 'Employer',
        employee: 'Employee',
        bank: 'Bank',
        accountHolder: 'Account Holder',
        date: 'Date',
        servicePeriod: 'Service Period',
        period: 'Statement Period',
        payrollMonth: 'Payroll Month',
        invoiceNumber: 'Invoice No.',
        receiptNumber: 'Receipt No.',
        statementNumber: 'Statement No.',
        personalNumber: 'Employee No.',
        taxId: 'VAT ID',
        taxNumber: 'Tax Number',
        taxClass: 'Tax Class',
        svNumber: 'Social Sec. No.',
        healthInsurer: 'Health Insurer',
        iban: 'IBAN',
        ibanValid: 'Mod-97 OK',
        ibanInvalid: 'Invalid Mod-97',
        bic: 'BIC',
        paymentMethod: 'Payment',
        tseSerial: 'TSE Serial',
        skonto: 'Payment Terms',
        reverseCharge: 'Reverse Charge',
        reverseChargeYes: 'Yes (§ 13b UStG)',
        occasion: 'Occasion',
        attendees: 'Attendees',
        netTotal: 'Net Total',
        vatTotal: 'VAT Total',
        grossTotal: 'Gross Total',
        tip: 'Tip',
        totalWithTip: 'Total incl. Tip',
        openingBalance: 'Opening Balance',
        closingBalance: 'Closing Balance',
        grossSalary: 'Gross Pay',
        taxesTotal: 'Taxes',
        socialTotal: 'Social Security',
        netPayout: 'Net Payout',
        vatBreakdown: 'VAT Breakdown',
        lineItems: 'Line Items',
        transactions: 'Transactions',
        earnings: 'Earnings',
        deductions: 'Deductions',
        colPos: 'Pos',
        colDesc: 'Description',
        colQty: 'Qty',
        colUnitPrice: 'Unit',
        colVat: 'VAT',
        colAmount: 'Amount',
        colDate: 'Date',
        colCounterparty: 'Counterparty',
        colPurpose: 'Reference',
        colCode: 'Code',
        debitTag: 'S',
        creditTag: 'H',
        checksHeading: 'Accounting Checks',
        noStructuredSummary:
          'No structured JSON could be parsed for this page. Inspect the raw JSON tab.',
        category: 'Category',
        summary: 'Summary',
      },
      demoModalTitle: 'Demo Report (Precomputed Sample)',
      demoModalSub:
        'Verified output of klaracase Beleg OCR 0.8B on a synthetic German invoice.',
      closeBtn: 'Close',
      footerGoodToKnowTitle: 'Good to know',
      footerGoodToKnowItems: [
        {
          title: 'Slow in the browser (Demo)',
          body: 'This is a browser demo for hands-on testing, not a production runtime. Expect roughly 30 seconds to a few minutes per page depending on your phone or laptop.',
          tone: 'warning',
        },
        {
          title: 'Why this is expected',
          body: 'The full 711 MiB model runs 100% locally inside your browser WebAssembly sandbox on your device CPU with zero server uploads and no GPU batching.',
          tone: 'info',
        },
        {
          title: 'Production speed (0.3 to 0.6 s/page)',
          body: 'Running the Apache-2.0 weights natively on multi-core server CPUs or a single GPU (e.g. L4, RTX 4090, or A100 via vLLM) drops latency to roughly 0.3 to 0.6 seconds per page and 10 to 30 pages/s batched at 0.00 EUR/page.',
          tone: 'success',
        },
        {
          title: 'Commercial OEM SDK (klaracase Beleg OCR SDK)',
          body: 'For ERP, DMS, and scanner vendors, our embeddable C-ABI / Rust / WASM OEM harness parses ZUGFeRD and XRechnung e-invoices deterministically in under 2 ms (zero VLM calls), uses born-digital PDF text grounding, and reaches 93.3% BelegBench-DE.',
          tone: 'danger',
          linkLabel: 'Explore the OEM SDK on klaracase.de',
          linkHref: 'https://klaracase.de/en/modelle/beleg-ocr',
        },
      ],
      footerPrivacyNote: '100% local in browser · Zero uploads · Apache-2.0',
      footerPrivacyNoteErechnung: '100% local in browser · Zero uploads · MIT / AGPLv3',
      optOutCountingLabel: 'Do not count usage',
      optOutByBrowserSignalHint: 'Active via browser privacy signal (GPC / DNT)',
      installAppBtn: 'Install app',
      iosInstallTitle: 'Install on iPhone / iPad',
      iosInstallBody: 'Tap Share in Safari, then choose "Add to Home Screen".',
      genericInstallBody:
        'Use your browser address bar or menu ("Install app" / "Add to Home Screen") to install offline.',
      footerImprint: 'Imprint',
      footerPrivacy: 'Privacy',
    };
  }

  return {
    locale: 'de',
    altLocale: 'en',
    altLabel: 'EN',
    klaracaseUrl: 'https://klaracase.de',
    oemUrl: 'https://klaracase.de/modelle/beleg-ocr',
    supportUrl: 'https://klaracase.de/support',
    hfUrl: 'https://huggingface.co/klaracase/beleg-ocr-0.8b',
    githubDemoUrl: 'https://github.com/klaracase/demo',
    githubErechnungUrl: 'https://github.com/klaracase/klaracase-erechnung',
    imprintUrl: 'https://klaracase.de/impressum',
    privacyUrl: 'https://klaracase.de/datenschutz',
    navDemos: 'Demos',
    navOcr: 'Beleg OCR',
    navErechnung: 'E-Rechnung',
    navOem: 'OEM-SDK',
    navHf: 'Hugging Face',
    themeLight: 'Hell',
    themeDark: 'Dunkel',
    hubKicker: 'klaracase browser-demos',
    hubH1: 'Lokale deutsche Dokumenten-KI & E-Rechnung direkt im Browser.',
    hubLead:
      'Offene WebAssembly-Demos von klaracase. Alles läuft vollständig lokal auf Ihrem Gerät, und Rechnungen oder Belege verlassen niemals den Browser.',
    hubCtaOpen: 'Beleg OCR 0.8B öffnen',
    hubCtaErechnung: 'E-Rechnung prüfen',
    hubCtaOem: 'Kommerzielles OEM-SDK',
    hubCtaHf: 'Gewichte auf Hugging Face',
    hubCardBadge: 'PWA · 711 MiB · Apache-2.0 · 100 % lokal',
    hubCardTitle: 'klaracase Beleg OCR 0.8B',
    hubCardDesc:
      'Extrahiert geprüftes Buchungs-JSON oder sauberes Markdown aus Eingangsrechnungen, Sparkasse-Kontoauszügen (S/H), Bewirtungsbelegen und Lohnabrechnungen direkt auf Ihrem Gerät.',
    hubErechnungBadge: '~900 KB WASM · <2 ms · 8 EN-16931-Regeln + XML-vs-PDF-Prüfung · AGPLv3',
    hubErechnungTitle: 'E-Rechnung & ZUGFeRD-Prüfer',
    hubErechnungDesc:
      'Deterministische Rust/WASM-Vorprüfung für ZUGFeRD, Factur-X und XRechnung (CII & UBL 2.1). Prüft 8 zentrale EN-16931-Regeln plus XML-vs-PDF Konsistenzprüfung für IBAN, Beträge, Rechnungsnr., Datum und USt-IdNr.',
    hubChatDemoUrl: 'https://klaracase.de/demo',
    hubChatBadge: 'MCP Apps · 15 Rechtsgebiete · Zitationsgraph',
    hubChatTitle: 'Interaktive MCP KI-Chat Demo',
    hubChatDesc:
      'Erleben Sie auf klaracase.de, wie klaracase Fundstellen im Schriftsatz prüft, echte Urteile und BMF-Schreiben als MCP-Karten (Liste, Graph, Zeitleiste) zeigt und direkt in die Recherchekarte übergibt.',
    hubCtaChat: 'Interaktive Chat-Demo öffnen',
    hubUpcomingKicker: 'WEITERE DEMOS',
    hubUpcomingItems: [
      {
        tag: 'Demnächst',
        title: 'Deutsches Legal Retrieval & Reranker',
        body: 'Interaktive Fundstellensuche in Rechtsprechung und Gesetzen.',
      },
    ],
    erechnung: {
      kicker: 'klaracase-erechnung · EN 16931 & XML-vs-PDF Konsistenzprüfung',
      title: 'E-Rechnung & XML-vs-PDF Prüfer',
      subtitle:
        'Prüft ZUGFeRD-, Factur-X- und XRechnung-Dateien (PDF & XML) deterministisch im Browser mit 8 zentralen EN-16931-Regeln und XML-vs-PDF Konsistenzprüfung.',
      bmfCitation:
        'Seit 2025 ist für den Vorsteuerabzug ausschließlich der XML-Teil maßgeblich, während Menschen meist das PDF prüfen (BMF 15.10.2024, Rn. 31–32).',
      privacyBadge: '~900 KB WASM · <2 ms · 0 Bytes Upload · Flugmodus-fähig',
      wasmReady: 'Rust/WASM bereit',
      wasmLoading: 'Lade WASM...',
      wasmError: 'WASM-Engine konnte nicht geladen werden',
      samplesLabel: '1-Klick-Testbeispiele:',
      sampleFakeIban: 'Fake-IBAN Beispiel testen',
      sampleValidZugferd: 'Saubere ZUGFeRD-Rechnung',
      sampleXrechnung: 'XRechnung XML',
      downloadSampleBtn: 'Testdatei herunterladen (im eigenen ERP testen)',
      downloadSampleHint:
        'Laden Sie die synthetische Fake-IBAN-PDF herunter und prüfen Sie im eigenen ERP oder Buchhaltungsprogramm, ob XML-vs-PDF IBAN-Abweichungen erkannt werden.',
      dropTitle: 'ZUGFeRD-PDF oder XRechnung-XML hier ablegen',
      dropSub: 'PDF (ZUGFeRD / Factur-X) oder XML (CII / UBL 2.1) · bleibt zu 100 % im Browser-RAM',
      chooseFileBtn: 'PDF oder XML wählen',
      anotherFileBtn: 'Andere Datei prüfen',
      checkingStatus: 'Prüfe lokal in Rust/WASM...',
      unsupportedFile: 'Nicht unterstütztes Format. Bitte eine ZUGFeRD-PDF- oder XRechnung-XML-Datei wählen.',
      verdictFraudTitle: 'ALARM: XML-vs-PDF Abweichung erkannt',
      verdictFraudIbanLead:
        'EN 16931 XML ist formal gültig: Standard-Validatoren zeigen GRÜN. Das ERP überweist jedoch an die abweichende XML-IBAN!',
      verdictFraudGenericLead:
        'Das eingebettete XML weicht vom sichtbaren PDF-Text ab. Seit 2025 ist für den Vorsteuerabzug ausschließlich der XML-Teil maßgeblich (BMF 15.10.2024, Rn. 31–32). Bitte Rechnung vor der Zahlung prüfen.',
      verdictGreenTitle: 'VERIFIZIERT (GRÜN)',
      verdictGreenHybridLead:
        '8 EN-16931-Kernregeln bestanden · XML & PDF-Sichtbild stimmen überein · IBAN Mod-97 OK',
      verdictGreenXmlLead:
        '8 EN-16931-Kernregeln bestanden · Eigenständige E-Rechnung XML geprüft · IBAN Mod-97 OK',
      verdictAmberTitle: 'HINWEIS (GELB)',
      verdictAmberLead:
        'XML erfolgreich geparst, jedoch wurden EN-16931-Warnungen gefunden.',
      verdictRedTitle: 'PRÜFUNG FEHLGESCHLAGEN (ROT)',
      verdictRedLead:
        'Die EN-16931- oder Sicherheitsprüfung hat diese Datei abgelehnt.',
      timingBadge: (ms) => `${ms} ms · 0 Bytes Upload`,
      noXmlTitle: 'Keine ZUGFeRD- / Factur-X-XML eingebettet',
      noXmlBody:
        'Diese PDF-Datei enthält keinen eingebetteten E-Rechnung-XML-Anhang (vermutlich ein reguläres PDF oder ein Scan). Sie können den Beleg stattdessen zu 100 % lokal mit unserem Vision-Modell auslesen.',
      noXmlCta: 'Keine ZUGFeRD-XML eingebettet: lokal mit klaracase/beleg-ocr-0.8b auslesen',
      errorMessages: {
        EmptyInput: 'Die Datei ist leer (0 Bytes).',
        PayloadTooLarge: 'Die XML-Datei überschreitet das Sicherheitslimit von 10 MB.',
        UnsafeXmlDeclaration:
          'Unsicheres XML abgelehnt: DOCTYPE- oder ENTITY-Deklaration erkannt (XXE-Schutz).',
        InvalidUtf8: 'Die XML-Datei ist kein gültiges UTF-8.',
        XmlParseError: 'XML-Syntaxfehler beim Einlesen der Rechnung.',
        UnsupportedFormat:
          'Nicht unterstütztes XML-Wurzelelement: erwartet wird CrossIndustryInvoice (CII) oder UBL Invoice/CreditNote.',
        MissingRequiredElement: 'Pflichtelement nach EN 16931 fehlt im XML.',
        InvalidPdf: 'Ungültige oder beschädigte PDF-Struktur.',
        NoEmbeddedXmlFound: 'Kein gültiger E-Rechnung-XML-Anhang in diesem PDF gefunden.',
        SerializationError: 'Interner WASM-Antwortfehler.',
      },
      diffTitle: 'XML-vs-PDF Konsistenzprüfung',
      diffSubtitle:
        'Seit 2025 ist für den Vorsteuerabzug ausschließlich der XML-Teil maßgeblich, während Menschen meist das PDF prüfen (BMF 15.10.2024, Rn. 31–32).',
      diffPdfHeading: 'PDF-Sichtbild',
      diffPdfSub: 'Was Menschen auf dem Bildschirm oder Ausdruck sehen',
      diffXmlHeading: 'Eingebettetes XML (BMF 15.10.2024, Rn. 31–32)',
      diffXmlSub: 'Steuerlich und für ERP-Überweisungen maßgebliche Daten',
      diffVisibleIban: 'Sichtbare PDF-IBAN',
      diffVisibleGross: 'Sichtbares PDF-Brutto',
      diffVisibleNet: 'Sichtbares PDF-Netto',
      diffVisibleVat: 'Sichtbare PDF-MwSt.',
      diffVisibleCurrency: 'Sichtbare Währung',
      diffVisibleInvoiceNumber: 'Sichtbare Rechnungsnr.',
      diffVisibleDate: 'Sichtbares Datum',
      diffVisibleUstId: 'Sichtbare USt-IdNr.',
      diffXmlIban: 'XML-IBAN (<ram:IBANID>)',
      diffXmlGross: 'XML-Brutto (<ram:GrandTotalAmount>)',
      diffXmlNet: 'XML-Netto (<ram:TaxBasisTotalAmount>)',
      diffXmlVat: 'XML-MwSt. (<ram:TaxTotalAmount>)',
      diffXmlCurrency: 'XML-Währung',
      diffXmlInvoiceNumber: 'XML-Rechnungsnr. (BT-1)',
      diffXmlDate: 'XML-Rechnungsdatum (BT-2)',
      diffXmlUstId: 'XML-USt-IdNr. (BT-31)',
      diffXmlAttachment: 'XML-Anhang',
      diffEn16931Status: '8 EN-16931-Kernregeln',
      diffEn16931Valid: 'Formal gültig',
      diffEn16931Invalid: 'Formfehler',
      diffMatchBadge: 'STIMMT ÜBEREIN',
      diffMismatchBadge: 'ABWEICHUNG',
      diffNotDetected: 'Im PDF-Text nicht erkannt',
      diffPageCount: (n) => (n === 1 ? '1 Seite' : `${n} Seiten`),
      diffCanvasUnavailable: 'PDF-Vorschau nur im Browser verfügbar.',
      scopeTitle: 'Prüfumfang & rechtliche Einordnung',
      scopeRulesNote:
        'Prüft 8 zentrale EN-16931-Regeln (BT-1, BT-2, BT-27, BR-CO-15, BR-CO-13, BR-CO-10, BT-84, BR-DE-15) plus XML-vs-PDF Konsistenzprüfung in unter 2 ms. Dies ist eine schnelle Vorprüfung und ersetzt nicht den vollständigen KoSIT-Schematron-Validator mit 200+ Regeln.',
      scopeLimitsNote:
        'Grenzen der Konsistenzprüfung: Erkennt Abweichungen zwischen eingebettetem XML und PDF-Sichtbild. Eine Fälschung, bei der beide Ebenen identisch verändert wurden, lässt sich damit nicht erkennen.',
      scopeConstructionNote:
        'Hinweis zu Anhängen: Bei Bau- und Schlussrechnungen können berechtigte Abweichungen zwischen PDF-Anhang und strukturierten Rechnungsdaten auftreten (BMF 15.10.2026, Rn. 4 & 14).',
      breakdownTitle: 'Strukturierte Rechnungsdaten (XML)',
      metaFormat: 'Format & Profil',
      metaDueDate: 'Fälligkeit',
      metaBuyerRef: 'Leitweg-ID / Käuferreferenz',
      metaTypeCode: 'Dokumenttyp-Code',
      creditNoteBadge: 'Gutschrift',
      tamperIbanBadge: 'Weicht vom PDF ab',
      findingsHeading: 'Prüfhinweise',
      errorsHeading: 'EN-16931-Fehler',
      warningsHeading: 'EN-16931-Warnungen',
      infoHeading: 'Hinweise (BMF / EN 16931)',
      visualWarningsHeading: 'Abweichungen (XML-vs-PDF Konsistenzprüfung)',
      rawJsonToggleShow: 'Rohdaten (JSON) anzeigen',
      rawJsonToggleHide: 'Rohdaten (JSON) ausblenden',
      copyJsonBtn: 'JSON kopieren',
      copiedJsonBtn: 'Kopiert',
      downloadJsonBtn: 'JSON laden',
      licenseKicker: 'OPEN SOURCE & KOMMERZIELLES OEM',
      licenseTitle: 'Dual-lizensierte Rust/WASM-Engine, MIT-Browser-UI',
      licenseUiLabel: 'Browser-UI (MIT)',
      licenseUiBody:
        'Diese Offline-Demo-App steht unter der MIT-Lizenz als Open Source auf GitHub.',
      licenseEngineLabel: 'klaracase-erechnung (AGPLv3)',
      licenseEngineBody:
        'Reine Rust-Vorprüfung (8 EN-16931-Kernregeln & XML-vs-PDF Konsistenzprüfung), kompiliert zu ~900 KB WebAssembly.',
      licenseOemLabel: 'Kommerzielle OEM-Lizenz',
      licenseOemBody:
        'Ohne Copyleft als native C-ABI-, Rust- oder WASM-Bibliothek in proprietäre ERP-, DMS- oder Banking-Software einbettbar.',
      licenseGithubDemoCta: 'github.com/klaracase/demo',
      licenseGithubEngineCta: 'github.com/klaracase/klaracase-erechnung',
      licenseOemCta: 'OEM-SDK & Lizenzierung',
      licenseSupportCta: 'Kontakt & Support',
    },
    ocrKicker: 'klaracase beleg-ocr-0.8b · lokale browser-app',
    ocrTitle: 'Beleg OCR 0.8B',
    ocrPromise:
      'Verarbeitet Rechnungen, Kontoauszüge und Belege zu 100 % lokal im Browser, ohne Upload an einen Server.',
    downloadBtn: 'Modell herunterladen (711 MiB)',
    resumeBtn: (stored, total) => `Download fortsetzen (${stored} / ${total} MiB)`,
    viewDemoReport: 'Beispiel-Bericht ansehen',
    downloadDisclaimerBadge: 'Wichtiger Hinweis',
    downloadDisclaimerTitle: 'Hinweis vor dem Download (Browser-Demo)',
    downloadDisclaimerSub:
      'Kurz vorab, bevor das 711-MiB-Modell lokal in Ihrem Browser gespeichert wird.',
    downloadDisclaimerItems: [
      {
        title: 'Das wird langsam sein',
        body: 'Rechnen Sie je nach Smartphone oder Laptop im Browser mit ca. 30 Sekunden bis mehreren Minuten pro Seite.',
        tone: 'warning',
      },
      {
        title: 'Das ist zu erwarten',
        body: 'Das vollständige 711-MiB-Modell läuft zu 100 % lokal in der WebAssembly-Sandbox Ihres Browsers auf Ihrer Geräte-CPU, ohne Server-Upload und ohne GPU-Batching.',
        tone: 'info',
      },
      {
        title: 'Geschwindigkeit im Produktivbetrieb',
        body: 'Nativ auf Mehrkern-Server-CPUs oder einer einzelnen GPU (z. B. L4, RTX 4090 oder A100 mit vLLM) sinkt die Zeit auf ca. 0,3 bis 0,6 Sekunden pro Seite bzw. 10 bis 30 Seiten/Sekunde im Batch (0,00 EUR/Seite); ZUGFeRD- und XRechnung-E-Rechnungen laufen im klaracase Beleg OCR SDK in unter 2 ms.',
        tone: 'success',
      },
      {
        title: 'Dies ist eine Demo',
        body: 'Gedacht zum datenschutzfreundlichen Ausprobieren eigener Belege direkt auf Ihrem Gerät, nicht als produktive Laufzeitumgebung.',
        tone: 'danger',
      },
    ],
    downloadDisclaimerConfirmBtn: 'OK, Download starten',
    downloadDisclaimerCancelBtn: 'Abbrechen',
    downloadingFile: (idx, total, name) => `Datei ${idx}/${total}: ${name}`,
    verifyingFile: (name) => `Prüfe SHA-256: ${name}`,
    pauseBtn: 'Pausieren',
    continueBtn: 'Fortsetzen',
    cancelBtn: 'Abbrechen',
    pausedLabel: (stored, total) => `Pausiert bei ${stored} / ${total} MiB (lokal gespeichert)`,
    storageMetaOpfs: 'Lokal im Browser (OPFS) gespeichert · Apache-2.0 · Danach offline nutzbar',
    storageMetaFallback: 'Lokal im Browser gespeichert · Apache-2.0 · Fortsetzbarer Download',
    modelSlugLabel: 'klaracase/beleg-ocr-0.8b (Apache-2.0 · 711 MiB)',
    runtimeLabels: {
      webgpu: 'WebGPU',
      'wasm-mt': 'Multi-Thread WASM',
      'wasm-st': 'Single-Thread WASM',
    },
    readyStatus: (size) => `Bereit · klaracase/beleg-ocr-0.8b (Apache-2.0 · ${size} MiB)`,
    runningOemSpeedNote:
      'Im Browser läuft klaracase/beleg-ocr-0.8b lokal per WebAssembly. Im nativen Produktivbetrieb verarbeitet das klaracase Beleg OCR SDK Scans in wenigen Sekunden und E-Rechnungen (ZUGFeRD/XRechnung) in unter 2 ms.',
    runningOemSpeedLink: 'Mehr zum OEM-SDK',
    demoReportLink: 'Beispiel-Bericht',
    deleteModelBtn: 'Modell löschen',
    confirmDeleteText: '711 MiB Modell wirklich von diesem Gerät entfernen?',
    confirmDeleteYes: 'Löschen',
    confirmDeleteNo: 'Behalten',
    newDocumentBtn: '+ Neues Dokument',
    clearAllDocsBtn: 'Alle löschen',
    confirmClearDocsText: 'Alle lokalen Belege löschen?',
    deleteDocAria: (name) => `${name} löschen`,
    docStatusPending: 'Bereit für OCR',
    docStatusDone: 'Extrahiert',
    docStatusError: 'Fehler',
    dropTitle: 'Rechnung, Beleg, Kontoauszug oder PDF ablegen',
    dropSub: 'PNG, JPG, WebP oder PDF (bis zu 3 Seiten) · bleibt zu 100 % auf Ihrem Gerät',
    chooseFileBtn: 'Datei wählen',
    takePhotoBtn: 'Foto aufnehmen',
    changeFileBtn: 'Andere Datei',
    modeJson: 'Buchungs-JSON',
    modeMarkdown: 'Markdown',
    runOcrBtn: 'OCR starten',
    rerunOcrBtn: 'Erneut ausführen',
    stopOcrBtn: 'Stoppen',
    readyToScanHint: 'Beleg lokal geladen. Ausgabemodus wählen und OCR starten.',
    loadingModelStatus: 'Lade 711 MiB Modell in den Browser-Speicher...',
    encodingImageStatus: 'Analysiere Belegbild lokal im Browser...',
    generatingStatus: (tokens) => `Extrahiere Felder (${tokens} Tokens)...`,
    runningOcrStatus: (page, total) =>
      total > 1
        ? `Lokale OCR läuft auf Seite ${page} von ${total}...`
        : 'Lokale OCR läuft im Browser...',
    ocrStageLoading: 'Modell wird geladen',
    ocrStageEncoding: 'Beleg wird analysiert',
    ocrStageGenerating: 'Felder werden extrahiert',
    formatOcrProgress: (percent, stageLabel, elapsedSec, page, totalPages) =>
      totalPages && totalPages > 1 && page
        ? `${percent} % · Seite ${page}/${totalPages} · ${stageLabel} · ${elapsedSec} s`
        : `${percent} % · ${stageLabel} · ${elapsedSec} s`,
    previewHeading: 'Beleg',
    resultHeading: 'Ergebnis',
    tabSummary: 'Übersicht',
    tabJson: 'JSON',
    tabMarkdown: 'Markdown',
    zoomFit: 'Einpassen',
    zoomOutAria: 'Verkleinern',
    zoomInAria: 'Vergrößern',
    panHint: 'Ziehen zum Verschieben',
    resultPlaceholder: 'Unten auf "OCR starten" klicken, um die Belegdaten lokal auszulesen.',
    copyBtn: 'Kopieren',
    copiedBtn: 'Kopiert',
    clickToCopyHint: 'Zum Kopieren Wert anklicken',
    downloadResultBtn: 'Download',
    pageLabel: (n, total) => `Seite ${n}/${total}`,
    pdfTruncatedNote: (shown, total) => `Zeige die ersten ${shown} von ${total} PDF-Seiten.`,
    unsupportedFileError: 'Nicht unterstütztes Format. Bitte PNG, JPG, WebP oder PDF wählen.',
    badgeVerified: 'Geprüft · Rechnerisch korrekt',
    badgeNeutral: 'Kein Buchungsbeleg',
    badgeMismatch: 'Prüfung erforderlich',
    badgeMarkdown: 'Sauberes Markdown-OCR',
    docTypeLabels: {
      rechnung: 'Rechnung',
      kassenbon: 'Kassenbon',
      bewirtungsbeleg: 'Bewirtungsbeleg',
      kontoauszug: 'Kontoauszug',
      lohnabrechnung: 'Lohnabrechnung',
      other: 'Sonstiges',
    },
    summaryLabels: {
      issuer: 'Aussteller / Händler',
      customer: 'Empfänger',
      employer: 'Arbeitgeber',
      employee: 'Arbeitnehmer',
      bank: 'Bank',
      accountHolder: 'Kontoinhaber',
      date: 'Datum',
      servicePeriod: 'Leistungszeitraum',
      period: 'Zeitraum',
      payrollMonth: 'Abrechnungsmonat',
      invoiceNumber: 'Rechnungsnr.',
      receiptNumber: 'Belegnr.',
      statementNumber: 'Auszugsnr.',
      personalNumber: 'Pers.-Nr.',
      taxId: 'USt-IdNr.',
      taxNumber: 'Steuernummer',
      taxClass: 'Steuerklasse',
      svNumber: 'SV-Nummer',
      healthInsurer: 'Krankenkasse',
      iban: 'IBAN',
      ibanValid: 'Mod-97 OK',
      ibanInvalid: 'Mod-97 ungültig',
      bic: 'BIC',
      paymentMethod: 'Zahlart',
      tseSerial: 'TSE-Seriennr.',
      skonto: 'Zahlungsbedingungen',
      reverseCharge: 'Reverse Charge',
      reverseChargeYes: 'Ja (§ 13b UStG)',
      occasion: 'Anlass',
      attendees: 'Teilnehmer',
      netTotal: 'Gesamt Netto',
      vatTotal: 'Gesamt MwSt.',
      grossTotal: 'Gesamt Brutto',
      tip: 'Trinkgeld',
      totalWithTip: 'Gesamt inkl. Trinkgeld',
      openingBalance: 'Anfangssaldo',
      closingBalance: 'Endsaldo',
      grossSalary: 'Gesamt-Brutto',
      taxesTotal: 'Steuern gesamt',
      socialTotal: 'SV-Abzüge gesamt',
      netPayout: 'Auszahlungsbetrag (Netto)',
      vatBreakdown: 'MwSt.-Aufschlüsselung',
      lineItems: 'Positionen',
      transactions: 'Buchungen',
      earnings: 'Brutto-Bezüge',
      deductions: 'Abzüge',
      colPos: 'Pos.',
      colDesc: 'Beschreibung',
      colQty: 'Menge',
      colUnitPrice: 'Einzelpreis',
      colVat: 'MwSt.',
      colAmount: 'Betrag',
      colDate: 'Buchung',
      colCounterparty: 'Empfänger / Auftraggeber',
      colPurpose: 'Verwendungszweck',
      colCode: 'Lohnart',
      debitTag: 'S',
      creditTag: 'H',
      checksHeading: 'Buchungsprüfung',
      noStructuredSummary:
        'Für diese Seite konnte kein strukturiertes JSON gelesen werden. Rohdaten im JSON-Tab prüfen.',
      category: 'Kategorie',
      summary: 'Zusammenfassung',
    },
    demoModalTitle: 'Beispiel-Bericht (Vorberechnetes Muster)',
    demoModalSub:
      'Geprüfte Ausgabe von klaracase Beleg OCR 0.8B für eine synthetische Eingangsrechnung.',
    closeBtn: 'Schließen',
    footerGoodToKnowTitle: 'Gut zu wissen',
    footerGoodToKnowItems: [
      {
        title: 'Langsam im Browser (Demo)',
        body: 'Dies ist eine Browser-Demo zum Ausprobieren, keine Produktivumgebung. Rechnen Sie je nach Smartphone oder Laptop mit ca. 30 Sekunden bis mehreren Minuten pro Seite.',
        tone: 'warning',
      },
      {
        title: 'Warum das zu erwarten ist',
        body: 'Das vollständige 711-MiB-Modell läuft zu 100 % lokal in der WebAssembly-Sandbox Ihres Browsers auf Ihrer Geräte-CPU, ganz ohne Server-Upload und ohne GPU-Batching.',
        tone: 'info',
      },
      {
        title: 'Produktivbetrieb (0,3 bis 0,6 s/Seite)',
        body: 'Nativ auf Mehrkern-Server-CPUs oder einer einzelnen GPU (z. B. L4, RTX 4090 oder A100 mit vLLM) sinkt die Laufzeit auf ca. 0,3 bis 0,6 Sekunden pro Seite bzw. 10 bis 30 Seiten/Sekunde im Batch bei 0,00 EUR/Seite.',
        tone: 'success',
      },
      {
        title: 'Kommerzielles OEM-SDK (klaracase Beleg OCR SDK)',
        body: 'Für ERP-, DMS- und Scanner-Hersteller: Unser einbettbares OEM-SDK (C-ABI / Rust / WASM) liest ZUGFeRD- und XRechnung-E-Rechnungen deterministisch in unter 2 ms (ohne VLM-Aufruf), nutzt natives PDF-Text-Grounding und erreicht 93,3 % BelegBench-DE.',
        tone: 'danger',
        linkLabel: 'Mehr zum OEM-SDK auf klaracase.de',
        linkHref: 'https://klaracase.de/modelle/beleg-ocr',
      },
    ],
    footerPrivacyNote: '100 % lokal im Browser · Kein Upload · Apache-2.0',
    footerPrivacyNoteErechnung: '100 % lokal im Browser · Kein Upload · MIT / AGPLv3',
    optOutCountingLabel: 'Nutzung nicht zählen',
    optOutByBrowserSignalHint: 'Über Browser-Datenschutzsignal (GPC / DNT) aktiv',
    installAppBtn: 'App installieren',
    iosInstallTitle: 'Auf iPhone / iPad installieren',
    iosInstallBody: 'In Safari auf Teilen tippen und dann "Zum Home-Bildschirm" wählen.',
    genericInstallBody:
      'Über die Adressleiste oder das Browser-Menü ("App installieren" / "Zum Startbildschirm hinzufügen") offline installieren.',
    footerImprint: 'Impressum',
    footerPrivacy: 'Datenschutz',
  };
}
