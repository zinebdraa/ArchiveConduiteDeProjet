import express from "express";
import sqlite3 from "sqlite3";
import { pipeline } from "@xenova/transformers";

const router = express.Router();
const db = new sqlite3.Database("archive.db"); // adjust your path if needed

let embedder;

// Load model once
(async () => {
  embedder = await pipeline("feature-extraction", "Xenova/all-MiniLM-L6-v2");
})();

// Helper to get embeddings
async function getEmbedding(text) {
  const output = await embedder(text, { pooling: "mean", normalize: true });
  return output.data;
}

// Cosine similarity
function cosineSimilarity(a, b) {
  const dot = a.reduce((sum, val, i) => sum + val * b[i], 0);
  const magA = Math.sqrt(a.reduce((sum, val) => sum + val * val, 0));
  const magB = Math.sqrt(b.reduce((sum, val) => sum + val * val, 0));
  return dot / (magA * magB);
}

// Search route
router.post("/", async (req, res) => {
  const { query } = req.body;
  if (!query) return res.status(400).json({ error: "Missing query" });

  try {
    const queryEmbedding = await getEmbedding(query);

    db.all("SELECT id, title, description FROM documents", async (err, rows) => {
      if (err) return res.status(500).json({ error: err.message });

      const results = [];
      for (const row of rows) {
        const docEmbedding = await getEmbedding(row.description);
        const score = cosineSimilarity(queryEmbedding, docEmbedding);
        results.push({ ...row, score });
      }

      results.sort((a, b) => b.score - a.score);
      res.json(results.slice(0, 5)); // top 5 matches
    });
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: "Internal server error" });
  }
});

export default router;
