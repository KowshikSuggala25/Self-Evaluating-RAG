const { initializeApp } = require("firebase-admin/app");
const { getAuth } = require("firebase-admin/auth");
initializeApp();
const { onRequest } = require("firebase-functions/v2/https");
const { defineSecret } = require("firebase-functions/params");

const GEMINI_API_KEY = defineSecret("GEMINI_API_KEY");

exports.geminiProxy = onRequest(
  {
    cors: false,
    maxInstances: 5,
    secrets: [GEMINI_API_KEY],
    invoker: "public",
    timeoutSeconds: 120,
  },
  async (req, res) => {
    if (req.method === "OPTIONS") {
      res.status(204).send("");
      return;
    }

    if (req.method !== "POST") {
      res.status(405).json({ error: "Method Not Allowed" });
      return;
    }

    const token = /^Bearer (.+)$/.exec(req.get("authorization") || "")?.[1];
    if (!token) return res.status(401).json({ error: "Sign in required" });
    try {
      await getAuth().verifyIdToken(token);
    } catch {
      return res.status(401).json({ error: "Invalid session" });
    }
    const apiKey = GEMINI_API_KEY.value();
    if (!apiKey) {
      res
        .status(500)
        .json({
          error: "GEMINI_API_KEY is not configured in Cloud Functions.",
        });
      return;
    }

    const { model, contents, config } = req.body || {};
    if (
      model !== "gemini-2.5-flash" ||
      !contents ||
      !config ||
      (config.maxOutputTokens !== undefined &&
        (!Number.isInteger(config.maxOutputTokens) ||
          config.maxOutputTokens < 1 ||
          config.maxOutputTokens > 2048)) ||
      Object.keys(config).some(
        (k) =>
          ![
            "temperature",
            "maxOutputTokens",
            "responseMimeType",
            "responseSchema",
            "systemInstruction",
          ].includes(k),
      )
    ) {
      res.status(400).json({ error: "Invalid model or request parameters" });
      return;
    }

    const endpoint = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent`;

    try {
      const { requestBody } = await import("./geminiRequest.mjs");
      const upstream = await fetch(endpoint, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "x-goog-api-key": apiKey,
        },
        signal: AbortSignal.timeout(28000),
        body: JSON.stringify(requestBody(contents, config)),
      });

      const data = await upstream.json().catch(() => ({}));
      if (!upstream.ok) {
        res
          .status(upstream.status)
          .json({ error: data?.error || data || "Gemini upstream error" });
        return;
      }

      res.status(200).json(data);
    } catch (error) {
      const message = "Gemini proxy request failed";
      res.status(500).json({ error: message || "Unexpected proxy error" });
    }
  },
);
