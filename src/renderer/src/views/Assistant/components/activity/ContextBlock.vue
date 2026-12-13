<template>
  <section v-if="usage" class="activity-block context-block">
    <div class="block-head">
      <span class="block-title">{{ t('activityPanel.context.title') }}</span>
    </div>

    <div class="used-line">
      <span>
        {{ t('activityPanel.context.used') }}
        <b>{{ formatWindowPercent(view.used, view.window) }}</b>
      </span>
      <span class="used-total"
        >{{ formatTokenCount(view.used) }} / {{ formatTokenCount(view.window) }}</span
      >
    </div>

    <!-- 整个窗口：已用的按类分段，然后是可用空间，最右一截是压缩缓冲区 -->
    <div class="bar" :class="{ focus: hot !== null }">
      <template v-if="segments.length">
        <div
          v-for="segment in segments"
          :key="segment.key"
          class="seg"
          :class="{ hot: hot === segment.key }"
          :style="{ width: widthOf(segment.tokens), background: colorOf(segment.key) }"
        />
      </template>
      <div v-else class="seg used-plain" :style="{ width: widthOf(view.used) }" />
      <div class="seg" :class="{ hot: hot === 'free' }" :style="{ width: widthOf(view.free) }" />
      <div
        class="seg buffer"
        :class="{ hot: hot === 'buffer' }"
        :style="{ width: widthOf(view.buffer) }"
      />
    </div>

    <!-- 原来在「⋯」菜单里的三个动作，规则不变 -->
    <div class="actions">
      <AppButton variant="soft" size="small" :disabled="running || compacting" @click="compact">
        {{
          compacting ? t('activityPanel.context.compacting') : t('activityPanel.context.compact')
        }}
      </AppButton>
      <AppButton
        v-if="freshable"
        variant="soft"
        size="small"
        :disabled="running || empty"
        @click="emit('fresh-context')"
      >
        {{ t('activityPanel.context.fresh') }}
      </AppButton>
      <AppButton variant="soft" size="small" :disabled="empty" @click="emit('side-question')">
        {{ t('assistant.sideQuestion.open') }}
      </AppButton>
    </div>

    <div @mouseleave="hot = null">
      <template v-for="group in view.groups" :key="group.key">
        <div class="row group-head">
          <span class="name">{{ t(`activityPanel.context.${group.key}Group`) }}</span>
          <span class="num">{{ formatTokenCount(group.tokens) }}</span>
          <span class="pct">{{ formatWindowPercent(group.tokens, view.window) }}</span>
        </div>
        <div
          v-for="row in group.rows"
          :key="row.key"
          class="row"
          :class="{ hot: hot === row.key }"
          @mouseenter="hot = row.key"
        >
          <span class="name">
            <span class="dot" :style="{ background: colorOf(row.key) }" />
            {{ t(`activityPanel.context.part.${row.key}`) }}
          </span>
          <span class="num">{{ formatTokenCount(row.tokens) }}</span>
          <span class="pct strong">{{ formatWindowPercent(row.tokens, view.window) }}</span>
        </div>
      </template>

      <div class="divider" />
      <div class="row dim" :class="{ hot: hot === 'buffer' }" @mouseenter="hot = 'buffer'">
        <span class="name"
          ><span class="dot dot-buffer" />{{ t('activityPanel.context.buffer') }}</span
        >
        <span class="num">{{ formatTokenCount(view.buffer) }}</span>
        <span class="pct">{{ formatWindowPercent(view.buffer, view.window) }}</span>
      </div>
      <div class="row dim" :class="{ hot: hot === 'free' }" @mouseenter="hot = 'free'">
        <span class="name"><span class="dot dot-free" />{{ t('activityPanel.context.free') }}</span>
        <span class="num">{{ formatTokenCount(view.free) }}</span>
        <span class="pct">{{ formatWindowPercent(view.free, view.window) }}</span>
      </div>
    </div>

    <template v-if="view.deferred.builtin || view.deferred.mcp">
      <div class="divider" />
      <div v-if="view.deferred.builtin" class="row dim">
        <span class="name"
          ><span class="dot dot-none" />{{ t('activityPanel.context.deferredBuiltin') }}</span
        >
        <span class="num">{{ formatTokenCount(view.deferred.builtin) }}</span>
        <span class="pct">—</span>
      </div>
      <div v-if="view.deferred.mcp" class="row dim">
        <span class="name"
          ><span class="dot dot-none" />{{ t('activityPanel.context.deferredMcp') }}</span
        >
        <span class="num">{{ formatTokenCount(view.deferred.mcp) }}</span>
        <span class="pct">—</span>
      </div>
    </template>

    <template v-if="hasLists">
      <div class="divider" />

      <div v-if="view.lists.builtin.length" class="list" :class="{ open: opened.has('builtin') }">
        <button type="button" class="list-head" @click="toggle('builtin')">
          <PhCaretRight class="caret" />
          <span>{{ t('activityPanel.context.list.builtin') }}</span>
          <span class="count">{{ builtinCount }}</span>
        </button>
        <div v-if="opened.has('builtin')" class="list-body">
          <div v-for="item in view.lists.builtin" :key="item.category" class="item">
            <span class="label">
              {{ t(`profile.tools.category.${item.category}`)
              }}<span class="sub">{{ item.tools }}</span>
            </span>
            <span class="num">{{ formatTokenCount(item.tokens) }}</span>
          </div>
          <AppButton variant="link" size="small" class="settings-link" @click="openToolSettings">
            {{ t('activityPanel.context.toolSettings') }}
          </AppButton>
        </div>
      </div>

      <div v-if="view.lists.mcp.length" class="list" :class="{ open: opened.has('mcp') }">
        <button type="button" class="list-head" @click="toggle('mcp')">
          <PhCaretRight class="caret" />
          <span>{{ t('activityPanel.context.list.mcp') }}</span>
          <span class="count">{{ mcpCount }}</span>
        </button>
        <div v-if="opened.has('mcp')" class="list-body">
          <div
            v-for="server in view.lists.mcp"
            :key="server.server"
            class="list"
            :class="{ open: opened.has(`mcp:${server.server}`) }"
          >
            <button type="button" class="item item-toggle" @click="toggle(`mcp:${server.server}`)">
              <PhCaretRight class="caret" />
              <span class="label">{{ server.server }}</span>
              <span class="num">{{ formatTokenCount(server.tokens) }}</span>
            </button>
            <div v-if="opened.has(`mcp:${server.server}`)" class="list-body">
              <div v-for="tool in server.tools" :key="tool.name" class="item muted">
                <span class="label mono">{{ tool.name }}</span>
                <span class="num">{{ formatTokenCount(tool.tokens) }}</span>
              </div>
            </div>
          </div>
        </div>
      </div>

      <div v-if="view.lists.skills.length" class="list" :class="{ open: opened.has('skills') }">
        <button type="button" class="list-head" @click="toggle('skills')">
          <PhCaretRight class="caret" />
          <span>{{ t('activityPanel.context.list.skills') }}</span>
          <span class="count">{{ view.lists.skills.length }}</span>
        </button>
        <div v-if="opened.has('skills')" class="list-body">
          <div v-for="skill in view.lists.skills" :key="skill.name" class="item">
            <span class="label">{{ skill.name }}</span>
            <span class="num">{{ formatTokenCount(skill.tokens) }}</span>
          </div>
        </div>
      </div>

      <div v-if="view.lists.injected.length" class="list" :class="{ open: opened.has('injected') }">
        <button type="button" class="list-head" @click="toggle('injected')">
          <PhCaretRight class="caret" />
          <span>{{ t('activityPanel.context.list.injected') }}</span>
          <span class="count">{{ view.lists.injected.length }}</span>
        </button>
        <div v-if="opened.has('injected')" class="list-body">
          <div v-for="item in view.lists.injected" :key="item.key" class="item">
            <span class="label">{{ t(`activityPanel.context.injected.${item.key}`) }}</span>
            <span class="num">{{ formatTokenCount(item.tokens) }}</span>
          </div>
        </div>
      </div>
    </template>
  </section>
</template>

<script setup lang="ts">
/**
 * 活动面板的上下文块。算数在 `contextBreakdown.ts`，这里只画。
 *
 * 三个动作原来在顶栏「⋯」菜单里，挪过来时规则一条没改：跑着的时候「压缩」「清空」
 * 不能点（会和本轮抢同一份历史），「侧边提问」能点（那正是最想问「它在干嘛」的时候）。
 */
import { computed, ref, toRef } from 'vue'
import { useI18n } from 'vue-i18n'
import { useRouter } from 'vue-router'
import { PhCaretRight } from '@phosphor-icons/vue'
import AppButton from '@renderer/components/AppButton.vue'
import { useChatSessionsStore } from '@renderer/store/modules/chatSessions'
import type { ContextPartKey } from '@core/shared/contextComposition'
import { useContextUsage } from '../../composables/useContextUsage'
import { formatTokenCount } from '../../composables/tokenUsageFormat'
import { buildContextBreakdown, formatWindowPercent } from '../../composables/contextBreakdown'

const props = defineProps<{
  chatSid?: string
  running?: boolean
  freshable?: boolean
  empty?: boolean
}>()

const emit = defineEmits<{
  (e: 'side-question'): void
  (e: 'fresh-context'): void
}>()

const { t } = useI18n()
const router = useRouter()
const store = useChatSessionsStore()
const { usage, compacting, compact } = useContextUsage(toRef(props, 'chatSid'))

const composition = computed(() =>
  props.chatSid ? store.getContextComposition(props.chatSid) : undefined
)

const view = computed(() =>
  buildContextBreakdown(usage.value ?? { tokens: 0, contextWindow: 0 }, composition.value)
)

/** 进度条上的已用段：对话内容在前、固定内容在后，和表的顺序一致 */
const segments = computed(() => view.value.groups.flatMap((group) => group.rows))

const builtinCount = computed(() =>
  view.value.lists.builtin.reduce((sum, item) => sum + item.tools, 0)
)
const mcpCount = computed(() =>
  view.value.lists.mcp.reduce((sum, server) => sum + server.tools.length, 0)
)
const hasLists = computed(() => {
  const lists = view.value.lists
  return Boolean(
    lists.builtin.length || lists.mcp.length || lists.skills.length || lists.injected.length
  )
})

/** 鼠标停在哪一行：进度条上只亮那一段 */
const hot = ref<string | null>(null)

const opened = ref(new Set<string>())
function toggle(id: string): void {
  const next = new Set(opened.value)
  if (next.has(id)) next.delete(id)
  else next.add(id)
  opened.value = next
}

const COLORS: Record<ContextPartKey, string> = {
  messages: 'var(--color-series-messages)',
  toolResults: 'var(--color-series-tool-results)',
  injected: 'var(--color-series-injected)',
  images: 'var(--color-series-images)',
  mcpTools: 'var(--color-series-mcp-tools)',
  mcpInstructions: 'var(--color-series-mcp-instructions)',
  builtinTools: 'var(--color-series-fixed-1)',
  system: 'var(--color-series-fixed-2)',
  skills: 'var(--color-series-fixed-3)',
  instructions: 'var(--color-series-fixed-4)'
}

function colorOf(key: ContextPartKey): string {
  return COLORS[key]
}

function widthOf(tokens: number): string {
  const window = view.value.window
  return window > 0 ? `${(tokens / window) * 100}%` : '0%'
}

function openToolSettings(): void {
  void router.push({ path: '/preferences', query: { tab: 'tools' } })
}
</script>

<style scoped lang="less">
.used-line {
  display: flex;
  align-items: baseline;
  justify-content: space-between;
  margin-bottom: 6px;
  font-size: 14px;

  b {
    font-weight: var(--font-weight-semibold);
  }
}

.used-total {
  font-size: 13px;
  font-variant-numeric: tabular-nums;
  color: var(--color-text-secondary);
}

.bar {
  display: flex;
  height: 6px;
  margin-bottom: 10px;
  overflow: hidden;
  border-radius: 3px;
  background: var(--color-bg-sunken);
}

.seg {
  height: 100%;
  transition: opacity var(--motion-fast);
}

.used-plain {
  background: var(--color-text-secondary);
}

.buffer {
  background: repeating-linear-gradient(
    135deg,
    color-mix(in srgb, var(--color-text-muted) 35%, transparent) 0 3px,
    transparent 3px 6px
  );
}

.bar.focus .seg:not(.hot) {
  opacity: 0.25;
}

.actions {
  display: flex;
  gap: 6px;
  margin: 2px 0 8px;
}

.row {
  display: grid;
  grid-template-columns: 1fr 52px 48px;
  column-gap: 8px;
  align-items: center;
  margin: 0 -6px;
  padding: 3px 6px;
  border-radius: var(--radius-sm);
  font-size: 13px;

  &.hot {
    background: var(--color-bg-surface-hover);
  }

  &.dim .name {
    color: var(--color-text-secondary);
  }

  &.dim .pct {
    color: var(--color-text-muted);
  }
}

.group-head {
  margin-top: 8px;
  font-size: 12px;
  color: var(--color-text-muted);

  .name {
    color: var(--color-text-muted);
  }
}

.name {
  display: flex;
  align-items: center;
  gap: 8px;
  min-width: 0;
  white-space: nowrap;
  color: var(--color-text-primary);
}

.num,
.pct {
  text-align: right;
  font-variant-numeric: tabular-nums;
}

.num {
  color: var(--color-text-secondary);
}

.pct.strong {
  font-weight: var(--font-weight-medium);
}

.dot {
  flex: none;
  width: 8px;
  height: 8px;
  border-radius: 2px;
}

.dot-buffer {
  background: repeating-linear-gradient(135deg, var(--color-text-muted) 0 2px, transparent 2px 4px);
  outline: 1px solid var(--color-border-strong);
  outline-offset: -1px;
}

.dot-free {
  outline: 1px solid var(--color-border-strong);
  outline-offset: -1px;
}

.dot-none {
  visibility: hidden;
}

.divider {
  height: 1px;
  margin: 6px 0;
  background: var(--color-separator);
}

.list-head,
.item-toggle {
  display: flex;
  align-items: center;
  gap: 6px;
  width: 100%;
  padding: 4px 0;
  border: none;
  background: none;
  font: inherit;
  font-size: 13px;
  color: var(--color-text-primary);
  text-align: left;
  cursor: pointer;

  &:focus-visible {
    outline: 2px solid var(--color-border-focus);
    outline-offset: 1px;
  }
}

.caret {
  flex: none;
  font-size: 12px;
  color: var(--color-text-muted);
  transition: transform var(--motion-fast);
}

.list.open > .list-head > .caret,
.list.open > .item-toggle > .caret {
  transform: rotate(90deg);
}

.count {
  margin-left: auto;
  font-variant-numeric: tabular-nums;
  color: var(--color-text-secondary);
}

.list-body {
  padding-left: 18px;
}

.item {
  display: flex;
  align-items: center;
  gap: 6px;
  padding: 3px 0;
  font-size: 13px;
  color: var(--color-text-secondary);

  .label {
    flex: 1;
    min-width: 0;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }

  &.muted {
    color: var(--color-text-muted);
  }
}

.item-toggle {
  color: var(--color-text-secondary);
}

.sub {
  margin-left: 4px;
  font-variant-numeric: tabular-nums;
  color: var(--color-text-muted);
}

.mono {
  font-family: var(--font-family-mono);
  font-size: 11px;
}

.settings-link {
  margin-top: 2px;
  padding: 0;
}
</style>
