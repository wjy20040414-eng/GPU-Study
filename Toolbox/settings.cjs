'use strict';
const trial9 = process.argv.includes('--trial-9b');
// The DSH NEXT provider is configured against this fixed loopback address.
module.exports = Object.freeze({
  host: '127.0.0.1',
  port: 18792,
  embeddingPort: 18793,
  upstream: 'http://127.0.0.1:18791',
  model: trial9 ? 'qwen3.5-9b-local' : 'qwen3.5-4b-local',
  trial9,
  id: 'qwen-course-tools',
  version: 'gpu-dsh-1',
  context: 32768,
  maxQuestion: 7500,
  maxBody: 24 * 1024 * 1024,
  tokens: trial9 ? 256 : 384,
  extendedTokens: trial9 ? 512 : 768,
  deadlineMs: trial9 ? 90000 : 105000,
  blind: process.argv.includes('--blind') || process.env.GPU_STUDY_BLIND==='1',
  revision: 'merged-05',
});
