import { describe, expect, it } from 'vitest'
import { goalProgress } from '@/components/Donate'

const goals = [
  { id: 'play', label: 'CH Play', amount: 650000, done: false },
  { id: 'apple', label: 'Apple', amount: 2600000, done: false },
]
const filled = (r: ReturnType<typeof goalProgress>) => r.map((g) => g.filled)

describe('goalProgress', () => {
  it('góp chung chia lần lượt từ trên xuống', () => {
    expect(filled(goalProgress(goals, 800000))).toEqual([650000, 150000])
  })
  it('chọn nền tảng thì cộng thẳng vào mục tiêu đó', () => {
    expect(filled(goalProgress(goals, 0, { apple: 300000 }))).toEqual([0, 300000])
  })
  it('vừa góp chung vừa chọn nền tảng', () => {
    expect(filled(goalProgress(goals, 100000, { apple: 300000 }))).toEqual([100000, 300000])
  })
  it('góp dư một mục tiêu thì phần dư sang mục tiêu khác', () => {
    expect(filled(goalProgress(goals, 0, { play: 1000000 }))).toEqual([650000, 350000])
  })
  it('mục tiêu đã xoá: tiền chuyển thành góp chung', () => {
    expect(filled(goalProgress(goals, 0, { old: 200000 }))).toEqual([200000, 0])
  })
  it('mục đánh dấu đạt luôn đầy và không ăn vào góp chung', () => {
    expect(filled(goalProgress([{ ...goals[0], done: true }, goals[1]], 500000))).toEqual([650000, 500000])
  })
})
