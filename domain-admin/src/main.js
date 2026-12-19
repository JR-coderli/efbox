import { createApp } from 'vue'
import App from './App.vue'

import "normalize.css"
// Inter 字体本地打包(只带 Latin 子集 400/500/600/700, 每个 woff2 约 24KB, 不走外网;
// 中文不在子集里, 自动落到字体栈后面的苹方/微软雅黑)
import "@fontsource/inter/latin-400.css"
import "@fontsource/inter/latin-500.css"
import "@fontsource/inter/latin-600.css"
import "@fontsource/inter/latin-700.css"
import "./assets/css/index.css"
import "./assets/css/theme.css"
import icons from './global/register-icons.js'
import router from './router'
import pinia from './stores'

const app = createApp(App)
app.use(icons)
app.use(pinia)
app.use(router)
app.mount('#app')
