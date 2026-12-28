'use strict';
const C = require('../Toolbox/calculator.cjs'),
  a = require('node:assert/strict');
let cases = 0;
function eq(ans, expect, why = '') {
  a.deepEqual(ans, expect, why || undefined);
  cases++;
}
for (let h of [1, 4, 7, 16, 31, 42, 57])
  for (let w of [2, 8, 17, 19, 42, 63])
    for (let [bx, by] of [
      [8, 2],
      [16, 16],
      [32, 8],
      [12, 6],
      [20, 7],
    ])
      for (let warp of [8, 16, 32]) {
        let all = 0,
          mixed = 0,
          invalid = 0,
          threads = 0;
        for (let y = 0; y < h; y += by)
          for (let x = 0; x < w; x += bx) {
            let groups = [];
            for (let j = 0; j < by; j++)
              for (let i = 0; i < bx; i++) {
                let ok = x + i < w && y + j < h;
                threads++;
                invalid += !ok;
                if ((j * bx + i) % warp === 0) groups.push(new Set());
                groups.at(-1).add(ok);
              }
            all += groups.length;
            mixed += groups.filter((v) => v.size === 2).length;
          }
        let z = C.shape({ w, h, bx, by, warp });
        eq([z.warps, z.mixed, z.invalid, z.threads], [all, mixed, invalid, threads]);
      }
for (let w = 1; w < 45; w += 3)
  for (let h = 1; h < 27; h += 4)
    for (let a of [1, 3, 5, 9])
      for (let b of [1, 3, 7]) {
        let z = C.convolution([h, w], [a, b]),
          full = 0,
          valid = 0;
        for (let i = 0; i < h; i++)
          for (let j = 0; j < w; j++)
            for (let u = i - (a >> 1); u <= i + (a >> 1); u++)
              for (let v = j - (b >> 1); v <= j + (b >> 1); v++) {
                full++;
                if (u >= 0 && v >= 0 && u < h && v < w) valid++;
              }
        eq([z.full, z.valid, z.zeros], [full, valid, full - valid]);
      }
function gcd(a, b) {
  return b ? gcd(b, a % b) : a;
}
for (const banks of [16, 32, 64])
  for (let step = 0; step < 100; step++)
    for (let base of [0, 3, 32]) {
      let r = C.lanes({ w: banks, banks, step, base });
      let sec = new Set();
      for (let i = 0; i < banks; i++)
        for (let b = 0; b < 4; b++) sec.add(Math.floor(((i * step + base) * 4 + b) / 32));
      eq([r.count, r.degree], [sec.size, step ? gcd(step, banks) : 1]);
    }
for (let t of [16, 48, 64, 80, 128, 224, 512, 1024])
  for (let threads of [1024, 1536, 2048])
    for (let perThread of [12, 32, 48, 80])
      for (let perBlock of [0, 128, 5000, 131072]) {
        let res = C.resources({ threads, blocks: 12, regs: 65536, shared: 49152, perThread, perBlock, t });
        let b = 0;
        for (let j = 1; j <= 12; j++)
          if (
            t * j <= threads &&
            t * j * perThread <= 65536 &&
            perBlock * j <= 49152 &&
            Math.ceil(t / 32) * j <= threads / 32
          )
            b = j;
        eq([res.n, res.used], [b, b * perBlock]);
      }
function test(q, value) {
  let r = C.solve(q);
  const got = r ? r.choice || r.value : null;
  eq(got, value, q + ' expected ' + value + ' got ' + got);
}
test(
  'Width 45 height 24 with an 8 x 8 thread block, one thread per pixel. How many warps are launched?',
  '36',
);
test(
  'The image has height 17 and width 17 with a 16 x 16 block. How many warps diverge at a bounds check?',
  '10',
);
test(
  'A full warp of 32 threads reads a column from row-major float buffer[32][40]. Lane i reads buffer[i][1]. What is the bank conflict degree?',
  '8',
);
test(
  'A warp of 32 lanes reads 4-byte floats. Base is 64-byte aligned. Lane i reads x[3*i+1]. How many 32-byte sectors are touched?',
  '12',
);
test(
  'A warp of 32 lanes reads 4-byte floats. Lane i reads x[3*i+1]. How many 32-byte sectors are touched?',
  null,
);
test(
  'A warp of 32 lanes reads 4-byte floats. Base is 64-byte aligned. Lane i reads x[3*i+1]. How many 32-byte sectors are touched?\nA. 8\nB. 10\nC. 12\nD. 13',
  'C',
);
test(
  'A warp of 32 lanes reads 4-byte floats. Base is 64-byte aligned. Lane i reads x[3*i+1]. How many 32-byte sectors are touched?\nA. 12\nB. 12\nC. 13\nD. 14',
  null,
);
test(
  'An image of size 4 x 7 has a centered 3 x 3 convolution mask. Same output size. Skip padding. How many multiplications?',
  '190',
);
test(
  'A 1D input of length 25, convolution mask width 3, same output. Skip padding. How many multiplications?',
  '73',
);
test(
  'A 1D input of length 25, convolution mask width 3, same output, stride 2. Skip padding. How many multiplications?',
  null,
);
test('A 1D input of length 25, convolution mask width 3, same output size. How many multiplications?', null);
test(
  'A 1D input of length 25, convolution mask width 3, same output size. Include padding zeros. How many multiplications?',
  '75',
);
test(
  'A pre-existing SM supports 2048 resident threads, 16 blocks, 64 KiB shared memory, 65536 registers. Kernel has 256 threads per block, 16 KiB shared memory per block, 48 registers per thread. What is the occupancy?\nA. 25%\nB. 50%\nC. 75%\nD. 100%',
  'B',
);
test(
  'An SM has 1024 resident threads and 8 blocks, using 128 threads per block and 64 registers per thread. How many blocks can be resident?',
  null,
);
test(
  'Select all that apply. An SM can host 1024 threads and 4 blocks concurrently. The device permits up to 512 threads per block. Which block sizes allow the largest number of resident threads?\nA. 128\nB. 256\nC. 512\nD. 768',
  'BC',
);
test(
  'A 1D input of length 25, convolution mask width 3, same output. Skip padding. How many multiplications?\nA. 40\nB. 74\nC. 75\nD. 120',
  null,
);
test('What is a warp?', null);
test('输入长度为 15，卷积核宽为 3，同长卷积，跳过补零。求出有效乘法次数。', '43');
test('图像宽为 32，高为 32，线程块为 16 x 16。求出总线程束数。', '32');
test(
  '每个 SM 最多 2048 个线程、16 个块和 64 KiB 共享内存。每块 256 线程，16 KiB 共享内存。求出理论占用率。',
  '50',
);
console.log('PASS', cases);
