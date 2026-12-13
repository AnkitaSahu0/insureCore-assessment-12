import fs from "fs";
import path from "path";
import { fileURLToPath } from "url";
import { closeDb, execRawSql } from "./client.js";
import { logger } from "../lib/logger.js";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const repoMigrationsDir = path.resolve(__dirname, "../../../../database/migrations");
const localSchemaFile = path.resolve(__dirname, "./001_init.sql");

export async function runMigrations() {
  if (fs.existsSync(repoMigrationsDir)) {
    const files = fs
      .readdirSync(repoMigrationsDir)
      .filter((f) => f.endsWith(".sql"))
      .sort();

    for (const file of files) {
      const sql = fs.readFileSync(path.join(repoMigrationsDir, file), "utf8");
      await execRawSql(sql);
      logger.info("Applied migration", { file });
    }
    return;
  }

  if (fs.existsSync(localSchemaFile)) {
    const sql = fs.readFileSync(localSchemaFile, "utf8");
    await execRawSql(sql);
    logger.info("Applied bundled migration", { file: "001_init.sql" });
  }
}

if (process.argv[1]?.includes("migrate")) {
  runMigrations()
    .then(async () => {
      await closeDb();
      process.exit(0);
    })
    .catch(async (err) => {
      logger.error("Migration failed", { error: String(err) });
      await closeDb();
      process.exit(1);
    });
}
