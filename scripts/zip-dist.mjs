// Packs the built app (dist/) into TeachDesk-site.zip for Netlify.
// Uses Windows' own tar.exe (bsdtar), which writes real zip files with "assets/…" style paths.
// (Git Bash's tar would write a tar file instead, and PowerShell's Compress-Archive uses "assets\…".)
import { execFileSync } from 'node:child_process';
import { existsSync, readdirSync, rmSync } from 'node:fs';
import { join } from 'node:path';

const out = 'TeachDesk-site.zip';
if (existsSync(out)) rmSync(out);
const winTar = join(process.env.SystemRoot || 'C:\\Windows', 'System32', 'tar.exe');
const tar = process.platform === 'win32' && existsSync(winTar) ? winTar : 'bsdtar';
execFileSync(tar, ['-a', '-c', '-f', join('..', out), ...readdirSync('dist')], { cwd: 'dist', stdio: 'inherit' });
console.log(`Created ${out}: drop it on your Netlify site's Deploys page.`);
