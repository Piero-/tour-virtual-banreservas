import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

for (const config of ["../vercel.json", "./vercel.json"]) {
  test(`${config}: Wrapped editor and public deep links reach the React entry point`, () => {
    const { rewrites } = JSON.parse(readFileSync(new URL(config, import.meta.url), "utf8"));
    for (const category of ["a", "c"]) {
      for (const source of [`/tour-${category}/wrapped`, `/tour-${category}/wrapped/:path*`]) {
        assert.ok(rewrites.some(rule => rule.source === source && rule.destination === "/wrapped.html"), source);
      }
    }
    assert.equal(rewrites.find(rule => rule.source === "/api/(.*)")?.destination,
      "https://tour-virtual-banreservas-api.onrender.com/api/$1");
  });
}
test('Wrapped share metadata is present before JavaScript runs',()=>{
 const html=readFileSync(new URL('./wrapped.html',import.meta.url),'utf8');
 assert.ok(html.includes('<meta property="og:title" content="Tour Hoyo 20 WRAPPED"'));
 assert.ok(html.includes('hoyo20-wrapped-share.png'));
 assert.ok(html.includes('content="1200"'));
 assert.ok(html.includes('content="630"'));
 assert.ok(html.includes('summary_large_image'));
});
