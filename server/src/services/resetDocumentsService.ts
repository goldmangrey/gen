import fs from "node:fs";
import path from "node:path";
import { db } from "../db/client.js";
import { PDF_DIR } from "../utils/paths.js";

function deletePdfFiles(): void {
  if (!fs.existsSync(PDF_DIR)) {
    return;
  }

  const entries = fs.readdirSync(PDF_DIR);
  for (const entry of entries) {
    const fullPath = path.join(PDF_DIR, entry);
    if (fs.statSync(fullPath).isFile() && entry.toLowerCase().endsWith(".pdf")) {
      fs.unlinkSync(fullPath);
    }
  }
}

export function resetDocuments(): void {
  db.exec("BEGIN");
  try {
    db.exec("DELETE FROM document_user_status;");
    db.exec("DELETE FROM document_device_status;");
    db.exec("DELETE FROM sync_selections;");
    db.exec("DELETE FROM documents;");
    db.exec("COMMIT");
  } catch (error) {
    db.exec("ROLLBACK");
    throw error;
  }

  deletePdfFiles();
}
