import { useState } from 'react'
import { createRoot } from 'react-dom/client'
import { createAgent } from '@ui-sdk/react/agent'
import { useAsyncOptions } from '@ui-sdk/react/async-options'
import { Button } from '@ui-sdk/react/button'
import {
  Combobox, ComboboxContent, ComboboxInput, ComboboxItem, ComboboxLabel,
  ComboboxList, ComboboxStatus
} from '@ui-sdk/react/combobox'
import { Input } from '@ui-sdk/react/input'

window.agent = createAgent()
window.saved = null
window.archived = false

const ownerLabel = value => 'Member ' + value.slice(1)
const members = Array.from({ length: 1000 }, (_, index) => {
  const value = 'm' + String(index + 1).padStart(4, '0')
  return { value, label: ownerLabel(value) }
})

// Simulated remote endpoint. Only the current page is passed to the combobox.
async function search(query) {
  await new Promise(resolve => setTimeout(resolve, 80))
  const text = query.trim().toLowerCase()
  return members.filter(item =>
    item.label.toLowerCase().includes(text) || item.value.includes(text)
  ).slice(0, 10)
}

function Queue() {
  const [name, setName] = useState('Orbit')
  const [owner, setOwner] = useState('m0001')
  const [status, setStatus] = useState('No changes')
  const results = useAsyncOptions(search, { immediate: true, debounce: 0 })

  async function save() {
    setStatus('Saving…')
    await new Promise(resolve => setTimeout(resolve, 100))
    if (name === 'Taken') {
      setStatus('Name already in use')
      throw new Error('Name already in use')
    }
    window.saved = { name, owner }
    setStatus('Saved')
  }

  function archive() {
    if (window.confirm('Archive this release?')) {
      window.archived = true
      setStatus('Archived')
    }
  }

  return (
    <main>
      <header>
        <small>ORBIT / WORKSPACE</small>
        <h1>Release queue</h1>
        <p>Search 1,000 members by name or number to choose an owner.</p>
      </header>
      <section>
        <div className="field">
          <label htmlFor="release">Release name</label>
          <Input id="release" value={name} onValueChange={value => {
            setName(value)
            setStatus('Unsaved changes')
          }} />
        </div>
        <div className="field">
          <Combobox items={results.items} filter={false} status={results.status}
            value={owner} itemToLabel={ownerLabel} onQueryChange={results.setQuery}
            onValueChange={value => {
              setOwner(value)
              setStatus('Unsaved changes')
            }}>
            <ComboboxLabel>Owner</ComboboxLabel>
            <ComboboxInput placeholder="Search members…" />
            <ComboboxContent className="options" style={{ maxHeight: '32vh', overflowY: 'auto' }}>
              <ComboboxStatus>
                {state => state.loading ? 'Searching…' : state.count === 0 ? 'No matches' : null}
              </ComboboxStatus>
              <ComboboxList>
                {state => state.items.map(item =>
                  <ComboboxItem className="option" key={item.value} value={item.value}
                    label={item.label}>{item.label}</ComboboxItem>
                )}
              </ComboboxList>
            </ComboboxContent>
          </Combobox>
        </div>
        <output role="status">{status}</output>
      </section>
      <footer>
        <Button style={{ background: 'transparent', color: '#943523' }}
          data-agent-confirm="Archive this release?" onClick={archive}>Archive release</Button>
        <Button disabled={!owner} onClick={save}>Save release</Button>
      </footer>
    </main>
  )
}

createRoot(document.getElementById('root')).render(<Queue />)
