import bcrypt from "bcryptjs";
import { PrismaClient } from "@prisma/client";
import { env } from "../src/config/env";

const prisma = new PrismaClient();

async function seedAdmin() {
  const email = env.ADMIN_SEED_EMAIL;
  const password = env.ADMIN_SEED_PASSWORD;

  const existing = await prisma.admin.findUnique({ where: { email } });
  if (existing) {
    console.log(`✓ admin already exists: ${email}`);
    return;
  }

  const passwordHash = await bcrypt.hash(password, 12);
  const admin = await prisma.admin.create({
    data: {
      email,
      passwordHash,
      name: "Motorola Admin",
    },
  });

  console.log("✓ seeded admin");
  console.log(`  email:    ${admin.email}`);
  console.log(`  password: ${password}    (change after first login)`);
}

async function main() {
  await seedAdmin();
}

main()
  .catch((err) => {
    console.error("seed failed:", err);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
