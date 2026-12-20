// Both the browser client and Firebase proxy use Gemini's REST request shape.
export function requestBody(contents, config = {}) {
  const { systemInstruction, ...generationConfig } = config;
  return {
    contents:
      typeof contents === "string"
        ? [{ parts: [{ text: contents }] }]
        : [contents],
    ...(systemInstruction
      ? { systemInstruction: { parts: [{ text: systemInstruction }] } }
      : {}),
    generationConfig,
  };
}
