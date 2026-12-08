import { s, persist, storageAvailable } from './session'
import type { WashResult } from '../core/game'

export function findElement(selector: string) {
  return document.querySelector<HTMLElement>(selector)
}
export function $(s: '#dialog'): HTMLDialogElement
export function $(s: '#newname'): HTMLInputElement
export function $(s: string): HTMLElement
export function $(s: string) {
  const element = findElement(s)
  if (!element) throw new Error('界面缺少元素 ' + s)
  return element
}
let toastTimer: ReturnType<typeof setTimeout>
export function save() {
  persist()
  footer()
}
const icons: Record<string, string> = {
  swords: '<path d="m5 3 4 1 10 12-3 3L5 7zM3 19l5-5m-4 6 2-2m10-5 4-6 1-4-4 1-5 6M14 16l6 5m-2-3 3 3"/>',
  paw: '<path d="M5 17c0-3 2-3 4-6 2-3 4-3 6 0 2 3 4 3 4 6 0 4-4 3-7 2-3 1-7 2-7-2Z"/><ellipse cx="5" cy="9" rx="2" ry="3" transform="rotate(-22 5 9)"/><ellipse cx="10" cy="5" rx="1.7" ry="2.7"/><ellipse cx="15" cy="5" rx="1.7" ry="2.7"/><ellipse cx="20" cy="9" rx="1.7" ry="2.7" transform="rotate(22 20 9)"/>',
  album: '<path d="M12 5C8 2 4 3 2 4v15c3-1 7-1 10 2 3-3 7-3 10-2V4c-3-1-7-2-10 1Zm0 0v16"/>',
  mountain: '<path d="m2 20 7-13 4 6 3-10 6 17ZM7 11l2 2 2-2m3-2 2 2 2-1"/>',
  lock: '<rect x="5" y="10" width="14" height="11" rx="3"/><path d="M8 10V7a4 4 0 1 1 8 0v3"/>',
  flag: '<path d="M5 22V3c5-4 9 5 15 0v11c-6 5-10-4-15 0"/>',
  scroll: '<path d="M5 18V5a3 3 0 0 1 3-3h11v15H9v2a2 2 0 1 1-4-1ZM9 6h7M9 9h7M9 12h4"/>',
  sword: '<path d="m6 15 11-12 4-1-1 5L9 18Zm-3-2 8 8m-8 0 4-5"/>',
  skill: '<path d="m13 2-9 12h7l-1 8 10-14h-8z"/>',
  summon: '<path d="m12 2 9 6v8l-9 6-9-6V8z"/><path d="m7 9 5 3 5-3m-5 3v6"/>',
  auto: '<path d="M3 10a9 9 0 0 1 15-5l2 2m0-5v5h-5M21 14a9 9 0 0 1-15 5l-2-2m0 5v-5h5"/>',
  bag: '<path d="m8 3 4 1 4-1-2 5c10 6 9 14-2 14S0 14 10 8zM9 8h6"/>',
  save: '<path d="m12 2 8 3v6c0 5-4 9-8 11-4-2-8-6-8-11V5z"/><path d="m8 12 3 3 5-6"/>',
  leaf: '<path d="M4 18C1 10 8 4 21 3c0 12-6 18-15 15m-3 4L16 8"/>',
  dan: '<path d="m9 2 7 1-1 4-5-1z" fill="#d7ac62" stroke="#785734"/><path d="M10 6c1 3-1 4-4 6-5 4-3 10 4 10s12-3 10-8c-1-4-6-4-5-7z" fill="#d5845b" stroke="#864b37"/><path d="m7 13 9 2-1 4-9-2z" fill="#fae5ad" stroke="none"/>',
  spirit:
    '<path d="m13 2 7 7-3 10-7 4-6-8 3-9z" fill="#7fae9b" stroke="#4c766b"/><path d="m13 2 1 8 6-1-8 12 2-11-7-4" fill="#d6e9bd" stroke="#87ae92"/>',
  book: '<path d="m5 3 15 1-2 17-15-1z" fill="#83aaa0" stroke="#40685c"/><path d="m8 4-2 15m5-10 6 1m-6 2 5 1" stroke="#fff0c3"/>',
  crown: '<path d="m2 6 6 4 4-7 4 7 6-4-3 12H5zM5 21h14"/>',
  people:
    '<circle cx="9" cy="8" r="3"/><path d="M3 21v-3a6 6 0 0 1 12 0v3m0-15a3 3 0 0 1 0 6m2 2a5 5 0 0 1 4 5"/>',
  stone:
    '<path d="m4 12 5-8 8 1 4 8-7 8-8-3z" fill="#9baac1" stroke="#60748a"/><path d="m9 5 3 8 8 0-7 7-2-7-7-1" stroke="#f4e9c7"/>',
  amulet:
    '<path d="m12 2 3 4-3 4-3-4z" stroke="#a98245"/><path d="m6 9 6-3 6 3v7l-6 4-6-4z" fill="#8fb59b" stroke="#5a806c"/><path d="m9 13 3-3 3 3-3 3zM10 19l-1 4m4-4 2 4" stroke="#bf9855"/>',
  muted: '<path d="M3 9h4l5-5v16l-5-5H3zM16 9l6 6m0-6-6 6"/>',
  sound: '<path d="M3 9h4l5-5v16l-5-5H3zM16 8c3 2 3 6 0 8m3-11c5 4 5 10 0 14"/>',
}
export function icon(id: string) {
  return (
    '<svg class="icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' +
    icons[id] +
    '</svg>'
  )
}
export function esc(value: unknown) {
  return String(value).replace(
    /[&<>"']/g,
    (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]!)
  )
}
export function art(id: string, variant = false, flip = false) {
  const key = id + (variant ? 'Mut' : '')
  return '<span aria-hidden="true" class="art sprite sprite-' + key + (flip ? ' flip' : '') + '"></span>'
}
export function landscape(chapter: number) {
  return '<div aria-hidden="true" class="land scene scene-' + chapter + '"></div>'
}
export function footer() {
  $('#save-status').innerHTML =
    icon('save') + (storageAvailable() ? '进度自动保存在本机' : '本机存储不可用，本次进度仅在页面内保留')
}
export function notify(t: string) {
  $('#toast').textContent = t
  clearTimeout(toastTimer)
  toastTimer = setTimeout(() => ($('#toast').textContent = ''), 2400)
}
export function resources() {
  return [
    { id: 'dan', name: '还童丹', val: s.dan },
    { id: 'spirit', name: '神兽之灵', val: s.spirits },
  ]
}
export function soundButton() {
  const button = $('#sound-btn')
  button.setAttribute('aria-pressed', String(!!s.sound))
  button.title = s.sound ? '关闭音效' : '开启音效'
  button.innerHTML = icon(s.sound ? 'sound' : 'muted') + '<span>音效' + (s.sound ? '开' : '关') + '</span>'
}
export function wallet() {
  $('#wallet').innerHTML = resources()
    .map((o) => '<span class="resource">' + icon(o.id) + o.name + ' <b>' + o.val + '</b></span>')
    .join('')
}
export function skin(id: string) {
  return id === 'deer' ? 'divine' : s.pets[id]?.mut ? 'mut' : ''
}
export function formName(id: string, p: Pick<WashResult, 'mut'> | undefined = s.pets[id]) {
  return id === 'deer' ? '神兽' : p?.mut ? '变异' : '普通'
}
export function portrait(id: string) {
  return '<div class="portrait ' + skin(id) + '">' + art(id, !!s.pets[id]?.mut) + '</div>'
}
export function sect(ic: string, title: string, tail = '') {
  return (
    '<div class="sect-head">' + icon(ic) + '<h2 class="section-title">' + title + '</h2>' + tail + '</div>'
  )
}
export function modal(title: string, body: string) {
  const d = $('#dialog')
  $('#dialog-body').innerHTML =
    '<div class="dialoghead"><h2 id="modal-title">' +
    title +
    '</h2><button class="closebtn" data-act="close" aria-label="关闭">×</button></div>' +
    body
  d.setAttribute('aria-labelledby', 'modal-title')
  if (!d.open) d.showModal()
}
export function closeDialog() {
  if ($('#dialog').open) $('#dialog').close()
}
