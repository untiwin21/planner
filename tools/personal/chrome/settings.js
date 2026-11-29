const fields = document.querySelector('#settings').elements
const status = document.querySelector('#status')
const unique = value => [...new Set(value.split(/[\s,]+/).map(item => item.trim()).filter(Boolean))]
const parseTopics = value => [...new Set(value.split(/[\r\n,]+/).map(item => item.trim()).filter(Boolean))]
const parseVideo = value => /^[\w-]{11}$/.test(value) ? value : PlanrPolicy.videoId(value)

async function load() {
  const { options } = await chrome.storage.local.get('options')
  if (!options) return
  fields.collect.checked = options.collect
  fields.sync.checked = options.sync === true
  fields.restrict.checked = options.restrict
  fields.topicModel.value = options.topicModel ?? ""
  fields.excludedHosts.value = options.excludedHosts.join('\n')
  fields.start.value = options.plan.start.slice(0, 10)
  const exclusiveEnd = options.plan.end.slice(0, 10)
  if (exclusiveEnd) fields.end.value = new Date(Date.parse(exclusiveEnd) - 86400000).toISOString().slice(0, 10)
  for (const key of ['videos', 'excluded', 'topics', 'channels']) fields[key].value = options.plan[key].join('\n')
  fields.catalog.value = JSON.stringify(options.plan.catalog, null, 2)
}
load().catch(() => { status.textContent = '설정을 읽을 수 없습니다.' })

document.querySelector('#settings').addEventListener('submit', async event => {
  event.preventDefault()
  try {
    const start = fields.start.value
    const end = fields.end.value
    const restrict = fields.restrict.checked
    if (restrict && (!start || !end || end < start)) throw new Error('시작일과 종료일을 확인하세요.')
    const endDate = end ? new Date(Date.parse(end) + 86400000).toISOString().slice(0, 10) : ''
    const videos = unique(fields.videos.value).map(parseVideo)
    const excluded = unique(fields.excluded.value).map(parseVideo)
    const channels = unique(fields.channels.value)
    const catalog = JSON.parse(fields.catalog.value || '[]')
    if ([...videos, ...excluded].includes(null) || channels.some(id => !/^UC[\w-]{22}$/.test(id))) throw new Error('영상 URL과 채널 ID를 확인하세요.')
    if (!Array.isArray(catalog) || !catalog.every(row => /^[\w-]{11}$/.test(row?.id) &&
      (!row.channel || /^UC[\w-]{22}$/.test(row.channel)) &&
      Array.isArray(row.tags) && row.tags.every(tag => typeof tag === 'string'))) throw new Error('영상·주제 목록 형식을 확인하세요.')
    const topicModel = fields.topicModel.value.trim()
    const topics = parseTopics(fields.topics.value)
    if (topics.length > 20 || topics.some(topic => topic.length > 100)) throw new Error('주제는 최대 20개, 각 100자 이하입니다.')
    if (topicModel && (!/^[a-z0-9_.:/-]{1,100}$/i.test(topicModel) ||
        !await chrome.permissions.request({ origins: ['http://127.0.0.1/*'] }))) {
      throw new Error('로컬 모델의 이름과 연결 권한을 확인하세요.')
    }
    await chrome.storage.local.set({ options: {
      collect: fields.collect.checked, sync: fields.sync.checked, restrict, topicModel, excludedHosts: unique(fields.excludedHosts.value.toLowerCase()),
      plan: { start: start && start + 'T00:00:00+09:00', end: endDate && endDate + 'T00:00:00+09:00',
        videos, excluded, channels, topics, catalog }
    } })
    status.textContent = '설정을 저장했습니다.'
  } catch (error) {
    status.textContent = error.message || '설정을 저장하지 못했습니다.'
  }
})
document.querySelector('#export').addEventListener('click', async () => {
  try {
    const { activity } = await chrome.storage.local.get('activity')
    if (!activity?.rows.length) {
      status.textContent = '내보낼 기록이 없습니다.'
      return
    }
    const intervals = activity.rows.map(({ id, start, end, kind, host }) => ({
      id, device: activity.device, start, end, source: kind, label: host || '자리 비움'
    }))
    const url = URL.createObjectURL(new Blob([JSON.stringify({ version: 1, intervals })], { type: 'application/json' }))
    const link = document.createElement('a')
    link.href = url
    link.download = 'planr-activity.json'
    link.click()
    setTimeout(() => URL.revokeObjectURL(url), 1000)
    status.textContent = '도메인과 시간 구간만 내보냈습니다.'
  } catch {
    status.textContent = '파일을 내보내지 못했습니다.'
  }
})
document.querySelector('#clear').addEventListener('click', async () => {
  if (!confirm('이 Chrome 프로필의 활동 기록을 지울까요?')) return
  await chrome.storage.local.remove('activity')
  status.textContent = '활동 기록을 지웠습니다.'
})
