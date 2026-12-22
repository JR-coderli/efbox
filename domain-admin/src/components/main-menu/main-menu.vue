<template>
  <div class="main-menu" :class="{ 'is-fold': isFold, 'is-mobile-open': isMobileOpen }">
    <!-- Logo 行(与顶栏等高 56px): 品牌动图 + 名称 + 折叠按钮(折叠态变成骑在右边框上的小图钉) -->
    <div class="logo">
      <img class="logo-mark" src="@/assets/img/full-screen-loading.gif" alt="" />
      <h2 v-show="!isFold" class="logo-title">EFBox</h2>
      <!-- 图钉: 固定侧栏。默认不固定(点内容区会自动收起); 固定后内容区交互不收起(折叠态下不显示) -->
      <button
        v-show="!isFold"
        class="pin-toggle"
        :class="{ 'is-on': isPinned }"
        type="button"
        :title="isPinned ? '取消固定侧栏(点内容区会自动收起)' : '固定侧栏(点内容区不再自动收起)'"
        @click.stop="emit('pinChange')"
      >
        <pin :size="16" :stroke-width="1.75" :fill="isPinned ? 'currentColor' : 'none'" />
      </button>
      <button
        class="fold-toggle"
        type="button"
        :title="isFold ? '展开侧栏' : '收起侧栏'"
        @click.stop="emit('foldChange', !isFold)"
      >
        <panel-left-close v-if="!isFold" :size="16" :stroke-width="1.75" />
        <panel-left-open v-else :size="20" :stroke-width="2" />
      </button>
    </div>

    <!-- Menu -->
    <div class="menu-container">
      <div class="menu-list">
        <!-- 遍历一级菜单 -->
        <div
          v-for="item in userMenus"
          :key="item.id"
          :data-id="item.id"
          :data-level="1"
          class="menu-item-wrapper"
          @mouseenter="handleMouseEnter(item)"
          @mouseleave="handleMouseLeave"
        >
          <!-- 一级菜单(图标: 后端存的 Element 图标名经 icon-map 解析成 lucide) -->
          <div
            class="menu-item"
            :class="{ 'is-active': isParentActive(item) }"
            @click="handleParentClick(item)"
          >
            <div class="menu-item-content">
              <span class="menu-icon">
                <component :is="resolveMenuIcon(item.icon)" :size="18" :stroke-width="1.75" />
              </span>
              <span v-show="!isFold" class="menu-label">{{ item.name }}</span>
              <span v-show="!isFold && item.directLink !== 1 && item.children && item.children.length > 0" class="menu-arrow" :class="{ 'is-expanded': expandedMenus.includes(item.id) }">
                <chevron-down :size="16" :stroke-width="2" />
              </span>
            </div>
          </div>

          <!-- 展开状态的子菜单: --ai(选中序号 1-based)直接绑在容器上——
               CSS 变量只能父→子继承, 绑子项上 ::after 拿不到(踩过的坑) -->
          <div
            v-show="!isFold && item.directLink !== 1 && expandedMenus.includes(item.id)"
            class="submenu"
            :data-parent-id="item.id"
            :style="activeSubIndex(item)"
          >
            <div
              v-for="subitem in item.children"
              :key="subitem.id"
              :data-id="subitem.id"
              :data-level="2"
              :data-parent-id="item.id"
              class="submenu-item"
              :class="{ 'is-active': currentRouteId === subitem.id }"
              @click="handleItemClick(subitem)"
            >
              <span class="submenu-icon">
                <component :is="resolveSubMenuIcon(subitem)" :size="14" :stroke-width="1.75" />
              </span>
              <span class="submenu-label">{{ subitem.name }}</span>
            </div>
          </div>

          <!-- 折叠状态下的悬浮弹出层 -->
          <transition name="submenu-fade">
            <div
              v-if="isFold && item.directLink !== 1 && hoveredMenuId === item.id && item.children && item.children.length > 0"
              class="submenu-popup"
              @mouseenter="handlePopupEnter"
              @mouseleave="handlePopupLeave"
            >
              <div class="submenu-popup-inner">
                <div
                  v-for="subitem in item.children"
                  :key="subitem.id"
                  class="submenu-popup-item"
                  :class="{ 'is-active': currentRouteId === subitem.id }"
                  @click="handleItemClick(subitem)"
                >
                  <span class="submenu-popup-icon">
                    <component :is="resolveSubMenuIcon(subitem)" :size="14" :stroke-width="1.75" />
                  </span>
                  <span class="submenu-popup-label">{{ subitem.name }}</span>
                </div>
              </div>
            </div>
          </transition>
        </div>
      </div>
    </div>

    <!-- 底部: 版本号 + 顶栏显示开关(原先被注释掉的 bottom-actions, 移到这里) -->
    <div class="menu-footer">
      <span v-show="!isFold" class="version">v{{ APP_VERSION }}</span>
      <button
        class="footer-btn"
        type="button"
        :title="isHeaderVisible ? '隐藏顶部栏' : '显示顶部栏'"
        @click="toggleHeaderVisible"
      >
        <panel-top-open v-if="isHeaderVisible" :size="16" :stroke-width="1.75" />
        <panel-top-close v-else :size="16" :stroke-width="1.75" />
      </button>
    </div>
  </div>
</template>

<script setup>
import { ref, computed, watch } from 'vue'
import { ChevronDown, PanelLeftClose, PanelLeftOpen, PanelTopClose, PanelTopOpen, Pin } from 'lucide-vue-next'
import useLoginStore from '@/stores/login/login'
import useMainStore from '@/stores/main/main'
import { useRoute, useRouter } from 'vue-router'
import { mapPathToMenu } from '@/utils/map-menus'
import { resolveMenuIcon, resolveSubMenuIcon } from '@/utils/icon-map'
import { APP_VERSION } from '@/global/constants'


const mainStore = useMainStore()
const isHeaderVisible = computed(() => mainStore.isHeaderVisible)


function toggleHeaderVisible() {
  mainStore.toggleHeaderVisible()
}


const loginStore = useLoginStore()
const userMenus = computed({
  get: () => loginStore.userMenus,
  set: (value) => {
    loginStore.userMenus = value
  }
})


const props = defineProps({
  isFold: {
    type: Boolean,
    default: false
  },
  isMobileOpen: {
    type: Boolean,
    default: false
  },
  // 侧栏是否固定(图钉): 状态由 main.vue 持有并持久化, 这里只显示 + 上报点击
  isPinned: {
    type: Boolean,
    default: false
  }
})

// foldChange: 折叠按钮已从顶栏移到侧栏 logo 行, 由 main.vue 统一处理折叠状态
// pinChange: 点图钉切换固定状态
const emit = defineEmits(['menuItemClick', 'foldChange', 'pinChange'])


const expandedMenus = ref([])


const hoveredMenuId = ref(null)
let hideTimer = null



// 菜单排序功能已移除：统一按数据库返回的顺序显示



function handleMouseEnter(item) {
  if (hideTimer) {
    clearTimeout(hideTimer)
    hideTimer = null
  }
  if (props.isFold && item.children && item.children.length > 0) {
    hoveredMenuId.value = item.id
  }
}


function handleMouseLeave() {
  hideTimer = setTimeout(() => {
    hoveredMenuId.value = null
  }, 150)
}


function handlePopupEnter() {
  if (hideTimer) {
    clearTimeout(hideTimer)
    hideTimer = null
  }
}


function handlePopupLeave() {
  hoveredMenuId.value = null
}


const router = useRouter()
function handleItemClick(item) {
  router.push(item.url)
  emit('menuItemClick')
}


const route = useRoute()
const currentRouteId = computed(() => {
  const pathMenu = mapPathToMenu(route.path, userMenus.value)
  return pathMenu?.id
})

// 选中子项在组内的序号(1-based), 绑到 .submenu 容器的行内 style 上:
// ::after 蓝段按它定位; 该组无选中项时返回 null(变量缺省 → 蓝段 hidden)
function activeSubIndex(item) {
  if (!item.children) return null
  const idx = item.children.findIndex((c) => c.id === currentRouteId.value)
  if (idx === -1) return null
  const count = item.children.length
  // 几何: 容器 padding-top=4px, 行高 36px。行 i(0-based) 顶缘 = 4 + i*36。
  // 2026-12-21 用户拍板: 蓝段统一 18px 高, 始终垂直居中所选二级菜单那一行(top = 行顶 + 9),
  // 不再区分首项贴顶/末项贴底/仅一项沾满(2026-11-20 的贴边规则作废)。
  // 直接算好 --seg-top/--seg-h 传入(CSS 属性选择器匹配不了 Vue 的行内变量格式, 已弃)。
  const rowTop = 4 + idx * 36
  const segTop = `${rowTop + 9}px`
  const segH = '18px'
  return { '--ai': idx + 1, '--ac': count, '--seg-top': segTop, '--seg-h': segH, '--ai-show': 'visible' }
}


function isParentActive(item) {

  if (item.directLink === 1) {
    const pathMenu = mapPathToMenu(route.path, userMenus.value)
    return pathMenu?.id === item.id
  }

  if (!item.children || item.children.length === 0) return false
  return item.children.some(child => child.id === currentRouteId.value)
}


function handleParentClick(item) {
  if (item.directLink === 1) {
    router.push(item.url)
    emit('menuItemClick')
    return
  }

  if (props.isFold) {

    if (item.children && item.children.length > 0) {
      handleItemClick(item.children[0])
    }
  } else {

    const index = expandedMenus.value.indexOf(item.id)
    if (index > -1) {
      expandedMenus.value.splice(index, 1)
    } else {
      expandedMenus.value.push(item.id)
    }
  }
}


if (currentRouteId.value) {
  userMenus.value.forEach(item => {
    if (item.children && item.children.some(child => child.id === currentRouteId.value)) {
      expandedMenus.value.push(item.id)
    }
  })
}


watch(currentRouteId, (newVal) => {
  if (newVal) {
    userMenus.value.forEach(item => {
      if (item.children && item.children.some(child => child.id === newVal)) {
        if (!expandedMenus.value.includes(item.id)) {
          expandedMenus.value.push(item.id)
        }
      }
    })
  }
})
</script>

<style lang="less" scoped>
/* 侧栏: 浅灰底 #f9f9f9、256px/折叠 64px。选中态 = 浅蓝胶囊 rgb(211,227,245) + 深色加粗字 + 蓝色选中段
   (用户 2026-12-21 定稿: 蓝底蓝字不适配灰底、白胶囊黑字难看、深灰胶囊太突兀、纯灰胶囊不够辨识),
   版式参考 Attu: logo 行与顶栏等高、折叠按钮在 logo 行右侧、底部版本/开关区。 */
.main-menu {
  height: 100%;
  background-color: var(--app-bg-sidebar); /* 浅灰, 让右侧白色内容区成为视觉重点 */
  border-right: 1px solid #e8eaed;
  display: flex;
  flex-direction: column;
  transition: width 0.3s ease;
  width: 225px; /* 用户 2026-12-22 指定 */

  &.is-fold {
    width: 64px;
  }
}


.logo {
  position: relative;
  display: flex;
  align-items: center;
  height: 56px;
  padding: 0 12px 0 16px;
  border-bottom: 1px solid #e8eaed;
  flex-shrink: 0;

  .logo-mark {
    width: 32px;
    height: 32px;
    flex-shrink: 0;
    object-fit: contain;
  }

  .logo-title {
    flex: 1;
    margin-left: 10px;
    font-size: 17px;
    font-weight: normal;
    letter-spacing: -0.01em;
    color: #202124;
    white-space: nowrap;
    overflow: hidden;
    text-overflow: ellipsis;
    user-select: none;
  }
}

/* 图钉(固定侧栏): 与折叠按钮同款方块; 固定时只把图标填实并稍微加深一点, 不高亮不抢注意力(用户 2026-12-22) */
.pin-toggle {
  display: flex;
  align-items: center;
  justify-content: center;
  width: 28px;
  height: 28px;
  border: none;
  border-radius: 8px;
  background: transparent;
  color: #9aa0a6;
  cursor: pointer;
  flex-shrink: 0;
  margin-right: 4px;
  transition: background-color 0.2s ease, color 0.2s ease;

  &:hover {
    background: #f1f3f4;
    color: #202124;
  }

  &.is-on {
    color: #5f6368;
  }
}

/* 折叠按钮: 展开态在 logo 行右侧; 折叠态变成骑在右边框上的小图钉 */
.fold-toggle {
  display: flex;
  align-items: center;
  justify-content: center;
  width: 32px;
  height: 32px;
  border: none;
  border-radius: 8px;
  background: transparent;
  color: #5f6368;
  cursor: pointer;
  flex-shrink: 0;
  transition: background-color 0.2s ease, color 0.2s ease;

  &:hover {
    background: #f1f3f4;
    color: #202124;
  }
}

.is-fold {
  .logo {
    justify-content: center;
    padding: 0;
  }

  /* 折叠态的展开按钮: 骑在右边框上的圆形图钉, 放大到 24px 才好点(用户反馈 20px 太小) */
  .fold-toggle {
    position: absolute;
    right: -14px;
    top: 50%;
    transform: translateY(-50%);
    width: 28px;
    height: 28px;
    border-radius: 50%;
    background: #fff;
    border: 1px solid #e8eaed;
    color: #5f6368;
    z-index: 2;

    &:hover {
      border-color: #dadce0;
      color: #202124;
      background: #fff;
    }
  }
}


.menu-container {
  position: relative;
  flex: 1;
  min-height: 0;
  overflow-y: auto;
  overflow-x: visible;
}


.is-fold {
  .menu-container {
    overflow: visible;
  }
}

.menu-list {
  padding: 8px 0;
}


.menu-item-wrapper {
  position: relative;
  transition: transform 0.15s ease;

  &.sortable {
    .menu-item,
    .submenu-item {
      cursor: move;
      transition: background 0.15s ease, transform 0.15s ease;
    }
  }
}


.menu-item {
  margin: 0 8px 4px 8px;
  border-radius: 12px;
  cursor: pointer;
  transition: background-color 0.2s ease;

  &:hover {
    background-color: #f1f3f4;
  }

  &.is-active {
    background-color: #d3e3f5;

    .menu-icon {
      color: #202124;
    }

    .menu-label {
      color: #202124; /* 选中不加粗(用户 2026-12-21) */
    }
  }
}

.menu-item-content {
  display: flex;
  align-items: center;
  height: 40px;
  padding: 0 12px;
}

.drag-handle {
  color: #aaa;
  cursor: grab;
  display: flex;
  align-items: center;
  justify-content: center;
  margin-right: 4px;

  &:active {
    cursor: grabbing;
  }
}

.menu-icon {
  display: flex;
  align-items: center;
  justify-content: center;
  width: 24px;
  height: 24px;
  color: #5f6368;
  flex-shrink: 0;
}

.menu-label {
  flex: 1;
  margin-left: 12px;
  font-size: 14px;
  color: #202124;
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
  user-select: none;
}

.menu-arrow {
  width: 20px;
  height: 20px;
  display: flex;
  align-items: center;
  justify-content: center;
  color: #5f6368;
  transition: transform 0.2s ease;

  &.is-expanded {
    transform: rotate(180deg);
  }
}

.is-fold {
  .menu-item {
    margin: 0 8px 8px 8px;

    .menu-item-content {
      justify-content: center;
      padding: 0;
    }
  }

  .menu-icon {
    margin: 0;
  }


  .menu-item-wrapper:hover .menu-item {
    background-color: #eceef2;

    .menu-icon {
      color: #202124;
    }
  }

  /* 选中的分组在折叠态要保持深灰, hover 时不被上面的灰色 hover 盖掉 */
  .menu-item-wrapper:hover .menu-item.is-active {
    background-color: #c2d7f0; /* 选中项 hover: 比胶囊再深一档的同色系 */

    .menu-icon {
      color: #202124;
    }
  }
}


.submenu-popup {
  position: absolute;
  left: 100%;
  top: 0;
  margin-left: 8px;
  z-index: 1000;
  background: #fff;
  border: 1px solid #e8eaed;
  border-radius: 10px;
  box-shadow: 0 4px 16px rgba(60, 64, 67, 0.15);
  min-width: 160px;
  overflow: visible;


  &::before {
    content: '';
    position: absolute;
    left: -10px;
    top: 12px;
    width: 0;
    height: 0;
    border-top: 10px solid transparent;
    border-bottom: 10px solid transparent;
    border-right: 10px solid #fff;
  }
}

.submenu-popup-inner {
  padding: 4px 6px;
}

.submenu-popup-item {
  display: flex;
  align-items: center;
  height: 36px;
  padding: 0 12px;
  border-radius: 8px;
  cursor: pointer;
  transition: background-color 0.15s ease;

  &:hover {
    background-color: #f1f3f4;
  }

  &.is-active {
    background-color: #d3e3f5;

    .submenu-popup-label {
      color: #202124;
    }
  }
}

.submenu-popup-icon {
  display: flex;
  align-items: center;
  justify-content: center;
  width: 18px;
  margin-right: 8px;
  color: #9aa0a6;
  flex-shrink: 0;
}

.submenu-popup-item.is-active .submenu-popup-icon {
  color: #202124;
}

.submenu-popup-label {
  font-size: 14px;
  color: #202124;
  white-space: nowrap;
  user-select: none;
}


.submenu-fade-enter-active,
.submenu-fade-leave-active {
  transition: all 0.15s ease;
}

.submenu-fade-enter-from,
.submenu-fade-leave-to {
  opacity: 0;
  transform: translateX(-8px);
}

.submenu-fade-enter-to,
.submenu-fade-leave-from {
  opacity: 1;
  transform: translateX(0);
}


.submenu {
  /* 一级→二级连接线(2026-11-19, 参考 Binom 风格): 一条贯穿竖线(2px 浅灰), 无横线。
     ★ 选中段高亮(参考图同款): 选中项模板上带 --ai(序号, 1-based)+--ai-show,
     .submenu 自身的 ::after 按序号定位画蓝色段——不借子项定位, padding/margin 随便改都不影响。
     行高 36px: 第 i 段 top = 22px(竖线顶) + (i-1)*36px, 高 36px。 */
  position: relative;
  padding: 4px 0 12px 40px;

  /* 浅灰长竖线: 顶=首行顶(4px padding), 底=末行底(到 12px padding 内缘)——
     完整盖住整组二级菜单(此前按"中心到中心"裁剪显得短了半截) */
  &::before {
    content: '';
    position: absolute;
    left: 30px;
    top: 4px; /* 容器 padding-top, 即首个子项顶缘 */
    bottom: 12px; /* 容器 padding-bottom, 即末个子项底缘 */
    width: 2px;
    border-radius: 1px;
    background: #e5e7eb;
  }

    /* 选中段(蓝): 垂直居中所选行(18px 高),
     和 ::before 同轴同口径; 变量绑在 .submenu 容器行内 style(activeSubIndex);
     无选中时 --ai-show 缺省 hidden 不显示 */
  &::after {
    content: '';
    position: absolute;
    /* 宽 4px 居中骑在浅灰竖线(2px@left:30~32px, 中轴 31px)上: left 29 ~ 33, 左右各超出 1px */
    left: 29px;
    width: 4px;
    border-radius: 2px;
    background: #005edc; /* 用户指定 */
    visibility: var(--ai-show, hidden);
    /* 位置/高度: activeSubIndex 直接算好 —— 18px 高、垂直居中所选行(行顶 + 9px), 首末项也一样 */
    top: var(--seg-top, calc(4px + (var(--ai, 1) - 1) * 36px + 9px));
    height: var(--seg-h, 18px);
    /* 切换选中项时蓝段平滑滑动: --ai 变化 → calc(插值) → top 过渡(同组内上下移动有动画;
       跨组时 --ai-show 先 hidden(位移无意义), 出现时淡入 */
    transition: top 0.25s cubic-bezier(0.4, 0, 0.2, 1), height 0.25s cubic-bezier(0.4, 0, 0.2, 1), visibility 0.25s;
  }



  .submenu-item {
    display: flex;
    align-items: center;
    height: 36px;
    padding: 0 16px;
    margin: 0 8px;
    border-radius: 12px;
    cursor: pointer;
    transition: background-color 0.2s ease;

    &:hover {
      background-color: #f1f3f4;
    }

    &.is-active {
      background-color: #d3e3f5;

      .submenu-label {
        color: #202124;
      }
    }

    .drag-handle {
      margin-right: 6px;
    }
  }
}

.submenu-label {
  font-size: 14px;
  color: #5f6368;
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
  user-select: none;
}

/* 二级菜单图标(2026-12-21): 14px 线条图标, 选中时跟文字一起变深色 */
.submenu .submenu-item .submenu-icon {
  display: flex;
  align-items: center;
  justify-content: center;
  width: 18px;
  margin-right: 8px;
  color: #9aa0a6;
  flex-shrink: 0;
}

.submenu .submenu-item.is-active .submenu-icon {
  color: #202124;
}


:deep(.sortable-ghost) {
  opacity: 0.4;
  background: #eceef2;
}

:deep(.sortable-chosen) {
  background: #eceef2;
}

:deep(.sortable-drag) {
  opacity: 0.8;
  background: #eceef2;
}


:deep(.sortable-drag > *) {
  pointer-events: none;
}


/* 底部区: 版本号 + 顶栏显示开关 */
.menu-footer {
  display: flex;
  align-items: center;
  justify-content: space-between;
  padding: 10px 14px 10px 16px;
  border-top: 1px solid #e8eaed;
  flex-shrink: 0;

  .version {
    font-size: 12px;
    color: #9aa0a6;
    font-family: ui-monospace, "JetBrains Mono", "SF Mono", Consolas, Menlo, monospace;
  }
}

.footer-btn {
  display: flex;
  align-items: center;
  justify-content: center;
  width: 28px;
  height: 28px;
  border: none;
  border-radius: 8px;
  background: transparent;
  color: #5f6368;
  cursor: pointer;
  transition: background-color 0.2s ease, color 0.2s ease;

  &:hover {
    background: #f1f3f4;
    color: #202124;
  }
}

.is-fold {
  .menu-footer {
    justify-content: center;
    padding: 10px 0;
  }
}


.menu-container {
  &::-webkit-scrollbar {
    width: 6px;
  }

  &::-webkit-scrollbar-track {
    background: transparent;
  }

  &::-webkit-scrollbar-thumb {
    background: #dadce0;
    border-radius: 3px;

    &:hover {
      background: #bdc1c6;
    }
  }
}


@media (max-width: 1024px) {
  .logo {
    padding: 0 12px 0 12px;

    .logo-title {
      font-size: 16px;
    }
  }

  .menu-item-content {
    height: 36px;
    padding: 0 12px;
  }

  .submenu {
    padding-left: 40px;

    .submenu-item {
      height: 32px;
      padding: 0 12px;
    }
  }

  .submenu-label {
    font-size: 13px;
  }
}


@media (max-width: 768px) {
  .main-menu {
    position: fixed;
    left: 0;
    top: 0;
    bottom: 0;
    width: 280px;
    height: 100vh;
    z-index: 1000;
    transform: translateX(-100%);
    transition: transform 0.3s ease;
    border-right: 1px solid #e8eaed;
    box-shadow: 2px 0 8px rgba(0, 0, 0, 0.1);
    overflow: hidden;

    &.is-mobile-open {
      transform: translateX(0);
    }
  }


  .logo {
    height: 56px;
    padding: 0 12px 0 20px;
    justify-content: flex-start;

    .logo-title {
      font-size: 18px;
    }
  }

  .menu-item {
    margin: 0 12px;

    .menu-item-content {
      height: 48px;
      padding: 0 16px;
    }
  }

  .menu-icon {
    width: 24px;
    height: 24px;
  }

  .menu-label {
    font-size: 16px;
    margin-left: 16px;
  }

  .menu-arrow {
    width: 24px;
    height: 24px;
  }

  .submenu {
    padding: 0 0 4px 56px;

    .submenu-item {
      height: 44px;
      padding: 0 16px;
      margin: 0 12px;

      &:hover {
        background-color: #f1f3f4;
      }
    }
  }

  .submenu-label {
    font-size: 15px;
  }
}


@media (max-width: 480px) {
  .main-menu {
    width: 100%;
  }
}
</style>
