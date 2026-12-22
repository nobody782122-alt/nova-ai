import express from "express";
import { GoogleGenAI } from "@google/genai";
import path from "node:path";
import { fileURLToPath } from "node:url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const app = express();
const PORT = process.env.PORT || 3000;

app.use(express.json({ limit: "8mb" }));
app.use(express.static(path.join(__dirname, "public")));

const apiKey = process.env.GEMINI_API_KEY;
const ai = apiKey ? new GoogleGenAI({ apiKey }) : null;

// Small in-memory per-IP limit to reduce accidental abuse.
// For a public launch, use a persistent rate limiter and authentication.
const usage = new Map();
function rateLimit(req, res, next) {
  const key = req.ip;
  const now = Date.now();
  const recent = (usage.get(key) || []).filter(t => now - t < 60_000);
  if (recent.length >= 20) return res.status(429).json({ error: "Too many requests. Please wait a minute." });
  recent.push(now);
  usage.set(key, recent);
  next();
}

app.post("/api/chat", rateLimit, async (req, res) => {
  if (!ai) return res.status(500).json({ error: "Server is missing GEMINI_API_KEY. Add it to your hosting environment." });

  try {
    const { messages } = req.body || {};
    if (!Array.isArray(messages) || messages.length === 0 || messages.length > 30) {
      return res.status(400).json({ error: "Please send a valid conversation (up to 30 messages)." });
    }

    const contents = messages.map((m) => {
      const role = m.role === "assistant" ? "model" : "user";
      const parts = [];
      if (typeof m.text === "string" && m.text.trim()) parts.push({ text: m.text.slice(0, 12000) });
      if (m.image && typeof m.image.data === "string" && typeof m.image.mimeType === "string") {
        const allowed = ["image/jpeg", "image/png", "image/webp"];
        if (!allowed.includes(m.image.mimeType)) throw new Error("Only JPG, PNG and WebP images are supported.");
        const raw = m.image.data.replace(/^data:[^,]+,/, "");
        if (raw.length > 5_500_000) throw new Error("Image is too large. Please choose an image under 4 MB.");
        parts.push({ inlineData: { mimeType: m.image.mimeType, data: raw } });
      }
      return { role, parts };
    }).filter(m => m.parts.length);

    if (!contents.length) return res.status(400).json({ error: "Please enter a message." });

    const stream = await ai.models.generateContentStream({
      model: "gemini-2.5-flash",
      contents,
      config: {
        systemInstruction: "You are NOVA, a helpful, friendly AI assistant. Give clear, accurate answers. Adapt explanations to the user's level. If you are unsure, say so."
      }
    });

    res.setHeader("Content-Type", "text/plain; charset=utf-8");
    res.setHeader("Cache-Control", "no-cache, no-transform");
    res.setHeader("X-Content-Type-Options", "nosniff");
    res.setHeader("Transfer-Encoding", "chunked");

    for await (const chunk of stream) {
      if (res.destroyed) break;
      if (chunk.text) res.write(chunk.text);
    }
    res.end();
  } catch (error) {
    console.error("Gemini request failed:", error);
    if (!res.headersSent) res.status(500).json({ error: error.message || "Gemini request failed." });
    else res.end();
  }
});

app.get("/api/health", (_req, res) => res.json({ ok: true, configured: Boolean(apiKey) }));

app.listen(PORT, () => console.log(`NOVA AI running on http://localhost:${PORT}`));
