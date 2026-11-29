const identifier = /^[a-z][a-z0-9_]{0,19}$/
const marks = { rect: 4, dot: 3, line: 4 }
const palette = { teal: '#087569', gold: '#a65812', blue: '#295c9e', slate: '#436266' }

export function validateSimulation(spec, { label, validateCalculator, checkExpression, evaluate }) {
  const { controls, initial, actions, outputs, drawing } = spec
  if (!Array.isArray(controls) || !Array.isArray(actions) || actions.length < 1 || actions.length > 6 ||
      !initial || Array.isArray(initial) || typeof initial !== 'object') throw new Error('시뮬레이션 상태를 확인하세요.')
  if (controls.length) validateCalculator({ inputs: controls, outputs: [{ label: '입력 검사', formula: 0 }] })
  const state = Object.keys(initial)
  const variables = new Set([...state, ...controls.map(item => item.id)])
  if (!state.length || state.length > 32 || variables.size !== state.length + controls.length ||
      state.some(key => !identifier.test(key) || !Number.isFinite(initial[key]))) throw new Error('잘못된 상태 변수')
  const allowedState = new Set(state)
  const format = expression => checkExpression(expression, variables)
  const defaults = Object.assign(Object.create(null), initial, Object.fromEntries(controls.map(item => [item.id, item.value])))
  const valid = expression => format(expression) && Number.isFinite(evaluate(expression, defaults))
  for (const action of actions) {
    if (!action || !label(action.label) || !action.set || Array.isArray(action.set) ||
        typeof action.set !== 'object' || !Object.keys(action.set).length ||
        Object.entries(action.set).some(([key, value]) => !allowedState.has(key) || !valid(value))) {
      throw new Error('잘못된 상태 갱신식')
    }
  }
  if (!Array.isArray(outputs) || !outputs.length || outputs.length > 8 ||
      outputs.some(row => !row || !label(row.label) || !valid(row.formula))) throw new Error('잘못된 산출식')
  if (!Array.isArray(drawing) || drawing.length > 50 || drawing.some(row =>
    !row || !Object.hasOwn(marks, row.type) || !Object.hasOwn(palette, row.color) ||
    !Array.isArray(row.geometry) || row.geometry.length !== marks[row.type] || !row.geometry.every(valid)
  )) throw new Error('잘못된 도형')
}

export function simulationUI(data, palette) {
  const inputs = document.querySelector('#inputs')
  const out = document.querySelector('#outputs')
  const state = Object.assign(Object.create(null), data.initial)
  const sliders = data.controls.map(config => {
    const label = document.createElement('label')
    label.textContent = config.label
    const field = document.createElement('input')
    field.type = 'range'
    for (const key of ['min', 'max', 'step', 'value']) field[key] = config[key]
    const output = document.createElement('output')
    label.append(field, output)
    inputs.append(label)
    return { id: config.id, field, output }
  })
  const read = () => Object.assign(Object.create(null), state,
    Object.fromEntries(sliders.map(({ id, field }) => [id, field.valueAsNumber])))
  const canvas = document.createElement('canvas')
  canvas.width = 640
  canvas.height = 390
  canvas.setAttribute('role', 'img')
  canvas.setAttribute('aria-label', data.drawing.length ? document.title + ' 도형' : '')
  const ctx = canvas.getContext('2d')
  const message = document.createElement('p')
  message.setAttribute('role', 'status')
  function button(text, run) {
    const node = document.createElement('button')
    node.textContent = text
    node.addEventListener('click', run)
    inputs.append(node)
  }
  function draw() {
    const values = read()
    for (const { field, output } of sliders) output.value = field.value
    out.replaceChildren(...data.outputs.map(row => {
      const item = document.createElement('li')
      const value = evaluate(row.formula, values)
      item.textContent = row.label + ' · ' + (Number.isFinite(value) ? new Intl.NumberFormat('ko-KR', { maximumFractionDigits: 5 }).format(value) : '계산 불가')
      return item
    }))
    ctx.clearRect(0, 0, 640, 390)
    for (const row of data.drawing) {
      const [x, y, a, b] = row.geometry.map(term => evaluate(term, values))
      if ([x, y, a, b ?? 0].some(value => !Number.isFinite(value) || Math.abs(value) > 1e4)) continue
      ctx.fillStyle = ctx.strokeStyle = palette[row.color]
      if (row.type === 'rect') ctx.fillRect(x, y, a, b)
      if (row.type === 'dot' && a > 0) {
        ctx.beginPath()
        ctx.arc(x, y, a, 0, Math.PI * 2)
        ctx.fill()
      }
      if (row.type === 'line') {
        ctx.beginPath()
        ctx.moveTo(x, y)
        ctx.lineTo(a, b)
        ctx.lineWidth = 3
        ctx.stroke()
      }
    }
  }
  for (const action of data.actions) button(action.label, () => {
    const values = read()
    const updates = Object.entries(action.set).map(([key, term]) => [key, evaluate(term, values)])
    if (updates.some(([, value]) => !Number.isFinite(value) || Math.abs(value) > 1e12)) {
      message.textContent = '이 상태에서 유효한 값을 계산할 수 없습니다.'
      return
    }
    message.textContent = ''
    Object.assign(state, Object.fromEntries(updates))
    draw()
  })
  button('상태 초기화', () => { Object.assign(state, data.initial); message.textContent = ''; draw() })
  inputs.append(message)
  if (data.drawing.length) inputs.append(canvas)
  inputs.addEventListener('input', draw)
  draw()
}

export const simulationPalette = palette
