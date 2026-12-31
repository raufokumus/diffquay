const http = require("node:http");
for (const [port, body] of [[3000, require("./before.json")], [4000, require("./after.json")]]) {
  http.createServer((req, res) => {
    res.setHeader("Content-Type", "application/json");
    res.end(JSON.stringify(body));
  }).listen(port, "127.0.0.1", () => console.log("Demo API on", port));
}
