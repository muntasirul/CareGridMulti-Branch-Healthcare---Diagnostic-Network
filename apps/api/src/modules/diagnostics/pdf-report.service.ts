import { Injectable } from '@nestjs/common';
import PDFDocument from 'pdfkit';
import { createHash } from 'crypto';

@Injectable()
export class PdfReportService {
  generateDiagnosticReportPdf(order: any): Promise<Buffer> {
    return new Promise((resolve, reject) => {
      const doc = new PDFDocument({
        size: 'A4',
        margin: 48,
        info: {
          Title: `CareGrid Verified Lab Report — ${order.orderCode}`,
          Author: 'CareGrid Diagnostic Center Network',
          Subject: `Accession ${order.accessionNumber || order.orderCode}`,
        },
      });

      const chunks: Buffer[] = [];
      doc.on('data', (chunk: Buffer) => chunks.push(chunk));
      doc.on('end', () => resolve(Buffer.concat(chunks)));
      doc.on('error', reject);

      const primary = '#0B556E';
      const ink = '#0F172A';
      const muted = '#475569';
      const border = '#CBD5E1';

      // Top Institutional Header Band
      doc.rect(48, 42, 499, 4).fill(primary);
      doc
        .fillColor(primary)
        .font('Helvetica-Bold')
        .fontSize(18)
        .text('CAREGRID DIAGNOSTICS', 48, 56);
      doc
        .fillColor(muted)
        .font('Helvetica')
        .fontSize(9)
        .text(`${order.branch.name}  •  ${order.branch.address}`, 48, 78)
        .text(`Phone: ${order.branch.phone}  •  ISO-15189 Clinical Laboratory Workflow`, 48, 91);

      doc
        .fillColor(ink)
        .font('Helvetica-Bold')
        .fontSize(11)
        .text('VERIFIED CLINICAL REPORT', 360, 58, { width: 187, align: 'right' });
      doc
        .fillColor(muted)
        .font('Helvetica')
        .fontSize(8.5)
        .text(`Order: ${order.orderCode}`, 360, 74, { width: 187, align: 'right' })
        .text(`Accession: ${order.accessionNumber || 'N/A'}`, 360, 86, {
          width: 187,
          align: 'right',
        });

      // Patient & Specimen Metadata Box
      const metaY = 114;
      doc.roundedRect(48, metaY, 499, 76, 4).strokeColor(border).lineWidth(1).stroke();

      const dob = order.patient.dateOfBirth
        ? new Date(order.patient.dateOfBirth).toISOString().slice(0, 10)
        : 'N/A';
      const collectedAt = order.sampleCollectedAt
        ? new Date(order.sampleCollectedAt).toLocaleString('en-GB')
        : 'N/A';
      const publishedAt = order.publishedAt
        ? new Date(order.publishedAt).toLocaleString('en-GB')
        : new Date().toLocaleString('en-GB');

      doc.font('Helvetica-Bold').fontSize(8.5).fillColor(muted).text('PATIENT DETAILS', 60, metaY + 10);
      doc
        .font('Helvetica-Bold')
        .fontSize(10.5)
        .fillColor(ink)
        .text(order.patient.fullName, 60, metaY + 23);
      doc
        .font('Helvetica')
        .fontSize(8.5)
        .fillColor(muted)
        .text(`Global MRN: ${order.patient.mrn}`, 60, metaY + 38)
        .text(
          `DOB: ${dob}   •   Sex: ${order.patient.gender}   •   Blood: ${order.patient.bloodGroup || 'N/A'}`,
          60,
          metaY + 51,
        );

      doc.font('Helvetica-Bold').fontSize(8.5).fillColor(muted).text('SPECIMEN & VERIFICATION', 310, metaY + 10);
      doc
        .font('Helvetica')
        .fontSize(8.5)
        .fillColor(ink)
        .text(`Ordered By: ${order.orderedBy?.fullName || 'Attending Physician'}`, 310, metaY + 24)
        .text(`Collected: ${collectedAt}`, 310, metaY + 38)
        .text(`Verified & Published: ${publishedAt}`, 310, metaY + 51);

      let cursorY = metaY + 94;

      // Render Each Diagnostic Panel
      for (const item of order.items || []) {
        if (cursorY > 680) {
          doc.addPage();
          cursorY = 56;
        }

        doc
          .rect(48, cursorY, 499, 22)
          .fill('#F1F5F9');
        doc
          .fillColor(primary)
          .font('Helvetica-Bold')
          .fontSize(10)
          .text(`${item.test.name} (${item.test.code})`, 56, cursorY + 6);
        doc
          .fillColor(muted)
          .font('Helvetica')
          .fontSize(8)
          .text(`Sample: ${item.test.sampleType}`, 360, cursorY + 7, {
            width: 180,
            align: 'right',
          });

        cursorY += 28;

        // Table Header
        doc
          .fillColor(muted)
          .font('Helvetica-Bold')
          .fontSize(8)
          .text('ANALYTE', 56, cursorY)
          .text('RESULT', 240, cursorY)
          .text('FLAG', 315, cursorY)
          .text('UNIT', 380, cursorY)
          .text('REFERENCE RANGE', 440, cursorY);

        cursorY += 13;
        doc.moveTo(48, cursorY).lineTo(547, cursorY).strokeColor(border).lineWidth(0.7).stroke();
        cursorY += 6;

        for (const res of item.results || []) {
          const isAbnormal = res.flag !== 'NORMAL';
          doc
            .font(isAbnormal ? 'Helvetica-Bold' : 'Helvetica')
            .fontSize(9)
            .fillColor(ink)
            .text(res.analyteLabel, 56, cursorY, { width: 178 });

          doc
            .font('Helvetica-Bold')
            .fillColor(isAbnormal ? '#991B1B' : ink)
            .text(res.valueText, 240, cursorY, { width: 70 });

          doc
            .font('Helvetica-Bold')
            .fontSize(8)
            .fillColor(
              res.flag === 'HIGH' || res.flag === 'CRITICAL'
                ? '#991B1B'
                : res.flag === 'LOW'
                  ? '#92400E'
                  : '#166534',
            )
            .text(res.flag, 315, cursorY + 0.5, { width: 60 });

          doc
            .font('Helvetica')
            .fontSize(8.5)
            .fillColor(muted)
            .text(res.unit, 380, cursorY, { width: 55 })
            .text(res.referenceRange, 440, cursorY, { width: 105 });

          cursorY += 18;
        }

        if (item.technicianNotes) {
          doc
            .font('Helvetica-Oblique')
            .fontSize(8)
            .fillColor(muted)
            .text(`Lab Note: ${item.technicianNotes}`, 56, cursorY);
          cursorY += 16;
        }

        cursorY += 10;
      }

      // Clinical Sign-Off & Integrity Hash Footer
      if (cursorY > 700) {
        doc.addPage();
        cursorY = 60;
      }

      const verifyHash = createHash('sha256')
        .update(`${order.id}:${order.accessionNumber}:${order.publishedAt}:${order.version}`)
        .digest('hex')
        .slice(0, 16)
        .toUpperCase();

      const footerY = Math.max(cursorY + 18, 705);
      doc.moveTo(48, footerY).lineTo(547, footerY).strokeColor(border).lineWidth(1).stroke();

      doc
        .font('Helvetica-Bold')
        .fontSize(9)
        .fillColor(ink)
        .text(
          `Reviewed & Approved By: ${order.reviewedBy?.fullName || 'Consultant Pathologist'}`,
          48,
          footerY + 12,
        );
      doc
        .font('Helvetica')
        .fontSize(8)
        .fillColor(muted)
        .text(
          'Electronically signed via CareGrid Dual-Control Clinical Verification Workflow. No physical signature required.',
          48,
          footerY + 26,
        )
        .text(
          `Document Integrity Code: CG-${verifyHash}  •  Report Version: v${order.version}`,
          48,
          footerY + 39,
        );

      doc.end();
    });
  }
}
