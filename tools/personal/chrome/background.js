const MINUTE = 60_000
const RETENTION = 7 * 24 * 60 * MINUTE
const DENIED_HOSTS = ['mail.google.com', 'outlook.live.com', 'outlook.office.com', 'accounts.google.com', 'localhost']
let queue = Promise.resolve()
const playback = new Map()

function scheduleUpdate() {
  queue = queue.then(observe, observe).catch(error => console.warn('Planr activity update failed', error.name))
}
chrome.runtime.onStartup.addListener(scheduleUpdate)
chrome.runtime.onInstalled.addListener(scheduleUpdate)
chrome.tabs.onActivated.addListener(scheduleUpdate)
chrome.tabs.onUpdated.addListener((_id, change) => {
  if (change.url || change.title || change.audible !== undefined) scheduleUpdate()
})
chrome.tabs.onRemoved.addListener(id => { playback.delete(id); scheduleUpdate() })
chrome.runtime.onMessage.addListener((message, sender) => {
  if (message?.type !== 'planr-youtube-playback' || !sender.tab?.id ||
      !/^https:\/\/(?:www|m)\.youtube\.com\//.test(sender.url ?? '') ||
      !/^[\w-]{11}$/.test(message.videoId)) return
  playback.set(sender.tab.id, { videoId: message.videoId, playing: message.playing === true })
  scheduleUpdate()
})
chrome.windows.onFocusChanged.addListener(scheduleUpdate)
chrome.idle.onStateChanged.addListener(scheduleUpdate)
chrome.alarms.onAlarm.addListener(alarm => {
  if (alarm.name === 'planr-activity') scheduleUpdate()
})
chrome.storage.onChanged.addListener(changes => {
  if (changes.options) scheduleUpdate()
})

async function foreground(options, since) {
  if (await chrome.idle.queryState(60) !== 'active') return { kind: 'idle', since }
  const window = await chrome.windows.getLastFocused()
  if (!window.focused || window.incognito) return null
  const [tab] = await chrome.tabs.query({ active: true, windowId: window.id })
  if (!tab?.url || tab.incognito) return null
  const url = new URL(tab.url)
  if (!['http:', 'https:'].includes(url.protocol)) return null
  const host = url.hostname
  const block = [...DENIED_HOSTS, ...(options.excludedHosts ?? [])]
  if (!host.includes('.') || /^[\d.]+$/.test(host) ||
      block.some(domain => host === domain || host.endsWith('.' + domain)) ||
      /(?:^|\.)(?:bank|card|pay|auth|login)[.-]/i.test(host)) return null
  const youtube = ['www.youtube.com', 'm.youtube.com'].includes(host)
  const candidate = url.pathname === '/watch' ? url.searchParams.get('v') : url.pathname.match(/^\/shorts\/([^/]+)$/)?.[1]
  const videoId = youtube && /^[\w-]{11}$/.test(candidate ?? '') ? candidate : null
  const media = playback.get(tab.id)
  const playing = Boolean(videoId && media?.videoId === videoId && media.playing)
  return {
    since, playing, kind: 'chrome', host, label: (tab.title || host).slice(0, 180),
    localPath: url.origin + url.pathname, videoId
  }
}

async function observe() {
  const { options, activity } = await chrome.storage.local.get(['options', 'activity'])
  if (!options?.collect) {
    if (activity?.last) await chrome.storage.local.set({ activity: { ...activity, last: null } })
    await chrome.alarms.clear('planr-activity')
    return
  }
  if (!(await chrome.alarms.get('planr-activity'))) {
    await chrome.alarms.create('planr-activity', { periodInMinutes: 1 })
  }
  const now = Date.now()
  const device = activity?.device ?? crypto.randomUUID()
  const rows = (activity?.rows ?? []).filter(row => row.end > now - RETENTION)
  const current = await foreground(options, now)
  const previous = activity?.last
  if (previous && now > previous.since && now - previous.since <= 90_000) {
    const recent = rows.at(-1)
    const same = recent && recent.kind === previous.kind && recent.end === previous.since &&
      recent.localPath === previous.localPath && recent.videoId === previous.videoId && recent.label === previous.label &&
      recent.playing === previous.playing
    if (same) recent.end = now
    else rows.push({ ...previous, id: crypto.randomUUID(), start: previous.since, end: now })
  }
  await chrome.storage.local.set({ activity: { device, last: current, rows } })
}
