<template>
  <div class="login">
    <login-panel></login-panel>
  </div>
</template>

<script setup>
import { onMounted } from 'vue'
import LoginPanel from './cpns/login-panel.vue';

// 登录页打开时就把后台主框架(main.vue 及其依赖的侧栏/顶栏组件)的 chunk 预下载好,
// 用户输账号密码的这几秒正好把下载做完, 点登录后就不用再等这一段(跨境链路慢, 2026-12-21)
onMounted(() => {
  import('@/views/main/main.vue').catch(() => {})
})
</script>

<style lang="less" scoped>
.login {
  display: flex;
  justify-content: center;
  align-items: center;
  width: 100%;
  height: 100vh;
  background: #f5f6f7;
}


@media (max-width: 768px) {
  .login {
    padding: 20px;
    align-items: flex-start;
    padding-top: 8vh;
  }
}

@media (max-width: 480px) {
  .login {
    padding: 16px;
    padding-top: 6vh;
  }
}
</style>
