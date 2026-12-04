'use client'
import { useState } from 'react'
import { formatDate } from '@/lib/dates'
import type { DayEntry, Category, ShortGoal, Routine, RoutineConfig, RoutineLog, RoutineLogPatch, RoutinePeriod, RoutineStatus, LongGoal, DayMeta, Task, TaskScheduleInput } from '@/types'
import { BottomTabBar, type MobileTab } from './BottomTabBar'
import { MobileToday } from './MobileToday'
import { FourWeekScheduleCards } from '@/components/weekly/FourWeekScheduleCards'
import { MobileWeekly } from './MobileWeekly'

interface Props {
  days: DayEntry[]
  goals: ShortGoal[]
  longGoals: LongGoal[]
  categories: Category[]
  routines: Routine[]
  logs: RoutineLog[]
  getDay: (date: string) => DayEntry
  toggleTask: (date: string, taskId: string) => void
  addTask: (date: string, catId: string, text: string, schedule?: string | TaskScheduleInput) => void
  updateTask: (date: string, taskId: string, patch: Partial<Task>) => void
  deleteTask: (date: string, taskId: string) => void
  updateMeta: (date: string, patch: Partial<DayMeta>) => void
  toggleRoutineLog: (routineId: string, date: string, completion?: 'full' | 'minimum', actual?: Pick<RoutineLogPatch, 'actual_start_time' | 'actual_end_time'>) => void
  updateRoutineLog: (routineId: string, date: string, patch: RoutineLogPatch) => void
  addRoutine: (name: string, time?: string, period?: RoutinePeriod, config?: RoutineConfig) => void
  updateRoutine: (id: string, patch: Partial<Omit<Routine, 'id'>>) => void
  setRoutineStatus: (id: string, status: RoutineStatus) => void
  deleteRoutine: (id: string) => void
  toggleGoalTask: (goalId: string, taskId: string) => void
  addGoalTask: (goalId: string, catId: string, text: string) => void
  deleteGoalTask: (goalId: string, taskId: string) => void
  addGoal: (g: Omit<ShortGoal, 'id'>) => void
  deleteGoal: (id: string) => void
  linkGoalTask: (date: string, taskId: string) => void
  unlinkGoalTask: (date: string, taskId: string) => void
  getWeeklyReview: (weekKey: string) => string
  updateWeeklyReview: (weekKey: string, content: string) => void
  addCategory: (category: Omit<Category, 'id'>) => void
  deleteCategory: (categoryId: string) => void
  updateGoal: (goalId: string, patch: Partial<ShortGoal>) => void
}

import { isStandaloneScheduleCard } from '@/lib/scheduleCards'

export function MobileLayout({
  days, goals, longGoals, categories, routines, logs,
  getDay, toggleTask, addTask, updateTask, deleteTask, updateMeta,
  toggleRoutineLog, updateRoutineLog, addRoutine, updateRoutine, setRoutineStatus, deleteRoutine,
  toggleGoalTask, addGoalTask, deleteGoalTask,
  addGoal, deleteGoal, linkGoalTask, unlinkGoalTask,
  getWeeklyReview, updateWeeklyReview,
  addCategory, deleteCategory, updateGoal,
}: Props) {
  const [activeTab, setActiveTab] = useState<MobileTab>('today')
  const [selectedDate, setSelectedDate] = useState(formatDate(new Date()))
  const todayEntry = getDay(selectedDate)

  return (
    <div className="min-h-screen bg-[var(--bg)]">
      {/* Tab content */}
      <div className="overflow-y-auto" style={{ minHeight: '100svh' }}>
        {activeTab === 'today' && (
          <MobileToday
            key={selectedDate}
            days={days}
            date={selectedDate}
            entry={todayEntry}
            categories={categories}
            goals={goals.filter(g => !isStandaloneScheduleCard(g))}
            longGoals={longGoals}
            routines={routines}
            logs={logs}
            onDateChange={setSelectedDate}
            onToggleTask={taskId => toggleTask(selectedDate, taskId)}
            onAddTask={(catId, text, schedule) => addTask(selectedDate, catId, text, schedule)}
            onCarryTask={addTask}
            onUpdateTask={(taskId, patch) => updateTask(selectedDate, taskId, patch)}
            onDeleteTask={taskId => deleteTask(selectedDate, taskId)}
            onMetaChange={patch => updateMeta(selectedDate, patch)}
            onToggleRoutine={toggleRoutineLog}
            onUpdateRoutineLog={updateRoutineLog}
            onAddRoutine={addRoutine}
            onUpdateRoutine={updateRoutine}
            onSetRoutineStatus={setRoutineStatus}
            onDeleteRoutine={deleteRoutine}
            onToggleLinkedTask={toggleGoalTask}
            onLinkGoalTask={taskId => linkGoalTask(selectedDate, taskId)}
            onUnlinkGoalTask={taskId => unlinkGoalTask(selectedDate, taskId)}
            onAddCategory={addCategory}
            onDeleteCategory={deleteCategory}
          />
        )}
        {activeTab === 'schedule' && (
          <main className="px-3 pb-24 pt-4">
            <h1 className="mb-1 text-xl font-bold">일정</h1>
            <p className="mb-4 text-sm text-[var(--text-3)]">메일과 직접 알려준 일정·데드라인을 확인합니다.</p>
            <FourWeekScheduleCards dedicatedSchedule goals={goals} days={days}
              onSelectDate={d => { setSelectedDate(d); setActiveTab('today') }}
              onAddGoal={addGoal} onAddTask={addTask}
              onUpdateGoal={updateGoal} onUpdateTask={updateTask} />
          </main>
        )}
        {activeTab === 'weekly' && (
          <MobileWeekly
            routines={routines}
            logs={logs}
            selectedDate={selectedDate}
            days={days}
            goals={goals}
            onSelectDate={d => { setSelectedDate(d); setActiveTab('today') }}
            onAddGoal={addGoal}
            onAddTask={addTask}
            onUpdateGoal={updateGoal}
            onUpdateTask={updateTask}
          />
        )}
      </div>

      {/* Bottom tab bar */}
      <BottomTabBar activeTab={activeTab} onTabChange={setActiveTab} />
    </div>
  )
}
