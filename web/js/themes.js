// 主题：每套都是一整个场景（背景、光斑、花纹、分支颜色、节点和连线的画法）。
// second / leaf 是节点画法：gradient 渐变实心、solid 纯色、neon 霓虹灯管、glass 玻璃、pop 黑边硬影、ink 彩墨；
// outline 细描边、soft 淡底。叶子：tint 淡彩底、line 描边、text 淡底字、bare 只有字。
export const THEMES = [
  {
    id: 'night', name: '霓虹夜市', dark: true,
    bg: '#0d0a14', blobs: ['#ff2e88', '#00c2e0', '#ff8a1f', '#5a2bd6'], blobA: .3, pattern: 'spark',
    ink: '#f6effb', root: ['#ff2e88', '#ff9a1f', '#ffffff'],
    palette: ['#ff3d92', '#19e3ff', '#ffd83d', '#7dff5c', '#ff8a2b', '#b58bff', '#2effc0', '#ff5d5d'],
    second: 'neon', leaf: 'line', line: { style: 'curve', w: [5, 3, 2], halo: true }, radius: 14, flow: true
  },
  {
    id: 'juice', name: '热带果汁', dark: false,
    bg: '#ffd84a', blobs: ['#ff9f1c', '#fff3a3', '#ff6f91', '#b9f05a'], blobA: .75, pattern: 'fruit',
    ink: '#3a1c05', root: ['#e5195f', '#ff5a36', '#ffffff'],
    palette: ['#e5195f', '#0d8f6f', '#f2560d', '#1277c9', '#8e2bb8', '#2b8a1e', '#d6336c', '#00808a'],
    second: 'solid', leaf: 'milk', line: { style: 'curve', w: [7, 4, 2.6] }, radius: 22
  },
  {
    id: 'jelly', name: '深海水母', dark: true,
    bg: '#04222f', blobs: ['#00b3a4', '#ff7a8a', '#2b6bff', '#9be15d'], blobA: .38, pattern: 'bubble',
    ink: '#e6fbff', root: ['#12d8c4', '#3f8cff', '#022029'],
    palette: ['#ff8a8f', '#3ff0d0', '#ffd166', '#6db7ff', '#d79bff', '#a6f26b', '#ffa45c', '#5ce1ff'],
    second: 'gradient', leaf: 'tint', line: { style: 'curve', w: [6, 3.4, 2.2], halo: true }, radius: 24, flow: true
  },
  {
    id: 'candy', name: '糖果纸', dark: false,
    bg: '#fff0f6', blobs: ['#ffc2dd', '#c9f3ff', '#fff1a8', '#d8ffd2'], blobA: .95, pattern: 'dots',
    ink: '#4a2138', root: ['#ff5fa2', '#ff8f6b', '#ffffff'],
    palette: ['#ff4f93', '#00a7c4', '#f59a00', '#22a95b', '#8f5bf0', '#f0563a', '#0c8ce9', '#c23fc4'],
    second: 'gradient', leaf: 'tint', line: { style: 'curve', w: [7, 4, 2.6] }, radius: 26
  },
  {
    id: 'sunset', name: '落日海岸', dark: true,
    bg: '#3a1149', blobs: ['#ff6a3d', '#ffb347', '#d6246e', '#1d2b7a'], blobA: .72, pattern: 'waves',
    ink: '#fff4e8', root: ['#ffcf5c', '#ff7a45', '#4a1230'],
    palette: ['#ffd166', '#ff8fa8', '#7be0e8', '#ffab5e', '#c8a2ff', '#b5f079', '#ff7f6b', '#8fc7ff'],
    second: 'glass', leaf: 'text', line: { style: 'curve', w: [5, 3, 2] }, radius: 16, flow: true
  },
  {
    id: 'pop', name: '波普画报', dark: false,
    bg: '#fdf6e3', blobs: ['#ffd400', '#2ec4ff', '#ff4b4b', '#36d17c'], blobA: .22, pattern: 'memphis',
    ink: '#141414', root: ['#ffdd1f', '#ffdd1f', '#141414'],
    palette: ['#ff4b4b', '#22b8ff', '#ffd400', '#2ecc71', '#ff7ac6', '#ff9130', '#8c7bff', '#00c9b7'],
    second: 'pop', leaf: 'pop', line: { style: 'straight', w: [4, 3, 3], ink: '#141414' }, radius: 6
  },
  {
    id: 'aurora', name: '极光', dark: true,
    bg: '#07130f', blobs: ['#19e68c', '#14b8c4', '#c13fd1', '#2f6bff'], blobA: .42, pattern: 'stars',
    ink: '#eafff5', root: ['#2bf59b', '#19c3e6', '#03170f'],
    palette: ['#3dffa2', '#37d6ff', '#ff7ae0', '#ffe066', '#9d8bff', '#ff9c66', '#8cff5a', '#5cf0e0'],
    second: 'glass', leaf: 'line', line: { style: 'curve', w: [5, 3, 2], halo: true }, radius: 18, flow: true
  },
  {
    id: 'ink', name: '彩墨', dark: false,
    bg: '#fbfaf4', blobs: ['#f4b6a6', '#a9d3de', '#f3dd8c', '#b9d8a8'], blobA: .62, pattern: 'paper',
    ink: '#26221e', root: ['#c3272b', '#d9503a', '#fff8ec'],
    palette: ['#c3272b', '#1b6f8f', '#c98a00', '#3f7d3a', '#8a3f73', '#cf5f2a', '#2b4f9e', '#0b7f74'],
    second: 'ink', leaf: 'text', line: { style: 'curve', w: [9, 4.6, 2.4] }, radius: 4, font: 'kai'
  },
  // 简洁的几套：纯色背景，没有光斑、花纹、流光和火花，线条细
  {
    id: 'paper', name: '白纸', dark: false, quiet: true,
    bg: '#ffffff', blobs: ['#ffffff', '#ffffff', '#ffffff', '#ffffff'], blobA: 0,
    ink: '#23272f', root: ['#2f3b4c', '#2f3b4c', '#ffffff'],
    palette: ['#3f6fb5', '#b5583f', '#3d8361', '#8a6bb0', '#a87a1f', '#3a8494', '#a84f77', '#5f6b7a'],
    second: 'outline', leaf: 'bare', line: { style: 'curve', w: [2.4, 1.8, 1.5] }, radius: 8
  },
  {
    id: 'mist', name: '灰雾', dark: false, quiet: true,
    bg: '#f2f4f6', blobs: ['#f2f4f6', '#f2f4f6', '#f2f4f6', '#f2f4f6'], blobA: 0,
    ink: '#2a3038', root: ['#4a5a6b', '#4a5a6b', '#ffffff'],
    palette: ['#4d7ea8', '#5f8f7b', '#a8805a', '#8a7aa8', '#a86b72', '#5a919c', '#8c8f55', '#6f7d8c'],
    second: 'soft', leaf: 'bare', line: { style: 'curve', w: [2.4, 1.8, 1.5] }, radius: 10
  },
  {
    id: 'cream', name: '米白', dark: false, quiet: true,
    bg: '#faf6ed', blobs: ['#faf6ed', '#faf6ed', '#faf6ed', '#faf6ed'], blobA: 0,
    ink: '#33291f', root: ['#6b5844', '#6b5844', '#fffaf0'],
    palette: ['#a0633d', '#5f7d56', '#487a85', '#9a7a2c', '#87596f', '#5a6a8f', '#a35450', '#776c5c'],
    second: 'soft', leaf: 'bare', line: { style: 'straight', w: [2.4, 1.8, 1.5] }, radius: 6
  },
  {
    id: 'graphite', name: '石墨', dark: true, quiet: true,
    bg: '#1f2227', blobs: ['#1f2227', '#1f2227', '#1f2227', '#1f2227'], blobA: 0,
    ink: '#e4e7eb', root: ['#e4e7eb', '#e4e7eb', '#1f2227'],
    palette: ['#7ea6d6', '#d6a17e', '#8cbf9f', '#b49fd6', '#d1bd7a', '#7fbcc4', '#d190a8', '#a3adb8'],
    second: 'outline', leaf: 'bare', line: { style: 'curve', w: [2.4, 1.8, 1.5] }, radius: 8
  },
  {
    id: 'mono', name: '黑白', dark: false, quiet: true,
    bg: '#ffffff', blobs: ['#ffffff', '#ffffff', '#ffffff', '#ffffff'], blobA: 0,
    ink: '#1a1a1a', root: ['#1a1a1a', '#1a1a1a', '#ffffff'],
    palette: ['#1a1a1a', '#3a3a3a', '#555555', '#2a2a2a', '#4a4a4a', '#666666', '#333333', '#5c5c5c'],
    second: 'outline', leaf: 'bare', line: { style: 'straight', w: [2.4, 1.8, 1.5] }, radius: 4
  }
]

export const FONTS = [
  { id: 'ping', name: '苹方', css: '"PingFang SC","Hiragino Sans GB","Microsoft YaHei","WenQuanYi Zen Hei",sans-serif' },
  { id: 'round', name: '圆体', css: '"Yuanti SC","YouYuan","PingFang SC","WenQuanYi Zen Hei",sans-serif' },
  { id: 'kai', name: '楷体', css: '"Kaiti SC","STKaiti","KaiTi","PingFang SC","WenQuanYi Zen Hei",serif' },
  { id: 'song', name: '宋体', css: '"Songti SC","STSong","SimSun","PingFang SC","WenQuanYi Zen Hei",serif' },
  { id: 'han', name: '手札体', css: '"HanziPen SC","Hannotate SC","Kaiti SC","PingFang SC","WenQuanYi Zen Hei",cursive' },
  { id: 'wawa', name: '娃娃体', css: '"Wawati SC","Yuanti SC","PingFang SC","WenQuanYi Zen Hei",cursive' }
]

export const LAYOUTS = [
  ['mindMap', '左右展开'], ['logicalStructure', '向右'], ['logicalStructureLeft', '向左'], ['organizationStructure', '组织图'],
  ['catalogOrganization', '目录图'], ['timeline2', '时间轴'], ['verticalTimeline', '竖时间轴'], ['fishbone', '鱼骨图']
]

export const LINES = [['curve', '曲线'], ['straight', '圆角折线'], ['direct', '直线']]
export const SHAPES = [
  ['roundedRectangle', '胶囊'], ['rectangle', '圆角矩形'], ['ellipse', '椭圆'], ['circle', '圆形'], ['diamond', '菱形'],
  ['parallelogram', '平行四边形'], ['octagonalRectangle', '八角'], ['outerTriangularRectangle', '六边形']
]

// 花纹小图：给网页背景当平铺图，也给导出图片用
const svg = (n, body) => [n, `<svg xmlns="http://www.w3.org/2000/svg" width="${n}" height="${n}" viewBox="0 0 ${n} ${n}">${body}</svg>`]
const dot = (x, y, r, c, o = 1) => `<circle cx="${x}" cy="${y}" r="${r}" fill="${c}" opacity="${o}"/>`
const scatter = (n, count, seed, fn) => {
  let s = seed, out = ''
  const next = () => (s = (s * 16807) % 2147483647) / 2147483647
  for (let i = 0; i < count; i++) out += fn(next() * (n - 24) + 12, next() * (n - 24) + 12, next(), i)
  return out
}
export function pattern(t) {
  const P = t.palette, p = i => P[i % P.length]
  switch (t.pattern) {
    case 'spark': return svg(360, scatter(360, 26, 77, (x, y, r, i) => r > .72
      ? `<path d="M${x} ${y - 6}l1.4 4.6 4.6 1.4-4.6 1.4L${x} ${y + 6}l-1.4-4.6-4.6-1.4 4.6-1.4z" fill="${p(i)}" opacity=".75"/>`
      : dot(x, y, .8 + r * 1.4, r > .4 ? p(i) : '#fff', .55)))
    case 'stars': return svg(420, scatter(420, 60, 991, (x, y, r) => dot(x, y, .5 + r * 1.3, '#fff', .2 + r * .6)))
    case 'bubble': return svg(400, scatter(400, 18, 313, (x, y, r) =>
      `<circle cx="${x}" cy="${y}" r="${3 + r * 9}" fill="none" stroke="#bff6ff" stroke-width="1.1" opacity="${.06 + r * .12}"/>` + dot(x - 2 - r * 3, y - 2 - r * 3, 1 + r, '#fff', .16)))
    case 'dots': return svg(56, dot(14, 14, 3.4, '#ff8fbd', .34) + dot(42, 42, 3.4, '#6fd3ea', .36))
    case 'waves': return svg(240, [40, 100, 160, 220].map((y, i) =>
      `<path d="M0 ${y}q30-16 60 0t60 0 60 0 60 0" fill="none" stroke="#fff" stroke-width="1.6" opacity="${.05 + i * .02}"/>`).join(''))
    case 'fruit': return svg(300, scatter(300, 12, 55, (x, y, r, i) => {
      const a = r * 360
      return i % 3 === 0 ? `<g transform="translate(${x} ${y}) rotate(${a})" opacity=".34"><circle r="15" fill="#ff7a1a"/><circle r="12" fill="#ffd9a0"/>${[0, 60, 120].map(d => `<path d="M-11 0H11" stroke="#ff7a1a" stroke-width="1.6" transform="rotate(${d})"/>`).join('')}</g>`
        : i % 3 === 1 ? `<path transform="translate(${x} ${y}) rotate(${a})" d="M-20 0Q0-15 20 0Q0 15-20 0zM-18 0H18" fill="#3aa84a" stroke="#ffe98a" stroke-width="1.2" opacity=".3"/>`
          : `<circle cx="${x}" cy="${y}" r="5" fill="#e5195f" opacity=".22"/>`
    }))
    case 'memphis': return svg(320, scatter(320, 15, 4242, (x, y, r, i) => {
      const a = r * 360, c = p(i), g = `transform="translate(${x} ${y}) rotate(${a})"`
      return [`<path ${g} d="M-12 7L0-13L12 7z" fill="none" stroke="${c}" stroke-width="3.5" opacity=".65"/>`,
        `<path ${g} d="M-20 0q5-9 10 0t10 0 10 0" fill="none" stroke="${c}" stroke-width="3.5" opacity=".65"/>`,
        `<circle ${g} r="8" fill="${c}" opacity=".45"/>`,
        `<path ${g} d="M-7 0H7M0-7V7" stroke="#141414" stroke-width="3" opacity=".3"/>`][i % 4]
    }))
    case 'paper': return svg(260, scatter(260, 40, 17, (x, y, r) =>
      `<path d="M${x} ${y}q${6 + r * 10} ${r * 6 - 3} ${14 + r * 16} ${r * 8 - 4}" fill="none" stroke="#8a7a5c" stroke-width=".7" opacity="${.08 + r * .1}"/>`))
    default: return null
  }
}
export const svgUrl = s => 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(s)
// 光斑的位置（相对屏幕）：左上、右上、右下、左下
export const BLOB_POS = [[.1, .08, .62], [.92, .12, .56], [.86, .96, .66], [.14, .98, .58]]
