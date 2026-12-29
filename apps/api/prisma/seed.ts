import {
  PrismaClient,
  UserRole,
  AppointmentStatus,
  QueueStatus,
  DiagnosticStatus,
  OrderPriority,
  ResultFlag,
  InvoiceStatus,
  LineItemType,
  PaymentTransactionType,
  PaymentMethod,
  NotificationChannel,
  NotificationStatus,
} from '@prisma/client';
import * as bcrypt from 'bcryptjs';

const prisma = new PrismaClient();

function formatDateYMD(date: Date): string {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

function makeSlot(dayOffset: number, hour: number, minute: number): { start: Date; end: Date } {
  const start = new Date();
  start.setDate(start.getDate() + dayOffset);
  start.setHours(hour, minute, 0, 0);
  const end = new Date(start.getTime() + 20 * 60 * 1000);
  return { start, end };
}

async function main() {
  console.log('[seed] Starting idempotent CareGrid seed...');

  const existingBranches = await prisma.branch.count();
  if (existingBranches > 0) {
    console.log('[seed] Database already seeded. Skipping duplicate seed.');
    return;
  }

  const demoPasswordHash = await bcrypt.hash('CareGrid@2026', 10);

  // 1. Branches
  const [dhk, ctg, syl] = await Promise.all([
    prisma.branch.create({
      data: {
        code: 'DHK-01',
        name: 'CareGrid Dhaka Central',
        city: 'Dhaka',
        address: 'House 42, Road 27, Dhanmondi, Dhaka 1209',
        phone: '+880-2-55012340',
        timezone: 'Asia/Dhaka',
      },
    }),
    prisma.branch.create({
      data: {
        code: 'CTG-01',
        name: 'CareGrid Chattogram Bay',
        city: 'Chattogram',
        address: '118 CDA Avenue, GEC Circle, Chattogram 4000',
        phone: '+880-31-2854120',
        timezone: 'Asia/Dhaka',
      },
    }),
    prisma.branch.create({
      data: {
        code: 'SYL-01',
        name: 'CareGrid Sylhet Green',
        city: 'Sylhet',
        address: '24 Zindabazar Medical Lane, Sylhet 3100',
        phone: '+880-821-720945',
        timezone: 'Asia/Dhaka',
      },
    }),
  ]);

  // 2. Staff Users
  const adminUser = await prisma.user.create({
    data: {
      email: 'admin@caregrid.health',
      passwordHash: demoPasswordHash,
      fullName: 'Dr. Farhana Kabir',
      phone: '+8801711000001',
      role: UserRole.SUPER_ADMIN,
      branchId: null,
    },
  });

  const receptionDhk = await prisma.user.create({
    data: {
      email: 'reception@caregrid.health',
      passwordHash: demoPasswordHash,
      fullName: 'Nadia Sultana',
      phone: '+8801711000002',
      role: UserRole.RECEPTIONIST,
      branchId: dhk.id,
    },
  });

  const receptionCtg = await prisma.user.create({
    data: {
      email: 'reception.ctg@caregrid.health',
      passwordHash: demoPasswordHash,
      fullName: 'Tariqul Islam',
      phone: '+8801711000003',
      role: UserRole.RECEPTIONIST,
      branchId: ctg.id,
    },
  });

  const labTechDhk = await prisma.user.create({
    data: {
      email: 'labtech@caregrid.health',
      passwordHash: demoPasswordHash,
      fullName: 'Kamrul Hasan',
      phone: '+8801711000004',
      role: UserRole.LAB_TECH,
      branchId: dhk.id,
    },
  });

  const labTechDhk2 = await prisma.user.create({
    data: {
      email: 'labtech2@caregrid.health',
      passwordHash: demoPasswordHash,
      fullName: 'Sadia Afrin',
      phone: '+8801711000005',
      role: UserRole.LAB_TECH,
      branchId: dhk.id,
    },
  });

  const pathologist = await prisma.user.create({
    data: {
      email: 'pathologist@caregrid.health',
      passwordHash: demoPasswordHash,
      fullName: 'Dr. Nusrat Jahan',
      phone: '+8801711000006',
      role: UserRole.PATHOLOGIST,
      branchId: dhk.id,
    },
  });

  // 3. Doctors & Schedules (available across all 7 days for smooth demo/testing)
  const doctorSeeds = [
    {
      email: 'doctor@caregrid.health',
      fullName: 'Dr. Mahmudur Rahman',
      phone: '+8801711000101',
      branchId: dhk.id,
      bmdcNumber: 'BMDC-A-41822',
      specialty: 'Cardiology',
      qualifications: 'MBBS, FCPS (Medicine), MD (Cardiology)',
      consultationFee: 1500,
      avgConsultMinutes: 15,
      bio: 'Senior Interventional Cardiologist specializing in hypertension, preventive cardiology, and heart failure management.',
      schedules: [
        { branchId: dhk.id, days: [0, 1, 2, 3, 4, 5, 6], startTime: '09:00', endTime: '17:00', room: 'Room 204' },
        { branchId: ctg.id, days: [1, 3, 5], startTime: '17:30', endTime: '20:30', room: 'Room 102' },
      ],
    },
    {
      email: 'dr.sabrina@caregrid.health',
      fullName: 'Dr. Sabrina Chowdhury',
      phone: '+8801711000102',
      branchId: dhk.id,
      bmdcNumber: 'BMDC-A-45210',
      specialty: 'Internal Medicine',
      qualifications: 'MBBS, MRCP (UK)',
      consultationFee: 1200,
      avgConsultMinutes: 15,
      bio: 'Consultant Physician focused on complex adult diagnostics, metabolic disorders, and longitudinal primary care.',
      schedules: [
        { branchId: dhk.id, days: [0, 1, 2, 3, 4, 5, 6], startTime: '09:00', endTime: '16:00', room: 'Room 208' },
      ],
    },
    {
      email: 'dr.tanvir@caregrid.health',
      fullName: 'Dr. Tanvir Ahmed',
      phone: '+8801711000103',
      branchId: dhk.id,
      bmdcNumber: 'BMDC-A-49031',
      specialty: 'Endocrinology',
      qualifications: 'MBBS, DEM, MD (Endocrinology)',
      consultationFee: 1400,
      avgConsultMinutes: 20,
      bio: 'Endocrinologist managing diabetes, thyroid disorders, and hormonal balance across Dhaka and Sylhet.',
      schedules: [
        { branchId: dhk.id, days: [0, 1, 2, 3, 4, 5, 6], startTime: '10:00', endTime: '16:00', room: 'Room 305' },
        { branchId: syl.id, days: [0, 2, 4, 6], startTime: '16:30', endTime: '20:00', room: 'Room 105' },
      ],
    },
    {
      email: 'dr.rezwan@caregrid.health',
      fullName: 'Dr. Rezwanul Haque',
      phone: '+8801711000104',
      branchId: ctg.id,
      bmdcNumber: 'BMDC-A-38744',
      specialty: 'Orthopedics',
      qualifications: 'MBBS, MS (Orthopedics)',
      consultationFee: 1500,
      avgConsultMinutes: 20,
      bio: 'Consultant Orthopedic & Joint Specialist leading musculoskeletal care at Chattogram Bay.',
      schedules: [
        { branchId: ctg.id, days: [0, 1, 2, 3, 4, 5, 6], startTime: '09:00', endTime: '17:00', room: 'Room 110' },
      ],
    },
    {
      email: 'dr.maliha@caregrid.health',
      fullName: 'Dr. Maliha Tabassum',
      phone: '+8801711000105',
      branchId: syl.id,
      bmdcNumber: 'BMDC-A-51208',
      specialty: 'Pediatrics',
      qualifications: 'MBBS, DCH, FCPS (Pediatrics)',
      consultationFee: 1100,
      avgConsultMinutes: 15,
      bio: 'Pediatrician focused on early childhood immunization, respiratory health, and developmental screenings.',
      schedules: [
        { branchId: syl.id, days: [0, 1, 2, 3, 4, 5, 6], startTime: '09:00', endTime: '16:00', room: 'Room 101' },
        { branchId: dhk.id, days: [1, 3, 5], startTime: '16:30', endTime: '19:30', room: 'Room 112' },
      ],
    },
    {
      email: 'dr.imran@caregrid.health',
      fullName: 'Dr. Imran Siddiqui',
      phone: '+8801711000106',
      branchId: dhk.id,
      bmdcNumber: 'BMDC-A-46781',
      specialty: 'Pulmonology',
      qualifications: 'MBBS, MD (Chest Diseases)',
      consultationFee: 1300,
      avgConsultMinutes: 20,
      bio: 'Respiratory medicine specialist managing asthma, COPD, and post-infectious pulmonary evaluation.',
      schedules: [
        { branchId: dhk.id, days: [0, 1, 2, 3, 4, 5, 6], startTime: '10:00', endTime: '18:00', room: 'Room 302' },
      ],
    },
  ];

  const createdDoctors: Array<{ user: { id: string; fullName: string }; profile: { id: string; consultationFee: any } }> = [];
  for (const d of doctorSeeds) {
    const user = await prisma.user.create({
      data: {
        email: d.email,
        passwordHash: demoPasswordHash,
        fullName: d.fullName,
        phone: d.phone,
        role: UserRole.DOCTOR,
        branchId: d.branchId,
      },
    });
    const profile = await prisma.doctorProfile.create({
      data: {
        userId: user.id,
        bmdcNumber: d.bmdcNumber,
        specialty: d.specialty,
        qualifications: d.qualifications,
        consultationFee: d.consultationFee,
        avgConsultMinutes: d.avgConsultMinutes,
        bio: d.bio,
      },
    });
    for (const sched of d.schedules) {
      for (const day of sched.days) {
        await prisma.doctorSchedule.create({
          data: {
            doctorId: profile.id,
            branchId: sched.branchId,
            dayOfWeek: day,
            startTime: sched.startTime,
            endTime: sched.endTime,
            slotDurationMinutes: 20,
            roomNumber: sched.room,
          },
        });
      }
    }
    createdDoctors.push({ user, profile });
  }

  const [drMahmud, drSabrina, drTanvir, drRezwan, drMaliha] = createdDoctors;

  // 4. Diagnostic Test Catalog
  const testCatalogSeeds = [
    {
      code: 'CBC',
      name: 'Complete Blood Count (CBC)',
      category: 'Hematology',
      sampleType: 'Whole Blood (EDTA)',
      price: 550,
      turnaroundHours: 4,
      analyteTemplates: [
        { key: 'hemoglobin', label: 'Hemoglobin (Hb)', unit: 'g/dL', minRef: 12.0, maxRef: 16.5, referenceText: '12.0 – 16.5 g/dL' },
        { key: 'wbc', label: 'WBC Count', unit: '×10³/µL', minRef: 4.0, maxRef: 11.0, referenceText: '4.0 – 11.0 ×10³/µL' },
        { key: 'platelets', label: 'Platelet Count', unit: '×10³/µL', minRef: 150, maxRef: 450, referenceText: '150 – 450 ×10³/µL' },
        { key: 'hematocrit', label: 'Hematocrit (HCT)', unit: '%', minRef: 36.0, maxRef: 48.0, referenceText: '36.0 – 48.0 %' },
      ],
    },
    {
      code: 'LIPID',
      name: 'Fasting Lipid Profile',
      category: 'Biochemistry',
      sampleType: 'Fasting Serum',
      price: 1200,
      turnaroundHours: 6,
      analyteTemplates: [
        { key: 'total_chol', label: 'Total Cholesterol', unit: 'mg/dL', minRef: 0, maxRef: 200, referenceText: '< 200 mg/dL' },
        { key: 'ldl', label: 'LDL Cholesterol', unit: 'mg/dL', minRef: 0, maxRef: 100, referenceText: '< 100 mg/dL' },
        { key: 'hdl', label: 'HDL Cholesterol', unit: 'mg/dL', minRef: 40, maxRef: 120, referenceText: '> 40 mg/dL' },
        { key: 'triglycerides', label: 'Triglycerides', unit: 'mg/dL', minRef: 0, maxRef: 150, referenceText: '< 150 mg/dL' },
      ],
    },
    {
      code: 'HBA1C',
      name: 'Glycated Hemoglobin (HbA1c)',
      category: 'Endocrinology',
      sampleType: 'Whole Blood (EDTA)',
      price: 950,
      turnaroundHours: 6,
      analyteTemplates: [
        { key: 'hba1c', label: 'HbA1c', unit: '%', minRef: 4.0, maxRef: 5.6, referenceText: '4.0 – 5.6 % (Normal)' },
        { key: 'eag', label: 'Estimated Avg Glucose', unit: 'mg/dL', minRef: 70, maxRef: 117, referenceText: '70 – 117 mg/dL' },
      ],
    },
    {
      code: 'LFT',
      name: 'Liver Function Test (LFT)',
      category: 'Biochemistry',
      sampleType: 'Serum',
      price: 1100,
      turnaroundHours: 6,
      analyteTemplates: [
        { key: 'alt', label: 'ALT (SGPT)', unit: 'U/L', minRef: 7, maxRef: 45, referenceText: '7 – 45 U/L' },
        { key: 'ast', label: 'AST (SGOT)', unit: 'U/L', minRef: 8, maxRef: 40, referenceText: '8 – 40 U/L' },
        { key: 'bilirubin', label: 'Total Bilirubin', unit: 'mg/dL', minRef: 0.2, maxRef: 1.2, referenceText: '0.2 – 1.2 mg/dL' },
        { key: 'albumin', label: 'Serum Albumin', unit: 'g/dL', minRef: 3.5, maxRef: 5.2, referenceText: '3.5 – 5.2 g/dL' },
      ],
    },
    {
      code: 'THYROID',
      name: 'Thyroid Function Panel (TSH, FT4, FT3)',
      category: 'Endocrinology',
      sampleType: 'Serum',
      price: 1600,
      turnaroundHours: 8,
      analyteTemplates: [
        { key: 'tsh', label: 'TSH (Ultra-sensitive)', unit: 'µIU/mL', minRef: 0.4, maxRef: 4.2, referenceText: '0.40 – 4.20 µIU/mL' },
        { key: 'ft4', label: 'Free T4', unit: 'ng/dL', minRef: 0.8, maxRef: 1.8, referenceText: '0.80 – 1.80 ng/dL' },
        { key: 'ft3', label: 'Free T3', unit: 'pg/mL', minRef: 2.3, maxRef: 4.2, referenceText: '2.30 – 4.20 pg/mL' },
      ],
    },
    {
      code: 'RFT',
      name: 'Renal Function Panel',
      category: 'Biochemistry',
      sampleType: 'Serum',
      price: 900,
      turnaroundHours: 5,
      analyteTemplates: [
        { key: 'creatinine', label: 'Serum Creatinine', unit: 'mg/dL', minRef: 0.6, maxRef: 1.3, referenceText: '0.6 – 1.3 mg/dL' },
        { key: 'bun', label: 'Blood Urea Nitrogen', unit: 'mg/dL', minRef: 7, maxRef: 20, referenceText: '7 – 20 mg/dL' },
        { key: 'egfr', label: 'eGFR', unit: 'mL/min/1.73m²', minRef: 90, maxRef: 140, referenceText: '>= 90 mL/min' },
      ],
    },
    {
      code: 'VITD',
      name: '25-OH Vitamin D Total',
      category: 'Immunology',
      sampleType: 'Serum',
      price: 1850,
      turnaroundHours: 12,
      analyteTemplates: [
        { key: 'vit_d', label: '25-Hydroxy Vitamin D', unit: 'ng/mL', minRef: 30, maxRef: 100, referenceText: '30 – 100 ng/mL (Sufficient)' },
      ],
    },
    {
      code: 'CRP',
      name: 'High-Sensitivity C-Reactive Protein',
      category: 'Immunology',
      sampleType: 'Serum',
      price: 750,
      turnaroundHours: 4,
      analyteTemplates: [
        { key: 'hs_crp', label: 'hs-CRP', unit: 'mg/L', minRef: 0, maxRef: 3.0, referenceText: '< 3.0 mg/L' },
      ],
    },
  ];

  const catalogMap: Record<string, { id: string; price: any; code: string; name: string }> = {};
  for (const t of testCatalogSeeds) {
    const created = await prisma.diagnosticTestCatalog.create({ data: t });
    catalogMap[t.code] = created;
  }

  // 5. Patients (Unified Global Registry)
  const demoPatientUser = await prisma.user.create({
    data: {
      email: 'patient@caregrid.health',
      passwordHash: demoPasswordHash,
      fullName: 'Amina Rahman',
      phone: '+8801812000101',
      role: UserRole.PATIENT,
      branchId: null,
    },
  });

  const patientSeeds = [
    {
      mrn: 'MRN-2026-000101',
      userId: demoPatientUser.id,
      fullName: 'Amina Rahman',
      dateOfBirth: new Date('1991-04-18'),
      gender: 'Female',
      bloodGroup: 'O+',
      phone: '+8801812000101',
      email: 'patient@caregrid.health',
      nationalId: '1991442019381',
      address: 'Road 9/A, Dhanmondi, Dhaka',
      emergencyContact: 'Karim Rahman (+8801812999101)',
      allergies: 'Penicillin',
      chronicConditions: 'Mild Dyslipidemia',
      registeredBranchId: dhk.id,
    },
    {
      mrn: 'MRN-2026-000102',
      fullName: 'Rafiqul Islam',
      dateOfBirth: new Date('1978-11-05'),
      gender: 'Male',
      bloodGroup: 'B+',
      phone: '+8801812000102',
      email: 'rafiqul.fictional@example.com',
      nationalId: '1978442019382',
      address: 'Uttara Sector 7, Dhaka',
      emergencyContact: 'Salma Islam (+8801812999102)',
      allergies: 'None known',
      chronicConditions: 'Type 2 Diabetes, Hypertension',
      registeredBranchId: dhk.id,
    },
    {
      mrn: 'MRN-2026-000103',
      fullName: 'Tahmina Akter',
      dateOfBirth: new Date('1986-08-23'),
      gender: 'Female',
      bloodGroup: 'A+',
      phone: '+8801812000103',
      email: 'tahmina.fictional@example.com',
      nationalId: '1986442019383',
      address: 'Banani Block E, Dhaka',
      emergencyContact: 'Hasan Akter (+8801812999103)',
      allergies: 'Sulfa drugs',
      chronicConditions: 'Hypothyroidism',
      registeredBranchId: dhk.id,
    },
    {
      mrn: 'MRN-2026-000104',
      fullName: 'Mahfuzur Chowdhury',
      dateOfBirth: new Date('1969-02-12'),
      gender: 'Male',
      bloodGroup: 'AB+',
      phone: '+8801812000104',
      email: 'mahfuz.fictional@example.com',
      nationalId: '1969442019384',
      address: 'Nasirabad Housing, Chattogram',
      emergencyContact: 'Rina Chowdhury (+8801812999104)',
      allergies: 'None known',
      chronicConditions: 'Osteoarthritis',
      registeredBranchId: ctg.id,
    },
    {
      mrn: 'MRN-2026-000105',
      fullName: 'Nusrat Alam',
      dateOfBirth: new Date('1995-07-30'),
      gender: 'Female',
      bloodGroup: 'O-',
      phone: '+8801812000105',
      email: 'nusrat.fictional@example.com',
      nationalId: '1995442019385',
      address: 'Mirpur DOHS, Dhaka',
      emergencyContact: 'Faisal Alam (+8801812999105)',
      allergies: 'Latex',
      chronicConditions: 'None',
      registeredBranchId: dhk.id,
    },
    {
      mrn: 'MRN-2026-000106',
      fullName: 'Zahirul Haque',
      dateOfBirth: new Date('1982-01-14'),
      gender: 'Male',
      bloodGroup: 'A-',
      phone: '+8801812000106',
      email: 'zahir.fictional@example.com',
      nationalId: '1982442019386',
      address: 'Amberkhana, Sylhet',
      emergencyContact: 'Mina Haque (+8801812999106)',
      allergies: 'None known',
      chronicConditions: 'Asthma',
      registeredBranchId: syl.id,
    },
  ];

  const patients: Array<{ id: string; fullName: string; mrn: string }> = [];
  for (const p of patientSeeds) {
    patients.push(await prisma.patient.create({ data: p }));
  }
  const [amina, rafiqul, tahmina, mahfuz, nusrat, zahir] = patients;

  // 6. Appointments & Live Today's Queue (Dr. Mahmudur Rahman @ Dhaka Central)
  const todayStr = formatDateYMD(new Date());
  const dailyQueueDhk = await prisma.doctorDailyQueue.create({
    data: {
      doctorId: drMahmud.profile.id,
      branchId: dhk.id,
      queueDate: todayStr,
      roomNumber: 'Room 204',
      lastTokenNumber: 4,
      avgConsultMinutes: 14,
      completedCount: 1,
      totalConsultSeconds: 840,
      delayMinutes: 0,
    },
  });

  const s1 = makeSlot(0, 9, 20);
  const s2 = makeSlot(0, 9, 40);
  const s3 = makeSlot(0, 10, 0);
  const s4 = makeSlot(0, 10, 20);
  const s5 = makeSlot(0, 14, 0);
  const s6 = makeSlot(0, 14, 20);
  const s7 = makeSlot(1, 10, 0);
  const s8 = makeSlot(0, 11, 0);

  const apt1 = await prisma.appointment.create({
    data: {
      appointmentCode: 'APT-2026-0001',
      patientId: rafiqul.id,
      doctorId: drMahmud.profile.id,
      branchId: dhk.id,
      slotStart: s1.start,
      slotEnd: s1.end,
      status: AppointmentStatus.IN_CONSULTATION,
      visitReason: 'Hypertension follow-up & ECG review',
      createdById: receptionDhk.id,
    },
  });
  const apt2 = await prisma.appointment.create({
    data: {
      appointmentCode: 'APT-2026-0002',
      patientId: tahmina.id,
      doctorId: drMahmud.profile.id,
      branchId: dhk.id,
      slotStart: s2.start,
      slotEnd: s2.end,
      status: AppointmentStatus.CHECKED_IN,
      visitReason: 'Palpitations assessment',
      createdById: receptionDhk.id,
    },
  });
  const apt3 = await prisma.appointment.create({
    data: {
      appointmentCode: 'APT-2026-0003',
      patientId: amina.id,
      doctorId: drMahmud.profile.id,
      branchId: dhk.id,
      slotStart: s3.start,
      slotEnd: s3.end,
      status: AppointmentStatus.CHECKED_IN,
      visitReason: 'Quarterly lipid & cardiovascular review',
      createdById: demoPatientUser.id,
    },
  });
  const apt4 = await prisma.appointment.create({
    data: {
      appointmentCode: 'APT-2026-0004',
      patientId: nusrat.id,
      doctorId: drMahmud.profile.id,
      branchId: dhk.id,
      slotStart: s4.start,
      slotEnd: s4.end,
      status: AppointmentStatus.CHECKED_IN,
      visitReason: 'Routine cardiac clearance',
      createdById: receptionDhk.id,
    },
  });

  // Afternoon booked appointments (ready to demo Emergency Schedule Disruption Cascade!)
  const apt5 = await prisma.appointment.create({
    data: {
      appointmentCode: 'APT-2026-0005',
      patientId: mahfuz.id,
      doctorId: drMahmud.profile.id,
      branchId: dhk.id,
      slotStart: s5.start,
      slotEnd: s5.end,
      status: AppointmentStatus.BOOKED,
      visitReason: 'Cross-branch cardiac consult (Chattogram patient visiting Dhaka)',
      createdById: receptionDhk.id,
    },
  });
  const apt6 = await prisma.appointment.create({
    data: {
      appointmentCode: 'APT-2026-0006',
      patientId: zahir.id,
      doctorId: drMahmud.profile.id,
      branchId: dhk.id,
      slotStart: s6.start,
      slotEnd: s6.end,
      status: AppointmentStatus.BOOKED,
      visitReason: 'Chest tightness evaluation',
      createdById: receptionDhk.id,
    },
  });
  // Tomorrow booking for Dr. Sabrina + Chattogram booking for Dr. Rezwan
  const apt7 = await prisma.appointment.create({
    data: {
      appointmentCode: 'APT-2026-0007',
      patientId: amina.id,
      doctorId: drSabrina.profile.id,
      branchId: dhk.id,
      slotStart: s7.start,
      slotEnd: s7.end,
      status: AppointmentStatus.BOOKED,
      visitReason: 'General wellness review',
      createdById: demoPatientUser.id,
    },
  });
  const apt8 = await prisma.appointment.create({
    data: {
      appointmentCode: 'APT-2026-0008',
      patientId: mahfuz.id,
      doctorId: drRezwan.profile.id,
      branchId: ctg.id,
      slotStart: s8.start,
      slotEnd: s8.end,
      status: AppointmentStatus.COMPLETED,
      visitReason: 'Knee joint pain evaluation',
      createdById: receptionCtg.id,
    },
  });

  // Live Queue Entries
  const now = new Date();
  await prisma.queueEntry.createMany({
    data: [
      {
        dailyQueueId: dailyQueueDhk.id,
        appointmentId: apt1.id,
        patientId: rafiqul.id,
        branchId: dhk.id,
        doctorId: drMahmud.profile.id,
        tokenNumber: 1,
        tokenLabel: 'A-001',
        priorityOrder: 100,
        status: QueueStatus.IN_CONSULTATION,
        checkedInAt: new Date(now.getTime() - 35 * 60000),
        calledAt: new Date(now.getTime() - 12 * 60000),
        consultationStartedAt: new Date(now.getTime() - 9 * 60000),
      },
      {
        dailyQueueId: dailyQueueDhk.id,
        appointmentId: apt2.id,
        patientId: tahmina.id,
        branchId: dhk.id,
        doctorId: drMahmud.profile.id,
        tokenNumber: 2,
        tokenLabel: 'A-002',
        priorityOrder: 200,
        status: QueueStatus.CALLED,
        checkedInAt: new Date(now.getTime() - 28 * 60000),
        calledAt: new Date(now.getTime() - 2 * 60000),
      },
      {
        dailyQueueId: dailyQueueDhk.id,
        appointmentId: apt3.id,
        patientId: amina.id,
        branchId: dhk.id,
        doctorId: drMahmud.profile.id,
        tokenNumber: 3,
        tokenLabel: 'A-003',
        priorityOrder: 300,
        status: QueueStatus.WAITING,
        checkedInAt: new Date(now.getTime() - 18 * 60000),
      },
      {
        dailyQueueId: dailyQueueDhk.id,
        appointmentId: apt4.id,
        patientId: nusrat.id,
        branchId: dhk.id,
        doctorId: drMahmud.profile.id,
        tokenNumber: 4,
        tokenLabel: 'A-004',
        priorityOrder: 400,
        status: QueueStatus.WAITING,
        checkedInAt: new Date(now.getTime() - 10 * 60000),
      },
    ],
  });

  // 7. Diagnostic Orders across lifecycle states
  // 7a. APPROVED_PUBLISHED order for Amina at Dhaka Central (with abnormal LDL + normal CBC)
  const diagPublishedDhk = await prisma.diagnosticOrder.create({
    data: {
      orderCode: 'LAB-2026-0001',
      accessionNumber: 'ACC-DHK-2026-0001',
      patientId: amina.id,
      branchId: dhk.id,
      orderedById: drMahmud.user.id,
      status: DiagnosticStatus.APPROVED_PUBLISHED,
      priority: OrderPriority.ROUTINE,
      clinicalNotes: 'Fasting baseline cardiovascular risk profile',
      sampleCollectedAt: new Date(now.getTime() - 48 * 3600000),
      sampleCollectedById: labTechDhk.id,
      testingStartedAt: new Date(now.getTime() - 46 * 3600000),
      resultEnteredAt: new Date(now.getTime() - 44 * 3600000),
      resultEnteredById: labTechDhk.id,
      submittedForReviewAt: new Date(now.getTime() - 43 * 3600000),
      reviewedAt: new Date(now.getTime() - 42 * 3600000),
      reviewedById: pathologist.id,
      publishedAt: new Date(now.getTime() - 42 * 3600000),
      lastModifiedById: pathologist.id,
      version: 5,
      items: {
        create: [
          {
            testId: catalogMap['LIPID'].id,
            priceSnapshot: catalogMap['LIPID'].price,
            status: DiagnosticStatus.APPROVED_PUBLISHED,
            technicianNotes: 'Sample clear, no hemolysis.',
            results: {
              create: [
                { analyteKey: 'total_chol', analyteLabel: 'Total Cholesterol', valueText: '224', numericValue: 224, unit: 'mg/dL', referenceRange: '< 200 mg/dL', minRef: 0, maxRef: 200, flag: ResultFlag.HIGH },
                { analyteKey: 'ldl', analyteLabel: 'LDL Cholesterol', valueText: '142', numericValue: 142, unit: 'mg/dL', referenceRange: '< 100 mg/dL', minRef: 0, maxRef: 100, flag: ResultFlag.HIGH },
                { analyteKey: 'hdl', analyteLabel: 'HDL Cholesterol', valueText: '52', numericValue: 52, unit: 'mg/dL', referenceRange: '> 40 mg/dL', minRef: 40, maxRef: 120, flag: ResultFlag.NORMAL },
                { analyteKey: 'triglycerides', analyteLabel: 'Triglycerides', valueText: '138', numericValue: 138, unit: 'mg/dL', referenceRange: '< 150 mg/dL', minRef: 0, maxRef: 150, flag: ResultFlag.NORMAL },
              ],
            },
          },
          {
            testId: catalogMap['CBC'].id,
            priceSnapshot: catalogMap['CBC'].price,
            status: DiagnosticStatus.APPROVED_PUBLISHED,
            results: {
              create: [
                { analyteKey: 'hemoglobin', analyteLabel: 'Hemoglobin (Hb)', valueText: '13.4', numericValue: 13.4, unit: 'g/dL', referenceRange: '12.0 – 16.5 g/dL', minRef: 12, maxRef: 16.5, flag: ResultFlag.NORMAL },
                { analyteKey: 'wbc', analyteLabel: 'WBC Count', valueText: '6.8', numericValue: 6.8, unit: '×10³/µL', referenceRange: '4.0 – 11.0 ×10³/µL', minRef: 4, maxRef: 11, flag: ResultFlag.NORMAL },
                { analyteKey: 'platelets', analyteLabel: 'Platelet Count', valueText: '265', numericValue: 265, unit: '×10³/µL', referenceRange: '150 – 450 ×10³/µL', minRef: 150, maxRef: 450, flag: ResultFlag.NORMAL },
                { analyteKey: 'hematocrit', analyteLabel: 'Hematocrit (HCT)', valueText: '40.1', numericValue: 40.1, unit: '%', referenceRange: '36.0 – 48.0 %', minRef: 36, maxRef: 48, flag: ResultFlag.NORMAL },
              ],
            },
          },
        ],
      },
    },
  });

  // 7b. Cross-branch APPROVED_PUBLISHED report for Amina at Chattogram Bay (proves cross-branch report access!)
  await prisma.diagnosticOrder.create({
    data: {
      orderCode: 'LAB-2026-0002',
      accessionNumber: 'ACC-CTG-2026-0002',
      patientId: amina.id,
      branchId: ctg.id,
      orderedById: drRezwan.user.id,
      status: DiagnosticStatus.APPROVED_PUBLISHED,
      priority: OrderPriority.ROUTINE,
      clinicalNotes: 'Vitamin D baseline check while travelling in Chattogram',
      sampleCollectedAt: new Date(now.getTime() - 120 * 3600000),
      sampleCollectedById: labTechDhk2.id,
      testingStartedAt: new Date(now.getTime() - 118 * 3600000),
      resultEnteredAt: new Date(now.getTime() - 115 * 3600000),
      resultEnteredById: labTechDhk2.id,
      submittedForReviewAt: new Date(now.getTime() - 114 * 3600000),
      reviewedAt: new Date(now.getTime() - 112 * 3600000),
      reviewedById: pathologist.id,
      publishedAt: new Date(now.getTime() - 112 * 3600000),
      lastModifiedById: pathologist.id,
      version: 5,
      items: {
        create: [
          {
            testId: catalogMap['VITD'].id,
            priceSnapshot: catalogMap['VITD'].price,
            status: DiagnosticStatus.APPROVED_PUBLISHED,
            results: {
              create: [
                { analyteKey: 'vit_d', analyteLabel: '25-Hydroxy Vitamin D', valueText: '21.4', numericValue: 21.4, unit: 'ng/mL', referenceRange: '30 – 100 ng/mL (Sufficient)', minRef: 30, maxRef: 100, flag: ResultFlag.LOW },
              ],
            },
          },
        ],
      },
    },
  });

  // 7c. UNDER_REVIEW order for Rafiqul (ready for Pathologist approval/rejection!)
  const diagUnderReview = await prisma.diagnosticOrder.create({
    data: {
      orderCode: 'LAB-2026-0003',
      accessionNumber: 'ACC-DHK-2026-0003',
      patientId: rafiqul.id,
      branchId: dhk.id,
      appointmentId: apt1.id,
      orderedById: drMahmud.user.id,
      status: DiagnosticStatus.UNDER_REVIEW,
      priority: OrderPriority.URGENT,
      clinicalNotes: 'Quarterly diabetes & renal surveillance',
      sampleCollectedAt: new Date(now.getTime() - 5 * 3600000),
      sampleCollectedById: labTechDhk.id,
      testingStartedAt: new Date(now.getTime() - 4 * 3600000),
      resultEnteredAt: new Date(now.getTime() - 2 * 3600000),
      resultEnteredById: labTechDhk.id,
      submittedForReviewAt: new Date(now.getTime() - 1 * 3600000),
      lastModifiedById: labTechDhk.id,
      version: 4,
      items: {
        create: [
          {
            testId: catalogMap['HBA1C'].id,
            priceSnapshot: catalogMap['HBA1C'].price,
            status: DiagnosticStatus.UNDER_REVIEW,
            technicianNotes: 'Verified on HPLC analyzer, repeat run consistent.',
            results: {
              create: [
                { analyteKey: 'hba1c', analyteLabel: 'HbA1c', valueText: '7.4', numericValue: 7.4, unit: '%', referenceRange: '4.0 – 5.6 % (Normal)', minRef: 4.0, maxRef: 5.6, flag: ResultFlag.HIGH },
                { analyteKey: 'eag', analyteLabel: 'Estimated Avg Glucose', valueText: '166', numericValue: 166, unit: 'mg/dL', referenceRange: '70 – 117 mg/dL', minRef: 70, maxRef: 117, flag: ResultFlag.HIGH },
              ],
            },
          },
          {
            testId: catalogMap['RFT'].id,
            priceSnapshot: catalogMap['RFT'].price,
            status: DiagnosticStatus.UNDER_REVIEW,
            results: {
              create: [
                { analyteKey: 'creatinine', analyteLabel: 'Serum Creatinine', valueText: '1.1', numericValue: 1.1, unit: 'mg/dL', referenceRange: '0.6 – 1.3 mg/dL', minRef: 0.6, maxRef: 1.3, flag: ResultFlag.NORMAL },
                { analyteKey: 'bun', analyteLabel: 'Blood Urea Nitrogen', valueText: '16', numericValue: 16, unit: 'mg/dL', referenceRange: '7 – 20 mg/dL', minRef: 7, maxRef: 20, flag: ResultFlag.NORMAL },
                { analyteKey: 'egfr', analyteLabel: 'eGFR', valueText: '78', numericValue: 78, unit: 'mL/min/1.73m²', referenceRange: '>= 90 mL/min', minRef: 90, maxRef: 140, flag: ResultFlag.LOW },
              ],
            },
          },
        ],
      },
    },
  });

  // 7d. IN_TESTING order for Tahmina (ideal for testing OCC concurrent result entry!)
  const diagInTesting = await prisma.diagnosticOrder.create({
    data: {
      orderCode: 'LAB-2026-0004',
      accessionNumber: 'ACC-DHK-2026-0004',
      patientId: tahmina.id,
      branchId: dhk.id,
      appointmentId: apt2.id,
      orderedById: drTanvir.user.id,
      status: DiagnosticStatus.IN_TESTING,
      priority: OrderPriority.ROUTINE,
      clinicalNotes: 'Levothyroxine dosage titration check',
      sampleCollectedAt: new Date(now.getTime() - 3 * 3600000),
      sampleCollectedById: labTechDhk.id,
      testingStartedAt: new Date(now.getTime() - 2 * 3600000),
      lastModifiedById: labTechDhk.id,
      version: 2,
      items: {
        create: [
          {
            testId: catalogMap['THYROID'].id,
            priceSnapshot: catalogMap['THYROID'].price,
            status: DiagnosticStatus.IN_TESTING,
          },
        ],
      },
    },
  });

  // 7e. ORDERED sample waiting for collection
  await prisma.diagnosticOrder.create({
    data: {
      orderCode: 'LAB-2026-0005',
      patientId: nusrat.id,
      branchId: dhk.id,
      orderedById: drSabrina.user.id,
      status: DiagnosticStatus.ORDERED,
      priority: OrderPriority.ROUTINE,
      clinicalNotes: 'Baseline liver panel & CRP',
      lastModifiedById: drSabrina.user.id,
      version: 1,
      items: {
        create: [
          { testId: catalogMap['LFT'].id, priceSnapshot: catalogMap['LFT'].price, status: DiagnosticStatus.ORDERED },
          { testId: catalogMap['CRP'].id, priceSnapshot: catalogMap['CRP'].price, status: DiagnosticStatus.ORDERED },
        ],
      },
    },
  });

  // 8. Invoices & Payment Ledger across Branches
  const inv1 = await prisma.invoice.create({
    data: {
      invoiceNumber: 'INV-2026-0001',
      patientId: amina.id,
      branchId: dhk.id,
      diagnosticOrderId: diagPublishedDhk.id,
      subtotal: 1750,
      discountAmount: 150,
      discountReason: 'Preventive package discount (10% tier)',
      discountApprovedById: receptionDhk.id,
      netTotal: 1600,
      paidAmount: 1600,
      refundedAmount: 0,
      balanceDue: 0,
      status: InvoiceStatus.PAID,
      createdById: receptionDhk.id,
      lineItems: {
        create: [
          { itemType: LineItemType.DIAGNOSTIC, description: 'Fasting Lipid Profile (LIPID)', referenceId: catalogMap['LIPID'].id, quantity: 1, unitPrice: 1200, lineTotal: 1200 },
          { itemType: LineItemType.DIAGNOSTIC, description: 'Complete Blood Count (CBC)', referenceId: catalogMap['CBC'].id, quantity: 1, unitPrice: 550, lineTotal: 550 },
        ],
      },
    },
  });
  await prisma.paymentTransaction.create({
    data: {
      receiptNumber: 'RCP-2026-0001',
      invoiceId: inv1.id,
      branchId: dhk.id,
      type: PaymentTransactionType.PAYMENT,
      method: PaymentMethod.CARD,
      amount: 1600,
      externalRef: 'POS-994821',
      recordedById: receptionDhk.id,
    },
  });

  // Partially Paid Invoice for Rafiqul (ready to test partial settlement + refunds!)
  const inv2 = await prisma.invoice.create({
    data: {
      invoiceNumber: 'INV-2026-0002',
      patientId: rafiqul.id,
      branchId: dhk.id,
      appointmentId: apt1.id,
      diagnosticOrderId: diagUnderReview.id,
      subtotal: 3350,
      discountAmount: 0,
      netTotal: 3350,
      paidAmount: 1500,
      refundedAmount: 0,
      balanceDue: 1850,
      status: InvoiceStatus.PARTIALLY_PAID,
      createdById: receptionDhk.id,
      lineItems: {
        create: [
          { itemType: LineItemType.CONSULTATION, description: 'Cardiology Consultation — Dr. Mahmudur Rahman', referenceId: apt1.id, quantity: 1, unitPrice: 1500, lineTotal: 1500 },
          { itemType: LineItemType.DIAGNOSTIC, description: 'Glycated Hemoglobin (HbA1c)', referenceId: catalogMap['HBA1C'].id, quantity: 1, unitPrice: 950, lineTotal: 950 },
          { itemType: LineItemType.DIAGNOSTIC, description: 'Renal Function Panel (RFT)', referenceId: catalogMap['RFT'].id, quantity: 1, unitPrice: 900, lineTotal: 900 },
        ],
      },
    },
  });
  await prisma.paymentTransaction.create({
    data: {
      receiptNumber: 'RCP-2026-0002',
      invoiceId: inv2.id,
      branchId: dhk.id,
      type: PaymentTransactionType.PAYMENT,
      method: PaymentMethod.MOBILE_BANKING,
      amount: 1500,
      externalRef: 'BKASH-TX88210',
      reason: 'Advance consultation deposit at check-in',
      recordedById: receptionDhk.id,
    },
  });

  // Unpaid Invoice for Tahmina
  await prisma.invoice.create({
    data: {
      invoiceNumber: 'INV-2026-0003',
      patientId: tahmina.id,
      branchId: dhk.id,
      appointmentId: apt2.id,
      diagnosticOrderId: diagInTesting.id,
      subtotal: 3100,
      discountAmount: 0,
      netTotal: 3100,
      paidAmount: 0,
      refundedAmount: 0,
      balanceDue: 3100,
      status: InvoiceStatus.UNPAID,
      createdById: receptionDhk.id,
      lineItems: {
        create: [
          { itemType: LineItemType.CONSULTATION, description: 'Cardiology Consultation — Dr. Mahmudur Rahman', referenceId: apt2.id, quantity: 1, unitPrice: 1500, lineTotal: 1500 },
          { itemType: LineItemType.DIAGNOSTIC, description: 'Thyroid Function Panel (THYROID)', referenceId: catalogMap['THYROID'].id, quantity: 1, unitPrice: 1600, lineTotal: 1600 },
        ],
      },
    },
  });

  // Chattogram Paid Invoice (gives multi-branch revenue telemetry)
  const inv4 = await prisma.invoice.create({
    data: {
      invoiceNumber: 'INV-2026-0004',
      patientId: mahfuz.id,
      branchId: ctg.id,
      appointmentId: apt8.id,
      subtotal: 3350,
      discountAmount: 200,
      discountReason: 'Senior citizen courtesy',
      discountApprovedById: receptionCtg.id,
      netTotal: 3150,
      paidAmount: 3150,
      refundedAmount: 350,
      balanceDue: 0,
      status: InvoiceStatus.PARTIALLY_REFUNDED,
      createdById: receptionCtg.id,
      lineItems: {
        create: [
          { itemType: LineItemType.CONSULTATION, description: 'Orthopedics Consultation — Dr. Rezwanul Haque', referenceId: apt8.id, quantity: 1, unitPrice: 1500, lineTotal: 1500 },
          { itemType: LineItemType.DIAGNOSTIC, description: '25-OH Vitamin D Total (VITD)', referenceId: catalogMap['VITD'].id, quantity: 1, unitPrice: 1850, lineTotal: 1850 },
        ],
      },
    },
  });
  await prisma.paymentTransaction.createMany({
    data: [
      {
        receiptNumber: 'RCP-2026-0003',
        invoiceId: inv4.id,
        branchId: ctg.id,
        type: PaymentTransactionType.PAYMENT,
        method: PaymentMethod.CASH,
        amount: 3150,
        recordedById: receptionCtg.id,
      },
      {
        receiptNumber: 'RCP-2026-0004',
        invoiceId: inv4.id,
        branchId: ctg.id,
        type: PaymentTransactionType.REFUND,
        method: PaymentMethod.CASH,
        amount: 350,
        reason: 'Overcharge adjustment on diagnostic panel bundle',
        recordedById: adminUser.id,
      },
    ],
  });

  // Sylhet Paid Invoice
  const inv5 = await prisma.invoice.create({
    data: {
      invoiceNumber: 'INV-2026-0005',
      patientId: zahir.id,
      branchId: syl.id,
      subtotal: 1100,
      discountAmount: 0,
      netTotal: 1100,
      paidAmount: 1100,
      refundedAmount: 0,
      balanceDue: 0,
      status: InvoiceStatus.PAID,
      createdById: adminUser.id,
      lineItems: {
        create: [
          { itemType: LineItemType.CONSULTATION, description: 'Pediatrics Consultation — Dr. Maliha Tabassum', referenceId: drMaliha.profile.id, quantity: 1, unitPrice: 1100, lineTotal: 1100 },
        ],
      },
    },
  });
  await prisma.paymentTransaction.create({
    data: {
      receiptNumber: 'RCP-2026-0005',
      invoiceId: inv5.id,
      branchId: syl.id,
      type: PaymentTransactionType.PAYMENT,
      method: PaymentMethod.CARD,
      amount: 1100,
      externalRef: 'POS-SYL-33102',
      recordedById: adminUser.id,
    },
  });

  // 9. Seed Notification Outbox (including 1 FAILED item to showcase Outbox Retry!)
  await prisma.notificationOutbox.createMany({
    data: [
      {
        recipientUserId: demoPatientUser.id,
        patientId: amina.id,
        branchId: dhk.id,
        channel: NotificationChannel.IN_APP,
        eventType: 'REPORT_PUBLISHED',
        title: 'Lab Report Ready — LAB-2026-0001',
        body: 'Your Fasting Lipid Profile & CBC report has been reviewed and approved by Dr. Nusrat Jahan. Download the verified PDF anytime from your portal.',
        status: NotificationStatus.SENT,
        attempts: 1,
        sentAt: new Date(now.getTime() - 42 * 3600000),
      },
      {
        recipientUserId: demoPatientUser.id,
        patientId: amina.id,
        branchId: dhk.id,
        channel: NotificationChannel.SMS,
        eventType: 'QUEUE_CHECKED_IN',
        title: 'Checked In — Token A-003 (Room 204)',
        body: 'You are checked in for Dr. Mahmudur Rahman at CareGrid Dhaka Central. Track your live queue position in the patient portal.',
        status: NotificationStatus.SENT,
        attempts: 1,
        sentAt: new Date(now.getTime() - 18 * 60000),
      },
      {
        patientId: rafiqul.id,
        branchId: dhk.id,
        channel: NotificationChannel.SMS,
        eventType: 'PAYMENT_RECEIVED',
        title: 'Advance Payment Receipt — RCP-2026-0002',
        body: 'Received BDT 1,500 via Mobile Banking towards invoice INV-2026-0002. Remaining balance: BDT 1,850.',
        status: NotificationStatus.FAILED,
        attempts: 3,
        maxAttempts: 3,
        lastError: 'Simulated SMS Gateway HTTP 503 Timeout — ready for admin manual retry',
        simulateFailure: false,
      },
    ],
  });

  // 10. Seed Initial Audit Logs
  await prisma.auditLog.createMany({
    data: [
      {
        actorId: pathologist.id,
        actorName: pathologist.fullName,
        actorRole: pathologist.role,
        branchId: dhk.id,
        entityType: 'DiagnosticOrder',
        entityId: diagPublishedDhk.id,
        action: 'DIAGNOSTIC_APPROVED_PUBLISHED',
        reason: 'Clinical values verified against analyzer printout; elevated LDL flagged for physician review.',
        beforeJson: { status: 'UNDER_REVIEW', version: 4 },
        afterJson: { status: 'APPROVED_PUBLISHED', version: 5, reviewedBy: pathologist.fullName },
        correlationId: 'seed-audit-001',
      },
      {
        actorId: adminUser.id,
        actorName: adminUser.fullName,
        actorRole: adminUser.role,
        branchId: ctg.id,
        entityType: 'Invoice',
        entityId: inv4.id,
        action: 'REFUND_ISSUED',
        reason: 'Overcharge adjustment on diagnostic panel bundle',
        beforeJson: { refundedAmount: 0, status: 'PAID' },
        afterJson: { refundedAmount: 350, status: 'PARTIALLY_REFUNDED', receiptNumber: 'RCP-2026-0004' },
        correlationId: 'seed-audit-002',
      },
    ],
  });

  console.log('[seed] CareGrid fictional multi-branch dataset seeded successfully.');
}

main()
  .catch((err) => {
    console.error('[seed] Seed failed:', err);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
