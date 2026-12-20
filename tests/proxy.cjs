const assert = require("node:assert/strict");
const http = require("node:http");
if (
  process.env.FIREBASE_AUTH_EMULATOR_HOST !== "127.0.0.1:9099" ||
  process.env.GCLOUD_PROJECT !== "demo-rag"
)
  throw new Error("Run with demo-rag emulators only");
process.env.GEMINI_API_KEY = "synthetic-key";
const { geminiProxy } = require("../functions/index.js");
const server = http.createServer((req, res) => {
  req.get = (name) => req.headers[name];
  res.status = (code) => {
    res.statusCode = code;
    return res;
  };
  res.json = (obj) => res.end(JSON.stringify(obj));
  res.send = (data) => res.end(data);
  let body = "";
  req.on("data", (d) => (body += d));
  req.on("end", () => {
    req.body = JSON.parse(body || "{}");
    geminiProxy(req, res);
  });
});
const request = global.fetch;
async function run() {
  const signup = await request(
    "http://127.0.0.1:9099/identitytoolkit.googleapis.com/v1/accounts:signUp?key=fake",
    {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ returnSecureToken: true }),
    },
  );
  const { idToken } = await signup.json();
  assert.ok(idToken);
  const payload = {
    model: "gemini-2.5-flash",
    contents: "question",
    config: { temperature: 0 },
  };
  const send = (token, body = payload) =>
    request("http://127.0.0.1:" + server.address().port, {
      method: "POST",
      headers: token ? { Authorization: "Bearer " + token } : {},
      body: JSON.stringify(body),
    });
  let calls = 0;
  global.fetch = async (url, init) => {
    calls++;
    assert.equal(init.headers["x-goog-api-key"], "synthetic-key");
    assert.equal(JSON.parse(init.body).contents[0].parts[0].text, "question");
    return Response.json({ candidates: [] });
  };
  assert.equal((await send()).status, 401);
  assert.equal((await send("invalid")).status, 401);
  assert.equal(
    (await send(idToken, { ...payload, model: "other" })).status,
    400,
  );
  assert.equal((await send(idToken)).status, 200);
  assert.equal(calls, 1);
  console.log(
    "Proxy checks passed: session required, invalid token, model restriction, mocked generation.",
  );
}
server.listen(0, "127.0.0.1", () =>
  run()
    .catch((e) => {
      console.error(e);
      process.exitCode = 1;
    })
    .finally(() => {
      global.fetch = request;
      server.close();
    }),
);
