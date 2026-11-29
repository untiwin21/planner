let options
let updateFrame
const blocked = new Set()
let topicResults = {}
const requestedTopics = new Set()
const cardSelector = 'ytd-rich-item-renderer,ytd-video-renderer,ytd-compact-video-renderer,ytd-grid-video-renderer,ytd-playlist-video-renderer,ytd-reel-item-renderer,yt-lockup-view-model,ytm-shorts-lockup-view-model'
const searchSelector = 'ytd-searchbox,yt-searchbox,ytd-search'

function rule(id, channel, shorts = false) {
  const plan = options?.plan
  if (PlanrPolicy.allowed(plan, { id, channel, shorts })) return true
  const decision = topicResults.key === PlanrPolicy.topicKey(plan, options?.topicModel) && topicResults.rows?.[id]
  return Boolean(!shorts && decision?.allowed && plan?.topics?.includes(decision.topic) &&
    PlanrPolicy.allowed({ ...plan, videos: [id] }, { id, channel }))
}

function autoClassify(id, title, description) {
  const key = PlanrPolicy.topicKey(options?.plan, options?.topicModel)
  const requestKey = key + ':' + id
  if (!id || !title || !options?.topicModel || !options?.plan?.topics?.length || requestedTopics.size >= 80 ||
      requestedTopics.has(requestKey) || (topicResults.key === key && topicResults.rows?.[id])) return
  requestedTopics.add(requestKey)
  chrome.runtime.sendMessage({ type: 'planr-youtube-classify', videoId: id, title: title.slice(0, 180),
    description: (description ?? '').slice(0, 1200) }).catch(() => {})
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
    const id = link && PlanrPolicy.videoId(link.href)
    const shorts = card.matches('ytd-reel-item-renderer,ytm-shorts-lockup-view-model') || link?.pathname.startsWith('/shorts/')
    const allowed = rule(id, channel, shorts)
    if (!allowed && !shorts && id && card.querySelector('#description-text,yt-content-metadata-view-model')) {
      const title = link.getAttribute('title') || link.textContent.trim()
      const description = card.querySelector('#description-text')?.textContent.trim()
      if (description) autoClassify(id, title, description)
    }
    hide(card, !allowed)
  }
  for (const search of document.querySelectorAll(searchSelector)) hide(search, true)
  for (const video of document.querySelectorAll('video')) enforce(video)
}

function enforce(video) {
  if (!options?.restrict || !(video instanceof HTMLVideoElement)) return
  if (video.closest('.ad-showing')) return
  const channel = document.querySelector('link[itemprop="channelId"]')?.getAttribute('href')?.match(/UC[\w-]{22}$/)?.[0]
  const id = PlanrPolicy.videoId(location.href)
  const shorts = location.pathname.startsWith('/shorts/')
  if (!rule(id, channel, shorts)) {
    video.pause()
    if (!shorts && document.querySelector('meta[itemprop="videoId"]')?.content === id) {
      autoClassify(id, document.querySelector('meta[name="title"]')?.content,
      document.querySelector('meta[name="description"]')?.content)
    }
  }
}

function schedule() {
  if (updateFrame === undefined) updateFrame = requestAnimationFrame(refresh)
}
chrome.storage.local.get(['options', 'topicResults']).then(result => {
  options = result.options ?? { restrict: false }
  topicResults = result.topicResults ?? {}
  schedule()
})
chrome.storage.onChanged.addListener(changes => {
  if (changes.options) { options = changes.options.newValue ?? { restrict: false }; requestedTopics.clear() }
  if (changes.topicResults) topicResults = changes.topicResults.newValue ?? {}
  if (changes.options || changes.topicResults) schedule()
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
