// Mulberry32, Tommy Ettinger (CC0). 保存加法计数器即可从下一次抽取继续。
export function createRng(seed: number) {
  if (seed !== seed >>> 0) throw new RangeError('随机种子必须是 32 位无符号整数');
  let state = seed >>> 0;
  return {
    get state() {
      return state;
    },
    next() {
      state = (state + 0x6d2b79f5) >>> 0;
      let mixed = Math.imul(state ^ (state >>> 15), state | 1);
      mixed ^= mixed + Math.imul(mixed ^ (mixed >>> 7), mixed | 61);
      return ((mixed ^ (mixed >>> 14)) >>> 0) / 0x100000000;
    },
  };
}
