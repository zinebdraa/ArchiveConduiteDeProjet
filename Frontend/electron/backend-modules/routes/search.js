const express = require("express");
const db = require("../db");
const { pipeline } = require("@xenova/transformers");

const router = express.Router();

let embedder;

// Load model once
(async () => {
  console.log("Loading embedding model...");
  embedder = await pipeline("feature-extraction", "Xenova/all-MiniLM-L6-v2");
  console.log("Model loaded ");
})();

async function getEmbedding(text) {
  const output = await embedder(text, { pooling: "mean", normalize: true });
  return output.data;
}

function cosineSimilarity(a, b) {
  const dot = a.reduce((sum, val, i) => sum + val * b[i], 0);
  const magA = Math.sqrt(a.reduce((sum, val) => sum + val * val, 0));
  const magB = Math.sqrt(b.reduce((sum, val) => sum + val * val, 0));
  return dot / (magA * magB);
}

router.post("/", async (req, res) => {
  const { query } = req.body;
  if (!query) return res.status(400).json({ error: "Query is required" });

  try {
    const queryEmbedding = await getEmbedding(query);

    const rows = db.prepare("SELECT id, title, description FROM documents").all();
    const results = [];

    for (const row of rows) {
      const docEmbedding = await getEmbedding(row.description);
      const score = cosineSimilarity(queryEmbedding, docEmbedding);
      results.push({ ...row, score });
    }

    results.sort((a, b) => b.score - a.score);
    res.json(results.slice(0, 5));
  } catch (err) {
    console.error("Error during search:", err);
    res.status(500).json({ error: "Internal server error" });
  }
});

module.exports = router;
