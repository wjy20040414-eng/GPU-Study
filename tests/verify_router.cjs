'use strict';
const { solve } = require('../Toolbox/router.cjs'),
  a = require('node:assert/strict');
const tests = [
  [
    'An SM can take up to 2048 threads and up to 3 thread blocks. Which of these block configurations gives the largest number of threads?\nA. 256 threads per block\nB. 512 threads per block\nC. 1024 threads per block',
    'C',
  ],
  ['For a 20-SM GPU with 3 blocks/SM, how many blocks constitute one wave?\nA. 30\nB. 50\nC. 60', 'C'],
  [
    'Tiled single-precision matrix multiplication, tile size is 16x16, burst size of 32 bytes. How many bursts load one input tile? Aligned contiguous rows.\nA. 8\nB. 32\nC. 128',
    'B',
  ],
  [
    'Assume a picture with 120 pixels in the x direction and 32 pixels in the y direction. Minimal grid of 16x16-thread blocks. Boundary check. How many warps will have divergence?\nA. 2*8\nB. 7*8\nC. 8*8',
    'A',
  ],
  [
    'A 1D input with a mask of odd length m, stride 1, zero padding. How many halo cells are required in total?\nA. m\nB. m-1\nC. m+1',
    'B',
  ],
  [
    'A block of 32 by 32 threads with 32 lanes per warp, 32 banks. __shared__ float scratch[32][33]; scratch[threadIdx.x][threadIdx.y]=0; Which arrays suffer from bank conflicts?\nA. scratch\nB. global',
    null,
  ],
  [
    'A block of 32 by 32 threads with 32 lanes per warp, 32 banks. __shared__ float scratch[32][32]; scratch[threadIdx.x][threadIdx.y]=0; Which arrays suffer from bank conflicts?\nA. scratch\nB. global',
    'A',
  ],
  [
    'A kernel is launched with 350 blocks. Each block has a shared memory variable. How many versions are created during the lifetime of the kernel?\nA. 35\nB. 350\nC. 1',
    'B',
  ],
  ['What is the maximum number of resident warps on this machine?', null],
  [
    'An SM can take up to 1024 threads and up to 2 thread blocks. Which of the following block configurations allows the largest number of threads?\nA. 512 thread per block\nB. 1024 thread per block',
    null,
  ],
  [
    'A 1D input of length 33, convolution mask width 5, same output. Skip padding. How many multiplications?',
    '159',
  ],
];
for (const [s, k] of tests) {
  const o = solve(s);
  a.equal(o && (o.choice || o.value), k, s);
}
console.log('router controls', tests.length, 'OK');
