import { resetDocuments } from "../src/services/resetDocumentsService.js";

try {
  resetDocuments();
  console.log("Documents reset complete.");
} catch (error) {
  console.error("Failed to reset documents.", error);
  process.exitCode = 1;
}
