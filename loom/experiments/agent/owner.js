// The listbox is a window into the results. Neither selection nor search reads its rows.
function mountOwner(root, agent, changed) {
  const members = Array.from({length: 1000}, (_, i) => {
    const id = String(i + 1).padStart(4, '0')
    return {value: 'm' + id, label: 'Member ' + id}
  })
  const byId = new Map(members.map(member => [member.value, member]))
  let current = members[0], results = members, active = 0, pending

  async function search(text, signal) {
    await new Promise(resolve => setTimeout(resolve, 80))
    signal?.throwIfAborted()
    const term = text.trim().toLowerCase()
    return members.filter(m => m.label.toLowerCase().includes(term) || m.value.includes(term))
  }

  root.setAttribute('role', 'region')
  root.innerHTML = `
    <div class="owner-title">Owner <span aria-live="polite"></span></div>
    <input type="search" role="combobox" aria-label="Search members" placeholder="Search members"
      autocomplete="off" aria-expanded="true" aria-autocomplete="list">
    <div role="listbox" aria-label="Matching members" tabindex="-1"><div role="presentation"></div></div>
    <div class="owner-count" role="status"></div>`
  const title = root.querySelector('.owner-title span')
  const input = root.querySelector('input')
  const list = root.querySelector('[role=listbox]')
  const space = list.firstElementChild
  const count = root.querySelector('.owner-count')
  const height = 34
  const visible = 4
  list.id = root.id + '-results'
  list.style.height = visible * height + 'px'
  input.setAttribute('aria-controls', list.id)

  function render() {
    const first = Math.max(0, Math.floor(list.scrollTop / height) - 1)
    const end = Math.min(results.length, first + visible + 3)
    input.removeAttribute('aria-activedescendant')
    space.replaceChildren()
    for (let i = first; i < end; i++) {
      const member = results[i]
      const row = document.createElement('div')
      row.id = list.id + '-' + member.value
      row.setAttribute('role', 'option')
      row.setAttribute('aria-selected', member === current)
      row.setAttribute('aria-posinset', i + 1)
      row.setAttribute('aria-setsize', results.length)
      row.style.top = i * height + 'px'
      row.style.height = height + 'px'
      row.textContent = member.label
      row.onclick = () => { if (!pending) select(member) }
      space.append(row)
      if (i === active) {
        row.className = 'active'
        input.setAttribute('aria-activedescendant', row.id)
      }
    }
  }

  function focusRow(index) {
    active = Math.min(results.length - 1, Math.max(0, index))
    const top = active * height
    if (top < list.scrollTop) list.scrollTop = top
    else if (top + height > list.scrollTop + list.clientHeight)
      list.scrollTop = top + height - list.clientHeight
    render()
  }

  function show(items) {
    results = items
    list.removeAttribute('aria-busy')
    space.style.height = items.length * height + 'px'
    count.textContent = items.length ? items.length + (items.length === 1 ? ' member' : ' members') : 'No matches'
    list.scrollTop = 0
    focusRow(items.indexOf(current))
  }

  function select(member) {
    const previous = current
    current = member
    title.textContent = current.label
    if (pending || !results.includes(current)) {
      pending = null
      input.value = ''
      show(members)
    } else focusRow(results.indexOf(current))
    if (current !== previous) changed()
  }

  list.addEventListener('scroll', () => {
    // After a wheel or touch scroll, Enter must still target a visible row.
    const first = Math.ceil(list.scrollTop / height)
    const last = Math.floor(list.scrollTop / height) + visible - 1
    active = Math.min(results.length - 1, last, Math.max(first, active))
    render()
  })
  list.addEventListener('mousedown', event => {
    if (event.target.getAttribute('role') !== 'option') return
    event.preventDefault()
    input.focus({preventScroll: true})
  })
  input.addEventListener('input', async () => {
    list.setAttribute('aria-busy', 'true')
    const request = pending = search(input.value)
    const matches = await request
    if (request !== pending) return
    pending = null
    show(matches)
  })
  const moves = {ArrowDown: 1, ArrowUp: -1, PageDown: visible, PageUp: -visible}
  input.addEventListener('keydown', async event => {
    if (event.isComposing || (event.key !== 'Enter' && !Object.hasOwn(moves, event.key))) return
    event.preventDefault()
    if (pending) await pending
    if (pending || !results.length) return
    if (event.key === 'Enter') select(results[active])
    else focusRow(active + moves[event.key])
  })
  title.textContent = current.label
  show(members)

  agent.bind(root, {
    read: () => ({value: current.value, text: current.label, count: members.length}),
    async query({text = '', from = 0, limit = 20, signal}) {
      const matches = await search(text, signal)
      return {items: matches.slice(from, from + limit), total: matches.length}
    },
    actions: {
      setValue: {
        args: ['string'],
        async run([value], signal) {
          signal?.throwIfAborted()
          const member = byId.get(value)
          if (!member) return {error: 'Unknown member. Choose a value from the member search.'}
          select(member)
        }
      }
    }
  })
  return () => current.value
}
