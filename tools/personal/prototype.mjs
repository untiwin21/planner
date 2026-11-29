const escape = value => value.replace(/[&<>"']/g, character => ({
  '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'
}[character]))
const label = text => typeof text === 'string' && text.trim() && text.length <= 100
const operations = {
  add: (a, b) => a + b, sub: (a, b) => a - b, mul: (a, b) => a * b,
  div: (a, b) => a / b, min: Math.min, max: Math.max, pow: Math.pow,
  sin: Math.sin, cos: Math.cos, sqrt: Math.sqrt, abs: Math.abs,
}
const unary = ['sin', 'cos', 'sqrt', 'abs']

function evaluate(expression, values) {
  if (typeof expression === 'number') return expression
  if (typeof expression === 'string') return values[expression]
  const [operation, ...args] = expression
  return operations[operation](...args.map(item => evaluate(item, values)))
}

function checkExpression(expression, variables, depth = 0) {
  if (depth > 8) return false
  if (typeof expression === 'number') return Number.isFinite(expression)
  if (typeof expression === 'string') return variables.has(expression)
  if (!Array.isArray(expression)) return false
  const [operator, ...children] = expression
  return typeof operator === 'string' && Object.hasOwn(operations, operator) &&
    children.length === (unary.includes(operator) ? 1 : 2) &&
    children.every(child => checkExpression(child, variables, depth + 1))
}

function validateCalculator(spec) {
  const { inputs, outputs } = spec
  if (!Array.isArray(inputs) || !inputs.length || inputs.length > 8 ||
      !Array.isArray(outputs) || !outputs.length || outputs.length > 6) throw new Error('잘못된 계산기 구조')
  const variables = new Set()
  for (const input of inputs) {
    if (!/^[a-z][a-z0-9_]{0,19}$/.test(input.id) || !label(input.label) ||
        variables.has(input.id) || ![input.min, input.max, input.value, input.step].every(Number.isFinite) ||
        !(input.min <= input.value && input.value <= input.max) || input.min >= input.max || input.step <= 0) {
      throw new Error('잘못된 조정 변수')
    }
    variables.add(input.id)
  }
  for (const output of outputs) {
    if (!label(output.label) || !checkExpression(output.formula, variables)) throw new Error('잘못된 계산식')
  }
  for (const key of ['value', 'min', 'max']) {
    const values = Object.fromEntries(inputs.map(input => [input.id, input[key]]))
    if (outputs.some(output => !Number.isFinite(evaluate(output.formula, values)))) throw new Error('기본값 또는 경계값 계산 실패')
  }
}

function validateWorkflow(spec) {
  const { stages } = spec
  if (!Array.isArray(stages) || stages.length < 2 || stages.length > 8) throw new Error('잘못된 단계 구조')
  for (const stage of stages) {
    if (!label(stage.label) || !Array.isArray(stage.choices) || !stage.choices.length ||
        stage.choices.length > 5 || !stage.choices.every(choice => label(choice.label) && label(choice.result))) {
      throw new Error('잘못된 선택지')
    }
  }
}

function calculatorUI(data) {
  const grid = document.querySelector('#inputs')
  const results = document.querySelector('#outputs')
  const rows = data.inputs.map(input => {
    const row = document.createElement('label')
    row.textContent = input.label
    const field = document.createElement('input')
    field.type = 'range'
    const output = document.createElement('output')
    for (const key of ['min', 'max', 'step', 'value']) field[key] = input[key]
    row.append(field, output)
    grid.append(row)
    return { id: input.id, field, output }
  })
  function display() {
    const values = Object.fromEntries(rows.map(({ id, field, output }) => {
      output.value = field.value
      return [id, field.valueAsNumber]
    }))
    results.replaceChildren(...data.outputs.map(item => {
      const result = document.createElement('li')
      const value = evaluate(item.formula, values)
      result.textContent = item.label + ' · ' + (Number.isFinite(value)
        ? new Intl.NumberFormat('ko-KR', { maximumFractionDigits: 4 }).format(value)
        : '입력 범위에서 계산 불가')
      return result
    }))
  }
  grid.addEventListener('input', display)
  display()
}

function workflowUI(data) {
  const grid = document.querySelector('#inputs')
  const results = document.querySelector('#outputs')
  let index = 0
  function draw() {
    grid.replaceChildren()
    if (index >= data.stages.length) {
      const reset = document.createElement('button')
      reset.textContent = '처음부터 다시 실행'
      reset.onclick = () => { index = 0; results.replaceChildren(); draw() }
      grid.append(reset)
      return
    }
    const stage = data.stages[index]
    const title = document.createElement('h2')
    title.textContent = stage.label
    grid.append(title)
    for (const choice of stage.choices) {
      const button = document.createElement('button')
      button.textContent = choice.label
      button.onclick = () => {
        const record = document.createElement('li')
        record.textContent = stage.label + ' · ' + choice.result
        results.append(record)
        index++
        draw()
      }
      grid.append(button)
    }
  }
  draw()
}

export function prototype(title, spec) {
  if (spec?.kind === 'calculator') validateCalculator(spec)
  else if (spec?.kind === 'workflow') validateWorkflow(spec)
  else throw new Error('지원하지 않는 프로토타입')
  const data = JSON.stringify(spec).replaceAll('<', '\\u003c')
  const script = spec.kind === 'calculator'
    ? 'const operations = ' + '{' + Object.entries(operations).map(([key, value]) =>
      key + ':' + (value === Math[key] ? 'Math.' + key : value.toString())).join(',') + '};\n' +
      evaluate + '\n(' + calculatorUI + ')(' + data + ')'
    : '(' + workflowUI + ')(' + data + ')'
  return `<!doctype html><html lang="ko"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
  <title>${escape(title)}</title><style>
  body{font:16px/1.65 system-ui;color:#192135;background:#edf2fb;margin:0}main{max-width:760px;margin:4vh auto;padding:1.4rem}
  section{background:white;border:1px solid #ccd7e8;border-radius:12px;padding:1.2rem;margin-top:1rem}
  label{display:grid;grid-template-columns:minmax(8rem,1fr) 2fr 4rem;align-items:center;gap:.5rem;padding:.45rem 0}
  button{font:inherit;padding:.35rem .7rem;margin:0 .5rem .4rem 0}h1,h2{line-height:1.2}
  </style><main><h1>${escape(title)}</h1><p>모의 입력으로 시험하는 로컬 프로토타입</p><section id="inputs" aria-label="조작"></section>
  <section><h2>결과</h2><ol id="outputs" aria-live="polite"></ol></section></main><script>${script}</script></html>`
}
