#!/usr/bin/env npx tsx
/**
 * Manual fixture generator for optional heavy FFmpeg integration tests (AE_BRIDGE_INTEGRATION=1).
 * Never invoked automatically by `npm test` (zero unconsented renders/transcodes during tests).
 */

import fs from "fs";
import path from "path";
import { execFileSync } from "child_process";

const outDir = path.resolve(process.cwd(), "server/test/fixtures/media");
fs.mkdirSync(outDir, { recursive: true });

function main() {
  const ffmpeg = process.env.AE_BRIDGE_FFMPEG || "ffmpeg";
  const cutsMp4 = path.join(outDir, "cuts_3shots_720p.mp4");
  execFileSync(
    ffmpeg,
    [
      "-y",
      "-f", "lavfi", "-i", "color=c=0x112233:s=1280x720:d=2:r=24",
      "-f", "lavfi", "-i", "testsrc2=s=1280x720:d=2.5:r=24",
      "-f", "lavfi", "-i", "color=c=0x883322:s=1280x720:d=2:r=24",
      "-filter_complex", "[0:v][1:v][2:v]concat=n=3:v=1:a=0[v]",
      "-map", "[v]",
      "-c:v", "libx264", "-pix_fmt", "yuv420p", "-crf", "28",
      cutsMp4
    ],
    { stdio: "inherit" }
  );
  console.log("Generated:", cutsMp4);
}

main();
