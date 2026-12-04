export type BadgeColor = 'purple' | 'teal' | 'amber' | 'coral' | 'blue' | 'gray' | 'red'

export const SCHEDULE_CAT_ID = 'schedule'
export const DEADLINE_CAT_ID = 'deadline'

export type ScheduleType = 'personal' | 'external' | 'deep-work'

export interface SubTask {
  id: string
  text: string
  done: boolean
  /** Discarded means the work became unnecessary; it is not a failed task. */
  discarded?: boolean
  duration_min?: number
  start_time?: string
  end_time?: string
  actual_start_time?: string
  actual_end_time?: string
  actual_status?: 'recorded' | 'skipped'
  updated_at?: number
}

export interface FocusSessionRecord {
  id: string
  started_at: string
  ended_at: string
  duration_min: number
  source: 'stopwatch' | 'manual'
  /** Child attribution; stored once on the parent so totals never double-count. */
  subtask_id?: string
  subtask_text?: string
}

export type TaskHistoryKind =
  | 'created'
  | 'edited'
  | 'planned'
  | 'rescheduled'
  | 'unplanned'
  | 'completed'
  | 'reopened'
  | 'discarded'
  | 'restored'
  | 'deleted'
  | 'actual_recorded'
  | 'focus_session'

export interface TaskHistoryEvent {
  id: string
  at: string
  kind: TaskHistoryKind
  before?: Record<string, unknown>
  after?: Record<string, unknown>
  note?: string
}

export interface ScheduleDetails {
  /** Hide only from the goals/plans schedule cards; retain daily/weekly timeline. */
  hide_from_goal_cards?: boolean
  /** Unknown dates stay outside the dated planner; windows are not appointments. */
  timing?: 'exact' | 'window' | 'undated'
  date_label?: string
  /** A deadline is a completion cutoff, never an occupied time interval. */
  kind?: 'event' | 'deadline'
  due_time?: string
  visibility?: 'public' | 'private'
  description?: string
  preparation?: string[]
  source_url?: string
  /** Assistant import provenance; does not contain a mailbox address or message body. */
  intake_origin?: 'mail' | 'user'
  checked_at?: string
  result?: 'unknown' | 'passed' | 'failed'
  dependencies?: { id: string; requirement: 'completed' | 'passed' }[]
  next_steps?: { title: string; condition: string; date?: string }[]
}

export interface Task {
  id: string
  day_id: string
  goal_id?: string
  text: string
  done: boolean
  /** Discarded tasks are kept as a decision record and excluded from completion stats. */
  discarded?: boolean
  category_id: string
  category_name: string
  category_color: BadgeColor
  /** Schedule subtype used for calendar color mapping. Legacy schedule tasks default to personal. */
  schedule_type?: ScheduleType
  /** Explicit override for the important-events weekly card. */
  important?: boolean
  schedule_details?: ScheduleDetails
  /** Digest of the original import, preserved when the user edits a schedule. */
  intake_fingerprint?: string
  /** Legacy single start-time field kept for existing data. */
  time?: string
  /** Start/end are local wall-clock values in HH:mm format. */
  start_time?: string
  end_time?: string
  /** Estimated effort for flexible work. */
  duration_min?: number
  /** Fixed events consume timeline capacity; flexible work consumes available capacity. */
  fixed?: boolean
  /** Retrospective execution record. Kept separate from the planned timeline. */
  actual_start_time?: string
  actual_end_time?: string
  actual_status?: 'recorded' | 'skipped'
  /** Total focused/recorded work time. This may be the sum of multiple sessions. */
  actual_duration_min?: number
  /** Individual execution windows. Timeline rendering must prefer these over aggregate start/end. */
  actual_sessions?: FocusSessionRecord[]
  /** Retrospective-only item: shown on the actual timeline, never as a planned task. */
  actual_only?: boolean
  /** Optional measurable completion, e.g. 6 / 7 km. `done` still means 100%. */
  progress_current?: number
  progress_target?: number
  progress_unit?: string
  /** Embedded tombstone used to propagate deletions between devices. */
  deleted_at?: number
  subtasks?: SubTask[]
  /** Persistent audit trail used by AI feedback to reconstruct plan changes. */
  history?: TaskHistoryEvent[]
  // Last-write-wins timestamp (ms epoch). Set on every mutation; merge takes newer.
  updated_at?: number
}

export interface Category {
  id: string
  name: string
  color: BadgeColor
}

export interface JournalEntry {
  id: string
  title: string
  body: string
  createdAt: string
}

/** The user's own end-of-day feedback (Keep / Problem / Try). */
export interface DayReview {
  keep?: string
  problem?: string
  try?: string
  updated_at?: number
}

/** JARVIS's final feedback (markdown). JARVIS writes it without bumping meta.updated_at. */
export interface JarvisReview {
  content: string
  updated_at?: number
  /** Set when JARVIS wrote it; cleared once the user edits it by hand. */
  jarvis_id?: string
}

export interface AssistantReview {
  content: string
  updated_at: number
  source: 'chatgpt' | 'manual'
}

export interface DayMeta {
  assistantReview?: AssistantReview
  sleep: number | null
  condition: number | null
  focus: number | null
  top3: string[]
  cardKeywords?: string[]        // Custom keyword labels shown on DayCard
  notes?: JournalEntry[]
  linkedGoalTaskIds?: string[]   // IDs of short-goal tasks linked to this day
  linkedGoalSubtaskIds?: string[] // IDs of specific subtasks linked to this day
  routineTimes?: Record<string, string>  // Routine time moved for this day only (routine id → HH:mm)
  // Actual routine execution window kept on the day entry as well, so it survives
  // Supabase schemas whose routine_logs table has no actual_* columns.
  routineActual?: Record<string, { start: string; end: string }>
  dayStart?: string               // Start of the usable planning window (HH:mm)
  dayEnd?: string                 // End of the usable planning window (HH:mm)
  review?: DayReview              // The user's own daily feedback
  jarvisReview?: JarvisReview     // JARVIS's final feedback for the day; merged on its own updated_at
  // Last-write-wins timestamp (ms epoch) for non-task meta fields (sleep/condition/focus/top3/note links etc.)
  // Per-task fields use Task.updated_at directly; this covers everything else in the day entry.
  updated_at?: number
  field_updated_at?: Record<string, number> // Independent metadata and routine entry clocks.
}

export interface DayEntry {
  id: string
  date: string
  note: string
  tasks: Task[]
  task_tombstones?: Task[]
  categories: Category[]
  meta: DayMeta
}

export interface NoteEntry {
  id: string
  text: string
  createdAt: string
}

export interface ShortGoal {
  id: string
  title: string
  date_from: string
  date_to: string
  note: string
  tasks: Task[]
  task_tombstones?: Task[]
  long_goal_id?: string
  routines: any[]
  categories: any[]
  notes?: NoteEntry[]
  // Last-write-wins timestamp for goal-level fields (title, dates, note, routines, categories, notes).
  // Tasks have their own per-task updated_at and are merged independently.
  updated_at?: number
}

export interface LongGoal {
  id: string
  title: string
  description: string
  date_from: string
  date_to: string
  color: string
  updated_at?: number
}

export type RoutineStatus = 'active' | 'archived' | 'paused'

export type RoutinePeriod = 'morning' | 'afternoon' | 'evening' | 'anytime'

export type RoutineStage = 'forming' | 'maintenance' | 'backlog'
export type RoutineCueType = 'time' | 'event'
export type RoutineKind = 'timed' | 'check'

export interface RoutineConfig {
  /** A named group container; never a scheduled or checkable routine. */
  group_only?: boolean
  /** Monday=0 ... Sunday=6. Missing means every day for legacy routines. */
  days_of_week?: number[]
  /** Legacy routines without a kind are treated as timed routines. */
  kind?: RoutineKind
  duration_min?: number
  cue_type?: RoutineCueType
  cue_label?: string
  minimum_version?: string
  /** User-facing routine category, e.g. "기상 루틴". Kept as bundle for backward compatibility. */
  bundle?: string
  stage?: RoutineStage
  category_color?: BadgeColor
}

export interface Routine {
  id: string
  name: string
  status: RoutineStatus
  created_at: string
  time?: string
  order?: number
  period?: RoutinePeriod
  config?: RoutineConfig
  updated_at?: number
}

export interface RoutineLog {
  id: string
  routine_id: string
  date: string
  done: boolean
  completion?: 'full' | 'minimum'
  /** Actual execution time is independent from the routine's planned cue time. */
  actual_start_time?: string
  actual_end_time?: string
  updated_at?: number
}

export interface RoutineLogPatch {
  completion?: 'full' | 'minimum'
  actual_start_time?: string
  actual_end_time?: string
}

export interface WeeklyReview {
  id: string
  week_key: string
  content: string
}

export interface TaskScheduleInput {
  schedule_details?: ScheduleDetails
  start_time?: string
  end_time?: string
  duration_min?: number
  fixed?: boolean
  schedule_type?: ScheduleType
  actual_start_time?: string
  actual_end_time?: string
  actual_status?: 'recorded' | 'skipped'
  actual_only?: boolean
  done?: boolean
  progress_current?: number
  progress_target?: number
  progress_unit?: string
}
