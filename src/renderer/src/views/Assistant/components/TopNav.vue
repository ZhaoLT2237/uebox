<template>
  <div class="top-nav">
    <!-- 左侧标题区域：仅在知识库模式下显示 -->
    <div v-if="notebookMode" class="left">
      <span class="notebook-title">{{ t('notebook.detail.chatWithKnowledge') }}</span>
    </div>
    <div class="right">
      <!-- 状态监控留在顶栏当小图标：很多人不用它，并进活动面板会占掉一大块 -->
      <EditorStatusMonitor :chat-sid="chatSid" :pending-project-name="pendingProjectName" />
      <!--
        活动面板的开关。原来顶栏上的工程胶囊和「⋯」菜单（上下文用量、压缩、清空、
        侧边提问）都挪进了面板。面板收起时上下文快满，在开关上亮一个点 ——
        就是原来「⋯」按钮上那个点。
      -->
      <button
        v-if="showActivityToggle"
        type="button"
        class="panel-toggle"
        :class="{ on: activityOpen }"
        :aria-label="t('activityPanel.toggle')"
        :aria-pressed="activityOpen"
        :title="t('activityPanel.toggle')"
        @click="toggleActivity"
      >
        <PhSidebarSimple class="toggle-icon" mirrored aria-hidden="true" />
        <span v-if="!activityOpen && contextHigh" class="toggle-dot" aria-hidden="true" />
      </button>
    </div>
  </div>
</template>

<script setup lang="ts">
import { toRef } from 'vue'
import { useI18n } from 'vue-i18n'
import { PhSidebarSimple } from '@phosphor-icons/vue'
import EditorStatusMonitor from './EditorStatusMonitor.vue'
import { useContextUsage } from '../composables/useContextUsage'
import { useActivityPanel } from '../composables/useActivityPanel'

/**
 * TopNav 组件属性
 * @prop notebookMode - 是否为知识库模式，为 true 时左侧显示"与知识库对话"标题
 */
const props = defineProps<{
  notebookMode?: boolean
  /** 当前对话 ID：状态监控据此找这条对话的工程 */
  chatSid?: string
  /** 对话还没建出来时的待定工程归属（侧边栏在工程标题上点「+」新建的对话） */
  pendingProjectName?: string
  /** 只有对话页有活动面板；欢迎页没有可显示的状态 */
  showActivityToggle?: boolean
}>()

const { t } = useI18n()
const { high: contextHigh } = useContextUsage(toRef(props, 'chatSid'))
const { open: activityOpen, toggle: toggleActivity } = useActivityPanel()
</script>

<style scoped lang="less">
.top-nav {
  width: 100%;
  display: flex;
  align-items: center;
  justify-content: space-between;
  padding: 8px 24px;
  color: var(--color-text-primary);
}

.left {
  display: flex;
  align-items: center;
  gap: 12px;

  .notebook-title {
    font-size: 15px;
    font-weight: 500;
    color: var(--color-text-primary);
  }
}

.right {
  // 非知识库模式下左侧那块是 v-if 掉的，只靠 space-between 会把这组挤到最左边
  margin-left: auto;
  display: inline-flex;
  align-items: center;
  gap: 12px;
  cursor: default;
}

.panel-toggle {
  position: relative;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  padding: 4px 6px;
  border: none;
  border-radius: 6px;
  background: none;
  color: var(--color-text-secondary);
  font: inherit;
  cursor: pointer;

  &:hover,
  &.on {
    color: var(--color-text-primary);
  }

  &.on {
    background: var(--color-bg-surface-hover);
  }

  &:focus-visible {
    outline: 2px solid var(--color-border-focus);
    outline-offset: 1px;
  }
}

.toggle-icon {
  font-size: 16px;
}

.toggle-dot {
  position: absolute;
  top: 3px;
  right: 3px;
  width: 6px;
  height: 6px;
  border-radius: 50%;
  background: var(--color-warning-solid);
}
</style>
