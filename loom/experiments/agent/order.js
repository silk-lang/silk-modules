// Pointer drops, keyboard-accessible buttons and semantic moves share one update.
function mountOrder(root, agent, changed) {
  const order = ['Canary','Preview','Production']
  function move(stage, index) {
    const from = order.indexOf(stage)
    if (from < 0 || !Number.isInteger(index) || index < 0 || index >= order.length)
      return {error:'Use a stage from value and a zero-based destination index.'}
    if (index === from) return
    order.splice(from, 1)
    order.splice(index, 0, stage)
    render()
    changed()
  }
  function render() {
    root.replaceChildren()
    order.forEach((stage,index) => {
      const row = document.createElement('li')
      row.draggable = true
      row.textContent = '⠿   ' + stage
      row.ondragstart = e => e.dataTransfer.setData('text/plain',stage)
      row.ondragover = e => e.preventDefault()
      row.ondrop = e => {
        e.preventDefault()
        move(e.dataTransfer.getData('text/plain'),index)
      }
      for (const direction of [-1,1]) {
        const button = document.createElement('button')
        button.type = 'button'
        button.textContent = direction < 0 ? '↑' : '↓'
        button.setAttribute('aria-label','Move ' + stage + (direction < 0 ? ' up' : ' down'))
        button.disabled = !order[index + direction]
        button.onclick = () => {
          move(stage,index+direction)
          const target = root.children[index+direction]
          const same = target.children[direction < 0 ? 0 : 1]
          ;(same.disabled ? target.querySelector(':enabled') : same).focus()
        }
        row.append(button)
      }
      root.append(row)
    })
  }
  render()
  agent.bind(root, {
    read: () => ({value:[...order], text:'moveTo(stage, zero-based destination index)'}),
    actions: {moveTo:{args:['string','number'], run:([stage,index]) => move(stage,index)}}
  })
  return () => [...order]
}
