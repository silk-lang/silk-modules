// The human and agent use the same controls, change events and save handler.
const statusLine = document.querySelector('output')
const field = id => document.querySelector('#' + id + ' :is(input,select)')
window.saved = null
document.addEventListener('input', () => { statusLine.textContent = 'Unsaved changes' })
document.querySelector('[data-loom-action=save]').addEventListener('click', () => {
  window.saved = {
    name: field('name').value,
    visibility: field('visibility').value,
    notifications: field('notifications').checked,
    weekly: field('weekly').checked,
  }
  if (field('ada')) for (const id of ['ada', 'jules']) window.saved[id] = field(id).value
  statusLine.textContent = 'Saved'
})
window.agent = createLoomAgent()
