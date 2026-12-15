import QRCode from 'qrcode'
import { jsPDF } from 'jspdf'

/**
 * Static waybill receipt/document fields for printing and PDF export.
 * Intentionally excludes live tracking statuses (Booked, In Transit, Delivered, etc.)
 * so printed copies represent the official static Bill of Lading / Waybill receipt.
 */
export interface PrintableWaybill {
  waybillNumber: string
  voyageNumber: string
  vesselName?: string | null
  originPort?: string | null
  destinationPort?: string | null
  departure?: string | null
  estimatedArrival?: string | null
  shipperName?: string | null
  consigneeName?: string | null
  cargoType?: string | null
  cargoDescription?: string | null
  quantity?: number | string | null
  totalWeightKg?: number | string | null
  cargoSqft?: number | string | null
  vehiclePlate?: string | null
  paymentMode?: string | null
  freightCharge?: number | string | null
  officialReceiptNo?: string | null
  issuedAt?: string | null
}

const CARGO_LABELS: Record<string, string> = {
  ROLLING_CARGO: 'Rolling Cargo',
  LOOSE_CARGO: 'Loose Cargo',
  CONTAINER: 'Container (10-ft Van)',
}

const PAYMENT_LABELS: Record<string, string> = {
  PREPAID: 'Prepaid (Origin)',
  COLLECT: 'Freight Collect (Destination)',
  ACCOUNT: 'Corporate Account',
}

function escapeHtml(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;')
}

function formatDateTime(value: string | null | undefined): string {
  if (!value) return '—'
  const date = new Date(value)
  return Number.isNaN(date.getTime())
    ? value
    : date.toLocaleString('en-PH', {
        year: 'numeric',
        month: 'short',
        day: '2-digit',
        hour: '2-digit',
        minute: '2-digit',
      })
}

function formatCurrency(value: number | string | null | undefined, useAscii = false): string {
  if (value == null || value === '') return '—'
  const amount = Number(value)
  if (!Number.isFinite(amount)) return '—'
  const formatted = amount.toLocaleString('en-PH', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  })
  return `${useAscii ? 'PHP ' : '₱ '}${formatted}`
}

function formatCargoType(value: string | null | undefined): string {
  if (!value) return '—'
  return CARGO_LABELS[value] ?? value.replace(/_/g, ' ')
}

function formatPaymentMode(value: string | null | undefined): string {
  if (!value) return '—'
  return PAYMENT_LABELS[value] ?? value
}

function formatSqft(value: number | string | null | undefined): string {
  if (value == null || value === '') return '—'
  const amount = Number(value)
  return Number.isFinite(amount) ? `${amount.toLocaleString('en-PH')} sq.ft` : '—'
}

function formatWeight(value: number | string | null | undefined): string {
  if (value == null || value === '') return '—'
  const amount = Number(value)
  return Number.isFinite(amount) && amount > 0 ? `${amount.toLocaleString('en-PH')} kg` : '—'
}

export async function generateWaybillQrDataUrl(waybillNumber: string): Promise<string> {
  return QRCode.toDataURL(waybillNumber.trim(), {
    width: 240,
    margin: 1,
    errorCorrectionLevel: 'M',
    color: {
      dark: '#0F2744',
      light: '#FFFFFF',
    },
  })
}

export async function printWaybillDocument(data: PrintableWaybill): Promise<void> {
  const qrDataUrl = await generateWaybillQrDataUrl(data.waybillNumber)
  const route =
    data.originPort && data.destinationPort
      ? `${data.originPort} → ${data.destinationPort}`
      : data.originPort || data.destinationPort || '—'

  const hasParties = Boolean(data.shipperName || data.consigneeName)
  const printedOn = formatDateTime(new Date().toISOString())

  const html = `<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8" />
  <title>Waybill ${escapeHtml(data.waybillNumber)} — Trans-Asia Shipping Lines</title>
  <style>
    @page { size: A4 portrait; margin: 14mm; }
    * { box-sizing: border-box; }
    body {
      margin: 0;
      font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, Arial, sans-serif;
      color: #111827;
      background: #ffffff;
      font-size: 12px;
      line-height: 1.45;
    }
    .sheet {
      max-width: 780px;
      margin: 0 auto;
      border: 1.5px solid #0F2744;
      border-radius: 6px;
      overflow: hidden;
    }
    .banner {
      background: #0F2744;
      color: #ffffff;
      padding: 18px 22px;
      border-bottom: 4px solid #FFD81B;
      display: flex;
      justify-content: space-between;
      align-items: center;
      gap: 16px;
    }
    .brand h1 {
      margin: 0;
      font-size: 18px;
      letter-spacing: 0.04em;
      font-weight: 800;
    }
    .brand p {
      margin: 3px 0 0;
      font-size: 11px;
      color: #CBD5E1;
    }
    .doc-badge {
      text-align: right;
    }
    .doc-badge .title {
      font-size: 11px;
      text-transform: uppercase;
      letter-spacing: 0.1em;
      color: #FFD81B;
      font-weight: 700;
    }
    .doc-badge .number {
      font-family: "SFMono-Regular", Consolas, "Liberation Mono", Menlo, monospace;
      font-size: 22px;
      font-weight: 800;
      margin-top: 2px;
      letter-spacing: 0.04em;
    }
    .body {
      padding: 20px 22px;
    }
    .top-grid {
      display: grid;
      grid-template-columns: 1fr 150px;
      gap: 18px;
      align-items: start;
      margin-bottom: 18px;
    }
    .qr-box {
      border: 1px solid #CBD5E1;
      border-radius: 6px;
      padding: 10px;
      text-align: center;
      background: #F8FAFC;
    }
    .qr-box img {
      width: 118px;
      height: 118px;
      display: block;
      margin: 0 auto;
    }
    .qr-box .qr-code-text {
      margin-top: 6px;
      font-family: monospace;
      font-size: 11px;
      font-weight: 700;
      color: #0F2744;
    }
    .qr-box .qr-hint {
      font-size: 9.5px;
      color: #64748B;
      margin-top: 2px;
    }
    .section {
      margin-bottom: 16px;
    }
    .section-title {
      font-size: 10.5px;
      font-weight: 700;
      text-transform: uppercase;
      letter-spacing: 0.08em;
      color: #0F2744;
      border-bottom: 1.5px solid #E2E8F0;
      padding-bottom: 4px;
      margin: 0 0 10px;
    }
    .kv-grid {
      display: grid;
      grid-template-columns: repeat(2, minmax(0, 1fr));
      gap: 10px 18px;
    }
    .kv-label {
      font-size: 10px;
      text-transform: uppercase;
      letter-spacing: 0.05em;
      color: #64748B;
      margin-bottom: 2px;
    }
    .kv-value {
      font-size: 12.5px;
      font-weight: 600;
      color: #0F172A;
      word-break: break-word;
    }
    table.cargo-table {
      width: 100%;
      border-collapse: collapse;
      margin-top: 4px;
    }
    table.cargo-table th,
    table.cargo-table td {
      border: 1px solid #CBD5E1;
      padding: 8px 10px;
      text-align: left;
      font-size: 12px;
    }
    table.cargo-table th {
      background: #F1F5F9;
      color: #0F2744;
      font-size: 10.5px;
      text-transform: uppercase;
      letter-spacing: 0.05em;
    }
    .freight-box {
      display: grid;
      grid-template-columns: repeat(3, minmax(0, 1fr));
      gap: 12px;
      background: #F8FAFC;
      border: 1px solid #CBD5E1;
      border-radius: 6px;
      padding: 12px 14px;
    }
    .freight-total {
      font-size: 16px;
      font-weight: 800;
      color: #0F2744;
    }
    .signatures {
      display: grid;
      grid-template-columns: repeat(2, minmax(0, 1fr));
      gap: 28px;
      margin-top: 26px;
      padding-top: 12px;
    }
    .sig-line {
      border-top: 1px solid #334155;
      padding-top: 6px;
      font-size: 10.5px;
      color: #475569;
      text-align: center;
    }
    .footer-meta {
      margin-top: 18px;
      padding-top: 10px;
      border-top: 1px dashed #CBD5E1;
      display: flex;
      justify-content: space-between;
      font-size: 10px;
      color: #64748B;
    }
    @media print {
      body { -webkit-print-color-adjust: exact; print-color-adjust: exact; }
    }
  </style>
</head>
<body>
  <div class="sheet">
    <div class="banner">
      <div class="brand">
        <h1>TRANS-ASIA SHIPPING LINES, INC.</h1>
        <p>Iligan Branch Operations · Freight Waybill / Bill of Lading Copy</p>
      </div>
      <div class="doc-badge">
        <div class="title">Waybill No.</div>
        <div class="number">${escapeHtml(data.waybillNumber)}</div>
      </div>
    </div>

    <div class="body">
      <div class="top-grid">
        <div>
          <div class="section">
            <h2 class="section-title">Voyage &amp; Schedule Particulars</h2>
            <div class="kv-grid">
              <div>
                <div class="kv-label">Voyage No.</div>
                <div class="kv-value">${escapeHtml(data.voyageNumber || '—')}</div>
              </div>
              <div>
                <div class="kv-label">Vessel</div>
                <div class="kv-value">${escapeHtml(data.vesselName || '—')}</div>
              </div>
              <div>
                <div class="kv-label">Route</div>
                <div class="kv-value">${escapeHtml(route)}</div>
              </div>
              <div>
                <div class="kv-label">Issued Date</div>
                <div class="kv-value">${escapeHtml(formatDateTime(data.issuedAt))}</div>
              </div>
              <div>
                <div class="kv-label">Scheduled Departure (ETD)</div>
                <div class="kv-value">${escapeHtml(formatDateTime(data.departure))}</div>
              </div>
              <div>
                <div class="kv-label">Estimated Arrival (ETA)</div>
                <div class="kv-value">${escapeHtml(formatDateTime(data.estimatedArrival))}</div>
              </div>
            </div>
          </div>

          ${
            hasParties
              ? `<div class="section">
            <h2 class="section-title">Shipper &amp; Consignee</h2>
            <div class="kv-grid">
              <div>
                <div class="kv-label">Shipper</div>
                <div class="kv-value">${escapeHtml(data.shipperName || '—')}</div>
              </div>
              <div>
                <div class="kv-label">Consignee</div>
                <div class="kv-value">${escapeHtml(data.consigneeName || '—')}</div>
              </div>
            </div>
          </div>`
              : ''
          }
        </div>

        <div class="qr-box">
          <img src="${qrDataUrl}" alt="QR code for waybill ${escapeHtml(data.waybillNumber)}" />
          <div class="qr-code-text">${escapeHtml(data.waybillNumber)}</div>
          <div class="qr-hint">Scan QR to track shipment</div>
        </div>
      </div>

      <div class="section">
        <h2 class="section-title">Cargo Particulars</h2>
        <table class="cargo-table">
          <thead>
            <tr>
              <th>Cargo Type</th>
              <th>Description</th>
              <th>Qty</th>
              <th>Weight</th>
              <th>Deck Space</th>
              <th>Vehicle / Van No.</th>
            </tr>
          </thead>
          <tbody>
            <tr>
              <td>${escapeHtml(formatCargoType(data.cargoType))}</td>
              <td>${escapeHtml(data.cargoDescription || 'Standard Cargo')}</td>
              <td>${escapeHtml(data.quantity != null ? String(data.quantity) : '1')}</td>
              <td>${escapeHtml(formatWeight(data.totalWeightKg))}</td>
              <td>${escapeHtml(formatSqft(data.cargoSqft))}</td>
              <td>${escapeHtml(data.vehiclePlate || '—')}</td>
            </tr>
          </tbody>
        </table>
      </div>

      <div class="section">
        <h2 class="section-title">Freight &amp; Payment Terms</h2>
        <div class="freight-box">
          <div>
            <div class="kv-label">Payment Mode</div>
            <div class="kv-value">${escapeHtml(formatPaymentMode(data.paymentMode))}</div>
          </div>
          <div>
            <div class="kv-label">Official Receipt / Ref.</div>
            <div class="kv-value">${escapeHtml(data.officialReceiptNo || '—')}</div>
          </div>
          <div>
            <div class="kv-label">Total Freight Charge</div>
            <div class="freight-total">${escapeHtml(formatCurrency(data.freightCharge))}</div>
          </div>
        </div>
      </div>

      <div class="signatures">
        <div class="sig-line">Shipper / Authorized Representative</div>
        <div class="sig-line">Trans-Asia Shipping Lines · Operations Endorsement</div>
      </div>

      <div class="footer-meta">
        <span>Generated via Trans-Track Maritime Operations System</span>
        <span>Printed: ${escapeHtml(printedOn)}</span>
      </div>
    </div>
  </div>
</body>
</html>`

  const iframe = document.createElement('iframe')
  iframe.style.position = 'fixed'
  iframe.style.right = '0'
  iframe.style.bottom = '0'
  iframe.style.width = '0'
  iframe.style.height = '0'
  iframe.style.border = '0'
  iframe.setAttribute('aria-hidden', 'true')
  document.body.appendChild(iframe)

  const doc = iframe.contentWindow?.document
  if (!doc || !iframe.contentWindow) {
    document.body.removeChild(iframe)
    throw new Error('Unable to open print preview in this browser.')
  }

  doc.open()
  doc.write(html)
  doc.close()

  const triggerPrint = () => {
    iframe.contentWindow?.focus()
    iframe.contentWindow?.print()
    setTimeout(() => {
      if (iframe.parentNode) iframe.parentNode.removeChild(iframe)
    }, 1000)
  }

  // Wait briefly for the embedded QR image to render in the iframe
  setTimeout(triggerPrint, 180)
}

export async function exportWaybillPdf(data: PrintableWaybill): Promise<void> {
  const qrDataUrl = await generateWaybillQrDataUrl(data.waybillNumber)
  const doc = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'a4' })
  const pageWidth = doc.internal.pageSize.getWidth()
  const margin = 15
  const contentWidth = pageWidth - margin * 2

  // Outer border
  doc.setDrawColor(15, 39, 68)
  doc.setLineWidth(0.5)
  doc.roundedRect(margin, margin, contentWidth, 250, 2, 2)

  // Navy header banner
  doc.setFillColor(15, 39, 68)
  doc.rect(margin, margin, contentWidth, 26, 'F')
  // Gold bottom accent bar
  doc.setFillColor(255, 216, 27)
  doc.rect(margin, margin + 26, contentWidth, 2, 'F')

  doc.setTextColor(255, 255, 255)
  doc.setFont('helvetica', 'bold')
  doc.setFontSize(14)
  doc.text('TRANS-ASIA SHIPPING LINES, INC.', margin + 6, margin + 11)
  doc.setFont('helvetica', 'normal')
  doc.setFontSize(8.5)
  doc.setTextColor(203, 213, 225)
  doc.text('Iligan Branch Operations  |  Freight Waybill / Bill of Lading Copy', margin + 6, margin + 18)

  doc.setTextColor(255, 216, 27)
  doc.setFont('helvetica', 'bold')
  doc.setFontSize(8)
  doc.text('WAYBILL NO.', pageWidth - margin - 6, margin + 9, { align: 'right' })
  doc.setTextColor(255, 255, 255)
  doc.setFont('courier', 'bold')
  doc.setFontSize(16)
  doc.text(data.waybillNumber, pageWidth - margin - 6, margin + 18, { align: 'right' })

  // QR Box on top-right of body
  const bodyTop = margin + 35
  const qrBoxSize = 40
  const qrBoxX = pageWidth - margin - qrBoxSize - 6
  doc.setFillColor(248, 250, 252)
  doc.setDrawColor(203, 213, 225)
  doc.setLineWidth(0.3)
  doc.roundedRect(qrBoxX, bodyTop, qrBoxSize, qrBoxSize + 10, 2, 2, 'FD')
  doc.addImage(qrDataUrl, 'PNG', qrBoxX + 4, bodyTop + 3, qrBoxSize - 8, qrBoxSize - 8)
  doc.setFont('courier', 'bold')
  doc.setFontSize(8.5)
  doc.setTextColor(15, 39, 68)
  doc.text(data.waybillNumber, qrBoxX + qrBoxSize / 2, bodyTop + qrBoxSize + 1, { align: 'center' })
  doc.setFont('helvetica', 'normal')
  doc.setFontSize(7)
  doc.setTextColor(100, 116, 139)
  doc.text('Scan QR to track', qrBoxX + qrBoxSize / 2, bodyTop + qrBoxSize + 6, { align: 'center' })

  // Section 1: Voyage & Schedule Particulars (left of QR)
  const leftX = margin + 6
  const leftCol2X = leftX + 62
  let y = bodyTop + 3

  const drawSectionHeading = (title: string, x: number, yPos: number, width: number) => {
    doc.setFont('helvetica', 'bold')
    doc.setFontSize(8.5)
    doc.setTextColor(15, 39, 68)
    doc.text(title.toUpperCase(), x, yPos)
    doc.setDrawColor(226, 232, 240)
    doc.setLineWidth(0.4)
    doc.line(x, yPos + 2, x + width, yPos + 2)
  }

  const drawKv = (label: string, value: string, x: number, yPos: number, maxWidth = 56) => {
    doc.setFont('helvetica', 'normal')
    doc.setFontSize(7.5)
    doc.setTextColor(100, 116, 139)
    doc.text(label.toUpperCase(), x, yPos)
    doc.setFont('helvetica', 'bold')
    doc.setFontSize(9.5)
    doc.setTextColor(15, 23, 42)
    const lines = doc.splitTextToSize(value || '—', maxWidth)
    doc.text(lines, x, yPos + 4.5)
  }

  drawSectionHeading('Voyage & Schedule Particulars', leftX, y, 120)
  y += 8
  const route =
    data.originPort && data.destinationPort
      ? `${data.originPort} -> ${data.destinationPort}`
      : data.originPort || data.destinationPort || '—'

  drawKv('Voyage No.', data.voyageNumber || '—', leftX, y)
  drawKv('Vessel', data.vesselName || '—', leftCol2X, y)
  y += 13
  drawKv('Route', route, leftX, y)
  drawKv('Issued Date', formatDateTime(data.issuedAt), leftCol2X, y)
  y += 13
  drawKv('Scheduled Departure (ETD)', formatDateTime(data.departure), leftX, y)
  drawKv('Estimated Arrival (ETA)', formatDateTime(data.estimatedArrival), leftCol2X, y)

  y = Math.max(y + 16, bodyTop + qrBoxSize + 18)

  // Section 2: Shipper & Consignee (if available)
  if (data.shipperName || data.consigneeName) {
    drawSectionHeading('Shipper & Consignee', leftX, y, contentWidth - 12)
    y += 8
    drawKv('Shipper', data.shipperName || '—', leftX, y, 78)
    drawKv('Consignee', data.consigneeName || '—', leftX + 84, y, 78)
    y += 16
  }

  // Section 3: Cargo Particulars
  drawSectionHeading('Cargo Particulars', leftX, y, contentWidth - 12)
  y += 6

  const tableW = contentWidth - 12
  doc.setFillColor(241, 245, 249)
  doc.setDrawColor(203, 213, 225)
  doc.rect(leftX, y, tableW, 8, 'FD')
  doc.setFont('helvetica', 'bold')
  doc.setFontSize(7.5)
  doc.setTextColor(15, 39, 68)
  doc.text('CARGO TYPE', leftX + 3, y + 5.2)
  doc.text('QTY', leftX + 46, y + 5.2)
  doc.text('WEIGHT', leftX + 62, y + 5.2)
  doc.text('DECK SPACE', leftX + 92, y + 5.2)
  doc.text('VEHICLE / VAN NO.', leftX + 125, y + 5.2)

  y += 8
  doc.setFillColor(255, 255, 255)
  doc.rect(leftX, y, tableW, 10, 'FD')
  doc.setFont('helvetica', 'normal')
  doc.setFontSize(9)
  doc.setTextColor(15, 23, 42)
  doc.text(formatCargoType(data.cargoType), leftX + 3, y + 6.5)
  doc.text(data.quantity != null ? String(data.quantity) : '1', leftX + 46, y + 6.5)
  doc.text(formatWeight(data.totalWeightKg), leftX + 62, y + 6.5)
  doc.text(formatSqft(data.cargoSqft), leftX + 92, y + 6.5)
  doc.text(data.vehiclePlate || '—', leftX + 125, y + 6.5)

  y += 14
  if (data.cargoDescription) {
    doc.setFont('helvetica', 'normal')
    doc.setFontSize(7.5)
    doc.setTextColor(100, 116, 139)
    doc.text('CARGO DESCRIPTION', leftX, y)
    doc.setFont('helvetica', 'normal')
    doc.setFontSize(9)
    doc.setTextColor(15, 23, 42)
    const descLines = doc.splitTextToSize(data.cargoDescription, tableW)
    doc.text(descLines, leftX, y + 4.5)
    y += 6 + descLines.length * 4.5
  }

  y += 6

  // Section 4: Freight & Payment Terms
  drawSectionHeading('Freight & Payment Terms', leftX, y, tableW)
  y += 6
  doc.setFillColor(248, 250, 252)
  doc.setDrawColor(203, 213, 225)
  doc.roundedRect(leftX, y, tableW, 20, 2, 2, 'FD')

  drawKv('Payment Mode', formatPaymentMode(data.paymentMode), leftX + 4, y + 6, 52)
  drawKv('Official Receipt / Ref.', data.officialReceiptNo || '—', leftX + 62, y + 6, 48)

  doc.setFont('helvetica', 'normal')
  doc.setFontSize(7.5)
  doc.setTextColor(100, 116, 139)
  doc.text('TOTAL FREIGHT CHARGE', leftX + 116, y + 6)
  doc.setFont('helvetica', 'bold')
  doc.setFontSize(12)
  doc.setTextColor(15, 39, 68)
  doc.text(formatCurrency(data.freightCharge, true), leftX + 116, y + 12)

  // Signatures near bottom
  const sigY = margin + 225
  doc.setDrawColor(51, 65, 85)
  doc.setLineWidth(0.3)
  doc.line(leftX + 4, sigY, leftX + 74, sigY)
  doc.line(leftX + 92, sigY, leftX + 162, sigY)
  doc.setFont('helvetica', 'normal')
  doc.setFontSize(8)
  doc.setTextColor(71, 85, 105)
  doc.text('Shipper / Authorized Representative', leftX + 39, sigY + 4.5, { align: 'center' })
  doc.text('Trans-Asia Operations Endorsement', leftX + 127, sigY + 4.5, { align: 'center' })

  // Footer meta
  doc.setFontSize(7.5)
  doc.setTextColor(100, 116, 139)
  doc.text('Generated via Trans-Track Maritime Operations System', leftX, margin + 244)
  doc.text(`Exported: ${formatDateTime(new Date().toISOString())}`, pageWidth - margin - 6, margin + 244, {
    align: 'right',
  })

  const safeFilename = data.waybillNumber.replace(/[^a-zA-Z0-9_-]/g, '_')
  doc.save(`Waybill-${safeFilename}.pdf`)
}
