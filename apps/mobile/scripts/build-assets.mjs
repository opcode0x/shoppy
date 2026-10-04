import sharp from "sharp";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const assets = join(dirname(fileURLToPath(import.meta.url)), "..", "assets");
await sharp(join(assets, "source", "icon-master.png"))
  .resize(1024, 1024)
  .png()
  .toFile(join(assets, "icon.png"));
await sharp(join(assets, "source", "splash-mark-master.png"))
  .resize(1024, 1024)
  .png()
  .toFile(join(assets, "splash-icon.png"));
