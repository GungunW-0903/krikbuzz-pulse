import 'dotenv/config';
import { prisma } from '../src/lib/prisma.js';
import { hashPassword } from '../src/lib/auth.js';
import { env } from '../src/config/env.js';
import { ensureDemoMatchExists } from '../src/services/matchService.js';

async function main() {
  console.log('Seeding Krikbuzz Pulse database...');

  await ensureDemoMatchExists(env.MAX_OVERS_PER_INNINGS);

  const adminHash = await hashPassword(env.ADMIN_PASSWORD);
  await prisma.user.upsert({
    where: { email: env.ADMIN_EMAIL.toLowerCase() },
    update: { role: 'admin', name: env.ADMIN_NAME, passwordHash: adminHash },
    create: {
      email: env.ADMIN_EMAIL.toLowerCase(),
      name: env.ADMIN_NAME,
      passwordHash: adminHash,
      role: 'admin',
    },
  });

  const fanHash = await hashPassword(env.DEMO_FAN_PASSWORD);
  await prisma.user.upsert({
    where: { email: env.DEMO_FAN_EMAIL.toLowerCase() },
    update: { name: env.DEMO_FAN_NAME, passwordHash: fanHash },
    create: {
      email: env.DEMO_FAN_EMAIL.toLowerCase(),
      name: env.DEMO_FAN_NAME,
      passwordHash: fanHash,
      role: 'fan',
    },
  });

  console.log('Seed complete:');
  console.log(`  - Always-live match id: demo`);
  console.log(`  - Admin login: ${env.ADMIN_EMAIL} (password from ADMIN_PASSWORD env)`);
  console.log(`  - Fan login:   ${env.DEMO_FAN_EMAIL} (password from DEMO_FAN_PASSWORD env)`);
}

main()
  .catch((e) => {
    console.error(e);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
