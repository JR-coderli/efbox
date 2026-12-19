<template>
  <div class="chart-card">
    <!-- header 不传就不渲染标题(此前用 el-card 默认 header, 三张无标题图会显示占位文字) -->
    <div v-if="header" class="chart-card__header">{{ header }}</div>
    <div class="chart-card__body">
      <slot>默认的内容</slot>
    </div>
  </div>
</template>

<script setup>
const props = defineProps({
  header: {
    type: String,
    default: ''
  }
})
</script>

<style lang="less" scoped>
/* 图表卡: 与统计卡同一套卡片口径(白底 + 细边框 + 12px 圆角) */
.chart-card {
  background: #fff;
  border: 1px solid #e8eaed;
  border-radius: 12px;
  box-shadow: 0 1px 2px rgba(0, 0, 0, 0.04);

  &__header {
    padding: 14px 20px;
    font-size: 14px;
    font-weight: 600;
    color: #202124;
    border-bottom: 1px solid #e8eaed;
  }

  &__body {
    padding: 16px 20px;
  }
}
</style>
