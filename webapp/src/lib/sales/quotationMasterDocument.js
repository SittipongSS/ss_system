// เอกสารใบเสนอราคา FM-SA-01 หน้าตา "Quotation Master Template V4" — เรนเดอร์เป็น
// HTML ไฟล์เดียวจบในตัว (ฝัง CSS) ฝั่ง server ได้ ใช้ทั้งพิมพ์จริง + ตรึง snapshot 7B
// + หน้า preview. Phase 7C (Direction B): V4 = เอกสารตัวจริง แทน quotePrint เดิม.
//
// ไฟล์นี้เป็น "แหล่งเดียว" ของหน้าตาเอกสารใบเสนอราคา V4 แล้ว (markup + CSS ฝังใน
// DOCUMENT_CSS) — component React เดิม (QuotationMasterDocument) ถูกปลดระวางแล้ว
// (Phase 7C 2026-07-21). ใช้ชื่อคลาสตรง ๆ ได้เพราะเป็นหน้าเดี่ยว self-contained.
import {
  QUOTATION_DOC_LANGUAGES,
  buildQuotationMasterModelFromQuote,
  docLanguageOf,
  // ตัวเดียวกับที่ pagination ใช้จองที่ให้บล็อกมูลค่ารวม — ห้ามมีสำเนาที่นี่ ไม่งั้น
  // "ที่จองไว้" กับ "ที่วาดจริง" หลุดจากกันได้เงียบ ๆ แล้วตารางโดนตัด
  hasLineDiscount,
  // บรรทัด "รหัส · แบรนด์ · หมวด" — ชุดเดียวกับที่ rowUnits ใช้ประเมินความสูงแถว
  lineIdentityParts,
  quotationDocLabels,
} from '@/lib/sales/quotationMasterTemplate';
import { amountInWords } from '@/lib/documents/amountInWords';
import { englishDocumentGaps, englishGapMessages } from '@/lib/sales/docLanguageGaps';
// คอลัมน์แพ็คต่อเดือน: ตัวตัดสินของทั้งใบ + ตัวอ่านเลขแพ็คของบรรทัด — ชุดเดียวกับจอและตัวแบ่งหน้า (ห้ามมีสำเนาที่นี่)
import { hasPackColumn, linePackQty } from '@/lib/sales/linePackView';
import { fmtNumber, fmtPercent, fmtPhone, fmtTaxId } from '@/lib/format';
import {
  DOCUMENT_ACCENT_THEMES,
  ITEM_TABLE_PACK_CSS,
  documentFileName,
  documentFooter as shellFooter,
  documentHeader as shellHeader,
  esc,
  money,
  partyGrid as shellPartyGrid,
  renderDocumentHTML,
  signatureSection,
  val,
  watermarkBlock,
} from '@/lib/documents/documentShell';

/* ป้ายของใบนี้ — ภาษาตรึงอยู่กับตัวใบ (quotations.docLanguage, mig 0238) และเดินทาง
   มากับ model · ใบสั่งขาย/พรีวิวที่ไม่มีค่านี้ได้ไทยเหมือนเดิมทุกใบ
   ⚠️ ทุกฟังก์ชันในไฟล์นี้ต้องรับ `L` ต่อกันไป ห้ามอ่านพจนานุกรมตรง ๆ ที่ปลายทาง —
   ถ้าจุดใดจุดหนึ่งลืมรับ ใบอังกฤษจะมีป้ายไทยโผล่กลางเอกสารโดยไม่มีอะไรฟ้อง */
const labelsOf = (model) => quotationDocLabels(model.docLanguage);

// หัวเอกสาร/กล่องคู่สัญญา/ท้ายกระดาษ/ลายน้ำ ย้ายไปอยู่ documentShell แล้ว — ที่นี่เหลือ
// เฉพาะการ "แปลง model ของใบเสนอราคา" เป็นรูปที่เปลือกรับ
function documentHeader(model, L) {
  /* ⭐ มติผู้ใช้ 2026-08-21: หัวเอกสารเป็น **ภาษาเดียวทีละภาษา** — ใบอังกฤษไม่มีชื่อไทย
     เป็นบรรทัดรองอีกแล้ว (กลับมติเดิม "บริษัทเป็นนิติบุคคลไทย ชื่อไทยต้องอยู่บนเอกสาร")
     ⚠️ ไม่สลับค่าใน model — คีย์ nameTh/nameEn ต้องยังหมายถึงภาษาที่มันบอกจริง ๆ
     ไม่งั้นที่อื่นที่อ่าน model จะได้ค่าที่ชื่อไม่ตรงเนื้อ */
  const co = model.company || {};
  // ที่อยู่ยังสลับที่นี่ (คีย์ addressEn ไม่ได้เดินทางเข้าเปลือก) — ส่วนชื่อบริษัท/ชื่อ
  // เอกสาร เปลือกเลือกภาษาเองจาก `language` แล้ว (มติ 2026-08-21: ภาษาเดียวทีละภาษา)
  const company = L.isEnglish ? { ...co, address: co.addressEn || co.address } : co;
  return shellHeader({
    company,
    language: L.isEnglish ? 'en' : 'th',
    formLine: model.formLine,
    titleTh: model.standard.titleTh,
    titleEn: model.standard.titleEn,
    labels: { taxId: L.t('companyTaxId'), phone: L.t('companyPhone'), line: L.t('companyLine') },
    rows: [
      { label: L.t('number'), value: model.document.number },
      { label: model.document.dateLabel, value: model.document.dateValue },
      { label: model.document.secondaryLabel, value: model.document.secondaryValue },
    ],
  });
}

function partyGrid(model, L) {
  // ประกอบเองเพื่อคงพฤติกรรมเดิมเป๊ะ: ไม่มีชื่อผู้ติดต่อแต่มีเบอร์ → "- · 08x…"
  // (ถ้าปล่อยให้เปลือกเติม "-" ให้ทั้งช่อง เบอร์จะหายไป)
  /* ⚠️ ชื่อ/ที่อยู่ลูกค้า **ไม่สลับภาษาที่นี่** ต่างจากที่อยู่บริษัทในหัวเอกสารข้างบน —
     model.customer เป็นภาษาของใบมาตั้งแต่ buildQuotationMasterModelFromQuote แล้ว
     (มติผู้ใช้ 2026-09-03) เพราะ v4FirstCapacity จองที่หน้าแรกจากความยาวของข้อความชุดนี้
     ถ้ามาเลือกภาษาซ้ำตอนวาด ที่ที่จองไว้กับที่พิมพ์จริงจะหลุดจากกันแล้วตารางโดนตัด */
  const contactName = model.customer.contactName;
  const contact = `${contactName === null || contactName === undefined || contactName === '' ? '-' : contactName}`
    // เบอร์บนกระดาษต้องอ่านเป็นรูปเดียวกับบนจอ — จัดรูปแบบผ่านตัวกลางเสมอ
    + (model.customer.contactPhone ? ` · ${fmtPhone(model.customer.contactPhone)}` : '');
  const customerHeading = L.pair('customer');
  const referenceHeading = L.pair('reference');
  return shellPartyGrid({
    ariaLabel: L.isEnglish ? 'Customer and reference information' : 'ข้อมูลลูกค้าและข้อมูลอ้างอิง',
    party: {
      heading: customerHeading.text,
      headingEn: customerHeading.sub,
      name: model.customer.name,
      address: model.customer.address,
      rows: [
        { label: L.t('customerTaxId'), value: fmtTaxId(model.customer.taxId) },
        /* ⭐ สาขากลับมาอยู่บนเอกสาร — แถวนี้เคยถูกตัดออก (2026-08-05) ด้วยเหตุผลว่า
           "สาขาอยู่ในที่อยู่อยู่แล้ว" ซึ่งเป็นจริงตอนที่อยู่ยังเป็นข้อความก้อนเดียว
           วันรุ่งขึ้น (2026-08-06) เลขสาขากลับมาเป็น **ฟิลด์แยกของแถวที่อยู่** และ
           composeThaiAddress ไม่เคยเอา branchCode ใส่ข้อความ ⇒ ตั้งแต่นั้นใบเสนอราคา/
           ใบสั่งขายไม่มีสาขาอยู่ที่ไหนเลย ซึ่งทำให้ใบกำกับภาษีเต็มรูปผิดทุกใบที่ออก
           ให้สาขา · ค่ามาจาก quotationBranchText ตัวเดียว ห้ามต่อสตริงเองที่นี่ */
        { label: L.t('branchRow'), value: model.customer.branch },
        { label: L.t('shippingAddress'), value: model.customer.shippingAddress || model.customer.address },
        { label: L.t('contact'), value: contact },
      ],
    },
    reference: { heading: referenceHeading.text, headingEn: referenceHeading.sub, rows: model.referenceRows || [] },
  });
}

// ช่องส่วนลดของบรรทัด: **ยอดเงินอย่างเดียว** ไม่กำกับอัตรา % (มติผู้ใช้ 2026-08-11) —
// บนกระดาษลูกค้ากระทบยอดจากตัวเงิน: ราคา/หน่วย × จำนวน − ส่วนลด = จำนวนเงิน
// อัตราเป็นกติกาภายในของฝ่ายขาย ไม่ต้องขึ้นเอกสาร
function discountCell(line) {
  const amount = Number(line.discountAmount || 0);
  return `<td class="number">${amount > 0 ? `-${money(amount)}` : '-'}</td>`;
}

/* ── คอลัมน์ "แพ็ค/เดือน" (มติเจ้าของ 08/10 · docs/qt-pack-column.md) ───────────────────────────────────
   อยู่ระหว่างรายละเอียดกับจำนวน · บรรทัดที่มีเลขแพ็ค = ตัวเลข · บรรทัดอื่นของใบเดียวกัน = ขีด (ธรรมเนียมเดียวกับช่องส่วนลด)
   ลูกค้ากระทบยอดได้จากกระดาษ: แพ็ค × จำนวน (เดือน) × ราคา/หน่วย − ส่วนลด = จำนวนเงิน

   🔴 กฎไบต์ — ใบที่ไม่มีเลขแพ็คต้องได้ไฟล์ **เหมือนเดิมทุกไบต์** (ใบจริงทุกใบในระบบวันนี้)
      สองชิ้นข้างล่างจึงคืนสตริงว่างเมื่อไม่มีคอลัมน์ และถูกวาง **บนบรรทัดเดียวกับช่องถัดไป** ในแม่แบบ
      ⛔ ห้ามย้ายไปอยู่บรรทัดของตัวเองแบบช่องส่วนลด — เงื่อนไขที่เป็นเท็จจะทิ้งบรรทัดช่องว่างไว้ในไฟล์ของทุกใบ
         (ช่องส่วนลดทำแบบนั้นมาตั้งแต่ต้น ไฟล์เดิมจึงมีบรรทัดนั้นอยู่แล้ว — ของใหม่ทำตามไม่ได้)
      ตัวต่อท้าย (ขึ้นบรรทัด + ย่อหน้าของช่องถัดไป) อยู่ในชิ้นที่คืนเอง ⇒ ใบที่มีคอลัมน์ยังได้ markup ช่องละบรรทัด */
const PACK_CELL_TAIL = '\n          ';

function packHeadCell(showPack, L) {
  return showPack ? `<th class="number">${esc(L.t('packQty'))}</th>${PACK_CELL_TAIL}` : '';
}

function packCell(showPack, line) {
  if (!showPack) return '';
  const pack = linePackQty(line);
  return `<td class="number">${pack !== null ? fmtNumber(pack) : '-'}</td>${PACK_CELL_TAIL}`;
}

/* คอลัมน์ของตารางรายการ — ตัดสิน **ครั้งเดียวต่อใบ** จากบรรทัดที่ถูกพิมพ์จริงทุกหน้ารวมกัน
   ทุกหน้าของใบเดียวกันจึงมีหัวตารางชุดเดียวกัน และค่าก้อนเดียวกันนี้คุมทั้ง markup และ CSS ที่ฝัง (extraCss)
   — สองอย่างนั้นตัดสินคนละที่เมื่อไร ตารางได้คลาส withPack แต่ไม่มีความกว้างของมัน (หรือกลับกัน) */
function itemColumnsOf(model) {
  const printed = (model.pages || []).flatMap((page) => page.lines || []);
  return { discount: hasLineDiscount(printed), pack: hasPackColumn(printed) };
}

function itemTable(lines, startIndex, columns, L) {
  const showDiscount = columns.discount;
  const showPack = columns.pack;
  const rows = lines.map((line, index) => {
    const identityMeta = lineIdentityParts(line).map(esc).join(' · ');
    return `
        <tr>
          <td class="center">${startIndex + index + 1}</td>
          <td>
            ${identityMeta ? `<span class="itemIdentity">${identityMeta}</span>` : ''}
            <strong class="itemName">${val(line.description)}</strong>
            ${line.note ? `<span class="itemNote">${esc(line.note)}</span>` : ''}
          </td>
          ${packCell(showPack, line)}<td class="number">${fmtNumber(line.qty || 0)}</td>
          <td class="center">${val(line.unit)}</td>
          <td class="number">${money(line.unitPrice)}</td>
          ${showDiscount ? discountCell(line) : ''}
          <td class="number">${money(line.lineTotal)}</td>
        </tr>`;
  }).join('');
  return `
    <table class="itemTable${showDiscount ? ' withLineDiscount' : ''}${showPack ? ' withPack' : ''}">
      <thead>
        <tr>
          <th class="center">${esc(L.t('lineNo'))}</th>
          <th>${esc(L.t('lineDescription'))}</th>
          ${packHeadCell(showPack, L)}<th class="number">${esc(L.t('qty'))}</th>
          <th class="center">${esc(L.t('unit'))}</th>
          <th class="number">${esc(L.t('unitPrice'))}</th>
          ${showDiscount ? `<th class="number">${esc(L.t('lineDiscount'))}</th>` : ''}
          <th class="number">${esc(L.t('amount'))}</th>
        </tr>
      </thead>
      <tbody>${rows}</tbody>
    </table>`;
}

function totalsSection(model, L) {
  const { totals } = model;
  const hasDiscount = Number(totals.discountAmount) > 0;
  /* จำนวนเงินตัวอักษรใต้ยอดรวมทั้งสิ้น (IS-26080034) — คำนวณสด ไม่เก็บลงฐาน และ
     อ่านจาก `totals.totalAmount` ตัวเดียวกับที่บรรทัดเหนือมันพิมพ์ จึงขัดกันไม่ได้
     ⚠️ กินที่บนหน้ากระดาษ ⇒ `V4_TOTALS*` ใน quotationMasterTemplate เผื่อไว้แล้ว
        แก้ทรงบรรทัดนี้เมื่อไหร่ ต้องวัดแล้วขยับค่านั้นด้วย ไม่งั้น .sheet ตัดเงียบ
     ⭐ ใบ "รวม VAT แล้ว" (`model.vatIncluded` · มติเจ้าของ 03/12/2026 · docs/vat-included-split.md): ไม่มีแถว "ภาษีมูลค่าเพิ่ม 0%"
        ใต้ยอดรวมทั้งสิ้นแตกเป็น มูลค่าก่อน VAT + VAT 7% (รวมในราคาแล้ว) — ทรงที่เจ้าของเลือก (บรรทัดรายการไม่เปลี่ยน) · +1 แถว
        จาก "+ VAT ท้ายใบ" ⇒ `v4TotalsReserve` จองเพิ่มตามที่วัด */
  return `
    <section class="totals" aria-label="${esc(L.t('totalsAria'))}">
      <div><span>${esc(L.t('subtotal'))}</span><strong>${money(totals.subtotal)}</strong></div>
      ${hasDiscount ? `
      <div><span>${esc(L.t('discountLine'))}${model.discount.type === 'percent' ? ` ${fmtPercent(Number(model.discount.value))}` : ''}</span><strong>-${money(totals.discountAmount)}</strong></div>
      <div class="afterDiscount"><span>${esc(L.t('afterDiscount'))}</span><strong>${money(totals.afterDiscount)}</strong></div>` : ''}
      ${model.vatIncluded ? '' : `<div><span>${esc(L.t('vat'))} ${Number(model.vatRate)}%</span><strong>${money(totals.vatAmount)}</strong></div>`}
      <div class="grandTotal"><span>${esc(L.t('grandTotal'))}</span><strong>${money(totals.totalAmount)} ${esc(L.t('currency'))}</strong></div>
      ${model.vatIncluded ? `
      <div class="vatBreakdown"><span>${esc(L.t('preVat'))}</span><strong>${money(totals.preVatAmount)}</strong></div>
      <div class="vatBreakdown"><span>${esc(L.t('vatIncluded'))}</span><strong>${money(totals.vatAmount)}</strong></div>` : ''}
    </section>
    <p class="amountWords">(${esc(amountInWords(totals.totalAmount, L.language))})</p>`;
}

// หัวข้อสองบรรทัดของใบไทย ("งวดชำระเงิน / PAYMENT SCHEDULE") — ใบอังกฤษเหลือบรรทัดเดียว
function dualHeading(L, key) {
  const { text, sub } = L.pair(key);
  return `<h2>${esc(text)}${sub ? ` <span>${esc(sub)}</span>` : ''}</h2>`;
}

/* range = ช่วงแถวที่หน้านี้รับไป (ตารางงวดตัดข้ามหน้าได้ — v4PaymentSlots)
   ไม่ส่ง = ทั้งตาราง (หน้าที่กลุ่มท้ายเอกสารอยู่ครบหน้าเดียว และการจัดหน้า V1–V3)
   ลำดับงวดนับจาก range.start เสมอ ไม่ใช่ 1 ใหม่ทุกหน้า */
function installmentSection(model, L, range = null, continued = false) {
  const all = model.installments || [];
  const offset = range ? range.start : 0;
  const rows = (range ? all.slice(range.start, range.end) : all).map((row, index) => `
          <tr>
            <td><strong>${offset + index + 1}. ${esc(row.label || '')}</strong>${row.note ? `<span>${esc(row.note)}</span>` : ''}</td>
            <td class="number">${fmtPercent(Number(row.percent || 0))}</td>
            <td class="number">${money(row.amount)}</td>
          </tr>`).join('');
  return `
      <section class="installmentSection">
        ${dualHeading(L, continued ? 'paymentScheduleContinued' : 'paymentSchedule')}
        <table class="installmentTable">
          <thead>
            <tr><th>${esc(L.t('installmentDetail'))}</th><th class="number">%</th><th class="number">${esc(L.t('amount'))}</th></tr>
          </thead>
          <tbody>${rows}</tbody>
        </table>
      </section>`;
}

/* กล่องเงื่อนไข + หมายเหตุ · หน้าที่รับกลุ่มท้ายเอกสารไปทั้งก้อนเรียกโดยไม่ส่ง options
   (= วาดทั้งสามกล่องเหมือนเดิม) · หน้าที่แบ่งกันเรียกพร้อม showTerms/remarksRange
   หมายเหตุตัดข้ามหน้าทีละบรรทัด จึงหั่นข้อความตามดัชนีบรรทัดเดียวกับที่ประเมินไว้ */
function termsSection(model, L, options = null) {
  const showTerms = !options || options.showTerms;
  const range = options ? options.remarksRange : null;
  const remarksText = options
    ? (range ? String(model.remarks || '').split(/\r?\n/).slice(range.start, range.end).join('\n') : null)
    : model.remarks;
  const showRemarks = options ? Boolean(range) : true;
  if (!showTerms && !showRemarks) return '';
  return `
      <section class="termsGrid">
        ${showTerms ? `
        <div>${dualHeading(L, 'paymentMethod')}<p>${val(model.paymentMethod)}</p></div>
        <div>${dualHeading(L, 'paymentTerms')}<p>${val(model.paymentTerms)}</p></div>` : ''}
        ${showRemarks ? `<div class="remarks">${dualHeading(L, options?.remarksContinued ? 'remarksContinued' : 'remarks')}<p>${val(remarksText)}</p></div>` : ''}
      </section>`;
}

function sectionLead(kind, documentNumber, L) {
  const heading = L.pair(kind === 'acceptance' ? 'documentAcceptance' : 'paymentDetails');
  return `
      <div class="sectionLead">
        <div>
          <strong>${esc(heading.text)}</strong>
          ${heading.sub ? `<span>${esc(heading.sub)}</span>` : ''}
        </div>
        <small>${val(documentNumber)}</small>
      </div>`;
}

/* ช่องลงนาม — ย้ายไป `documentShell.signatureSection` แล้ว (2026-09-22) ให้ใบเสนอราคา ใบสั่งขาย และ
   FM-SA-04 ใช้กล่องชุดเดียว (มติผู้ใช้ "final review ต้องปรับให้เหมือน QT และ SO") · เหตุผลที่ไม่พิมพ์
   Evidence id ลงกระดาษย้ายไปอยู่เหนือ `signatureBox` */
function signatures(model, L) {
  return signatureSection(model.signers || [], L);
}

// ท้ายกระดาษ: ชื่อบริษัท · รหัสแบบฟอร์ม · เลขหน้า
// (เว็บไซต์ย้ายขึ้นไปอยู่แถวเดียวกับ โทร/Line บนหัวเอกสารแล้ว — มติผู้ใช้ 2026-07-26)
// ชื่อบริษัทท้ายกระดาษตามภาษาของใบ — ต้องเป็นชื่อเดียวกับบรรทัดบนสุดของหัวเอกสาร
function documentFooter(model, pageNumber, pageCount, L) {
  return shellFooter({
    left: L.isEnglish ? (model.company.nameEn || model.company.nameTh) : model.company.nameTh,
    center: model.formLine,
    right: `${L.t('page')} ${pageNumber} / ${pageCount}`,
  });
}

function renderPages(model, L, columns = itemColumnsOf(model)) {
  let lineOffset = 0;
  // คอลัมน์ดูจากบรรทัดที่ถูกพิมพ์จริง (ทุกหน้ารวมกัน · itemColumnsOf) — ใบที่ไม่มีส่วนลดรายบรรทัดเลยไม่ต้องมี
  // คอลัมน์เปล่า ๆ กินความกว้างช่องรายละเอียด และใบที่ไม่มีเลขแพ็คไม่มีคอลัมน์แพ็ค
  return model.pages.map((page, pageIndex) => {
    const startIndex = lineOffset;
    lineOffset += page.lines.length;
    /* หน้าที่แบ่งกลุ่มท้ายเอกสารกันหลายหน้าส่งช่วงมาด้วย (installmentRange/remarksRange
       จาก v4PaymentSlots) · หน้าที่รับทั้งกลุ่ม (combined + การจัดหน้า V1–V3) ไม่ส่งอะไรมา
       ⇒ วาดทั้งก้อนเหมือนเดิม */
    const splitGroup = page.installmentRange !== undefined || page.remarksRange !== undefined;
    const paymentDetails = page.showPayment
      ? (splitGroup
        ? `${page.installmentRange ? installmentSection(model, L, page.installmentRange, Boolean(page.installmentsContinued)) : ''}${termsSection(model, L, page)}`
        : `${installmentSection(model, L)}${termsSection(model, L)}`)
      : '';
    /* กลุ่มท้ายเอกสารที่ได้หน้าของตัวเอง (payment/acceptance) เริ่มจากใต้หัวข้อ แล้วดัน
       ช่องลงชื่อลงไปชิดขอบล่าง — ชิดล่างทั้งก้อนทำให้หน้าที่มีแค่หมายเหตุเหลือที่ว่าง
       กลางหน้าเป็นแถบขาวใหญ่ · หน้า combined (อยู่ใต้ตารางรายการ) ยังชิดล่างเหมือนเดิม */
    const flowClass = (page.kind === 'payment' || page.kind === 'acceptance') ? ' paymentFlow' : '';
    const paymentBlock = (page.showPayment || page.showSignatures)
      ? `
      <div class="paymentContent${flowClass}">
        ${paymentDetails ? `<div class="paymentDetails">${paymentDetails}</div>` : ''}
        ${page.showSignatures ? signatures(model, L) : ''}
      </div>`
      : '';
    return `
    <article class="sheet" data-page-kind="${esc(page.kind)}" aria-label="${esc(L.t('documentLabel'))} ${esc(L.t('page'))} ${pageIndex + 1}">
      ${watermarkBlock(model.watermark)}
      ${documentHeader(model, L)}
      <div class="sheetContent">
        ${page.showParty ? partyGrid(model, L) : ''}
        ${page.kind === 'items' && pageIndex > 0 ? `<div class="continuation">${esc(L.t('itemsContinued'))} · ${val(model.document.number)}</div>` : ''}
        ${(page.kind === 'payment' || page.kind === 'acceptance') ? sectionLead(page.kind, model.document.number, L) : ''}
        ${page.lines.length > 0 ? itemTable(page.lines, startIndex, columns, L) : ''}
        ${page.showTotals ? totalsSection(model, L) : ''}
        ${paymentBlock}
      </div>
      ${documentFooter(model, pageIndex + 1, model.pages.length, L)}
    </article>`;
  }).join('');
}

// CSS + ธีมสี accent ย้ายไป lib/documents/documentShell.js แล้ว (ใช้ร่วมกับใบแจ้ง
// ชำระภาษี) — ที่นี่ re-export DOCUMENT_ACCENT_THEMES ไว้เพราะมีผู้เรียกอ้างจาก
// โมดูลนี้อยู่ก่อนแล้ว (lib/documentStandards.test.mjs)
export { DOCUMENT_ACCENT_THEMES };

// เรนเดอร์ model (จาก buildQuotationMasterModelFromQuote หรือ buildQuotationMasterPreview)
// เป็น HTML เอกสารเต็มไฟล์เดียว. options.grayscale = โหมดขาวดำ; options.toolbar=false ปิดปุ่มพิมพ์
// สี accent ต่อชนิดเอกสาร: ใบเสนอราคา = terracotta, ใบสั่งขาย = steel
// (มติผู้ใช้ 2026-07-21 — ดู salesOrderPrint.js)
export function renderQuotationMasterDocumentHTML(model, options = {}) {
  // แถบเครื่องมือด้านบน (no-print) เป็นของคนในบริษัท — ไทยเสมอ ไม่ตามภาษาของเอกสาร
  const documentLabel = options.documentLabel || 'ใบเสนอราคา';
  const number = model.document?.number || '';
  const L = labelsOf(model);
  const columns = itemColumnsOf(model);
  return renderDocumentHTML({
    lang: L.language,
    // title = ชื่อไฟล์ที่ต้องการ เพราะเบราว์เซอร์ใช้ document.title ตั้งชื่อไฟล์ตอน
    // "พิมพ์ → บันทึกเป็น PDF" ซึ่งเป็นทางดาวน์โหลดหลักของเอกสารพวกนี้
    title: documentFileName(number, model.customer?.name, model.dealTitle),
    accentKey: model.accentKey,
    grayscale: options.grayscale === true,
    variantClass: 'v4',
    dataAttrs: ` data-template-version="${esc(model.templateVersion || '')}"`,
    // ความกว้างของคอลัมน์แพ็คฝังเฉพาะใบที่มีคอลัมน์นั้น — ใบอื่นส่งสตริงว่าง = ไม่เพิ่มแม้ไบต์เดียว
    extraCss: columns.pack ? ITEM_TABLE_PACK_CSS : '',
    toolbar: options.toolbar === false ? null : { label: `${documentLabel} ${number}` },
    pages: renderPages(model, L, columns),
  });
}

// สร้าง HTML เอกสารจาก quotation จริง — เครื่องยนต์เอกสาร V4 เดียวสำหรับการพิมพ์ + ตรึง snapshot
export function buildQuotationMasterHTML(quote, options = {}) {
  const model = buildQuotationMasterModelFromQuote(quote, options);
  return renderQuotationMasterDocumentHTML(model, options);
}

/* ── เอกสารสองภาษาในไฟล์เดียว + สวิตช์บนแถบเครื่องมือ (IS-26080005 · มติผู้ใช้ 2026-08-12)
   ─────────────────────────────────────────────────────────────────────────────
   ผู้ใช้ตัดสินว่าจุดที่คนคิดถึงภาษาคือ "ตอนกำลังจะส่งเอกสาร" ไม่ใช่ตอนกรอกหัวใบ
   สวิตช์จึงย้ายมาอยู่ที่หน้าพรีวิว/พิมพ์ และ **บันทึกกลับลงใบ** ด้วย ไม่ใช่สลับมุมมองเฉย ๆ
   (สลับเฉย ๆ = พิมพ์ครั้งหน้าเด้งกลับไทย ต้องจำเองทุกครั้งว่าลูกค้ารายไหนเป็นต่างชาติ)

   ⚠️ **ยังต้องมีค่าเก็บอยู่กับใบ** (quotations.docLanguage) เพราะตอนอนุมัติ ระบบตรึง
   artifact **ไฟล์เดียว ภาษาเดียว** ทันที — ถ้าภาษาเป็นแค่ค่าที่เลือกตอนกดพิมพ์
   จะตอบไม่ได้ว่าไฟล์ที่ตรึงต้องเป็นภาษาอะไร

   ทำไมฝังสองภาษาแทนที่จะเรนเดอร์ใหม่ตอนกด: หน้าต่างพิมพ์ถูกตัด `opener` ทิ้งด้วยเหตุผล
   ความปลอดภัย จึงเรียกกลับไปหาหน้าหลักไม่ได้ · ฝังทั้งสองฝั่งแล้วซ่อนด้วย CSS ทำให้สลับ
   ได้ทันทีและยังทำงานต่อได้แม้หน้าหลักถูกปิดไปแล้ว · ต้นทุนคือ markup ของหน้ากระดาษซ้ำสองชุด
   ซึ่งเล็กมากเทียบกับฟอนต์ที่ฝังอยู่แล้วและใช้ร่วมกัน */
const LANG_SWITCH_OPTIONS = Object.freeze([
  { value: 'th', label: 'ไทย' },
  { value: 'en', label: 'English' },
]);

const LANG_NOTE_ID = 'langNote';

function langSwitchControls(active, { editable }) {
  if (!editable) {
    // ใบที่ยื่น/อนุมัติ/รับแล้ว — ภาษาถูกตรึงไปกับเอกสารแล้ว บอกให้รู้ว่าอันไหน แต่กดไม่ได้
    const current = LANG_SWITCH_OPTIONS.find((o) => o.value === active)?.label || active;
    return `<span class="toolbar-note">ภาษาเอกสาร: ${esc(current)} · เปลี่ยนไม่ได้แล้ว ต้องออก Rev.</span>`;
  }
  const buttons = LANG_SWITCH_OPTIONS.map((option) => `<button type="button" data-lang="${esc(option.value)}" aria-pressed="${option.value === active}" onclick="ssSetDocLanguage('${esc(option.value)}')">${esc(option.label)}</button>`).join('');
  return `<div class="langSwitch" role="group" aria-label="ภาษาเอกสาร">${buttons}</div>`;
}

/* สคริปต์บนแถบเครื่องมือ — สลับมุมมองก่อน (ทันตา) แล้วค่อยบันทึก
   ⚠️ บันทึกไม่ผ่านต้องบอกให้เห็น ไม่ใช่กลืนเงียบ: คนจะพิมพ์ใบอังกฤษส่งลูกค้าไปแล้วเข้าใจว่า
   ระบบจำให้แล้ว พอกลับมาพิมพ์ใหม่กลายเป็นไทย โดยไม่มีอะไรเคยเตือน */
/* กล่องยืนยันตอนสลับไปอังกฤษ — โผล่เฉพาะตอนมีช่องที่ไม่มีคู่ภาษา
   ⚠️ ไม่มีช่องที่ขาด = ไม่ต้องถาม · ถามทุกครั้งคือกล่องที่คนกดผ่านโดยไม่อ่าน */
function langConfirmOverlay(messages) {
  if (!messages.length) return '';
  const items = messages.map((m) => `<li>${esc(m)}</li>`).join('');
  return `<div class="langConfirm no-print" id="langConfirm" hidden role="dialog" aria-modal="true" aria-labelledby="langConfirmTitle">
    <div class="langConfirmBox">
      <div class="langConfirmHead">
        <strong id="langConfirmTitle">เปลี่ยนภาษาเอกสารเป็นอังกฤษ</strong>
        <span>ช่องที่ยังไม่มีคู่ภาษาอังกฤษ จะพิมพ์เป็นภาษาไทยบนเอกสาร</span>
      </div>
      <div class="langConfirmBody"><ul>${items}</ul></div>
      <div class="langConfirmFoot">
        <button type="button" id="langConfirmCancel">ยกเลิก</button>
        <button type="button" class="primary" id="langConfirmOk">เปลี่ยนเป็นอังกฤษ</button>
      </div>
    </div>
  </div>`;
}

/* `save` = ปลายทางที่บันทึกภาษา — ต่างกันตามชนิดเอกสาร
     ใบเสนอราคา  PATCH /api/sales-planning/quotations/{id}   body {"docLanguage":"__LANG__"}
     ใบสั่งขาย   PATCH /api/sales-planning/sales-orders/{id}  body {"action":"set-doc-language","language":"__LANG__"}
   ⚠️ เดิมฝังพาธของใบเสนอราคาไว้ตายตัว — ใบสั่งขายจึงใช้สวิตช์ตัวนี้ไม่ได้เลย

   ⛔ **ในสตริงนี้ใช้ `fetch` ดิบเท่านั้น ห้ามเป็น `apiFetch`** — กฎ "จอเรียก API ผ่าน
   apiFetch" (AGENTS.md) ใช้กับโค้ดที่อยู่ใน bundle เท่านั้น สตริงก้อนนี้ถูกฝังเป็น
   `<script>` ของ **เอกสารเดี่ยวที่ document.write ลงหน้าต่างใหม่** (quotePrint.js /
   salesOrderPrint.js) หน้าต่างนั้นไม่มี module scope ⇒ ชื่อ apiFetch ไม่มีอยู่จริง
   🐞 เกิดมาแล้ว 2026-08-28: codemod #1503 ไล่แก้ `fetch(` ที่อยู่ข้างในสตริงนี้ด้วย
   ⇒ ReferenceError แบบ synchronous ตั้งแต่ยังไม่เกิด Promise ⇒ .then/.catch ไม่ถูกผูก
   ⇒ paint(lang, false) ไม่มีวันรัน = แถบค้าง "กำลังบันทึก…" ปุ่มภาษาดับถาวร ไม่มี error
   ให้เห็นเลย (ทางแจ้งเตือนอยู่ใน .catch) และไม่มีใบไหนบันทึกภาษาเอกสารได้อีก 6 วัน */
function langSwitchScript(save, hasConfirm) {
  return `
(function () {
  var doc = document.querySelector('.document');
  var note = document.getElementById("langNote");
  var buttons = Array.prototype.slice.call(document.querySelectorAll('.langSwitch button'));
  var url = ${JSON.stringify(save.url)};
  var bodyTpl = ${JSON.stringify(JSON.stringify(save.body))};
  function paint(lang, busy) {
    doc.setAttribute('data-active-lang', lang);
    document.documentElement.lang = lang;
    buttons.forEach(function (b) {
      b.setAttribute('aria-pressed', String(b.getAttribute('data-lang') === lang));
      b.disabled = !!busy;
    });
  }
  function say(text, tone) {
    note.textContent = text || '';
    if (tone) note.setAttribute('data-tone', tone); else note.removeAttribute('data-tone');
  }
  function apply(lang) {
    if (doc.getAttribute('data-active-lang') === lang) return;
    paint(lang, true);
    say('กำลังบันทึก…');
    // fetch ดิบเท่านั้น — ดูเหตุผลเต็มเหนือ langSwitchScript (ห้ามเป็น apiFetch)
    try {
      fetch(url, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: bodyTpl.replace(/__LANG__/g, lang),
      }).then(function (res) {
        if (!res.ok) return res.json().catch(function () { return {}; }).then(function (d) {
          throw new Error(d.error || ('บันทึกไม่สำเร็จ (' + res.status + ')'));
        });
        paint(lang, false);
        say('บันทึกแล้ว — ใบนี้จะพิมพ์เป็นภาษานี้ทุกครั้ง');
      }).catch(function (err) {
        paint(lang, false);
        say('เปลี่ยนมุมมองแล้วแต่บันทึกไม่สำเร็จ: ' + (err.message || 'ไม่ทราบสาเหตุ') + ' — พิมพ์ครั้งหน้าจะกลับเป็นภาษาเดิม', 'error');
      });
    } catch (err) {
      // throw แบบ synchronous (ชื่อที่ไม่มีจริง, CSP บล็อก fetch ฯลฯ) ต้องลงช่อง
      // error ช่องเดียวกับ rejection ไม่งั้นแถบเครื่องมือแช่แข็งทั้งหน้าต่าง
      paint(lang, false);
      say('เปลี่ยนมุมมองแล้วแต่บันทึกไม่สำเร็จ: ' + (err.message || 'ไม่ทราบสาเหตุ') + ' — พิมพ์ครั้งหน้าจะกลับเป็นภาษาเดิม', 'error');
    }
  }
  ${hasConfirm ? `
  // ถามก่อนเฉพาะขาไป "อังกฤษ" — ขากลับเป็นไทยไม่มีอะไรตกหล่น จึงไม่ต้องถาม
  var box = document.getElementById('langConfirm');
  var pending = null;
  function closeBox() { box.hidden = true; pending = null; }
  document.getElementById('langConfirmCancel').addEventListener('click', closeBox);
  document.getElementById('langConfirmOk').addEventListener('click', function () {
    var lang = pending; closeBox(); if (lang) apply(lang);
  });
  window.ssSetDocLanguage = function (lang) {
    if (doc.getAttribute('data-active-lang') === lang) return;
    if (lang === 'en') { pending = lang; box.hidden = false; return; }
    apply(lang);
  };` : `
  window.ssSetDocLanguage = apply;`}
})();`;
}

/* สร้างเอกสารพร้อมสวิตช์ภาษาสำหรับหน้าพรีวิว/พิมพ์ (เส้นทาง client เท่านั้น)
   options.editable = ใบนี้ยังแก้ได้ไหม (isEditableQuotation) — ตัดสินว่าสวิตช์กดได้หรือเป็นป้าย
   ฉบับตรึง snapshot ไม่เดินทางนี้: มันเสิร์ฟ HTML ที่ตรึงไว้ตรง ๆ จาก server */
export function buildQuotationMasterSwitchableHTML(quote, options = {}) {
  const active = docLanguageOf(quote?.docLanguage);
  /* ช่องที่ยังไม่มีคู่ภาษาอังกฤษ — คำนวณฝั่ง server แล้วฝังไปกับไฟล์ เพราะหน้าต่างพิมพ์
     ถูกตัด `opener` ทิ้ง เรียกกลับไปถามหน้าหลักไม่ได้ (เหตุผลเดียวกับที่ฝังสองภาษา) */
  const gapMessages = englishGapMessages(englishDocumentGaps(quote));
  /* ปลายทางที่บันทึกภาษา — ผู้เรียกส่งมาเอง (ใบสั่งขายมี route ของตัวเอง)
     ไม่ส่งมา = ใบเสนอราคาตามเดิม เพื่อไม่ให้ผู้เรียกเดิมต้องแก้ */
  const saveTarget = options.languageSave
    || (quote?.id ? {
      url: `/api/sales-planning/quotations/${encodeURIComponent(quote.id)}`,
      body: { docLanguage: '__LANG__' },
    } : null);
  const models = Object.fromEntries(QUOTATION_DOC_LANGUAGES.map((language) => [
    language,
    buildQuotationMasterModelFromQuote(quote, { ...options, docLanguage: language }),
  ]));
  const shown = models[active];
  /* คอลัมน์ของแต่ละภาษาตัดสินจากโมเดลของภาษานั้นเอง — บรรทัดชุดเดียวกัน จึงได้คำตอบเดียวกันทั้งสองแผง
     CSS ของคอลัมน์แพ็คฝังครั้งเดียวเมื่อมีแผงไหนใช้ (ไฟล์เดียวมี <style> ชุดเดียวใช้ร่วมสองแผง) */
  const columnsOf = Object.fromEntries(QUOTATION_DOC_LANGUAGES.map((language) => [language, itemColumnsOf(models[language])]));
  const documentLabel = options.documentLabel || 'ใบเสนอราคา';
  const number = shown.document?.number || '';
  const editable = options.editable === true;
  return renderDocumentHTML({
    lang: active,
    // ชื่อไฟล์ตอน "พิมพ์ → บันทึกเป็น PDF" — ประกอบจากรหัส/ลูกค้า/ดีล
    // ⚠️ ตั้งแต่ชื่อลูกค้าเดินตามภาษาของใบ (มติผู้ใช้ 2026-09-03) ชื่อไฟล์จึง **ไม่เท่ากัน
    // ทั้งสองภาษา** อีกแล้ว และ document.title ถูกตั้งครั้งเดียวตอนเปิด ⇒ ใบที่เปิดมาเป็น
    // ไทยแล้วสลับเป็นอังกฤษก่อนสั่งพิมพ์ ยังได้ชื่อไฟล์ของภาษาที่เปิดมา (ตัวเอกสารถูกภาษา)
    title: documentFileName(number, shown.customer?.name, shown.dealTitle),
    accentKey: shown.accentKey,
    grayscale: options.grayscale === true,
    variantClass: 'v4',
    dataAttrs: ` data-template-version="${esc(shown.templateVersion || '')}" data-active-lang="${esc(active)}"`,
    extraCss: QUOTATION_DOC_LANGUAGES.some((language) => columnsOf[language].pack) ? ITEM_TABLE_PACK_CSS : '',
    toolbar: {
      label: `${documentLabel} ${number}`,
      controlsHtml: langSwitchControls(active, { editable }),
      // ช่องแจ้งผลการบันทึกอยู่แถวล่างของแถบ — ข้อความยาวได้โดยไม่บีบปุ่ม
      noteId: editable ? LANG_NOTE_ID : null,
    },
    pages: QUOTATION_DOC_LANGUAGES.map((language) => {
      const model = models[language];
      return `<div class="langPane" data-lang="${esc(language)}">${renderPages(model, labelsOf(model), columnsOf[language])}</div>`;
    }).join(''),
    script: editable && saveTarget ? langSwitchScript(saveTarget, gapMessages.length > 0) : '',
    overlayHtml: editable && saveTarget ? langConfirmOverlay(gapMessages) : '',
  });
}
