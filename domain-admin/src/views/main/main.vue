<template>
  <div class="main">
    <!-- 移动端遮罩层 -->
    <div
      v-if="isMobile && !isFold"
      class="mobile-overlay"
      @click="handleFoleChange(true)"
    ></div>

    <el-container class="main-content">
      <!-- 侧边栏：移动端使用抽屉模式，桌面端使用固定模式 -->
      <el-aside
        :class="['main-aside', { 'is-mobile': isMobile, 'is-open': !isFold }]"
        :width="isFold ? '64px' : '225px'"
      >
        <main-menu
          :is-fold="isFold"
          :is-pinned="isPinned"
          :is-mobile-open="isMobile && !isFold"
          @menu-item-click="handleMenuItemClick"
          @fold-change="handleFoleChange"
          @pin-change="handlePinChange"
        />
      </el-aside>
      <el-container>
        <!-- 移动端强制显示: 打开侧栏抽屉的按钮在顶栏里, 顶栏收起就没入口了 -->
        <el-header v-show="isHeaderVisible || isMobile" height="56px">
          <main-header :is-fold="isFold" :is-mobile="isMobile" @fold-change="handleFoleChange" />
        </el-header>
        <!-- 未固定侧栏时, 点内容区任意位置自动收起侧栏(用户 2026-12-21) -->
        <el-main @click="handleMainClick"><router-view /></el-main>
      </el-container>
    </el-container>
  </div>
</template>

<script setup>
import MainHeader from '@/components/main-header/main-header.vue'
import MainMenu from '@/components/main-menu/main-menu.vue'
import useMainStore from '@/stores/main/main'
import { localCache } from '@/utils/cache'
import { ref, onMounted, onUnmounted, computed, watch } from 'vue'


const mainStore = useMainStore()

const isHeaderVisible = computed(() => mainStore.isHeaderVisible)


const SIDEBAR_FOLD_KEY = 'main/sidebarFold'
// 侧栏固定(图钉): 默认不固定; 固定后点内容区不再自动收起。记到本地缓存, 刷新后保持
const SIDEBAR_PINNED_KEY = 'main/sidebarPinned'



const isFold = ref(localCache.getCache(SIDEBAR_FOLD_KEY) ?? false)
const isPinned = ref(localCache.getCache(SIDEBAR_PINNED_KEY) ?? false)
const isMobile = ref(false)


function checkMobile() {
  isMobile.value = window.innerWidth <= 768

  if (isMobile.value && !isFold.value) {
    isFold.value = true
  }
}

function handlePinChange() {
  isPinned.value = !isPinned.value
  localCache.setCache(SIDEBAR_PINNED_KEY, isPinned.value)
}

// 未固定 + 侧栏展开 + 非移动端 时, 点内容区任意位置 → 收起侧栏。
// 移动端抽屉有自己的关闭逻辑(菜单项/遮罩), 不走这里; 弹窗等挂到 body 的元素不在 .el-main 内, 不会触发
function handleMainClick() {
  if (isPinned.value || isFold.value || isMobile.value) return
  handleFoleChange(true)
}

function handleFoleChange(flag) {
  isFold.value = flag

  localCache.setCache(SIDEBAR_FOLD_KEY, flag)
}


watch(isFold, (newVal) => {
  localCache.setCache(SIDEBAR_FOLD_KEY, newVal)
})


function handleMenuItemClick() {
  if (isMobile.value) {
    isFold.value = true
  }
}

onMounted(() => {
  checkMobile()
  window.addEventListener('resize', checkMobile)
})

onUnmounted(() => {
  window.removeEventListener('resize', checkMobile)
})
</script>

<style lang="less" scoped>
.main {
  height: 100%;
  position: relative;


  .mobile-overlay {
    position: fixed;
    top: 0;
    left: 0;
    right: 0;
    bottom: 0;
    background-color: rgba(0, 0, 0, 0.5);
    z-index: 99;
    animation: fadeIn 0.3s ease;
  }

  @keyframes fadeIn {
    from {
      opacity: 0;
    }
    to {
      opacity: 1;
    }
  }

  .main-content {
    height: 100%;

    .main-aside {
      overflow: visible;
      background-color: transparent;
      /* 不要给 aside 加 width 过渡: 宽度逐帧变化会让右侧整页(大表格/图表)每帧重排, 折叠时明显卡顿。
         布局宽度直接一步切到终态(只重排一次), 收展动画交给 main-menu 自己在 aside 内部做。 */
      transition: none;
      z-index: 100;


      &.is-mobile {
        position: fixed;
        top: 0;
        left: 0;
        height: 100vh;
        z-index: 100;
        width: 280px !important;
        transform: translateX(-100%);
        transition: transform 0.3s ease;

        &.is-open {
          transform: translateX(0);
        }
      }
    }

    .el-header {
      padding: 0; /* 顶栏左右不留白: 左紧贴侧栏、右紧贴屏幕边缘(Element 默认是 0 20px) */
    }

    .el-main {

      background-color: #fff; /* 内容区白底(右侧是重点), 侧栏浅灰 */


      overflow-x: hidden;
      overflow-y: visible;
    }
  }
}


@media (min-width: 769px) {
  .main .mobile-overlay {
    display: none;
  }
}


@media (max-width: 768px) {
  .main {
    .main-content {
      .el-aside {
        width: 280px !important;
      }

      .el-header {
        padding: 0;
      }

      .el-main {
        padding: 12px;
      }
    }
  }
}


@media (max-width: 480px) {
  .main {
    .main-content {
      .el-header {
        padding: 0;
      }

      .el-main {
        padding: 8px;
      }
    }
  }
}
</style>
