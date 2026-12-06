import { describe, expect, it } from 'vitest'
import {
  buildPlannedTasksSql,
  computePlannedDisplayBlocks,
  parsePlannedTaskRow,
} from '../src/utils/task-plan'

describe('src/utils/task-plan.ts', () => {
  it('builds SQL with explicit LIMIT 500 for valid dates', () => {
    const stmt = buildPlannedTasksSql(['2026-12-06', '2026-12-07', 'invalid'])
    expect(stmt).toContain("a.name = 'custom-tl-plan'")
    expect(stmt).toContain("a.value LIKE '2026-12-06T%'")
    expect(stmt).toContain("a.value LIKE '2026-12-07T%'")
    expect(stmt).toContain('LIMIT 500')
  })

  it('returns safe empty query when no valid dates provided', () => {
    expect(buildPlannedTasksSql([])).toContain('1=0 LIMIT 1')
  })

  it('parses valid rows and detects done state from markdown', () => {
    const parsed = parsePlannedTaskRow({
      id: 't1',
      root_id: 'doc1',
      content: '写周报',
      markdown: '- [x] 写周报',
      plan: '2026-12-06T14:30/45',
    })
    expect(parsed).toEqual({
      taskId: 't1',
      docId: 'doc1',
      content: '写周报',
      date: '2026-12-06',
      startMin: 870,
      durationMin: 45,
      done: true,
    })

    expect(parsePlannedTaskRow({ id: 't2', plan: 'bad' })).toBeNull()
  })

  it('computes vertical coordinates sorted by startMin', () => {
    const blocks = computePlannedDisplayBlocks(
      [
        {
          taskId: 'b2',
          docId: 'd1',
          content: 'Afternoon',
          date: '2026-12-06',
          startMin: 840,
          durationMin: 60,
          done: false,
        },
        {
          taskId: 'b1',
          docId: 'd1',
          content: 'Morning',
          date: '2026-12-06',
          startMin: 540,
          durationMin: 15,
          done: false,
        },
      ],
      60,
      24,
    )
    expect(blocks.map((b) => b.plan.taskId)).toEqual(['b1', 'b2'])
    expect(blocks[0]).toMatchObject({ top: 540, height: 24, timeLabel: '09:00' })
    expect(blocks[1]).toMatchObject({ top: 840, height: 60, timeLabel: '14:00' })
  })
})
