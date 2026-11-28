'use strict'
window.addEventListener('message', async event => {
  if (event.source !== window || event.origin !== location.origin ||
      event.data?.type !== 'planr:activity:request' || typeof event.data?.nonce !== 'string') return
  try {
    const { activity, options } = await chrome.storage.local.get(['activity', 'options'])
    if (!options?.collect || !options?.sync || !activity?.device) return
    const intervals = (activity.rows ?? []).map(({ id, start, end, kind, host }) => ({
      id, device: activity.device, start, end, source: kind, label: host || '자리 비움',
    }))
    window.postMessage({ type: 'planr:activity:result', nonce: event.data.nonce, intervals }, location.origin)
  } catch {
    // The extension can be unloaded while the site is open.
  }
})
