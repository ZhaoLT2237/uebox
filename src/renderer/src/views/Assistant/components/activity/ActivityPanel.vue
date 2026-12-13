<template>
  <aside class="activity-panel" :class="{ floating }" :aria-label="t('activityPanel.toggle')">
    <section class="activity-block">
      <div class="block-head">
        <span class="block-title">{{ t('activityPanel.project.title') }}</span>
      </div>
      <SessionProjectChip
        variant="row"
        :chat-sid="chatSid"
        :pending-project-name="pendingProjectName"
        placement="bottom"
      />
    </section>

    <PlanBlock :plan="activity.plan" :live="running && activity.planIsLatest" />

    <ContextBlock
      :chat-sid="chatSid"
      :running="running"
      :freshable="freshable"
      :empty="empty"
      @side-question="emit('side-question')"
      @fresh-context="emit('fresh-context')"
    />

    <SessionTailBlocks :activity="activity" :running="running" />
  </aside>
</template>

<script setup lang="ts">
/**
 * 对话页的活动面板：这条对话的状态放在一列里。
 *
 * 块的顺序和取舍见 `docs/上下文构成-2026-12-13.md` 第 3 节。没内容的块自己不出现
 * （上下文块在第一次请求之前没有数）。固定成一列还是悬浮由外面（Welcome）按宽度定，
 * 这里只管 `floating` 时换一身样子。
 */
import { computed } from 'vue'
import { useI18n } from 'vue-i18n'
import type { ChatMessage } from '@renderer/store/modules/chatMessages'
import { collectSessionActivity } from '../../composables/sessionActivity'
import SessionProjectChip from '../SessionProjectChip.vue'
import ContextBlock from './ContextBlock.vue'
import PlanBlock from './PlanBlock.vue'
import SessionTailBlocks from './SessionTailBlocks.vue'

const props = defineProps<{
  chatSid?: string
  pendingProjectName?: string
  /** 这条对话的消息：计划、改动、产出从这里汇总 */
  messages?: ChatMessage[]
  running?: boolean
  freshable?: boolean
  empty?: boolean
  /** 放不下时浮在聊天区右侧 */
  floating?: boolean
}>()

const emit = defineEmits<{
  (e: 'side-question'): void
  (e: 'fresh-context'): void
}>()

const { t } = useI18n()

const activity = computed(() => collectSessionActivity(props.messages ?? []))
</script>

<style scoped lang="less">
.activity-panel {
  flex: none;
  width: 300px;
  height: 100%;
  overflow-y: auto;
  border-left: 1px solid var(--color-border-subtle);
  background: var(--color-bg-surface);
  color: var(--color-text-primary);

  // 放不下时：贴在聊天区右边的浮框，聊天区和右侧内嵌页面都不让宽度
  &.floating {
    position: absolute;
    z-index: 20;
    top: 52px;
    height: auto;
    // 底下留出输入框那一截：浮框盖住发送按钮和模型选择，这一轮就没法发了
    max-height: calc(100% - 210px);
    border: 1px solid var(--color-border);
    border-radius: var(--radius-xl);
    background: var(--color-bg-raised);
    box-shadow: var(--shadow-menu);
  }
}

:deep(.activity-block) {
  padding: 12px 14px;
  border-bottom: 1px solid var(--color-separator);

  &:last-child {
    border-bottom: none;
  }
}

:deep(.block-head) {
  display: flex;
  align-items: baseline;
  justify-content: space-between;
  margin-bottom: 8px;
}

:deep(.block-meta) {
  font-size: 12px;
  font-variant-numeric: tabular-nums;
  color: var(--color-text-muted);
}

:deep(.block-title) {
  font-size: 12px;
  font-weight: var(--font-weight-medium);
  color: var(--color-text-muted);
}
</style>
