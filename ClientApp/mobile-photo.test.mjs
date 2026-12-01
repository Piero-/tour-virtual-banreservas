import assert from "node:assert/strict";
import { test } from "node:test";
import { isSupportedPhoto, photoKind, normalizedSize, normalizeMobilePhoto } from "./src/mobile-photo.js";

test("mobile files accept extensions with empty or generic MIME, not arbitrary image formats", () => {
  for (const name of ["IMG.HEIC", "photo.heif", "android.avif", "camera.jfif", "copy.png", "photo.webp"])
    assert.ok(isSupportedPhoto({ name, type: "application/octet-stream" }));
  for (const type of ["image/jpeg", "image/heif-sequence", "image/gif", "image/avif"])
    assert.ok(isSupportedPhoto({ name: "clipboard", type }));
  for (const name of ["document.pdf", "vector.svg", "raw.dng", "notes.txt"])
    assert.equal(isSupportedPhoto({ name, type: "" }), false);
});

test("format detection uses contents instead of trusting a phone filename", () => {
  const bytes = text => new TextEncoder().encode(text);
  assert.equal(photoKind(new Uint8Array([255,216,255,0])), "jpeg");
  assert.equal(photoKind(new Uint8Array([137,80,78,71,13,10,26,10])), "png");
  assert.equal(photoKind(bytes("RIFF1234WEBP")), "webp");
  assert.equal(photoKind(bytes("GIF89a")), "gif");
  assert.equal(photoKind(bytes("BM1234")), "bmp");
  for (const brand of ["heic", "heix", "mif1", "msf1"])
    assert.equal(photoKind(bytes(`0000ftyp${brand}0000heic`)), "heif");
  assert.equal(photoKind(bytes("0000ftypmif10000avif")), "avif");
  assert.equal(photoKind(bytes("<svg>")), null);
  assert.equal(photoKind(new Uint8Array()), null);
});

test("normalization caps dimensions, preserves aspect and rejects unsafe inputs", async () => {
  assert.deepEqual(normalizedSize(4000,3000), {width:2000,height:1500});
  assert.deepEqual(normalizedSize(1200,1600), {width:1200,height:1600});
  assert.throws(()=>normalizedSize(12000,10000));
  assert.throws(()=>normalizedSize(0,400));
  await assert.rejects(normalizeMobilePhoto(new Blob([])), /40 MB/);
  await assert.rejects(normalizeMobilePhoto(new Blob(["invalid"])), /Formato/);
});
