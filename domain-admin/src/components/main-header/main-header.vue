<template>
  <div class="main-header">
    <!-- 移动端抽屉入口: 桌面端的折叠按钮已移到侧栏 logo 行, 但移动端侧栏默认收起在屏幕外,
         必须在顶栏留一个按钮才能打开抽屉(main.vue checkMobile 强制 isFold=true) -->
    <button
      v-if="isMobile"
      class="mobile-menu-btn"
      type="button"
      title="打开菜单"
      @click="emit('foldChange', false)"
    >
      <panel-left-open :size="20" :stroke-width="1.75" />
    </button>
    <div class="content">
      <header-crumb />
      <div class="content-right">
        <!-- <header-recent /> -->
        <header-info />
      </div>
    </div>
  </div>
</template>

<script setup>
import { PanelLeftOpen } from 'lucide-vue-next'
import HeaderInfo from './c-cpns/header-info.vue'
import HeaderCrumb from './c-cpns/header-crumb.vue'
import HeaderRecent from './c-cpns/header-recent.vue'


const props = defineProps({
  isMobile: {
    type: Boolean,
    default: false
  },
  isFold: {
    type: Boolean,
    default: false
  }
})


const emit = defineEmits(['foldChange'])
</script>

<style lang="less" scoped>
.main-header {
  display: flex;
  align-items: center;
  flex: 1;
  height: 100%;
  background-color: #fff;
  border-bottom: 1px solid #e8eaed;

  .mobile-menu-btn {
    display: none; /* 仅移动端(≤768px)显示 */
  }

  .content {
    display: flex;
    justify-content: space-between;
    align-items: center;
    flex: 1;
    /* 顶栏自身(el-header)不留白, 但里面的元素离左右边缘留一点间距, 紧贴着不好看(用户 2026-12-21) */
    padding: 0 30px;
    padding-right: 20px;
    min-width: 0;

    .content-right {
      display: flex;
      align-items: center;
      gap: 16px;
    }
  }
}


@media (max-width: 768px) {
  .main-header {
    .mobile-menu-btn {
      display: flex;
      align-items: center;
      justify-content: center;
      width: 36px;
      height: 36px;
      margin-left: 12px;
      border: none;
      border-radius: 8px;
      background: transparent;
      color: #5f6368;
      cursor: pointer;

      &:hover {
        background-color: #f1f3f4;
        color: #202124;
      }
    }

    .content {
      padding: 0 12px;


      :deep(.header-crumb) {
        display: none;
      }
    }
  }
}


@media (max-width: 480px) {
  .main-header {
    .mobile-menu-btn {
      width: 32px;
      height: 32px;
      margin-left: 8px;
    }

    .content {
      padding: 0 8px;
    }
  }
}
</style>
