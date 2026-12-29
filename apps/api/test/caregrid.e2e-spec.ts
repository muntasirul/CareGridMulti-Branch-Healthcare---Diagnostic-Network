import { Test } from '@nestjs/testing';
import { INestApplication } from '@nestjs/common';
import request from 'supertest';
import { ensureTestPostgresAndSeed, teardownTestPostgres } from './test-helpers';
import { AppModule } from '../src/app.module';
import { configureApp } from '../src/main';
import { PrismaService } from '../src/prisma/prisma.service';
import { NotificationsService } from '../src/modules/notifications/notifications.service';

describe('CareGrid End-to-End Engineering & Concurrency Verification', () => {
  let app: INestApplication;
  let prisma: PrismaService;

  let adminToken = '';
  let receptionToken = '';
  let doctorToken = '';
  let labTechToken = '';
  let labTech2Token = '';
  let pathologistToken = '';
  let patientToken = '';

  async function loginAs(email: string, password = 'CareGrid@2026') {
    const res = await request(app.getHttpServer())
      .post('/api/v1/auth/login')
      .send({ email, password })
      .expect(200);
    return {
      token: res.body.accessToken as string,
      cookies: res.headers['set-cookie'] as unknown as string[],
      user: res.body.user,
    };
  }

  beforeAll(async () => {
    await ensureTestPostgresAndSeed();

    const moduleRef = await Test.createTestingModule({
      imports: [AppModule],
    }).compile();

    app = moduleRef.createNestApplication({ bodyParser: false });
    configureApp(app);
    await app.init();

    prisma = app.get(PrismaService);

    adminToken = (await loginAs('admin@caregrid.health')).token;
    receptionToken = (await loginAs('reception@caregrid.health')).token;
    doctorToken = (await loginAs('doctor@caregrid.health')).token;
    labTechToken = (await loginAs('labtech@caregrid.health')).token;
    labTech2Token = (await loginAs('labtech2@caregrid.health')).token;
    pathologistToken = (await loginAs('pathologist@caregrid.health')).token;
    patientToken = (await loginAs('patient@caregrid.health')).token;
  });

  afterAll(async () => {
    if (app) await app.close();
    await teardownTestPostgres();
  });

  describe('1. Health & Auth Refresh-Token Reuse Detection', () => {
    it('GET /health reports live PostgreSQL connectivity', async () => {
      const res = await request(app.getHttpServer())
        .get('/api/v1/health')
        .expect(200);
      expect(res.body.status).toBe('ok');
      expect(res.body.database).toBe('connected');
    });

    it('rotates refresh tokens and revokes entire session family on replay attack', async () => {
      const firstLogin = await loginAs('patient@caregrid.health');
      const cookie1 = firstLogin.cookies[0];

      // Legitimate rotation
      const rotate1 = await request(app.getHttpServer())
        .post('/api/v1/auth/refresh')
        .set('Cookie', [cookie1])
        .expect(200);
      const cookie2 = (rotate1.headers['set-cookie'] as unknown as string[])[0];
      expect(rotate1.body.accessToken).toBeTruthy();

      // Replay stolen old refresh token cookie1 -> MUST trigger reuse detection & revoke family
      const replay = await request(app.getHttpServer())
        .post('/api/v1/auth/refresh')
        .set('Cookie', [cookie1])
        .expect(401);
      expect(replay.body.errorCode).toBe('REFRESH_TOKEN_REUSE_DETECTED');

      // Even the newer rotated token cookie2 is now revoked for security
      await request(app.getHttpServer())
        .post('/api/v1/auth/refresh')
        .set('Cookie', [cookie2])
        .expect(401);
    });
  });

  describe('2. Concurrency-Safe Appointment Booking (10 Parallel Requests) & Idempotency', () => {
    it('allows strictly 1 booking out of 10 simultaneous competing requests for the same slot', async () => {
      const dhk = await prisma.branch.findUniqueOrThrow({ where: { code: 'DHK-01' } });
      const doctor = await prisma.doctorProfile.findFirstOrThrow({
        where: { user: { email: 'dr.imran@caregrid.health' } },
      });
      const patients = await prisma.patient.findMany({ take: 5 });

      const targetStart = new Date();
      targetStart.setDate(targetStart.getDate() + 3);
      targetStart.setHours(11, 20, 0, 0);
      const targetEnd = new Date(targetStart.getTime() + 20 * 60000);

      const responses = await Promise.all(
        Array.from({ length: 10 }).map((_, idx) =>
          request(app.getHttpServer())
            .post('/api/v1/appointments')
            .set('Authorization', `Bearer ${receptionToken}`)
            .send({
              patientId: patients[idx % patients.length].id,
              doctorId: doctor.id,
              branchId: dhk.id,
              slotStart: targetStart.toISOString(),
              slotEnd: targetEnd.toISOString(),
              visitReason: `Concurrency race #${idx}`,
            }),
        ),
      );

      const succeeded = responses.filter((r) => r.status === 201);
      const conflicts = responses.filter((r) => r.status === 409);

      expect(succeeded.length).toBe(1);
      expect(conflicts.length).toBe(9);
      expect(conflicts[0].body.errorCode).toBe('SLOT_ALREADY_BOOKED');

      const activeInDb = await prisma.appointment.count({
        where: {
          doctorId: doctor.id,
          branchId: dhk.id,
          slotStart: targetStart,
          status: 'BOOKED',
        },
      });
      expect(activeInDb).toBe(1);
      expect(succeeded[0].body.invoice).toBeDefined();
    });

    it('replays identical booking response on repeated Idempotency-Key without creating duplicates', async () => {
      const dhk = await prisma.branch.findUniqueOrThrow({ where: { code: 'DHK-01' } });
      const doctor = await prisma.doctorProfile.findFirstOrThrow({
        where: { user: { email: 'dr.imran@caregrid.health' } },
      });
      const patient = await prisma.patient.findFirstOrThrow({
        where: { mrn: 'MRN-2026-000101' },
      });

      const slotStart = new Date();
      slotStart.setDate(slotStart.getDate() + 4);
      slotStart.setHours(12, 0, 0, 0);

      const payload = {
        patientId: patient.id,
        doctorId: doctor.id,
        branchId: dhk.id,
        slotStart: slotStart.toISOString(),
        visitReason: 'Idempotency test visit',
      };
      const idemKey = `test-book-idem-${Date.now()}`;

      const first = await request(app.getHttpServer())
        .post('/api/v1/appointments')
        .set('Authorization', `Bearer ${receptionToken}`)
        .set('Idempotency-Key', idemKey)
        .send(payload)
        .expect(201);

      const replay = await request(app.getHttpServer())
        .post('/api/v1/appointments')
        .set('Authorization', `Bearer ${receptionToken}`)
        .set('Idempotency-Key', idemKey)
        .send(payload)
        .expect(201);

      expect(replay.headers['x-idempotent-replayed']).toBe('true');
      expect(replay.body.id).toBe(first.body.id);
    });
  });

  describe('3. Doctor Emergency Schedule Disruption Cascade & Recovery', () => {
    it('atomically disrupts overlapping bookings, suggests alternatives, queues notifications, and blocks new bookings', async () => {
      const dhk = await prisma.branch.findUniqueOrThrow({ where: { code: 'DHK-01' } });
      const doctor = await prisma.doctorProfile.findFirstOrThrow({
        where: { user: { email: 'doctor@caregrid.health' } },
      });
      const patients = await prisma.patient.findMany({ take: 2 });

      const slot1 = new Date();
      slot1.setDate(slot1.getDate() + 2);
      slot1.setHours(14, 0, 0, 0);
      const slot2 = new Date(slot1.getTime() + 20 * 60000);

      const b1 = await request(app.getHttpServer())
        .post('/api/v1/appointments')
        .set('Authorization', `Bearer ${receptionToken}`)
        .send({ patientId: patients[0].id, doctorId: doctor.id, branchId: dhk.id, slotStart: slot1.toISOString() })
        .expect(201);
      const b2 = await request(app.getHttpServer())
        .post('/api/v1/appointments')
        .set('Authorization', `Bearer ${receptionToken}`)
        .send({ patientId: patients[1].id, doctorId: doctor.id, branchId: dhk.id, slotStart: slot2.toISOString() })
        .expect(201);

      const windowStart = new Date(slot1.getTime() - 10 * 60000);
      const windowEnd = new Date(slot2.getTime() + 60 * 60000);

      const overrideRes = await request(app.getHttpServer())
        .post(`/api/v1/doctors/${doctor.id}/schedule-overrides`)
        .set('Authorization', `Bearer ${doctorToken}`)
        .send({
          branchId: dhk.id,
          startTime: windowStart.toISOString(),
          endTime: windowEnd.toISOString(),
          overrideType: 'UNAVAILABLE',
          reason: 'Emergency angioplasty procedure',
        })
        .expect(201);

      expect(overrideRes.body.affectedAppointments.length).toBeGreaterThanOrEqual(2);

      const updatedB1 = await prisma.appointment.findUniqueOrThrow({ where: { id: b1.body.id } });
      expect(updatedB1.status).toBe('DISRUPTED');
      expect(Array.isArray(updatedB1.suggestedRescheduleSlots)).toBe(true);
      expect((updatedB1.suggestedRescheduleSlots as any[]).length).toBeGreaterThan(0);

      // Booking inside the blocked override window MUST fail
      const blockedSlot = new Date(slot2.getTime() + 20 * 60000);
      const blockedAttempt = await request(app.getHttpServer())
        .post('/api/v1/appointments')
        .set('Authorization', `Bearer ${receptionToken}`)
        .send({
          patientId: patients[0].id,
          doctorId: doctor.id,
          branchId: dhk.id,
          slotStart: blockedSlot.toISOString(),
        })
        .expect(409);
      expect(blockedAttempt.body.errorCode).toBe('DOCTOR_UNAVAILABLE_OVERRIDE');

      // 1-click reschedule recovers disrupted appointment back to BOOKED
      const firstSuggestion = (updatedB1.suggestedRescheduleSlots as any[])[0];
      const recovered = await request(app.getHttpServer())
        .patch(`/api/v1/appointments/${b1.body.id}/reschedule`)
        .set('Authorization', `Bearer ${receptionToken}`)
        .send({
          expectedVersion: updatedB1.version,
          newSlotStart: firstSuggestion.start,
          newSlotEnd: firstSuggestion.end,
          reason: 'Accepted automated disruption reschedule',
        })
        .expect(200);
      expect(recovered.body.status).toBe('BOOKED');
      expect(b2.body.id).toBeTruthy();
    });
  });

  describe('4. Atomic Queue Tokens, Grace Re-Queue & Privacy-Safe Kiosk', () => {
    it('issues strictly unique sequential tokens under concurrent check-ins and strips PHI on kiosk feed', async () => {
      const dhk = await prisma.branch.findUniqueOrThrow({ where: { code: 'DHK-01' } });
      const doctor = await prisma.doctorProfile.findFirstOrThrow({
        where: { user: { email: 'dr.sabrina@caregrid.health' } },
      });
      const patients = await prisma.patient.findMany({ take: 3 });

      const checkIns = await Promise.all(
        patients.map((p) =>
          request(app.getHttpServer())
            .post('/api/v1/queue/check-in')
            .set('Authorization', `Bearer ${receptionToken}`)
            .send({ patientId: p.id, doctorId: doctor.id, branchId: dhk.id }),
        ),
      );

      expect(checkIns.every((r) => r.status === 201)).toBe(true);
      const tokens = checkIns.map((r) => r.body.tokenNumber).sort((a, b) => a - b);
      expect(new Set(tokens).size).toBe(3);
      expect(tokens).toEqual([1, 2, 3]);

      // Skip token #1 then apply fair grace re-queue
      const entry1 = checkIns.find((r) => r.body.tokenNumber === 1)!.body;
      await request(app.getHttpServer())
        .patch(`/api/v1/queue/${entry1.id}/status`)
        .set('Authorization', `Bearer ${receptionToken}`)
        .send({ status: 'SKIPPED', notes: 'Stepped away briefly' })
        .expect(200);

      const requeued = await request(app.getHttpServer())
        .patch(`/api/v1/queue/${entry1.id}/status`)
        .set('Authorization', `Bearer ${receptionToken}`)
        .send({ status: 'WAITING', notes: 'Returned to waiting area' })
        .expect(200);
      expect(requeued.body.status).toBe('WAITING');

      // Public Kiosk feed MUST contain zero patient PHI
      const kiosk = await request(app.getHttpServer())
        .get('/api/v1/queue/kiosk/DHK-01')
        .expect(200);
      const rawJson = JSON.stringify(kiosk.body);
      expect(rawJson).not.toContain('Amina Rahman');
      expect(rawJson).not.toContain('MRN-2026-');
      expect(rawJson).not.toContain('+8801812000');
      expect(kiosk.body.boards.length).toBeGreaterThan(0);
    });
  });

  describe('5. Diagnostic State Machine, Separation of Duties, OCC (409) & Verified PDF', () => {
    it('enforces OCC 409 on simultaneous lab result edits, blocks Lab Tech from approving, and serves PDF only after Pathologist publish', async () => {
      const orderInTesting = await prisma.diagnosticOrder.findUniqueOrThrow({
        where: { orderCode: 'LAB-2026-0004' },
        include: { items: true },
      });
      const itemId = orderInTesting.items[0].id;
      const staleVersion = orderInTesting.version;

      // Lab Tech 1 saves results at expectedVersion = staleVersion -> succeeds (bumps version +1)
      const save1 = await request(app.getHttpServer())
        .patch(`/api/v1/diagnostics/orders/${orderInTesting.id}/results`)
        .set('Authorization', `Bearer ${labTechToken}`)
        .send({
          expectedVersion: staleVersion,
          items: [
            {
              orderItemId: itemId,
              technicianNotes: 'Tech 1 primary run',
              values: [
                { analyteKey: 'tsh', valueText: '6.8' },
                { analyteKey: 'ft4', valueText: '0.95' },
                { analyteKey: 'ft3', valueText: '2.9' },
              ],
            },
          ],
        })
        .expect(200);
      expect(save1.body.version).toBe(staleVersion + 1);
      // TSH 6.8 exceeds 1.5x maxRef (4.2 * 1.5 = 6.3) -> auto-flagged CRITICAL
      expect(save1.body.items[0].results.find((r: any) => r.analyteKey === 'tsh').flag).toBe(
        'CRITICAL',
      );

      // Patient CANNOT access unapproved order or its PDF before Pathologist sign-off
      const unapprovedPdf = await request(app.getHttpServer())
        .get(`/api/v1/diagnostics/orders/${orderInTesting.id}/report.pdf`)
        .set('Authorization', `Bearer ${patientToken}`)
        .expect(403);
      expect(['PATIENT_PRIVACY_VIOLATION', 'REPORT_NOT_YET_APPROVED']).toContain(
        unapprovedPdf.body.errorCode,
      );

      // Lab Tech 2 submits concurrently with staleVersion -> MUST fail with 409 OPTIMISTIC_LOCK_CONFLICT
      const conflictSave = await request(app.getHttpServer())
        .patch(`/api/v1/diagnostics/orders/${orderInTesting.id}/results`)
        .set('Authorization', `Bearer ${labTech2Token}`)
        .send({
          expectedVersion: staleVersion,
          items: [
            {
              orderItemId: itemId,
              values: [{ analyteKey: 'tsh', valueText: '2.1' }],
            },
          ],
        })
        .expect(409);

      expect(conflictSave.body.errorCode).toBe('OPTIMISTIC_LOCK_CONFLICT');
      expect(conflictSave.body.details.currentVersion).toBe(staleVersion + 1);

      // Submit for Pathologist review
      const submitted = await request(app.getHttpServer())
        .patch(`/api/v1/diagnostics/orders/${orderInTesting.id}/transition`)
        .set('Authorization', `Bearer ${labTechToken}`)
        .send({ targetStatus: 'UNDER_REVIEW', expectedVersion: save1.body.version })
        .expect(200);

      // Separation of Duties: Lab Tech CANNOT approve/publish!
      const forbiddenApprove = await request(app.getHttpServer())
        .patch(`/api/v1/diagnostics/orders/${orderInTesting.id}/transition`)
        .set('Authorization', `Bearer ${labTechToken}`)
        .send({ targetStatus: 'APPROVED_PUBLISHED', expectedVersion: submitted.body.version })
        .expect(403);
      expect(forbiddenApprove.body.errorCode).toBe('SEPARATION_OF_DUTIES_VIOLATION');

      // Pathologist approves & publishes -> PDF unlocks
      const approved = await request(app.getHttpServer())
        .patch(`/api/v1/diagnostics/orders/${orderInTesting.id}/transition`)
        .set('Authorization', `Bearer ${pathologistToken}`)
        .send({
          targetStatus: 'APPROVED_PUBLISHED',
          expectedVersion: submitted.body.version,
          reason: 'Confirmed elevated TSH; released for endocrinologist review.',
        })
        .expect(200);
      expect(approved.body.status).toBe('APPROVED_PUBLISHED');

      // Download official PDF for Amina's verified report
      const aminaReport = await prisma.diagnosticOrder.findUniqueOrThrow({
        where: { orderCode: 'LAB-2026-0001' },
      });
      const pdfRes = await request(app.getHttpServer())
        .get(`/api/v1/diagnostics/orders/${aminaReport.id}/report.pdf`)
        .set('Authorization', `Bearer ${patientToken}`)
        .expect(200);
      expect(pdfRes.headers['content-type']).toContain('application/pdf');
      expect(pdfRes.body.toString('utf8', 0, 5)).toBe('%PDF-');
    });
  });

  describe('6. Row-Locked Financial Ledger (Partial Payments, Discounts, Refunds)', () => {
    it('supports partial payments, rejects overpayment/over-refund, enforces discount caps, and handles idempotent payment keys', async () => {
      const inv = await prisma.invoice.findUniqueOrThrow({
        where: { invoiceNumber: 'INV-2026-0003' },
      }); // Subtotal 3100, UNPAID

      // Receptionist exceeds 15% discount cap -> 403
      const overDiscount = await request(app.getHttpServer())
        .post(`/api/v1/billing/invoices/${inv.id}/discounts`)
        .set('Authorization', `Bearer ${receptionToken}`)
        .send({
          expectedVersion: inv.version,
          discountAmount: 1000,
          reason: 'Unauthorized 32% discount attempt',
        })
        .expect(403);
      expect(overDiscount.body.errorCode).toBe('DISCOUNT_APPROVAL_LIMIT_EXCEEDED');

      // Valid partial payment (1000 BDT) with Idempotency-Key
      const payKey = `pay-idem-${Date.now()}`;
      const pay1 = await request(app.getHttpServer())
        .post(`/api/v1/billing/invoices/${inv.id}/payments`)
        .set('Authorization', `Bearer ${receptionToken}`)
        .set('Idempotency-Key', payKey)
        .send({ amount: 1000, method: 'CARD', externalRef: 'POS-TEST-1' })
        .expect(201);
      expect(pay1.body.invoice.status).toBe('PARTIALLY_PAID');
      expect(Number(pay1.body.invoice.balanceDue)).toBe(2100);

      // Replaying exact same Idempotency-Key MUST NOT double-charge
      const pay1Replay = await request(app.getHttpServer())
        .post(`/api/v1/billing/invoices/${inv.id}/payments`)
        .set('Authorization', `Bearer ${receptionToken}`)
        .set('Idempotency-Key', payKey)
        .send({ amount: 1000, method: 'CARD', externalRef: 'POS-TEST-1' })
        .expect(201);
      expect(pay1Replay.body.transaction.id).toBe(pay1.body.transaction.id);

      // Overpayment attempt (2500 > 2100 remaining) -> 400
      const overpay = await request(app.getHttpServer())
        .post(`/api/v1/billing/invoices/${inv.id}/payments`)
        .set('Authorization', `Bearer ${receptionToken}`)
        .send({ amount: 2500, method: 'CASH' })
        .expect(400);
      expect(overpay.body.errorCode).toBe('OVERPAYMENT_REJECTED');

      // Super Admin issues valid partial refund (400 <= 1000 paid)
      const refund = await request(app.getHttpServer())
        .post(`/api/v1/billing/invoices/${inv.id}/refunds`)
        .set('Authorization', `Bearer ${adminToken}`)
        .send({
          amount: 400,
          method: 'CASH',
          reason: 'Adjusted panel fee after clinician review',
        })
        .expect(201);
      expect(Number(refund.body.invoice.refundedAmount)).toBe(400);

      // Over-refund attempt (700 > 600 remaining net paid) -> 400
      const overRefund = await request(app.getHttpServer())
        .post(`/api/v1/billing/invoices/${inv.id}/refunds`)
        .set('Authorization', `Bearer ${adminToken}`)
        .send({
          amount: 700,
          method: 'CASH',
          reason: 'Invalid excessive refund attempt',
        })
        .expect(400);
      expect(overRefund.body.errorCode).toBe('REFUND_EXCEEDS_NET_PAID');
    });
  });

  describe('7. Cross-Branch Identity, Patient Privacy Isolation & Audit/Analytics', () => {
    it('prevents cross-branch duplicate registration and enforces strict patient ownership isolation', async () => {
      // Attempt re-registering Amina Rahman's existing Dhaka phone at Chattogram -> 409 with existing MRN
      const ctg = await prisma.branch.findUniqueOrThrow({ where: { code: 'CTG-01' } });
      const dup = await request(app.getHttpServer())
        .post('/api/v1/patients')
        .set('Authorization', `Bearer ${receptionToken}`)
        .send({
          fullName: 'Amina Rahman Duplicate',
          dateOfBirth: '1991-04-18',
          gender: 'Female',
          phone: '+8801812000101',
          registeredBranchId: ctg.id,
        })
        .expect(409);
      expect(dup.body.errorCode).toBe('PATIENT_ALREADY_REGISTERED_GLOBALLY');

      // Patient A (Amina) tries to read Patient B (Rafiqul)'s chart -> 403 Forbidden
      const rafiqul = await prisma.patient.findUniqueOrThrow({
        where: { mrn: 'MRN-2026-000102' },
      });
      const privacyBlock = await request(app.getHttpServer())
        .get(`/api/v1/patients/${rafiqul.id}`)
        .set('Authorization', `Bearer ${patientToken}`)
        .expect(403);
      expect(privacyBlock.body.errorCode).toBe('PATIENT_PRIVACY_VIOLATION');

      // Audit logs & multi-branch analytics endpoints return structured data
      const auditRes = await request(app.getHttpServer())
        .get('/api/v1/audit')
        .set('Authorization', `Bearer ${adminToken}`)
        .expect(200);
      expect(auditRes.body.length).toBeGreaterThan(5);

      const analyticsRes = await request(app.getHttpServer())
        .get('/api/v1/analytics/overview')
        .set('Authorization', `Bearer ${adminToken}`)
        .expect(200);
      expect(analyticsRes.body.branchBreakdown.length).toBe(3);
      expect(analyticsRes.body.kpis.totalUnifiedPatients).toBeGreaterThanOrEqual(6);
    });
  });

  describe('8. Transactional Outbox Dead-Letter Recovery & Admin Retry', () => {
    it('moves simulated SMS failures to FAILED dead-letter and recovers cleanly via Admin 1-click retry', async () => {
      const notificationsService = app.get(NotificationsService);

      const enqueued = await request(app.getHttpServer())
        .post('/api/v1/notifications/outbox/simulate-failure')
        .set('Authorization', `Bearer ${adminToken}`)
        .expect(201);
      expect(enqueued.body.status).toBe('PENDING');

      // Temporarily allow worker batch execution and drive backoff attempts to FAILED
      const prevDisable = process.env.DISABLE_OUTBOX_WORKER;
      process.env.DISABLE_OUTBOX_WORKER = 'false';
      try {
        await notificationsService.processOutboxBatch();
        // Force nextAttemptAt to now for deterministic test speed
        await prisma.notificationOutbox.update({
          where: { id: enqueued.body.id },
          data: { nextAttemptAt: new Date(Date.now() - 1000) },
        });
        await notificationsService.processOutboxBatch();

        const deadLetter = await prisma.notificationOutbox.findUniqueOrThrow({
          where: { id: enqueued.body.id },
        });
        expect(deadLetter.status).toBe('FAILED');
        expect(deadLetter.lastError).toContain('Simulated External SMS/SMTP Gateway');

        // Admin triggers 1-click retry -> recovers to SENT
        const retried = await request(app.getHttpServer())
          .post(`/api/v1/notifications/outbox/${enqueued.body.id}/retry`)
          .set('Authorization', `Bearer ${adminToken}`)
          .expect(201);
        expect(retried.body.status).toBe('SENT');
      } finally {
        process.env.DISABLE_OUTBOX_WORKER = prevDisable;
      }
    });
  });

  describe('9. Clinical Follow-Up Notes, Patient OCC Edit, Date-Range Analytics & ACID Rollback', () => {
    it('records doctor follow-up notes, enforces OCC on patient edits, filters analytics, and rolls back mid-tx failures', async () => {
      // Doctor records clinical summary & follow-up date on Amina's consultation
      const apt = await prisma.appointment.findUniqueOrThrow({
        where: { appointmentCode: 'APT-2026-0003' },
      });
      const noted = await request(app.getHttpServer())
        .patch(`/api/v1/appointments/${apt.id}/clinical-notes`)
        .set('Authorization', `Bearer ${doctorToken}`)
        .send({
          clinicalSummary: 'Mild dyslipidemia; initiate statin therapy and dietary modification.',
          followUpDate: '2027-02-15',
        })
        .expect(200);
      expect(noted.body.notes).toContain('Recommended Follow-Up: 2027-02-15');

      // Reception OCC conflict check on unified patient profile
      const patient = await prisma.patient.findUniqueOrThrow({
        where: { mrn: 'MRN-2026-000105' },
      });
      const v1 = patient.version;
      await request(app.getHttpServer())
        .patch(`/api/v1/patients/${patient.id}`)
        .set('Authorization', `Bearer ${receptionToken}`)
        .send({ expectedVersion: v1, allergies: 'Latex, Aspirin', reason: 'Updated allergy list' })
        .expect(200);

      const stalePatientEdit = await request(app.getHttpServer())
        .patch(`/api/v1/patients/${patient.id}`)
        .set('Authorization', `Bearer ${receptionToken}`)
        .send({ expectedVersion: v1, allergies: 'None', reason: 'Stale tab overwrite attempt' })
        .expect(409);
      expect(stalePatientEdit.body.errorCode).toBe('OPTIMISTIC_LOCK_CONFLICT');

      // Analytics range filter + SLA KPI
      const ranged = await request(app.getHttpServer())
        .get('/api/v1/analytics/overview?range=30d')
        .set('Authorization', `Bearer ${adminToken}`)
        .expect(200);
      expect(ranged.body.filterRange).toBe('30d');
      expect(typeof ranged.body.kpis.overdueLabSlaCount).toBe('number');

      // Prove ACID mid-transaction rollback leaves zero orphaned rows
      const rollbackInvoiceNumber = `INV-ROLLBACK-${Date.now()}`;
      const dhk = await prisma.branch.findUniqueOrThrow({ where: { code: 'DHK-01' } });
      await expect(
        prisma.$transaction(async (tx) => {
          await tx.invoice.create({
            data: {
              invoiceNumber: rollbackInvoiceNumber,
              patientId: patient.id,
              branchId: dhk.id,
              subtotal: 500,
              discountAmount: 0,
              netTotal: 500,
              paidAmount: 0,
              refundedAmount: 0,
              balanceDue: 500,
            },
          });
          throw new Error('Simulated crash mid-transaction');
        }),
      ).rejects.toThrow('Simulated crash mid-transaction');

      const orphaned = await prisma.invoice.findUnique({
        where: { invoiceNumber: rollbackInvoiceNumber },
      });
      expect(orphaned).toBeNull();
    });
  });

  describe('10. Production Security & Attack-Defense Controls', () => {
    it('enforces strict security & PHI no-cache headers and removes server fingerprinting', async () => {
      const res = await request(app.getHttpServer())
        .get('/api/v1/branches')
        .expect(200);

      expect(res.headers['x-powered-by']).toBeUndefined();
      expect(res.headers['x-content-type-options']).toBe('nosniff');
      expect(res.headers['x-frame-options']).toBe('DENY');
      expect(res.headers['content-security-policy']).toContain("default-src 'none'");
      expect(res.headers['cache-control']).toContain('no-store');
      expect(res.headers['strict-transport-security']).toContain('max-age=63072000');
    });

    it('blocks SQLi/malformed UUID params, mass assignment, XSS payloads, CSRF origins, weak passwords, oversized DoS bodies, and brute-force logins', async () => {
      // 1. SQLi / malformed UUID in route param -> 400 Bad Request
      await request(app.getHttpServer())
        .get("/api/v1/patients/' OR 1=1--")
        .set('Authorization', `Bearer ${adminToken}`)
        .expect(400);

      // 2. Malformed branchCode probe on public kiosk -> 400
      await request(app.getHttpServer())
        .get('/api/v1/queue/kiosk/DHK-01;DROP')
        .expect(400);

      // 3. Mass-assignment / unexpected fields rejected by forbidNonWhitelisted -> 400
      const massAssign = await request(app.getHttpServer())
        .post('/api/v1/auth/register-patient')
        .send({
          fullName: 'Probe User',
          email: 'probe.mass@example.com',
          password: 'StrongPassword@2026',
          phone: '+8801788112233',
          dateOfBirth: '1992-01-01',
          gender: 'Male',
          role: 'SUPER_ADMIN',
        })
        .expect(400);
      expect(massAssign.body.errorCode).toBe('VALIDATION_ERROR');

      // 4. Weak password rejected on patient registration -> 400
      const weakPw = await request(app.getHttpServer())
        .post('/api/v1/auth/register-patient')
        .send({
          fullName: 'Weak Password User',
          email: 'weak.pw@example.com',
          password: 'password123',
          phone: '+8801788112244',
          dateOfBirth: '1992-01-01',
          gender: 'Male',
        })
        .expect(400);
      expect(weakPw.body.errorCode).toBe('VALIDATION_ERROR');

      // 5. Stored XSS payload stripped before DB persistence while preserving clinical math ("LDL < 100")
      const patient = await prisma.patient.findUniqueOrThrow({
        where: { mrn: 'MRN-2026-000105' },
      });
      const xssRes = await request(app.getHttpServer())
        .patch(`/api/v1/patients/${patient.id}`)
        .set('Authorization', `Bearer ${receptionToken}`)
        .send({
          expectedVersion: patient.version,
          allergies: '<script>alert("xss")</script>Penicillin <img src=x onerror=alert(1)> (LDL < 100)',
          reason: 'XSS defense verification',
        })
        .expect(200);
      expect(xssRes.body.allergies).not.toContain('<script>');
      expect(xssRes.body.allergies).not.toContain('onerror');
      expect(xssRes.body.allergies).toContain('Penicillin');
      expect(xssRes.body.allergies).toContain('LDL < 100');

      // 6. Cross-Site Request Forgery (CSRF) untrusted Origin & null Origin blocked with 403
      const csrfEvil = await request(app.getHttpServer())
        .post('/api/v1/auth/refresh')
        .set('Origin', 'https://evil-attacker.example.com')
        .expect(403);
      expect(csrfEvil.body.errorCode).toBe('CSRF_ORIGIN_MISMATCH');

      const csrfNull = await request(app.getHttpServer())
        .post('/api/v1/auth/refresh')
        .set('Origin', 'null')
        .expect(403);
      expect(csrfNull.body.errorCode).toBe('CSRF_ORIGIN_MISMATCH');

      // 7. Oversized JSON payload (>256 KB) rejected with 413 PAYLOAD_TOO_LARGE
      const hugeBody = { email: 'oversize@example.com', password: 'A'.repeat(300 * 1024) };
      const dosRes = await request(app.getHttpServer())
        .post('/api/v1/auth/login')
        .send(hugeBody)
        .expect(413);
      expect(dosRes.body.errorCode).toBe('PAYLOAD_TOO_LARGE');

      // 8. Brute-force account lockout: 5 failed attempts -> 6th returns 429 ACCOUNT_TEMPORARILY_LOCKED
      const targetEmail = 'reception.ctg@caregrid.health';
      for (let i = 0; i < 5; i++) {
        await request(app.getHttpServer())
          .post('/api/v1/auth/login')
          .send({ email: targetEmail, password: 'WrongPassword!123' })
          .expect(401);
      }
      const locked = await request(app.getHttpServer())
        .post('/api/v1/auth/login')
        .send({ email: targetEmail, password: 'CareGrid@2026' })
        .expect(429);
      expect(locked.body.errorCode).toBe('ACCOUNT_TEMPORARILY_LOCKED');

      // Confirm security lockout was recorded in immutable AuditLog
      const lockAudit = await prisma.auditLog.findFirst({
        where: { action: 'AUTH_BRUTE_FORCE_LOCKED' },
      });
      expect(lockAudit).not.toBeNull();
    });
  });
});
