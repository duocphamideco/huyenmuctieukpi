/* HUYỀN LIVE — AudioWorklet: micro (44.1/48 kHz) → PCM 16 kHz mono, gửi từng khung 20 ms (320 mẫu).
   Lấy trung bình có mang phần dư (giống Huyền Live trên file tổng) để giọng không bị rè/méo. */
class HuyenLivePCM extends AudioWorkletProcessor {
  constructor() { super(); this.sum = 0; this.weight = 0; this.out = []; this.ratio = sampleRate / 16000; }
  process(inputs) {
    const a = inputs[0] && inputs[0][0];
    if (a) for (let i = 0; i < a.length; i++) {
      let remain = 1;
      while (remain > 1e-8) {
        const take = Math.min(remain, this.ratio - this.weight);
        this.sum += a[i] * take; this.weight += take; remain -= take;
        if (this.weight >= this.ratio - 1e-8) {
          this.out.push(Math.max(-1, Math.min(1, this.sum / this.weight))); this.sum = 0; this.weight = 0;
          if (this.out.length === 320) { const f = new Float32Array(this.out); this.port.postMessage(f, [f.buffer]); this.out = []; }
        }
      }
    }
    return true;
  }
}
registerProcessor('huyen-live-pcm', HuyenLivePCM);
