import type { DateStr } from "./dates";

/** The fields used from WHOOP API v2 records. */
export interface WhoopSleep {
  id: string;
  start: string;
  end: string;
  timezone_offset: string;
  nap: boolean;
  score_state: string;
  score?: {
    stage_summary?: { total_light_sleep_time_milli?: number; total_slow_wave_sleep_time_milli?: number; total_rem_sleep_time_milli?: number };
    sleep_performance_percentage?: number | null;
  };
}

export interface WhoopRecovery {
  cycle_id: number;
  sleep_id: string;
  score_state: string;
  score?: { hrv_rmssd_milli?: number; resting_heart_rate?: number };
}

export interface WhoopCycle {
  id: number;
  start: string;
  end: string | null;
  timezone_offset: string;
  score_state: string;
  score?: { strain?: number };
}

export interface WhoopDay {
  date: DateStr;
  sleepMinutes: number | null;
  sleepPerformance: number | null;
  hrvMs: number | null;
  restingHr: number | null;
  strain: number | null;
  scoreState: "scored" | "pending" | "unscorable";
}

/** Local calendar date of an instant, using the record's own offset such as "-05:00". */
export function localDateAt(iso: string, offset: string): DateStr {
  const m = /^([+-])(\d{2}):?(\d{2})$/.exec(offset.trim());
  const minutes = m ? (m[1] === "-" ? -1 : 1) * (Number(m[2]) * 60 + Number(m[3])) : 0;
  return new Date(new Date(iso).getTime() + minutes * 60_000).toISOString().slice(0, 10);
}

const SCORED = "SCORED";

function stateOf(s: string): WhoopDay["scoreState"] {
  if (s === SCORED) return "scored";
  return s === "UNSCORABLE" ? "unscorable" : "pending";
}

/**
 * Turns WHOOP records into one row per local day.
 * Strain belongs to the day the cycle started. Sleep, HRV and resting heart rate belong to the day
 * the main sleep ended, which is the night after the previous day. Naps are left out.
 */
export function mapWhoopDays(input: { sleeps: WhoopSleep[]; recoveries: WhoopRecovery[]; cycles: WhoopCycle[] }): WhoopDay[] {
  const days = new Map<DateStr, WhoopDay>();
  const day = (date: DateStr) => {
    let d = days.get(date);
    if (!d) {
      d = { date, sleepMinutes: null, sleepPerformance: null, hrvMs: null, restingHr: null, strain: null, scoreState: "scored" };
      days.set(date, d);
    }
    return d;
  };
  const mark = (d: WhoopDay, state: WhoopDay["scoreState"]) => {
    if (state !== "scored" && d.scoreState === "scored") d.scoreState = state;
  };

  const sleepDate = new Map<string, DateStr>();
  // Longest main sleep wins when two end on the same day.
  const mains = input.sleeps.filter((s) => !s.nap).sort((a, b) => new Date(a.end).getTime() - new Date(a.start).getTime() - (new Date(b.end).getTime() - new Date(b.start).getTime()));
  for (const s of mains) {
    const date = localDateAt(s.end, s.timezone_offset);
    sleepDate.set(s.id, date);
    const d = day(date);
    if (s.score_state !== SCORED || !s.score?.stage_summary) {
      mark(d, stateOf(s.score_state));
      continue;
    }
    const st = s.score.stage_summary;
    const ms = (st.total_light_sleep_time_milli ?? 0) + (st.total_slow_wave_sleep_time_milli ?? 0) + (st.total_rem_sleep_time_milli ?? 0);
    d.sleepMinutes = Math.round(ms / 60_000);
    d.sleepPerformance = s.score.sleep_performance_percentage ?? null;
  }

  for (const r of input.recoveries) {
    const date = sleepDate.get(r.sleep_id);
    if (!date) continue;
    const d = day(date);
    if (r.score_state !== SCORED || !r.score) {
      mark(d, stateOf(r.score_state));
      continue;
    }
    d.hrvMs = r.score.hrv_rmssd_milli !== undefined ? Math.round(r.score.hrv_rmssd_milli * 10) / 10 : null;
    d.restingHr = r.score.resting_heart_rate ?? null;
  }

  for (const c of input.cycles) {
    const d = day(localDateAt(c.start, c.timezone_offset));
    if (c.score_state !== SCORED || c.score?.strain === undefined) {
      mark(d, stateOf(c.score_state));
      continue;
    }
    d.strain = Math.round(c.score.strain * 100) / 100;
  }

  return [...days.values()].sort((a, b) => (a.date < b.date ? -1 : 1));
}
