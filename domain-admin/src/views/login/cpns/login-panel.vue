<template>
  <div class="login-panel">
    <!-- 登录卡片(参考语雀登录页的版式, 配色沿用蓝色): 品牌 → 表单 → 忘记密码 → 登录按钮 → 记住密码 -->
    <div class="login-card">
      <div class="brand">
        <img class="brand-logo" src="@/assets/img/full-screen-loading.gif" alt="" />
        <h1 class="brand-name">EFBox</h1>
      </div>

      <!-- 账号 / 密码(保持账号密码登录, 没有做手机号/第三方登录) -->
      <panel-account ref="accountRef" @submit="handleLoginBtnClick" />

      <div class="form-extra">
        <a href="javascript:;" class="forgot-link">忘记密码?</a>
      </div>

      <!-- 点击后按钮立刻转圈 + "登录中...": 登录接口在跨境链路上可能要 1~2s, 没有动画会像没反应 -->
      <button class="login-btn" :class="{ 'is-loading': isLoading }" @click="handleLoginBtnClick" :disabled="isLoading">
        <loader-circle v-if="isLoading" class="btn-spin" :size="18" :stroke-width="2.5" />
        <span>{{ isLoading ? '登录中...' : '登录' }}</span>
      </button>

      <label class="remember">
        <input type="checkbox" v-model="isRemPwd" class="checkbox" />
        <span class="checkbox-label">记住密码</span>
      </label>
    </div>
  </div>
</template>

<script setup>
import { ref, watch } from 'vue'
import { LoaderCircle } from 'lucide-vue-next'
import PanelAccount from './panel-account.vue'
import { localCache } from '@/utils/cache'


const activeName = ref('account')

const isRemPwd = ref(localCache.getCache('isRemPwd') ?? false)

const accountRef = ref()

const isLoading = ref(false)

watch(isRemPwd, (newValue) => {
  localCache.setCache('isRemPwd', newValue)
})


async function handleLoginBtnClick() {
  if (activeName.value === 'account') {
    // 防重复提交: 按钮 disabled 只管点击, 表单回车 submit 还能再次触发本函数(2026-11-19)
    if (isLoading.value) return
    isLoading.value = true
    try {
      await accountRef.value?.loginAction(isRemPwd.value)
    } finally {
      isLoading.value = false
    }
  }
}
</script>

<style lang="less" scoped>
.login-panel {
  width: 100%;
  display: flex;
  justify-content: center;
}

.login-card {
  box-sizing: border-box;
  width: 360px; /* 含内边距的总宽(用户反馈 420 太宽, 收窄) */
  max-width: 100%;
  background: #fff;
  border-radius: 12px;
  box-shadow: 0 4px 24px rgba(0, 0, 0, 0.08);
  padding: 40px 36px 32px;
}

/* 品牌区: 动图 logo + 名称并排居中 */
.brand {
  display: flex;
  align-items: center;
  justify-content: center;
  gap: 10px;
  margin-bottom: 32px;

  .brand-logo {
    width: 36px;
    height: 36px;
    object-fit: contain;
  }

  /* 与侧栏品牌行一致: 用蓝色、600, 不用加粗黑字 */
  .brand-name {
    margin: 0;
    font-size: 26px;
    font-weight: 600;
    letter-spacing: -0.01em;
    // color: #3b82f6;
    line-height: 1;
  }
}

.form-extra {
  margin-top: 14px;

  .forgot-link {
    font-size: 14px;
    color: #5f6368;
    text-decoration: none;
    transition: color 0.2s ease;

    &:hover {
      color: #3b82f6;
    }
  }
}

.login-btn {
  display: flex;
  align-items: center;
  justify-content: center;
  gap: 8px;
  width: 100%;
  height: 44px;
  margin-top: 24px;
  border: none;
  border-radius: 6px;
  background: #3b82f6;
  color: #fff;
  font-size: 15px;
  font-weight: 500;
  font-family: inherit;
  cursor: pointer;
  transition: background 0.2s ease;

  &:hover:not(:disabled) {
    background: #2563eb;
  }

  &:active:not(:disabled) {
    background: #1d4ed8;
  }

  /* 加载中: 保持实心蓝底 + 转圈, 不要变灰(变灰像"按钮坏了"而不是"在处理") */
  &.is-loading,
  &:disabled {
    cursor: progress;
  }

  .btn-spin {
    animation: btn-spin 0.8s linear infinite;
  }
}

@keyframes btn-spin {
  to {
    transform: rotate(360deg);
  }
}

.remember {
  display: flex;
  align-items: center;
  margin-top: 20px;
  cursor: pointer;
  user-select: none;

  .checkbox {
    position: relative;
    width: 16px;
    height: 16px;
    margin: 0;
    cursor: pointer;
    appearance: none;
    border: 1px solid #d1d5db;
    border-radius: 50%; /* 语雀风格: 圆形勾选框 */
    background: #fff;
    transition: all 0.2s ease;

    &:checked {
      background: #3b82f6;
      border-color: #3b82f6;

      &::after {
        content: '';
        position: absolute;
        left: 4.5px;
        top: 1.5px;
        width: 4px;
        height: 8px;
        border: solid #fff;
        border-width: 0 1.5px 1.5px 0;
        transform: rotate(45deg);
      }
    }

    &:hover {
      border-color: #3b82f6;
    }
  }

  .checkbox-label {
    margin-left: 8px;
    font-size: 14px;
    color: #5f6368;
  }
}

@media (max-width: 480px) {
  .login-card {
    padding: 32px 24px 28px;
    box-shadow: none;
  }

  .brand {
    margin-bottom: 26px;

    .brand-name {
      font-size: 24px;
    }
  }
}
</style>
