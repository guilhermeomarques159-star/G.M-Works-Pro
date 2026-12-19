import fs from 'node:fs';
import path from 'node:path';

const standaloneDir = path.join(process.cwd(), '.next', 'standalone');
if (!fs.existsSync(standaloneDir)) {
  process.exit(0);
}

const staticSrc = path.join(process.cwd(), '.next', 'static');
const staticDest = path.join(standaloneDir, '.next', 'static');
if (fs.existsSync(staticSrc)) {
  fs.cpSync(staticSrc, staticDest, { recursive: true, force: true });
}

const publicSrc = path.join(process.cwd(), 'public');
const publicDest = path.join(standaloneDir, 'public');
if (fs.existsSync(publicSrc)) {
  fs.cpSync(publicSrc, publicDest, { recursive: true, force: true });
}

const serverFile = path.join(standaloneDir, 'server.js');
if (fs.existsSync(serverFile)) {
  const original = fs.readFileSync(serverFile, 'utf8');
  // Cloud Run / Docker may set HOSTNAME to the container ID, which causes getaddrinfo ENOTFOUND.
  // Always bind 0.0.0.0 so the server listens on the PORT provided by Cloud Run.
  const patched = original.replace(
    /const hostname = process\.env\.HOSTNAME \|\| ['"]0\.0\.0\.0['"]/,
    "const hostname = '0.0.0.0'"
  );
  if (patched !== original) {
    fs.writeFileSync(serverFile, patched, 'utf8');
  }
}
