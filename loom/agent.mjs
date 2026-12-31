// Browser bridge for Html.useAgent(). No global listener or transport.
const excluded = '[hidden],[inert],[aria-hidden=true],[data-agent-hidden],[data-agent-secret]'
const numeric = el => el.type === 'number' || el.type === 'range'
const enabled = option => !option.closest(':disabled,' + excluded)
const contains = (s, text) => s?.toLowerCase().includes(text.toLowerCase())
const integer = n => Number.isSafeInteger(n) && n >= 0

function nameOf(el) {
  if (el.hasAttribute('aria-label')) return el.getAttribute('aria-label')
  const ids = el.getAttribute('aria-labelledby')?.trim().split(/\s+/)
  const labels = ids ? ids.map(id => el.ownerDocument.getElementById(id))
    : el.labels?.length ? [...el.labels] : el.type === 'button' ? [el] : []
  return labels.filter(node => node && !node.closest(excluded)).map(node => {
    // Don't clone nested controls or read their option text.
    const walker = node.ownerDocument.createTreeWalker(node, NodeFilter.SHOW_ALL, {
      acceptNode: child => child.nodeType === 3 ? NodeFilter.FILTER_ACCEPT :
        child.matches?.('select,textarea,script,style,' + excluded) ? NodeFilter.FILTER_REJECT : NodeFilter.FILTER_SKIP
    })
    let result = ''
    while (walker.nextNode()) result += walker.currentNode.data
    return result.trim()
  }).join(' ')
}

function options(el, text, from, limit) {
  const items = []
  let total = 0
  for (const o of el.options) {
    if (!enabled(o) || (text && !contains(o.label, text) && !contains(o.value, text))) continue
    if (total++ >= from && items.length < limit) items.push({value:o.value, label:o.label})
  }
  return {items, total}
}

// Cancellation is cooperative. A timeout cannot undo an external write.
async function bounded(timeout, work) {
  const controller = new AbortController()
  let timer
  const deadline = new Promise((_, reject) => {
    timer = setTimeout(() => {
      reject(Error('Timed out. Check current state before retrying.'))
      controller.abort()
    }, timeout)
  })
  try { return await Promise.race([work(controller.signal), deadline]) }
  finally { clearTimeout(timer) }
}

export function createLoomAgent({root = document, allow, timeout = 10000} = {}) {
  if (!integer(timeout) || !timeout || timeout > 2147483647) throw Error('Invalid timeout in ms.')
  const refs = new WeakMap()
  const bindings = new WeakMap()
  let next = 1
  let busy = false
  let active = null
  const kinds = {
    input: 'input[type=text]', textarea: 'textarea', select: 'select:not([multiple])',
    switch: 'input[type=checkbox]', checkbox: 'input[type=checkbox]',
    range: 'input[type=range]', number: 'input[type=number]', color: 'input[type=color]',
    button: 'button[type=button]',
  }

  function bind(el, {read, query, actions}) {
    if (!el.dataset.loomAgent || Object.hasOwn(kinds, el.dataset.loomAgent))
      throw Error('Use a custom data-loom-agent kind.')
    if (typeof read !== 'function' || !actions || (query && typeof query !== 'function'))
      throw Error('Expected read, actions and optional query.')
    const entries = Object.entries(actions).map(([name, {args, run}]) => {
      if (!Array.isArray(args) || !args.every(x => ['string','boolean','number'].includes(x)) ||
          typeof run !== 'function') throw Error('Invalid action ' + name)
      return [name, {args:[...args], run}]
    })
    const binding = {kind:el.dataset.loomAgent, read, query, actions:Object.fromEntries(entries)}
    bindings.set(el, binding)
    refs.delete(el)
    return () => {
      if (bindings.get(el) === binding) {
        bindings.delete(el)
        refs.delete(el)
      }
    }
  }

  function* controls() {
    const modal = (root.ownerDocument || root).querySelector('dialog:modal')
    for (const el of root.querySelectorAll('[data-loom-agent]')) {
      const component = el.dataset.loomAgent
      const binding = bindings.get(el)
      if (binding && binding.kind !== component) continue
      if (!binding && (!Object.hasOwn(kinds, component) || !el.matches(kinds[component]))) continue
      if (el.closest(excluded) || !el.checkVisibility({visibilityProperty:true}) ||
          (modal && !el.closest('dialog:modal'))) continue
      const key = el.closest('[data-agent-key]')?.dataset.agentKey
      const previous = refs.get(el)
      if (!previous || previous.kind !== component || previous.key !== key)
        refs.set(el, {kind:component, key, ref:'c' + next++})
      const entry = {ref:refs.get(el).ref, component, label:nameOf(el)}
      const group = el.closest('[role=group],section[aria-label],section[aria-labelledby]')
      const section = group && group !== el && nameOf(group)
      if (section) entry.section = section
      const confirm = el.closest('[data-agent-confirm]')?.getAttribute('data-agent-confirm')
      if (confirm != null) entry.confirm = confirm
      if (el.matches(':disabled,[readonly]') || el.closest('[aria-disabled=true],[aria-readonly=true]')) entry.disabled = true
      if (binding) {
        const state = binding.read()
        for (const k of ['value','checked','text','count','disabled','error','pending'])
          if (state[k] !== undefined && (k !== 'disabled' || state[k])) entry[k] = structuredClone(state[k])
        if (binding.query) entry.query = true
        entry.actions = entry.disabled || entry.pending ? [] : Object.keys(binding.actions)
        entry.args = Object.fromEntries(entry.actions.map(k => [k, [...binding.actions[k].args]]))
      } else {
        let action = 'setValue'
        if (component === 'button') action = 'press'
        else if (el.type === 'checkbox') {
          entry.checked = el.checked
          action = 'setChecked'
        } else {
          entry.value = numeric(el) ? (el.value === '' ? null : el.valueAsNumber) : el.value
          if (numeric(el)) {
            for (const k of ['min','max','step']) if (el[k]) entry[k] = el[k] === 'any' ? 'any' : Number(el[k])
          }
          if (component === 'select') {
            const {items, total} = options(el, '', 0, 10)
            if (el.selectedIndex < 0 || !enabled(el.options[el.selectedIndex])) entry.value = null
            entry.items = items
            if (total > items.length) entry.more = total - items.length
          }
        }
        entry.actions = entry.disabled ? [] : [action]
      }
      yield {el, entry, binding}
    }
  }

  function resolve(ref) {
    const matches = []
    const id = /^c[0-9]+$/.test(ref)
    for (const c of controls()) {
      const {entry} = c
      if (id && entry.ref === ref) return c
      if (!id && ref && (entry.label === ref || (entry.section && entry.section + ' > ' + entry.label === ref)))
        matches.push(c)
    }
    if (!matches.length) throw Error('Unknown or stale ref. Call snapshot again.')
    if (matches.length > 1) {
      const choices = matches.slice(0,10).map(({entry:c}) => c.ref + (c.section ? ' (' + c.section + ' > ' + c.label + ')' : ''))
      throw Error('Ambiguous label. Use ' + choices.join(' or '))
    }
    return matches[0]
  }

  function page({text = '', kind, from = 0, limit = 50}) {
    const result = []
    let total = 0
    for (const {entry} of controls()) {
      if (kind && kind !== entry.component) continue
      if (text && !contains(entry.label,text) && !contains(entry.section,text)) continue
      if (total++ >= from && result.length < limit) result.push(entry)
    }
    if (total > from + result.length)
      result.push({component:'more', from:from + result.length, more:total - from - result.length})
    return result
  }

  async function query(input = {}) {
    try {
      const {within, text = '', kind, from = 0, limit = 50} = input
      if (typeof text !== 'string' || !integer(from) || !integer(limit) || limit < 1 || limit > 50 ||
          (kind !== undefined && typeof kind !== 'string') ||
          (within !== undefined && (typeof within !== 'string' || !within)))
        throw Error('Use text, kind or within strings, a nonnegative offset and limit 1–50.')
      if (!within) return page({text,kind,from,limit})
      const {el, entry, binding} = resolve(within)
      if (!binding?.query && !entry.items) throw Error('This control has no queryable items.')
      const {items, total} = binding
        ? await bounded(timeout, signal => binding.query({text, from, limit, signal}))
        : options(el, text, from, limit)
      if (binding && resolve(entry.ref).el !== el) throw Error('Stale query.')
      if (!integer(total) || !Array.isArray(items) || items.length > limit ||
          items.some(i => typeof i?.value !== 'string' || typeof i?.label !== 'string'))
        throw Error('Expected a page of {value, label} items and a total.')
      delete entry.more
      entry.items = items.map(({value,label}) => ({value,label}))
      if (total > from + items.length) entry.more = total - from - items.length
      return [entry]
    } catch (e) { return {error:e.message} }
  }

  function validate({entry, el, binding}, action, args) {
    if (entry.disabled) throw Error('Control is disabled or read-only.')
    if (!entry.actions.includes(action)) throw Error('Available actions: ' + entry.actions.join(', '))
    const spec = binding ? binding.actions[action].args
      : action === 'press' ? [] : [action === 'setChecked' ? 'boolean' : numeric(el) ? 'number' : 'string']
    if (args.length !== spec.length || spec.some((type, i) =>
      typeof args[i] !== type || (type === 'number' && !Number.isFinite(args[i]))))
      throw Error('Expected arguments ' + JSON.stringify(spec))
    if (binding || action !== 'setValue') return
    const value = args[0]
    if (entry.component === 'select') {
      let match
      for (const o of el.options) {
        if (o.value !== value) continue
        if (match) throw Error('Duplicate option value. Use unique option values.')
        match = o
      }
      if (!match || !enabled(match))
        throw Error(entry.more ? 'Choose an enabled value with query({within:"' + entry.ref + '"}).'
          : 'Choose a unique enabled value from ' + JSON.stringify(entry.items.map(o => o.value)))
    } else {
      const probe = el.cloneNode(false)
      probe.value = String(value)
      if (!probe.validity.valid || (numeric(el) ? probe.valueAsNumber !== value : probe.value !== value) ||
          (probe.maxLength >= 0 && probe.value.length > probe.maxLength))
        throw Error('Value violates control constraints.')
    }
  }

  // Register promises synchronously inside ordinary input and click listeners.
  function waitUntil(promise) {
    if (!active) return false
    active.push(Promise.resolve(promise))
    return true
  }

  async function apply({ref, action, args = []}, signal) {
    const target = resolve(ref)
    validate(target, action, args)
    const {el, entry, binding} = target
    if (allow) {
      const approved = await allow(structuredClone({...entry, action, args}), signal)
      signal.throwIfAborted()
      if (approved !== true) throw Error('Action denied.')
      const current = resolve(ref)
      if (current.el !== el || JSON.stringify(current.entry) !== JSON.stringify(entry))
        throw Error('Control changed during approval.')
      validate(current, action, args)
    } else if ('confirm' in entry) throw Error('Confirmation required. Ask a person to use ' + entry.label + '.')
    const pending = []
    active = pending
    try {
      if (binding) waitUntil(binding.actions[action].run(args, signal))
      else if (action === 'press') el.click()
      else if (action === 'setChecked') {
        if (el.checked !== args[0]) el.click()
      } else if (el.value !== String(args[0])) {
        el.value = String(args[0])
        el.dispatchEvent(new Event('input', {bubbles:true}))
        el.dispatchEvent(new Event('change', {bubbles:true}))
      }
    } finally { active = null }
    const response = {ref:entry.ref}
    for (const result of await Promise.allSettled(pending)) {
      if (result.status === 'rejected') throw Error(result.reason?.message || 'Action rejected.')
      if (result.value?.error) throw Error(String(result.value.error))
      // Return only an explicit public receipt. Don't serialize arbitrary
      // handler return values or internal save responses.
      if (typeof result.value?.receipt === 'string') response.receipt = result.value.receipt
    }
    if (!binding && action === 'setChecked' && el.checked !== args[0]) throw Error('Change cancelled.')
    if (!binding && action === 'setValue' && (numeric(el) ? el.valueAsNumber : el.value) !== args[0])
      throw Error('Value was not accepted. Check current state.')
    return response
  }

  async function act(input) {
    const steps = []
    // Read back the actual state after listeners have run. A button press
    // alone cannot prove that an application committed a change.
    function finish(error) {
      const values = {}
      for (const {entry} of controls()) {
        if (!steps.some(step => step.ref === entry.ref)) continue
        if ('checked' in entry) values[entry.ref] = entry.checked
        if ('value' in entry) values[entry.ref] = entry.value
      }
      return {ok: !error, steps, values, ...(error && {error})}
    }
    if (busy) return {ok:false, steps, error:{step:0, message:'Another action is in progress.'}}
    if (!Array.isArray(input?.steps) || input.steps.length === 0)
      return {ok: false, steps, error: {step: 0, message: 'Expected nonempty steps.'}}
    const requests = structuredClone(input.steps)
    for (const [i, step] of requests.entries()) {
      if (typeof step?.ref !== 'string' || typeof step.action !== 'string' ||
          ('args' in step && !Array.isArray(step.args)) ||
          Object.keys(step).some(k => !['ref', 'action', 'args'].includes(k)))
        return {ok: false, steps, error: {step: i, message: 'Use {ref, action, args?: []}. No steps ran.'}}
    }
    busy = true
    try {
      for (const request of requests) {
        const step = steps.length
        const response = await bounded(timeout, signal => apply(request, signal))
        steps.push({step, ...response})
      }
      return finish()
    } catch (e) {
      return finish({step:steps.length, message:e?.message || 'Action failed.', completed:steps.length})
    } finally { busy = false }
  }
  return {snapshot: () => page({limit:100}), query, act, bind, waitUntil}
}
