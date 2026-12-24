#!/usr/bin/env node
// Runs the true `file://` zero-HTTP-server v7 screenshot capturer & pixel/console auditor (`tools/verify-file-proto.mjs`).
// Strictly never starts any HTTP server and never touches port 8010.

import { runFileProtoVerification } from './verify-file-proto.mjs';

runFileProtoVerification().catch((err) => {
  console.error(err);
  process.exitCode = 1;
});
