// C4 types - mirror components/c4_recommend/src/c4_recommend/models.py.

export type Tier = 'Low' | 'Moderate' | 'High' | 'Critical';
export type Category = 'training' | 'workload' | 'recovery' | 'rehabilitation' | 'preventive_exercise';
export type InjurySite = 'lumbar' | 'hamstring' | 'shoulder' | 'knee' | 'ankle' | 'side_strain' | 'other';

export interface InjuryRecord {
  site: InjurySite;
  injury_date: string;
  returned_to_play: boolean;
  notes?: string | null;
}

export interface AthleteInput {
  bowler_id: string;
  birth_year: number;
  dominant_arm: 'right' | 'left';
  playing_level: 'school' | 'club' | 'provincial' | 'national';
  injury_history: InjuryRecord[];
}

export interface Athlete extends AthleteInput {
  id: number;
}

export interface WorkloadInput {
  session_date: string;
  session_type: 'training' | 'match' | 'nets';
  overs: number;
  spells?: number;
  longest_spell_overs?: number | null;
  rpe?: number | null;
  soreness?: number | null;
}

export interface Workload extends WorkloadInput {
  id: number;
  athlete_id: number;
}

export interface Exercise {
  name: string;
  dose: string;
  targets: string;
}

export interface Recommendation {
  rule_id: string;
  category: Category;
  contract_type: string;
  title: string;
  action: string;
  priority: number;
  explanation: string;
  reason: string;
  contributing_factors: string[];
  evidence: string[];
  exercises: Exercise[];
}

export interface ShapTop {
  feature: string;
  shap: number;
  value?: number | string | null;
  modality?: string | null;
}

export interface FlagInfo {
  value: number | null;
  threshold: number | null;
  reliable: boolean | null;
}

export interface PreventionPlan {
  id?: number;
  bowler_id: string;
  session_id: string | null;
  generated_at: string;
  risk_tier: Tier;
  risk_level: 'low' | 'medium' | 'high';
  risk_score: number | null;
  risk_source: 'c3' | 'fallback_guidelines';
  summary: string;
  limits: {
    daily_limit_overs: number;
    spell_cap_overs: number;
    rest_window: string;
    max_bowling_days_per_week: number;
  };
  referral: { required: boolean; reasons: string[]; to?: string | null };
  recommendations: Recommendation[];
  plan: { type: string; action: string; reason: string }[];
  metrics: {
    age: number;
    age_group: string;
    acute_overs: number;
    chronic_weekly_overs: number;
    acwr: number | null;
    days_bowled_7: number;
    consecutive_days: number;
    avg_rest_days: number | null;
    max_daily_overs_7: number;
    soreness_max_7: number;
    recent_injury_sites: string[];
    shap_top: ShapTop[];
    c3_risk_level: string | null;
    tier_reasons: string[];
    flags: Record<string, FlagInfo>;
  };
  data_quality: string[];
  engine_version: string;
  latency_ms: number;
}

export interface C2Feature {
  value: number | null;
  threshold?: number | null;
  breach?: boolean;
  reliable?: boolean;
  source?: string | null;
}

export interface Upstream {
  c3: {
    bowler_id: string;
    session_id: string;
    model: string;
    risk_score: number;
    risk_level: string;
    top_factors: ShapTop[];
    explanation?: string | null;
  } | null;
  c2: { video_id: string; bowler_id: string; features: Record<string, C2Feature> }[];
  received_at?: string;
}

export interface FeedbackInput {
  reviewer: string;
  role: 'physiotherapist' | 'coach' | 'sports_scientist';
  decision: 'accept' | 'modify' | 'reject';
  usefulness?: number | null;
  rule_id?: string | null;
  comment: string;
  modified_action?: string | null;
}

export interface Feedback extends FeedbackInput {
  id: number;
  plan_id: number;
  created_at: string;
}

// ---- model-guided what-if check (POST /recommend/athletes/{id}/whatif) ----
export interface WhatIfScenario {
  id: string;
  title: string;
  category: 'workload' | 'technique' | 'recovery';
  change: string;
  linked_rules: string[];
  risk: number;
  effect: number;
  tier: Tier;
  meaningful: boolean;
  /** technique actions only: the angle change that was tested (drawn in the Technique view) */
  technique?: { feature: string; value: number; target: number; limit: number; rule: 'above' | 'below'; confidence?: Confidence };
}

// ---- Technique view: the what-if technique change drawn on the bowler's skeleton (POST .../technique-view) ----
/** [x, y] in C1's normalised image coordinates (y points down), or null when the keypoint is missing. */
export type Keypoint2D = [number, number] | null;

/** How far to trust a C2 angle (from C2's own reliability fields). Twists from one camera are always "low". */
export type Confidence = 'good' | 'limited' | 'low' | 'unknown';

/** The bowler's real 2-D skeleton at one moment (unchanged), to check the shoulder and hip lines by eye. */
export interface EvidenceFrame { event: string; label: string; frame: number; points: Keypoint2D[] }

/** Numbers for a schematic seen from above: explains a twist, NOT drawn from the video. */
export interface TopView { now_deg: number; target_deg: number; limit_deg: number | null; caption: string; schematic: true }

export interface TechniqueGuide {
  vertex: [number, number];
  reference_dir: [number, number];
  ray: number[];
  reference_label: string;
}

export interface TechniqueItem {
  feature: string;
  label: string;
  action: string;
  event: string | null;
  frame: number | null;
  value: number | null;
  target: number | null;
  limit: number | null;
  rule: string | null;
  drawable: boolean;
  /** why it is not drawn (camera view, missing keypoints, twist about the vertical axis ...) */
  reason: string | null;
  drawn_before: number | null;
  drawn_after: number | null;
  actual: Keypoint2D[] | null;
  suggested: Keypoint2D[] | null;
  moved: number[];
  /** animation: rotate `moved` about `pivot` by t * turn_deg (t = 0 -> actual, t = 1 -> suggested) */
  pivot: [number, number] | null;
  turn_deg: number | null;
  /** angle guide: line from `vertex` along `reference_dir`, arc to vertex -> mean(ray keypoints) */
  guide: TechniqueGuide | null;
  confidence: Confidence;
  confidence_note: string;
  evidence: EvidenceFrame[];
  top_view: TopView | null;
  /** plain-language coaching (knowledge base technique_cues), given even when nothing is drawn */
  bowler_title?: string | null;
  /** bowler Fix-it plan (knowledge base): body part, why in plain words, self-check question */
  body_part?: 'lower_back_lean' | 'front_knee' | 'lower_back_twist' | null;
  body_label?: string | null;
  why_plain?: string | null;
  check_question?: string | null;
  cue: { do?: string; avoid?: string; feel?: string } | null;
  practice: { name: string; dose: string }[];
  exercises: { id: string; name: string; dose: string | null; targets: string | null }[];
  exercise_plan: string | null;
  coach_note: string | null;
  rule_id: string | null;
  video_id?: string;
  view?: string;
}

/** Bowling action type (Portus 2001): mixed if hip-shoulder separation or shoulder counter-rotation >= 30 deg. */
export interface ActionType {
  type: 'mixed' | 'not_mixed' | 'unknown';
  title: string;
  summary: string;
  target: string;
  because: { feature: string; label: string; value: number; limit: number; over: boolean }[];
  video_id: string | null;
  confidence: Confidence;
  confidence_note: string;
  subtype_note: string;
  source: string;
  cue: string | null;
  drill: { name: string; dose: string } | null;
  why: string;
  recheck: string;
  /** bowler mode: one thing to do, practice steps and a self-check (knowledge base action_type_guide) */
  one_thing: string | null;
  steps: string[];
  check: string | null;
}

export interface TechniqueViewResult {
  bowler_id: string | null;
  items: TechniqueItem[];
  videos?: { video_id: string; view: string; bowling_arm: string }[];
  bones: [number, number][];
  notes: string[];
  message?: string;
  synthetic?: boolean;
  action_type?: ActionType | null;
  fix_plan?: { protect?: string | null; pain?: string | null; check_after?: string | null } | null;
}

export interface WhatIfResult {
  bowler_id: string;
  model: string;
  base_risk: number;
  base_tier: Tier;
  scenarios: WhatIfScenario[];
  best_plan: { steps: { id: string; title: string; risk_after: number; gain: number }[]; risk: number; effect: number; tier: Tier };
  rule_effect: Record<string, number>;
  min_effect: number;
  notes: string[];
  model_calls: number;
  latency_ms: number;
  plan_tier: Tier;
  referral_required: boolean;
}

// ---- Week planner: model-guided next-week plan (POST /recommend/athletes/{id}/week-plan) ----
export interface WeekPlanDay {
  session_date: string;
  weekday: string;
  session_type: string;
  overs: number;
}

export interface WeekPlanOption {
  label: string;
  days: WeekPlanDay[];
  total_overs: number;
  bowling_days: number;
  matches: number;
  overs_kept_pct: number;
  peak_risk: number;
  end_risk: number;
  daily_risk: number[];
  risk_14d: number;
}

export interface WeekPlanTechnique {
  feature: string;
  label: string;
  limit: number;
  current: number;
  breached_deliveries: number;
  deliveries: number;
  risk_now: number;
  risk_if_corrected: number;
  change: number;
}

export interface WeekPlanResult {
  bowler_id: string;
  as_of: string;
  model: string;
  synthetic_model: boolean;
  risk_now: number;
  tier: Tier;
  mode: 'tradeoff' | 'keep_bowling' | 'lower_risk' | 'state';
  over_value: number;
  status: 'no_change' | 'rule_plan_kept' | 'optimised' | 'safety_stop';
  usual: WeekPlanOption;
  rule_plan: WeekPlanOption;
  recommended: WeekPlanOption;
  risk_reduction: number;
  overs_saved_vs_rules: number;
  alternatives: WeekPlanOption[];
  technique: WeekPlanTechnique[];
  explanation: string;
  referral_advised: boolean;
  candidates_evaluated: number;
  assumptions: string[];
  latency_ms: number;
}
