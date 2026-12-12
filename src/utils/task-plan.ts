/**
 * 拾事（siyuan-task-list）排期计划块解析与日历视图叠加工具（纯函数）。
 * 读取块属性 custom-tl-plan="YYYY-MM-DDTHH:mm/durationMin"。
 */

export interface PlannedTaskBlock {
  taskId: string
  docId: string
  content: string
  date: string
  startMin: number
  durationMin: number
  done: boolean
}

export interface PlannedDisplayBlock {
  plan: PlannedTaskBlock
  top: number
  height: number
  timeLabel: string
}

const PLAN_RE = /^(\d{4}-\d{2}-\d{2})T(\d{2}):(\d{2})\/(\d+)$/
const DONE_MARK_RE = /^\s*(?:[-*+]|\d+[.)])\s+\[[xX]\]/

import { t } from '../i18n'
import { escapeSqlLiteral } from '../utils/format'

function pad2(n: number): string {
  return String(n).padStart(2, '0')
}

export function parseCustomTlPlan(raw?: string): { date: string, startMin: number, durationMin: number } | null {
  if (!raw || typeof raw !== 'string') return null
  const m = PLAN_RE.exec(raw.trim())
  if (!m) return null
  const hour = Number(m[2])
  const minute = Number(m[3])
  const durationMin = Number(m[4])
  if (hour < 0 || hour > 23 || minute < 0 || minute > 59) return null
  if (!Number.isFinite(durationMin) || durationMin < 5 || durationMin > 1440) return null
  return {
    date: m[1],
    startMin: hour * 60 + minute,
    durationMin,
  }
}

export function buildPlannedTasksSql(dates: string[]): string {
  const validDates = [...new Set(dates.filter((d) => /^\d{4}-\d{2}-\d{2}$/.test(d)))]
  if (validDates.length === 0) {
    return `SELECT b.id, b.root_id, b.content, b.markdown, a.value AS plan FROM blocks b JOIN attributes a ON b.id = a.block_id WHERE 1=0 LIMIT 1`
  }
  const likes = validDates.map((d) => `a.value LIKE '${escapeSqlLiteral(d)}T%'`).join(' OR ')
  return (
    `SELECT b.id, b.root_id, b.content, b.markdown, a.value AS plan ` +
    `FROM blocks b JOIN attributes a ON b.id = a.block_id ` +
    `WHERE b.type='i' AND b.subtype='t' AND a.name = 'custom-tl-plan' AND (${likes}) ` +
    `LIMIT 500`
  )
}

export function parsePlannedTaskRow(row: any): PlannedTaskBlock | null {
  if (!row || typeof row.id !== 'string') return null
  const parsed = parseCustomTlPlan(row.plan)
  if (!parsed) return null
  return {
    taskId: row.id,
    docId: typeof row.root_id === 'string' ? row.root_id : '',
    content: String(row.content || '').trim() || t('unnamedTask'),
    date: parsed.date,
    startMin: parsed.startMin,
    durationMin: parsed.durationMin,
    done: DONE_MARK_RE.test(String(row.markdown || '')),
  }
}

export function computePlannedDisplayBlocks(
  plans: PlannedTaskBlock[],
  hourHeight: number,
  minHeight = 22,
): PlannedDisplayBlock[] {
  return [...plans]
    .sort((a, b) => a.startMin - b.startMin || a.taskId.localeCompare(b.taskId))
    .map((plan) => {
      const top = (plan.startMin / 60) * hourHeight
      const height = Math.max(minHeight, (plan.durationMin / 60) * hourHeight)
      const timeLabel = `${pad2(Math.floor(plan.startMin / 60))}:${pad2(plan.startMin % 60)}`
      return {
        plan,
        top,
        height,
        timeLabel,
      }
    })
}
