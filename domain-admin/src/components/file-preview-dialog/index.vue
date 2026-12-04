<template>
  <!-- 图片: Element Plus 全屏图片查看器 —— 与落地页列表点击预览图(el-image preview-src-list)用的是同一个组件、同一套参数:
       滚轮/按钮缩放、旋转、翻转、拖动, 点遮罩或 ESC 关闭 -->
  <el-image-viewer
    v-if="viewerUrl"
    :url-list="[viewerUrl]"
    teleported
    hide-on-click-modal
    close-on-press-escape
    @close="viewerUrl = ''"
  />

  <!-- 非图片(PDF / xlsx·xls·csv 表格 / 其他): 页内弹窗, 替代 window.open 新窗口。
       固定高度 + 弹性布局: 顶边距 4vh + 82vh < 100vh 不出滚动条; destroy-on-close 关闭即卸载 iframe / 大表格 DOM -->
  <el-dialog
    v-model="visible"
    :title="file.filename"
    width="86%"
    top="4vh"
    style="max-width: 1400px;"
    class="file-preview-dialog"
    destroy-on-close
    @closed="reset"
  >
    <!-- 表格: sheet 切换 + 行数提示 -->
    <div v-if="kind === 'sheet' && !loading" class="fp-toolbar">
      <div v-if="sheetNames.length > 1" class="fp-sheet-tabs">
        <button
          v-for="(name, i) in sheetNames"
          :key="i"
          class="fp-sheet-tab"
          :class="{ active: i === activeSheet }"
          type="button"
          :title="name"
          @click="switchSheet(i)"
        >{{ name }}</button>
      </div>
      <span class="fp-hint">{{ sheetHint }}</span>
    </div>

    <div ref="stageRef" class="fp-stage">
      <div v-if="loading" class="fp-center">加载中…</div>
      <iframe v-else-if="kind === 'pdf'" :src="file.url" class="fp-pdf" title="PDF preview" />
      <template v-else-if="kind === 'sheet'">
        <table v-if="rows.length" class="fp-sheet">
          <tbody>
            <tr v-for="(row, r) in rows" :key="r">
              <td v-for="(cell, c) in row" :key="c" :title="cell">{{ cell }}</td>
            </tr>
          </tbody>
        </table>
        <div v-else class="fp-center">表格为空或无法解析，请 <a :href="file.url" target="_blank" rel="noopener">在新窗口打开</a></div>
      </template>
      <div v-else class="fp-center">该文件类型暂不支持页内预览，请 <a :href="file.url" target="_blank" rel="noopener">在新窗口打开</a></div>
    </div>

    <template #footer>
      <a class="fp-open-new" :href="file.url" target="_blank" rel="noopener">在新窗口打开</a>
      <el-button @click="visible = false">关闭</el-button>
    </template>
  </el-dialog>
</template>

<script setup>
import { ref, computed, nextTick } from 'vue'

/**
 * 文件页内预览。付款管理 / 收款管理共用。
 * 用法: <FilePreviewDialog ref="fpRef" /> ; fpRef.value.open({ url, filename, mimetype? })
 *   url 必传(调用方自己拼好可访问的完整地址); 类型按扩展名判断为主(mimetype 对 xlsx/xls 常是
 *   application/octet-stream, 不可靠), 图片额外参考 mimetype。
 * 图片 → 全屏图片查看器(同落地页列表); PDF → iframe; xlsx/xls/csv → SheetJS 浏览器内解析; 其他 → 新窗口入口
 */

const viewerUrl = ref('') // 非空 = 显示全屏图片查看器(图片走这条路, 不进弹窗)
const visible = ref(false)
const file = ref({ url: '', filename: '', mimetype: '' })
const kind = ref('other') // image | pdf | sheet | other
const loading = ref(false)

// ===== 类型识别 =====
const IMG_EXT = /\.(jpe?g|png|gif|webp|bmp|svg|avif)$/i
const SHEET_EXT = /\.(xlsx|xlsm|xls|csv)$/i
function detectKind(f) {
  const name = f.filename || ''
  const mime = f.mimetype || ''
  if (IMG_EXT.test(name) || mime.startsWith('image/')) return 'image'
  if (/\.pdf$/i.test(name) || mime === 'application/pdf') return 'pdf'
  if (SHEET_EXT.test(name)) return 'sheet'
  return 'other'
}

// ===== 对外: open({ url, filename, mimetype }) =====
function open(f) {
  reset()
  file.value = { url: f.url || '', filename: f.filename || '', mimetype: f.mimetype || '' }
  if (!file.value.url) return
  kind.value = detectKind(file.value)
  if (kind.value === 'image') {
    viewerUrl.value = file.value.url
    return
  }
  visible.value = true
  if (kind.value === 'sheet') loadWorkbook(file.value.url)
}
defineExpose({ open })

function reset() {
  kind.value = 'other'
  loading.value = false
  rows.value = []
  sheetNames.value = []
  activeSheet.value = 0
  totalRows.value = 0
  workbook = null
  viewerUrl.value = ''
}

// ===== 表格预览(xlsx / xls / csv) =====
// SheetJS 用动态 import 懒加载: 只有真的预览表格时才拉这个包(独立 chunk, 不进首屏)。
// 解析完全在浏览器内完成, 文件不经过任何第三方在线预览服务(财务文件不出本机)。
// raw:false 取单元格"显示文本"(日期/数字按表格里的格式), blankrows:false 跳过空行
const rows = ref([])
const sheetNames = ref([])
const activeSheet = ref(0)
const totalRows = ref(0)
const stageRef = ref(null)
let workbook = null
let xlsxMod = null
const MAX_PREVIEW_ROWS = 2000 // 超大表只渲染前 N 行, 避免几万个 <td> 卡死弹窗
const sheetHint = computed(() => {
  if (!totalRows.value) return ''
  return totalRows.value > MAX_PREVIEW_ROWS
    ? `共 ${totalRows.value} 行，仅显示前 ${MAX_PREVIEW_ROWS} 行`
    : `共 ${totalRows.value} 行`
})

async function loadWorkbook(url) {
  loading.value = true
  try {
    const [mod, res] = await Promise.all([import('xlsx'), fetch(url)])
    if (!res.ok) throw new Error('HTTP ' + res.status)
    xlsxMod = mod
    const buf = await res.arrayBuffer()
    // CSV 是纯文本: SheetJS 对无 BOM 的字节数组默认按 Latin-1 解码, 中文会乱码 → 自己解码后以字符串传入;
    // xlsx / xls 是二进制(内部 UTF-8 / UTF-16), 直接 arrayBuffer
    workbook = /\.csv$/i.test(file.value.filename || '')
      ? xlsxMod.read(decodeText(buf), { type: 'string' })
      : xlsxMod.read(buf, { type: 'array' })
    sheetNames.value = workbook.SheetNames.slice()
    activeSheet.value = 0
    renderActiveSheet()
  } catch (err) {
    console.error('[file-preview] 表格解析失败:', err)
    rows.value = []
  } finally {
    loading.value = false
  }
}

// 文本解码: 先按 UTF-8 严格解码(含非法字节序列则抛错), 失败再按 GBK——
// 中文 Windows 的 Excel "另存为 CSV" 默认是 GBK 编码, 两种来源的 CSV 都要能正常显示
function decodeText(buf) {
  try {
    return new TextDecoder('utf-8', { fatal: true }).decode(buf)
  } catch {
    try {
      return new TextDecoder('gbk').decode(buf)
    } catch {
      return new TextDecoder().decode(buf)
    }
  }
}

function renderActiveSheet() {
  if (!workbook || !xlsxMod || !sheetNames.value.length) { rows.value = []; totalRows.value = 0; return }
  const ws = workbook.Sheets[sheetNames.value[activeSheet.value]]
  if (!ws || !ws['!ref']) { rows.value = []; totalRows.value = 0; return }
  const all = xlsxMod.utils.sheet_to_json(ws, { header: 1, defval: '', raw: false, blankrows: false })
  totalRows.value = all.length
  rows.value = all.slice(0, MAX_PREVIEW_ROWS)
}

function switchSheet(i) {
  if (i === activeSheet.value) return
  activeSheet.value = i
  renderActiveSheet()
  nextTick(() => { const st = stageRef.value; if (st) { st.scrollLeft = 0; st.scrollTop = 0 } })
}
</script>

<style lang="less">
/* 全局样式(不加 scoped): el-dialog 是组件根节点且经 EP 内部 teleport 渲染, scoped 的 :deep() 拿不到祖先作用域属性,
   弹窗的固定高度等规则会静默失效。所有类名带 fp- / file-preview-dialog 前缀, 不会与其他页面冲突 */

/* 固定高度 + 弹性布局: 顶边距 4vh + 弹窗 82vh < 100vh, 不会把遮罩层撑出滚动条; 去掉 EP 默认 margin-bottom:50px。
   header/footer 不收缩, body 弹性填充 */
.file-preview-dialog {
  height: 82vh;
  margin-bottom: 0;
  display: flex;
  flex-direction: column;

  .el-dialog__header,
  .el-dialog__footer { flex-shrink: 0; }
  .el-dialog__body { flex: 1; min-height: 0; padding: 10px 16px; display: flex; flex-direction: column; }
}

/* 图片查看器里图片最大占 65vw × 75vh —— 与落地页列表(landers.vue 的全局规则)一致, 这里再声明一份保证未进过该页时也生效 */
.el-image-viewer__canvas .el-image-viewer__img {
  max-width: 65vw !important;
  max-height: 75vh !important;
}

.fp-toolbar {
  flex-shrink: 0;
  display: flex;
  align-items: center;
  gap: 8px;
  min-height: 28px;
  margin-bottom: 8px;
}

.fp-hint {
  margin-left: auto;
  font-size: 12px;
  color: #9aa0a6;
}

.fp-sheet-tabs {
  display: flex;
  gap: 4px;
  flex-wrap: wrap;
  max-width: 70%;
}

.fp-sheet-tab {
  height: 26px;
  padding: 0 10px;
  border: 1px solid #dadce0;
  border-radius: 4px;
  background: #fff;
  color: #5f6368;
  font-size: 12px;
  cursor: pointer;
  max-width: 200px;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;

  &:hover { background: #f1f3f4; }
  &.active { background: #e8f0fe; border-color: #1a73e8; color: #1a73e8; }
}

.fp-stage {
  flex: 1;
  min-height: 0;
  display: flex;
  overflow: auto;
  position: relative;
  background: #f8f9fa;
  border: 1px solid #e8eaed;
  border-radius: 6px;
}

.fp-pdf {
  flex: 1;
  width: 100%;
  border: 0;
  background: #fff;
}

.fp-sheet {
  margin: auto;
  border-collapse: collapse;
  background: #fff;
  font-size: 12px;
  font-family: 'Roboto Mono', 'Consolas', monospace;
  flex-shrink: 0;

  td {
    border: 1px solid #e0e0e0;
    padding: 4px 8px;
    white-space: nowrap;
    max-width: 360px;
    overflow: hidden;
    text-overflow: ellipsis;
  }
}

.fp-center {
  margin: auto;
  color: #909399;
  font-size: 14px;

  a { color: var(--el-color-primary); }
}

.fp-open-new {
  margin-right: 12px;
  font-size: 13px;
  color: var(--el-color-primary);
  text-decoration: none;

  &:hover { text-decoration: underline; }
}
</style>
