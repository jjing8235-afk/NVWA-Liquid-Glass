// Bake one translucent bevel for all composer themes. Run with Node 22+.
import { writeFile } from 'node:fs/promises';
import { crc32, deflateSync } from 'node:zlib';

// At 3x each end has a 26px radius and 10px for the light to fade out.
// Only the four identical central columns stretch in the browser.
const cap = 108, width = cap * 2 + 4, height = 156;
const bell = x => Math.exp(-x * x);
function bevel(x, y) {
    const side = x < width / 2 ? -1 : 1;
    const end = Math.min(x, width - x) / 3;
    const dx = Math.max(0, 26 - end), dy = y / 3 - 26;
    const radius = Math.hypot(dx, dy), depth = 26 - radius;
    if (depth < 0 || depth > 17) return [0, 0, 0, 0];
    const nx = side * dx / radius, ny = dy / radius;
    const light = .61 * nx - .79 * ny;
    const r = Math.max(0, 36 - end) / 12;
    const arc = Math.min(1, r * r);
    const key = side > 0 ? arc * bell((1 - light) / .127) : 0;
    const bounce = side < 0 ? arc * bell((1 + light) / .25) : 0;
    const band = (center, spread) => bell((depth - center) / spread);
    // Compose premultiplied light, then convert to straight alpha for PNG.
    let red = 0, green = 0, blue = 0, alpha = 0;
    function over(a, R, G, B) {
        red = red * (1 - a) + a * R;
        green = green * (1 - a) + a * G;
        blue = blue * (1 - a) + a * B;
        alpha += a * (1 - alpha);
    }
    over((.065 + light * .038) * band(4.2, 3.9), 43, 34, 50);
    over((.045 + .18 * key) * band(2.7, 4.6), 240, 244, 255);
    over((.025 + .2 * bounce) * band(3.8, 3.4), 255, 222, 183);
    over(.075 * band(.45, .63) + .045 * band(1.5, 1.25), 255, 252, 245);
    over(.75 * key * band(1.85, .72), 255, 255, 253);
    over(.48 * bounce * band(1.35, 1.05), 255, 253, 245);
    over(.085 * Math.max(0, ny) * band(1.2, .8), 244, 243, 255);
    over((.1 + .43 * key + .21 * bounce) * band(.32, .42), 255, 255, 255);
    if (alpha < 1 / 510) return [0, 0, 0, 0];
    return [red / alpha, green / alpha, blue / alpha, 255 * alpha].map(Math.round);
}

// RGBA8 PNG with Sub filtering. No image library needed in the extension.
const stride = 1 + 4 * width, pixels = Buffer.alloc(stride * height);
for (let y = 0; y < height; y++) {
    const start = y * stride;
    pixels[start] = 1;
    for (let x = 0; x < width; x++) pixels.set(bevel(x + .5, y + .5), start + 1 + 4 * x);
    for (let i = start + stride - 1; i > start + 4; i--) pixels[i] -= pixels[i - 4];
}
function uint(value) {
    const bytes = Buffer.alloc(4);
    bytes.writeUInt32BE(value);
    return bytes;
}
function chunk(type, data) {
    const body = Buffer.concat([Buffer.from(type), data]);
    return Buffer.concat([uint(data.length), body, uint(crc32(body))]);
}
const png = Buffer.concat([
    Buffer.from('89504e470d0a1a0a', 'hex'),
    chunk('IHDR', Buffer.concat([uint(width), uint(height), Buffer.from([8, 6, 0, 0, 0])])),
    chunk('IDAT', deflateSync(pixels, {level: 9})), chunk('IEND', Buffer.alloc(0))
]);
await writeFile(new URL('../composer-bevel.png', import.meta.url), png);
console.log('Composer bevel:', png.length, 'bytes');
