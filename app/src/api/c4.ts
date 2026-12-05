// C4 (Rathnayaka) - calls to /recommend on the shared backend.
import type {
  Athlete, AthleteInput, Feedback, FeedbackInput, PreventionPlan, TechniqueViewResult, Upstream, WeekPlanResult, WhatIfResult,
  Workload, WorkloadInput,
} from '../c4/types';
import { request } from './client';

const R = '/recommend';
const post = (body: unknown): RequestInit => ({ method: 'POST', body: JSON.stringify(body) });

export const c4 = {
  ping: () => request<{ component: string; engine_version: string; rules: number }>(`${R}/ping`, undefined, 4000),

  athletes: () => request<Athlete[]>(`${R}/athletes`),
  createAthlete: (a: AthleteInput) => request<Athlete>(`${R}/athletes`, post(a)),
  updateAthlete: (id: number, a: AthleteInput) =>
    request<Athlete>(`${R}/athletes/${id}`, { method: 'PUT', body: JSON.stringify(a) }),

  workloads: (id: number) => request<Workload[]>(`${R}/athletes/${id}/workloads`),
  addWorkload: (id: number, w: WorkloadInput) => request<Workload>(`${R}/athletes/${id}/workloads`, post(w)),
  deleteWorkload: (wid: number) => request<void>(`${R}/workloads/${wid}`, { method: 'DELETE' }),

  upstream: (id: number) => request<Upstream>(`${R}/athletes/${id}/upstream`),

  generatePlan: (id: number) => request<PreventionPlan>(`${R}/athletes/${id}/plan`, { method: 'POST' }),
  plans: (id: number) => request<PreventionPlan[]>(`${R}/athletes/${id}/plans`),
  plan: (pid: number) => request<PreventionPlan & { feedback: Feedback[] }>(`${R}/plans/${pid}`),
  addFeedback: (pid: number, f: FeedbackInput) => request<Feedback>(`${R}/plans/${pid}/feedback`, post(f)),

  /** Model-guided check: how much would C3's risk model say each plan action lowers the risk? */
  whatif: (id: number) => request<WhatIfResult>(`${R}/athletes/${id}/whatif`, { method: 'POST' }, 12000),

  /** Week planner: next week's overs chosen by simulating candidate weeks with C3's model. */
  weekPlan: (id: number, mode: WeekPlanResult['mode'] = 'tradeoff') =>
    request<WeekPlanResult>(`${R}/athletes/${id}/week-plan?mode=${mode}`, { method: 'POST' }, 20000),

  /** Technique view: the model check's technique change drawn on the bowler's own skeleton (actual vs suggested). */
  techniqueView: (id: number) => request<TechniqueViewResult>(`${R}/athletes/${id}/technique-view`, { method: 'POST' }, 15000),

  /** Same view for two synthetic deliveries (front + side camera), to see how it works before real data. */
  techniqueViewDemo: () => request<TechniqueViewResult>(`${R}/technique-view/demo`, undefined, 30000),

  resetDemo: () => request<{ reset: boolean }>(`${R}/demo/reset`, { method: 'POST' }),
};
