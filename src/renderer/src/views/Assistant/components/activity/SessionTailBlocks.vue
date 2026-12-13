<template>
  <!-- 连接：每个 MCP server 一行。状态和设置 → MCP 里那份是同一份 -->
  <section v-if="servers.length" class="activity-block">
    <div class="block-head">
      <span class="block-title">{{ t('activityPanel.connections.title') }}</span>
    </div>
    <div v-for="server in servers" :key="server.id" class="line">
      <span class="state-dot" :class="stateOf(server)" />
      <span class="grow">{{ server.id }}</span>
      <span class="meta">{{ metaOf(server) }}</span>
    </div>
  </section>

  <!-- 改动：整条对话改过的东西。文件点开改动审阅；引擎里的东西没有文件可开 -->
  <section v-if="activity.changes.length" class="activity-block">
    <div class="block-head">
      <span class="block-title">{{ t('activityPanel.changes.title') }}</span>
    </div>
    <template v-for="group in activity.changes" :key="group.key">
      <button
        v-if="group.local && openReview"
        type="button"
        class="line clickable"
        :title="group.target"
        @click="review(group.target)"
      >
        <PhFile class="line-icon" />
        <span class="grow">{{ basenameOf(group.target) }}</span>
        <template v-if="diffStat(group.target)">
          <span class="added">+{{ diffStat(group.target)!.added }}</span>
          <span class="removed">−{{ diffStat(group.target)!.removed }}</span>
        </template>
      </button>
      <div v-else class="line" :title="group.target">
        <PhFile v-if="group.local" class="line-icon" />
        <PhCube v-else class="line-icon" />
        <span class="grow">{{ nameOf(group) }}</span>
        <span v-if="group.kind" class="meta">{{ t(`assistant.changes.kinds.${group.kind}`) }}</span>
      </div>
    </template>
  </section>

  <!-- 产出：生成的图、视频、模型、音频。点开用系统默认程序打开 -->
  <section v-if="activity.outputs.length" class="activity-block">
    <div class="block-head">
      <span class="block-title">{{ t('activityPanel.outputs.title') }}</span>
    </div>
    <button
      v-for="output in activity.outputs"
      :key="output.path"
      type="button"
      class="line clickable"
      :title="output.path"
      @click="openOutput(output.path)"
    >
      <PhImage v-if="output.kind === 'image'" class="line-icon" />
      <PhFilmStrip v-else-if="output.kind === 'video'" class="line-icon" />
      <PhCube v-else-if="output.kind === 'model'" class="line-icon" />
      <PhMusicNotes v-else class="line-icon" />
      <span class="grow">{{ basenameOf(output.path) }}</span>
    </button>
  </section>
</template>

<script setup lang="ts">
/**
 * 活动面板上下文块下面的三块：连接、改动、产出。没内容的块不出现。
 * 汇总规则在 `sessionActivity.ts`，和回复里那几块同一套。
 */
import { onMounted, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import { PhCube, PhFile, PhFilmStrip, PhImage, PhMusicNotes } from '@phosphor-icons/vue'
import { mcpClientAPI } from '@renderer/api/mcp'
import { message } from '@renderer/utils/messageManager'
import { fileDiff } from '@core/shared/fileChange'
import { useFileReview } from '../../composables/useFileReview'
import { changeLabelKey, type ChangeGroup } from '../../composables/changeSummary'
import { basenameOf, type SessionActivity } from '../../composables/sessionActivity'

const props = defineProps<{
  activity: SessionActivity
  /** 一轮跑完重读一次 MCP 状态：这一轮里可能连上、断开了 server */
  running?: boolean
}>()

const { t } = useI18n()
const openReview = useFileReview()

type ServerStatus = {
  id: string
  connected: boolean
  toolCount: number
  disabled?: boolean
  error?: string
}
const servers = ref<ServerStatus[]>([])

async function loadServers(): Promise<void> {
  try {
    const result = await mcpClientAPI.getSettings()
    servers.value = result.statuses ?? []
  } catch {
    // 读不到就不显示这一块，不在面板上报错：MCP 设置页有完整的错误
    servers.value = []
  }
}

onMounted(loadServers)
watch(
  () => props.running,
  (running, was) => {
    if (was && !running) void loadServers()
  }
)

function stateOf(server: ServerStatus): string {
  if (server.disabled) return 'off'
  return server.connected ? 'on' : 'bad'
}

function metaOf(server: ServerStatus): string {
  if (server.disabled) return t('activityPanel.connections.disabled')
  if (!server.connected) return t('activityPanel.connections.disconnected')
  return t('activityPanel.connections.tools', { count: server.toolCount })
}

function nameOf(group: ChangeGroup): string {
  if (group.target) return basenameOf(group.target)
  const step = group.steps[0]
  return step ? t(changeLabelKey(step.toolName)) : ''
}

function pathKey(value: string): string {
  const normalized = value.replace(/\\/g, '/')
  return /^[a-z]:\//i.test(normalized) ? normalized.toLowerCase() : normalized
}

function diffsFor(path: string): SessionActivity['fileDiffs'] {
  return props.activity.fileDiffs.filter((change) => pathKey(change.path) === pathKey(path))
}

function diffStat(path: string): { added: number; removed: number } | undefined {
  const diffs = diffsFor(path)
  if (!diffs.length) return undefined
  let added = 0
  let removed = 0
  for (const change of diffs) {
    for (const row of fileDiff(change.before, change.after)) {
      if (row.kind === 'add') added++
      else if (row.kind === 'remove') removed++
    }
  }
  return { added, removed }
}

function review(path: string): void {
  const diffs = diffsFor(path)
  if (diffs.length) openReview?.(diffs, path)
}

async function openOutput(path: string): Promise<void> {
  const result = /^https?:/i.test(path)
    ? await window.api.shell.openExternal(path)
    : await window.api.shell.openPath(path)
  if (!result.success) message.warning(result.error || path)
}
</script>

<style scoped lang="less">
.line {
  display: flex;
  align-items: center;
  gap: 10px;
  min-width: 0;
  padding: 5px 0;
  font-size: 13px;
  color: var(--color-text-primary);
}

.line.clickable {
  width: calc(100% + 12px);
  margin: 0 -6px;
  padding: 5px 6px;
  border: none;
  border-radius: var(--radius-sm);
  background: none;
  font: inherit;
  font-size: 13px;
  text-align: left;
  cursor: pointer;

  &:hover {
    background: var(--color-bg-surface-hover);
  }

  &:focus-visible {
    outline: 2px solid var(--color-border-focus);
    outline-offset: -2px;
  }
}

.line-icon {
  flex: none;
  font-size: 16px;
  color: var(--color-text-secondary);
}

.grow {
  flex: 1;
  min-width: 0;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.meta {
  flex: none;
  font-size: 12px;
  color: var(--color-text-muted);
}

.added {
  font-size: 12px;
  font-variant-numeric: tabular-nums;
  color: var(--color-success-text);
}

.removed {
  font-size: 12px;
  font-variant-numeric: tabular-nums;
  color: var(--color-danger-text);
}

// 连上用 UE 蓝 —— 绿点留给「任务完成」（同工程胶囊的约定）
.state-dot {
  flex: none;
  width: 7px;
  height: 7px;
  border-radius: 50%;
  background: var(--color-text-muted);

  &.on {
    background: var(--color-accent-text);
  }

  &.bad {
    background: var(--color-danger-solid);
  }
}
</style>
