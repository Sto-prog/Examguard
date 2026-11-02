import { PrismaClient, Role, AccountStatus } from '@prisma/client';
import * as bcrypt from 'bcrypt';

const prisma = new PrismaClient();

async function main() {
  const institutionName = process.env.SEED_INSTITUTION_NAME || 'ExamGuard Institution';
  const institutionSlug = process.env.INSTITUTION_SLUG || 'examguard-institution';
  const adminEmail = (process.env.SEED_ADMIN_EMAIL || 'admin@example.edu').toLowerCase();
  const adminPassword = process.env.SEED_ADMIN_PASSWORD;
  if (!adminPassword || adminPassword.length < 12) {
    throw new Error('Set SEED_ADMIN_PASSWORD to a unique password of at least 12 characters in backend/.env before seeding.');
  }
  const institution = await prisma.institution.upsert({
    where: { slug: institutionSlug },
    update: { name: institutionName, isActive: true, emailDomain: process.env.SEED_INSTITUTION_EMAIL_DOMAIN || null },
    create: { name: institutionName, slug: institutionSlug, emailDomain: process.env.SEED_INSTITUTION_EMAIL_DOMAIN || null },
  });
  const passwordHash = await bcrypt.hash(adminPassword, 12);
  await prisma.user.upsert({
    where: { email: adminEmail },
    update: { fullName: 'Institution Administrator', passwordHash, role: Role.ADMIN, status: AccountStatus.ACTIVE, institutionId: institution.id },
    create: { institutionId: institution.id, email: adminEmail, fullName: 'Institution Administrator', passwordHash, role: Role.ADMIN, status: AccountStatus.ACTIVE },
  });
  console.log(`Institution ready: ${institution.name} (${institution.slug})`);
  console.log(`Administrator ready: ${adminEmail}`);
}

main().catch((error) => { console.error(error); process.exitCode = 1; }).finally(async () => prisma.$disconnect());
