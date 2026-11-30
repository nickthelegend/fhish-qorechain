// MIT · Copyright (c) 2026 Nivesh Gajengi
// Loaded only into the local audit service worker. Observe actual HTTP messages at the server boundary.
import http from "node:http";
import fs from "node:fs";
import path from "node:path";
import { scanner } from "./scan.mjs";
const dir = process.env.FHISH_PRIVACY_CAPTURE;
if (dir && process.argv[1]?.endsWith("/service-worker.mjs")) {
  let role;
  process.once("message", (m) => {
    role = m.role;
  });
  const s = scanner(), routes = {}, inputSchemas = {};
  const emit = http.Server.prototype.emit;
  const output = () => {
    if (role) {
      fs.writeFileSync(
        path.join(dir, role + ".json"),
        JSON.stringify({ routes, inputSchemas, ...s.result() }),
      );
    }
  };
  http.Server.prototype.emit = function (event, ...args) {
    if (event === "request") {
      const [req, res] = args, route = req.url.split("/").slice(0, 2).join("/");
      routes[req.method + " " + route] = (routes[req.method + " " + route] ?? 0) + 1;
      s.scan("HTTP headers", route, [req.method, req.url, req.rawHeaders]);
      const incoming = [], outgoing = [];
      // Observe the stream as its real consumer pulls chunks, without switching it into flowing mode.
      const push = req.push;
      req.push = function (data, ...rest) {
        if (data) incoming.push(Buffer.from(data));
        return push.call(this, data, ...rest);
      };
      const write = res.write, end = res.end;
      res.write = function (data, ...rest) {
        outgoing.push(Buffer.from(data));
        return write.call(this, data, ...rest);
      };
      res.end = function (data, ...rest) {
        if (data && typeof data !== "function") outgoing.push(Buffer.from(data));
        const body = Buffer.concat(incoming);
        if (route === "/input" && req.method === "POST") {
          let schema = "unreadable";
          try {
            const parsed = JSON.parse(body);
            schema = Object.keys(parsed).sort().join(",") + ";type=" + String(parsed.ty);
          } catch {}
          inputSchemas[schema] = (inputSchemas[schema] ?? 0) + 1;
        }
        s.scan("HTTP request", route, body);
        s.scan("HTTP response", route, Buffer.concat(outgoing));
        s.scan("HTTP headers", route, [res.statusCode, res.getHeaders()]);
        output();
        return end.call(this, data, ...rest);
      };
    }
    return emit.call(this, event, ...args);
  };
  for (const stream of [process.stdout, process.stderr]) {
    const write = stream.write;
    stream.write = function (chunk, ...rest) {
      s.scan("service stdio", role ?? "startup", Buffer.from(chunk));
      output();
      return write.call(this, chunk, ...rest);
    };
  }
}
