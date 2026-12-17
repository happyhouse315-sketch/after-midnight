/**
 * 응답 속도 측정 도구 (화면에는 아무것도 표시하지 않음)
 * 브라우저 개발자 도구(F12) → Console 에서 `amPerf()` 를 입력하면
 *  - 행동 요청 수, 중앙값, P95 (브라우저에서 잰 왕복 시간)
 *  - 실제 실행 리전 (x-sb-edge-region)
 *  - 서버 내부 단계별 평균 (Server-Timing: auth / load / episode / save / total)
 * 을 표로 보여줍니다. 개선 효과는 이 값과 Supabase 로그로 직접 확인하세요.
 */
interface Sample {
  action: string;
  ms: number;
  region: string | null;
  server: Record<string, number>;
  ok: boolean;
}

const samples: Sample[] = [];
const MAX = 500;

function parseServerTiming(h: string | null | undefined): Record<string, number> {
  const out: Record<string, number> = {};
  for (const part of (h ?? '').split(',')) {
    const m = part.trim().match(/^([\w-]+);dur=([\d.]+)/);
    if (m) out[m[1]] = Number(m[2]);
  }
  return out;
}

export function recordAction(action: string, ms: number, res: Response | undefined, ok: boolean) {
  samples.push({
    action,
    ms: Math.round(ms),
    region: res?.headers.get('x-sb-edge-region') ?? null,
    server: parseServerTiming(res?.headers.get('server-timing')),
    ok,
  });
  if (samples.length > MAX) samples.shift();
}

const pct = (arr: number[], p: number) => {
  if (!arr.length) return 0;
  const s = [...arr].sort((a, b) => a - b);
  return s[Math.min(s.length - 1, Math.ceil((p / 100) * s.length) - 1)];
};

function summary() {
  const all = samples.map((s) => s.ms);
  const regions: Record<string, number> = {};
  for (const s of samples) regions[s.region ?? '(알 수 없음)'] = (regions[s.region ?? '(알 수 없음)'] ?? 0) + 1;
  const stages: Record<string, number[]> = {};
  for (const s of samples) for (const [k, v] of Object.entries(s.server)) (stages[k] ??= []).push(v);
  const byAction: Record<string, number[]> = {};
  for (const s of samples) (byAction[s.action] ??= []).push(s.ms);
  return {
    요청수: samples.length,
    '중앙값(ms)': pct(all, 50),
    'P95(ms)': pct(all, 95),
    실행리전: regions,
    '서버 단계별 중앙값(ms)': Object.fromEntries(Object.entries(stages).map(([k, v]) => [k, pct(v, 50)])),
    '행동별 중앙값(ms)': Object.fromEntries(Object.entries(byAction).map(([k, v]) => [k, `${pct(v, 50)} (${v.length}건)`])),
  };
}

declare global {
  interface Window {
    amPerf?: () => ReturnType<typeof summary>;
  }
}
if (typeof window !== 'undefined') {
  window.amPerf = () => {
    const s = summary();
    console.table(s);
    return s;
  };
}
