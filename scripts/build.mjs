import { execSync } from "node:child_process";

function run(cmd) {
  execSync(cmd, { stdio: "inherit" });
}

run("npx prisma generate");

const dbUrl = process.env.DATABASE_URL || "";
if (
  process.env.VERCEL &&
  (dbUrl.startsWith("postgres://") || dbUrl.startsWith("postgresql://"))
) {
  console.log("[build] Pushing Prisma schema to PostgreSQL...");
  run("npx prisma db push --skip-generate");
} else {
  console.log("[build] Skipping prisma db push (not a Vercel Postgres build).");
}

run("npx next build");
