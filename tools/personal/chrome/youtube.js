let options
let updateFrame
const blocked = new Set()
const cardSelector = 'ytd-rich-item-renderer,ytd-video-renderer,ytd-compact-video-renderer,ytd-grid-video-renderer,ytd-playlist-video-renderer,ytd-reel-item-renderer,yt-lockup-view-model,ytm-shorts-lockup-view-model'
const searchSelector = 'ytd-searchbox,yt-searchbox,ytd-search'

function rule(id, channel) {
  return PlanrPolicy.allowed(options?.plan, { id, channel })
}

function hide(node, hidden) {
  if (hidden) {
    if (!blocked.has(node)) blocked.add(node)
    if (!node.hasAttribute('data-planr-hidden')) node.setAttribute('data-planr-hidden', '')
  } else if (blocked.delete(node)) {
    node.removeAttribute('data-planr-hidden')
  }
}

function refresh() {
  updateFrame = undefined
  for (const node of blocked) {
    if (!node.isConnected || options?.restrict === false) hide(node, false)
  }
  if (!options?.restrict || !document.documentElement) return
  let style = document.getElementById('planr-week-rule')
  if (!style) {
    style = document.createElement('style')
    style.id = 'planr-week-rule'
    style.textContent = '[data-planr-hidden]{display:none!important}'
    document.documentElement.append(style)
  }
  for (const card of document.querySelectorAll(cardSelector)) {
    const link = [...card.querySelectorAll('a[href]')].find(a => PlanrPolicy.videoId(a.href))
    const channel = card.querySelector('a[href*="/channel/UC"]')?.pathname.split('/').pop()
    if (!link && card.matches('ytd-rich-item-renderer') && card.querySelector('ytd-ad-slot-renderer')) continue
    hide(card, !rule(link && PlanrPolicy.videoId(link.href), channel))
  }
  for (const search of document.querySelectorAll(searchSelector)) hide(search, true)
  for (const video of document.querySelectorAll('video')) enforce(video)
}

function enforce(video) {
  if (!options?.restrict || !(video instanceof HTMLVideoElement)) return
  if (video.closest('.ad-showing')) return
  const channel = document.querySelector('link[itemprop="channelId"]')?.getAttribute('href')?.match(/UC[\w-]{22}$/)?.[0]
  if (!rule(PlanrPolicy.videoId(location.href), channel)) video.pause()
}

function schedule() {
  if (updateFrame === undefined) updateFrame = requestAnimationFrame(refresh)
}
chrome.storage.local.get('options').then(result => { options = result.options ?? { restrict: false }; schedule() })
chrome.storage.onChanged.addListener(changes => {
  if (changes.options) { options = changes.options.newValue ?? { restrict: false }; schedule() }
})
document.addEventListener('DOMContentLoaded', () => {
  new MutationObserver(schedule).observe(document.documentElement, { subtree: true, childList: true })
  schedule()
})
document.addEventListener('yt-navigate-finish', schedule)
function reportPlayback(event) {
  const video = event.target
  const id = PlanrPolicy.videoId(location.href)
  if (!options?.collect || !id || !(video instanceof HTMLVideoElement) || video.closest('.ad-showing')) return
  chrome.runtime.sendMessage({
    type: 'planr-youtube-playback', videoId: id,
    playing: !video.paused && !video.ended && video.readyState >= 3
  }).catch(() => {})
}
document.addEventListener('playing', event => { enforce(event.target); reportPlayback(event) }, true)
for (const event of ['pause', 'ended', 'waiting', 'emptied']) document.addEventListener(event, reportPlayback, true)

setInterval(() => { if (options?.restrict) schedule() }, 15_000)
