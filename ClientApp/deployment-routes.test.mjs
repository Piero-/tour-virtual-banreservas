import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

for (const config of ["../vercel.json", "./vercel.json"]) {
  test(`${config}: Wrapped editor and public deep links reach the React entry point`, () => {
    const { rewrites } = JSON.parse(readFileSync(new URL(config, import.meta.url), "utf8"));
    for (const category of ["a", "c"]) {
      for (const source of [`/tour-${category}/wrapped`, `/tour-${category}/wrapped/:path*`]) {
        assert.ok(rewrites.some(rule => rule.source === source && rule.destination === "/"), source);
      }
    }
    assert.equal(rewrites.find(rule => rule.source === "/api/(.*)")?.destination,
      "https://tour-virtual-banreservas-api.onrender.com/api/$1");
  });
}
