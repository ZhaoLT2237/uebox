/**
 * 每个队员的「身份色」：他在办公室里的衬衫颜色。
 * 面板上名册的小圆点用同一个颜色，看列表就知道办公室里哪个小人是他，两处共用这一份映射。
 */

import type { TeamStateView } from '@core/shared/agentTeam'

import { C, SHIRTS } from './v2/artV2'

/** 衬衫有几种颜色，人多了轮着用 */
export const CREW_COUNT = SHIRTS.length

/** 按入职顺序给的衬衫序号（办公室和名册必须一致） */
export function crewIndexOf(team: TeamStateView, name: string): number {
  const id = name.trim().toLowerCase()
  const order = [...team.members].sort((a, b) => a.hiredAt - b.hiredAt)
  const index = order.findIndex((m) => m.name.trim().toLowerCase() === id)
  return index < 0 ? 0 : index % CREW_COUNT
}

/** 制作人用皇冠的金色，其余队员沿用工位的身份色。 */
export function crewColor(crew: number): string {
  return crew < 0 ? C.brassLight : SHIRTS[crew % SHIRTS.length]![1]
}
