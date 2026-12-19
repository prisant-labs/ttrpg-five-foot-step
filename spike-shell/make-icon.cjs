const { PNG } = require("pngjs"); const fs = require("fs");
const p = new PNG({ width: 512, height: 512 });
for (let y = 0; y < 512; y++) for (let x = 0; x < 512; x++) { const i = (y * 512 + x) * 4, g = ((x >> 6) + (y >> 6)) & 1; p.data[i] = g ? 40 : 190; p.data[i + 1] = g ? 90 : 150; p.data[i + 2] = g ? 140 : 60; p.data[i + 3] = 255; }
fs.writeFileSync(process.argv[2], PNG.sync.write(p));
