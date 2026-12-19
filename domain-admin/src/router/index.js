import { LOGIN_TOKEN } from '@/global/constants'
import { localCache } from '@/utils/cache'
import { firstMenu, resetFirstMenu } from '@/utils/map-menus'
import { createRouter, createWebHashHistory } from 'vue-router'
import useLoginStore from '@/stores/login/login'

const router = createRouter({
  history: createWebHashHistory(),

  routes: [
    {
      path: "/",
      redirect: '/main'
    },
    {
      path: '/login',
      component: () => import('../views/login/login.vue'),
      meta: { title: "登录" }
    },
    {
      name: 'main',
      path: '/main',
      component: () => import('../views/main/main.vue'),
      children: [
        {
          path: 'profile',
          component: () => import('../views/main/profile/profile.vue'),
          meta: { title: '个人信息' }
        }
      ]
    },
    {
      path: '/:pathMatch(.*)',
      component: () => import('../views/not-found/NotFound.vue')
    }
  ]
})


let routesLoaded = false


router.beforeEach(async (to, from) => {
  const token = localCache.getCache(LOGIN_TOKEN)


  if (to.path.startsWith('/main') && !token) {
    return '/login'
  }


  if (token) {
    try {
      const payload = JSON.parse(atob(token.split('.')[1]))
      const currentTime = Math.floor(Date.now() / 1000)
      if (payload.exp && payload.exp < currentTime) {
        ElMessage({
          message: '登录过期, 请重新登录',
          type: 'warning',
          duration: 1300,
          showClose: true
        })
        await new Promise(resolve => setTimeout(resolve, 1300))
        localCache.removeCache(LOGIN_TOKEN)
        routesLoaded = false
        return '/login'
      }
    } catch (err) {
      ElMessage({
        message: "登录信息解析失败, 请重新登录",
        type: 'error',
        duration: 1500,
        showClose: true
      })
      await new Promise(resolve => setTimeout(resolve, 1300))
      localCache.removeCache(LOGIN_TOKEN)
      routesLoaded = false
      return '/login'
    }
  }


  if (to.path === '/login' && token) {
    try {
      const payload = JSON.parse(atob(token.split('.')[1]))
      const currentTime = Math.floor(Date.now() / 1000)
      if (payload.exp && payload.exp >= currentTime) {
        const loginStore = useLoginStore()
        if (!routesLoaded) {
          resetFirstMenu()
          await loginStore.loadLocalCacheAction()
          routesLoaded = true
        }
        return firstMenu?.url || '/main'
      }
    } catch (err) {
      localCache.removeCache(LOGIN_TOKEN)
    }
  }


  // 已登录用户主动访问登录页且 token 已失效/不存在 → 重置路由加载标记，
  // 保证下次登录（同一次页面会话内登出再登录）时守卫会重新拉取菜单
  if (to.path === '/login') {
    routesLoaded = false
  }


  if (token && to.path.startsWith('/main') && !routesLoaded) {
    const loginStore = useLoginStore()
    // 2026-12-18 登录慢排查: 刚点登录时 loginAccountAction 已经拉过用户信息/菜单并 addRoute 注册了动态路由,
    // 这里再 loadLocalCacheAction 会把 菜单 + 角色全集 + 菜单全集 原样再请求一轮, 登录关键路径
    // 变成 登录接口 → 用户信息/菜单 → 菜单/全集 三轮串行请求, 每轮在跨境链路上都可能 1~2s,
    // 表现为"点登录后没反应, 等一会才跳转"。store 里已有菜单 = 刚登录过, 直接放行;
    // 刷新页面时 pinia 状态为空, 仍走下面的兜底重新拉取(行为不变)。
    if (loginStore.userMenus.length) {
      routesLoaded = true
    } else {
      resetFirstMenu()
      await loginStore.loadLocalCacheAction()
      routesLoaded = true

      return { ...to, replace: true }
    }
  }


  if (to.path === '/main') {
    return firstMenu?.url
  }


  if (to.meta.title) {
    document.title = to.meta.title
  } else {
    document.title = "网页管理系统"
  }
})

export default router
