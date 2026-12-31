const agent = createLoomAgent({root:document.querySelector('main')})
const status = document.querySelector('output')
const title = document.querySelector('input[type=text]')
const saveButton = document.querySelector('[data-loom-action=save]')
const archiveButton = document.querySelector('[data-loom-action=archive]')
let revision = 0
function changed() {
  revision++
  status.textContent = 'Unsaved changes'
}
const owner = mountOwner(document.querySelector('#owner'), agent, changed)
const stages = mountOrder(document.querySelector('ol'), agent, changed)
title.addEventListener('input', changed)
window.saved = null
window.archived = false

async function save() {
  const at = revision
  const draft = {name:title.value, owner:owner(), stages:stages()}
  saveButton.disabled = true
  status.textContent = 'Saving…'
  try {
    await new Promise(resolve => setTimeout(resolve, 100))
    if (at !== revision) return {error:'Draft changed. Save the latest revision.'}
    if (draft.name === 'Taken' || !draft.name.trim()) {
      status.textContent = draft.name.trim() ? 'Name already in use' : 'Enter a release name'
      return {error:status.textContent}
    }
    window.saved = draft
    status.textContent = 'Saved'
    return {receipt:'Release saved'}
  } finally { saveButton.disabled = false }
}
saveButton.addEventListener('click', () => agent.waitUntil(save()))
archiveButton.addEventListener('click', () => {
  if (window.confirm('Archive this release?')) {
    window.archived = true
    status.textContent = 'Archived'
  }
})
// Local fixture only. Consumers can keep their agent instance private.
window.agent = agent
