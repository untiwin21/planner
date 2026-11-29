(function (root) {
  function videoId(raw) {
    try {
      const url = new URL(raw, 'https://www.youtube.com')
      if (!['www.youtube.com', 'm.youtube.com', 'youtube.com', 'youtu.be'].includes(url.hostname)) return null
      const id = url.hostname === 'youtu.be' ? url.pathname.slice(1) :
        url.pathname === '/watch' ? url.searchParams.get('v') :
        url.pathname.match(/^\/(?:shorts|live|embed)\/([^/]+)\/?$/)?.[1]
      return /^[\w-]{11}$/.test(id ?? '') ? id : null
    } catch {
      return null
    }
  }

  function allowed(plan, video, now = Date.now()) {
    const start = Date.parse(plan?.start)
    const end = Date.parse(plan?.end)
    if (!(now >= start && now < end) || video.shorts || !video.id || plan.excluded?.includes(video.id)) return false
    if (plan.videos?.includes(video.id)) return true
    const metadata = plan.catalog?.find(item => item.id === video.id)
    const channel = video.channel || metadata?.channel
    return Boolean((channel && plan.channels?.includes(channel)) ||
      metadata?.tags?.some(tag => plan.topics?.includes(tag)))
  }
  function topicKey(plan, model) {
    return JSON.stringify([plan?.start, plan?.end, plan?.topics ?? [], model ?? ''])
  }
  const policy = { allowed, videoId, topicKey }
  if (typeof module === 'object') module.exports = policy
  else root.PlanrPolicy = policy
})(globalThis)
