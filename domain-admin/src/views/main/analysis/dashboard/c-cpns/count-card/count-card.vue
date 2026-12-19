<template>
  <div class="count-card">
    <div class="header">
      <span class="title">{{ title }}</span>
      <el-tooltip :content="tips" placement="top" effect="dark">
        <el-icon><Warning /></el-icon>
      </el-tooltip>
    </div>
    <div class="content">
      <span ref="count1Ref">{{ number1 }}</span>
    </div>
    <div class="footer">
      <span>{{ subtitle }}</span>
      <span ref="count2Ref">{{ number2 }}</span>
    </div>
  </div>
</template>

<script setup>
import { CountUp } from 'countup.js'
import { ref, onMounted } from 'vue'

const props = defineProps({
  title: {
    type: String,
    default: '房源总销量'
  },
  tips: {
    type: String,
    default: '房源总销量'
  },
  number1: {
    type: Number,
    default: 509989
  },
  number2: {
    type: Number,
    default: 509989
  },
  subtitle: {
    type: String,
    default: '房源总销量'
  }
})


const count1Ref = ref() // countRef是span类型, 可以用HTMLElement类型代替, 不用写的特别详细。
const count2Ref = ref()
const countOption = {
  prefix: '￥',

}



onMounted(() => {
  const countup1 = new CountUp(count1Ref.value, props.number1, countOption)
  const countup2 = new CountUp(count2Ref.value, props.number2, countOption)
  countup1.start()
  countup2.start()
})

</script>

<style lang="less" scoped>
/* 统计卡(参考 Attu 概览卡): 白底 + 细边框 + 12px 圆角, 上标签 / 大数字 / 下说明 */
.count-card {
  display: flex;
  flex-direction: column;
  justify-content: center;
  gap: 6px;
  min-height: 130px;
  padding: 18px 20px;
  background: white;
  border: 1px solid #e8eaed;
  border-radius: 12px;
  box-shadow: 0 1px 2px rgba(0, 0, 0, 0.04);

  .header {
    display: flex;
    align-items: center;
    justify-content: space-between;
    font-size: 13px;
    color: #5f6368;
  }

  .content {
    display: flex;
    align-items: center;
    font-size: 28px;
    font-weight: 600;
    line-height: 1.2;
    color: #202124;
    font-variant-numeric: tabular-nums;
  }

  .footer {
    display: flex;
    gap: 6px;
    font-size: 13px;
    color: #5f6368;
  }
}
</style>
