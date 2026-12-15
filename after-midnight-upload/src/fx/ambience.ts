/**
 * 환경음 — 오디오 파일 없이 WebAudio 로 합성 (빗소리·천둥·형광등 웅웅거림·심장박동).
 * 브라우저 정책상 사용자 클릭 이후에만 소리가 납니다.
 */
type Listener = (muted: boolean) => void;

class Ambience {
  private ctx: AudioContext | null = null;
  private master: GainNode | null = null;
  private rainGain: GainNode | null = null;
  private humGain: GainNode | null = null;
  private listeners = new Set<Listener>();
  muted = localStorage.getItem('am-muted') === '1';

  /** 첫 사용자 입력에서 호출 */
  unlock() {
    if (this.ctx) {
      if (this.ctx.state === 'suspended') void this.ctx.resume();
      return;
    }
    const AC = window.AudioContext ?? (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    if (!AC) return;
    const ctx = new AC();
    this.ctx = ctx;
    this.master = ctx.createGain();
    this.master.gain.value = this.muted ? 0 : 0.8;
    this.master.connect(ctx.destination);

    // 빗소리: 핑크 노이즈 → 대역 통과
    const rain = ctx.createBufferSource();
    rain.buffer = this.noise(4, 'pink');
    rain.loop = true;
    const lp = ctx.createBiquadFilter();
    lp.type = 'lowpass';
    lp.frequency.value = 2600;
    const hp = ctx.createBiquadFilter();
    hp.type = 'highpass';
    hp.frequency.value = 300;
    this.rainGain = ctx.createGain();
    this.rainGain.gain.value = 0.22;
    rain.connect(hp).connect(lp).connect(this.rainGain).connect(this.master);
    rain.start();

    // 형광등 웅웅거림 (기본 꺼짐)
    const hum = ctx.createOscillator();
    hum.type = 'sawtooth';
    hum.frequency.value = 60;
    const humLp = ctx.createBiquadFilter();
    humLp.type = 'lowpass';
    humLp.frequency.value = 180;
    this.humGain = ctx.createGain();
    this.humGain.gain.value = 0;
    hum.connect(humLp).connect(this.humGain).connect(this.master);
    hum.start();
  }

  private noise(seconds: number, color: 'pink' | 'brown') {
    const ctx = this.ctx!;
    const buf = ctx.createBuffer(1, ctx.sampleRate * seconds, ctx.sampleRate);
    const d = buf.getChannelData(0);
    let b0 = 0, b1 = 0, b2 = 0, last = 0;
    for (let i = 0; i < d.length; i++) {
      const w = Math.random() * 2 - 1;
      if (color === 'pink') {
        b0 = 0.997 * b0 + w * 0.029591;
        b1 = 0.985 * b1 + w * 0.032534;
        b2 = 0.95 * b2 + w * 0.048056;
        d[i] = (b0 + b1 + b2 + w * 0.05) * 1.6;
      } else {
        last = (last + 0.02 * w) / 1.02;
        d[i] = last * 3.5;
      }
    }
    return buf;
  }

  thunder(intensity = 1) {
    const ctx = this.ctx;
    if (!ctx || !this.master) return;
    const src = ctx.createBufferSource();
    src.buffer = this.noise(3, 'brown');
    const lp = ctx.createBiquadFilter();
    lp.type = 'lowpass';
    lp.frequency.value = 260;
    const g = ctx.createGain();
    const t = ctx.currentTime + 0.15 + Math.random() * 0.4; // 번개 후 약간 늦게
    g.gain.setValueAtTime(0, ctx.currentTime);
    g.gain.linearRampToValueAtTime(0.9 * intensity, t + 0.08);
    g.gain.exponentialRampToValueAtTime(0.001, t + 2.6);
    src.connect(lp).connect(g).connect(this.master);
    src.start();
  }

  setRain(level: number) {
    if (this.rainGain && this.ctx) this.rainGain.gain.setTargetAtTime(level, this.ctx.currentTime, 0.6);
  }

  setHum(on: boolean) {
    if (this.humGain && this.ctx) this.humGain.gain.setTargetAtTime(on ? 0.03 : 0, this.ctx.currentTime, 0.05);
  }

  /** 짧은 UI 효과음 */
  blip(kind: 'select' | 'confirm' | 'join' | 'error' = 'select') {
    const ctx = this.ctx;
    if (!ctx || !this.master) return;
    const o = ctx.createOscillator();
    const g = ctx.createGain();
    const f = { select: 520, confirm: 780, join: 392, error: 140 }[kind];
    o.type = kind === 'error' ? 'sawtooth' : 'square';
    o.frequency.setValueAtTime(f, ctx.currentTime);
    if (kind === 'join') o.frequency.setValueAtTime(f * 1.5, ctx.currentTime + 0.09);
    g.gain.setValueAtTime(0.06, ctx.currentTime);
    g.gain.exponentialRampToValueAtTime(0.0001, ctx.currentTime + (kind === 'join' ? 0.25 : 0.09));
    o.connect(g).connect(this.master);
    o.start();
    o.stop(ctx.currentTime + 0.3);
  }

  toggleMute() {
    this.muted = !this.muted;
    localStorage.setItem('am-muted', this.muted ? '1' : '0');
    if (this.master && this.ctx) this.master.gain.setTargetAtTime(this.muted ? 0 : 0.8, this.ctx.currentTime, 0.1);
    this.listeners.forEach((l) => l(this.muted));
  }

  subscribe(l: Listener) {
    this.listeners.add(l);
    return () => void this.listeners.delete(l);
  }
}

export const ambience = new Ambience();
