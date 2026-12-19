<template>
  <div class="tabs-page">
    <!-- 顶部 Tab 菜单栏（Material 风格：等宽分栏、选中蓝字+底部蓝色指示条、浅灰分隔线）。
         页面入口由「媒体点击」菜单项控制，进到页面后三个 Tab 人人都可用 -->
    <div class="tab-bar">
      <div
        v-for="tab in VISIBLE_TABS"
        :key="tab.key"
        class="tab-item"
        :class="{ 'is-active': activeTab === tab.key }"
        @click="switchTab(tab.key)"
      >{{ tab.label }}</div>
    </div>

    <!-- 三个面板分属各自文件：懒挂载（首次切到才渲染，onMounted 才发请求）
         + v-show 保活（切走不销毁，切回保留筛选/分页状态、不重复请求） -->
    <tracker-overview-panel v-if="visited.overview" v-show="activeTab === 'overview'" />
    <clicks-panel v-if="visited.clicks" v-show="activeTab === 'clicks'" />
    <conversions-panel v-if="visited.conversions" v-show="activeTab === 'conversions'" />
    <error-logs-panel v-if="visited.errors" v-show="activeTab === 'errors'" />
  </div>
</template>

<script setup>
import { ref, reactive, watch } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { localCache } from '@/utils/cache'
import TrackerOverviewPanel from './tracker-overview-panel.vue'
import ClicksPanel from './clicks-panel.vue'
import ConversionsPanel from '../conversions/conversions.vue'
import ErrorLogsPanel from '../error-logs/error-logs.vue'

const route = useRoute()
const router = useRouter()

// Tab 定义：key 用于 ?tab= 参数(2026-11-20 加「图表」=tracker 一键总览)
const TABS = [
  // 2026-11-25 临时隐藏「图表」Tab，组件与联动逻辑保留；恢复时删除 hidden 即可
  { key: 'overview', label: '图表', hidden: true },
  { key: 'clicks', label: '媒体点击' },
  { key: 'conversions', label: '转化回传' },
  { key: 'errors', label: '错误日志' }
]

const VISIBLE_TABS = TABS.filter((tab) => !tab.hidden)
const TAB_KEYS = VISIBLE_TABS.map((t) => t.key)

// 记住用户最后一次所在的 Tab（localStorage，跨会话保留）：
// 再次从菜单进入「日志」页且 URL 未指定 ?tab= 时，直接回到上次离开的 Tab
const LAST_TAB_KEY = 'ef_tracker_last_tab'
function readLastTab() {
  const saved = localCache.getCache(LAST_TAB_KEY)
  return TAB_KEYS.includes(saved) ? saved : 'clicks'
}

// ?tab= 参数 → 合法 tab key；优先级：URL 显式指定 > 上次记住的 > 第一个 Tab
function normalizeTab(tab) {
  return TAB_KEYS.includes(tab) ? tab : readLastTab()
}

const activeTab = ref(normalizeTab(route.query.tab))
localCache.setCache(LAST_TAB_KEY, activeTab.value)
const visited = reactive({ overview: false, clicks: false, conversions: false, errors: false })
visited[activeTab.value] = true

function switchTab(tab) {
  if (!tab || tab === activeTab.value) return
  activeTab.value = tab
  visited[tab] = true
  localCache.setCache(LAST_TAB_KEY, tab) // 记住最后一次选择的 Tab
  // 同步到 ?tab=（replace 不产生历史记录；刷新/分享链接/旧路径 redirect 都能还原 Tab）
  router.replace({ query: { ...route.query, tab } })
}

// 浏览器前进/后退改变 ?tab= 时跟随切换
watch(
  () => route.query.tab,
  (tab) => {
    const t = normalizeTab(tab)
    if (t !== activeTab.value) {
      activeTab.value = t
      visited[t] = true
      localCache.setCache(LAST_TAB_KEY, t)
    }
  }
)
</script>

<style lang="less" scoped>
.tabs-page {
  min-height: 100%;
}

/* 分段式 tab(参考 Attu): 灰底容器 + 白色激活胶囊; 选中文字沿用项目主蓝 */
.tab-bar {
  display: flex;
  gap: 4px;
  margin: 8px 8px 0;
  padding: 4px;
  background: #f1f3f4;
  border-radius: 12px;
}

.tab-item {
  position: relative;
  flex: 1;
  height: 40px;
  line-height: 40px;
  text-align: center;
  font-size: 14px;
  font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Inter, Roboto, "PingFang SC", "Microsoft YaHei", "Helvetica Neue", Arial, sans-serif;
  color: #5f6368;
  background: transparent;
  border-radius: 8px;
  cursor: pointer;
  user-select: none;
  transition: color 0.2s, background-color 0.2s, box-shadow 0.2s;

  &:hover {
    color: #202124;
  }

  &.is-active {
    color: #1a73e8;
    font-weight: 600;
    background: #fff;
    box-shadow: 0 1px 2px rgba(0, 0, 0, 0.06);

    &:hover {
      color: #1a73e8;
    }
  }
}
</style>
