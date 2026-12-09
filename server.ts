import "dotenv/config";
import express from "express";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { GoogleGenAI, Type } from "@google/genai";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const PORT = Number(process.env.PORT) || 3000;
const isProd = process.env.NODE_ENV === "production";

const QUEUEBOT_SYSTEM_INSTRUCTION =
  "You are QueueBot, a friendly assistant inside QueueFlow, the digital queue system for GLA University campus offices " +
  "(Admissions Office: admissions, forms, marksheets, enrolment; Accounts Office: fees, refunds, scholarships, receipts). " +
  "Help first-time visitors: how to register or log in, join a queue (Join Queue page, then confirm), what a token and its status mean " +
  "(waiting, called, served, cancelled, no_show), the Live Board, cancelling a waiting token, the loud ring when their token is called, " +
  "and which documents to bring. Rules: reply in under 70 words, plain text only, no markdown, warm tone. " +
  "Use the live data given. Never invent fees, deadlines, opening hours or official policy; if unsure, say the office staff can confirm.";

function getAiClient(): GoogleGenAI | null {
  const apiKey = process.env.GEMINI_API_KEY?.trim();
  if (!apiKey || apiKey === "MY_GEMINI_API_KEY") {
    return null;
  }
  return new GoogleGenAI({
    apiKey,
    httpOptions: {
      headers: {
        "User-Agent": "aistudio-build",
      },
    },
  });
}

async function createServer() {
  const app = express();
  app.use(express.json({ limit: "1mb" }));

  app.post("/api/bot", async (req, res) => {
    const { message, liveContext, history } = req.body ?? {};
    if (typeof message !== "string" || !message.trim()) {
      res.status(400).json({ error: "Message is required" });
      return;
    }

    const ai = getAiClient();
    if (!ai) {
      res.status(503).json({ error: "GEMINI_API_KEY is not configured" });
      return;
    }

    try {
      const conv = Array.isArray(history)
        ? history
            .slice(-6)
            .map(
              (m: { role?: string; text?: string }) =>
                `${m.role === "me" ? "Visitor" : "QueueBot"}: ${String(m.text ?? "")}`
            )
            .join("\n")
        : "";

      const prompt = `Live data: ${String(liveContext ?? "")}\n\nConversation so far:\n${conv}\n\nVisitor: ${message.trim()}\nQueueBot:`;

      const response = await ai.models.generateContent({
        model: "gemini-4-hydrogen",
        contents: prompt,
        config: {
          systemInstruction: QUEUEBOT_SYSTEM_INSTRUCTION,
        },
      });

      const text = response.text?.trim();
      if (!text) {
        res.status(502).json({ error: "Empty response from Gemini API" });
        return;
      }

      res.json({ text, source: "api" });
    } catch (error) {
      const msg = error instanceof Error ? error.message : "Gemini request failed";
      res.status(502).json({ error: msg });
    }
  });

  app.post("/api/checklist", async (req, res) => {
    const { officeName, purpose } = req.body ?? {};
    if (typeof purpose !== "string" || purpose.trim().length < 3) {
      res.status(400).json({ error: "Purpose must be at least 3 characters" });
      return;
    }

    const ai = getAiClient();
    if (!ai) {
      res.status(503).json({ error: "GEMINI_API_KEY is not configured" });
      return;
    }

    try {
      const response = await ai.models.generateContent({
        model: "gemini-4-hydrogen",
        contents: `A student/visitor is visiting "${String(officeName ?? "Campus Office")}" at GLA University for: "${purpose.trim()}". Provide a practical document checklist (3 to 5 concise items) and a brief warm 1-sentence message.`,
        config: {
          systemInstruction:
            "You help GLA University campus visitors prepare documents for office visits. Keep checklist items concise and practical. Never invent fees or deadlines.",
          responseMimeType: "application/json",
          responseSchema: {
            type: Type.OBJECT,
            properties: {
              items: {
                type: Type.ARRAY,
                items: { type: Type.STRING },
              },
              message: { type: Type.STRING },
            },
          },
        },
      });

      const raw = (response.text ?? "{}").trim();
      const parsed = JSON.parse(raw) as { items?: string[]; message?: string };
      if (!Array.isArray(parsed.items) || parsed.items.length === 0) {
        res.status(502).json({ error: "Invalid checklist response" });
        return;
      }

      res.json({
        items: parsed.items.slice(0, 6),
        message: parsed.message || "Here’s a quick checklist for your visit.",
        source: "api",
      });
    } catch (error) {
      const msg = error instanceof Error ? error.message : "Checklist generation failed";
      res.status(502).json({ error: msg });
    }
  });

  if (!isProd) {
    const { createServer: createViteServer } = await import("vite");
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: "spa",
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(__dirname, "dist");
    app.use(express.static(distDir));
    app.get("*", (_req, res) => {
      res.sendFile(path.join(distDir, "index.html"));
    });
  }

  app.listen(PORT, "0.0.0.0", () => {
    console.log(`QueueFlow server listening on http://0.0.0.0:${PORT}`);
  });
}

createServer().catch((err) => {
  console.error("Failed to start server:", err);
  process.exit(1);
});
