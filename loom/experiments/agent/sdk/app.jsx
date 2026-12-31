import { useState } from 'react'
import { createRoot } from 'react-dom/client'
import { createAgent } from '@ui-sdk/react/agent'
import { Input } from '@ui-sdk/react/input'
import {
  Select, SelectContent, SelectItem, SelectLabel, SelectTrigger, SelectValue
} from '@ui-sdk/react/select'
import { Switch, SwitchThumb } from '@ui-sdk/react/switch'
import { Checkbox, CheckboxIndicator } from '@ui-sdk/react/checkbox'
import { Button } from '@ui-sdk/react/button'

const items = labels => labels.map(label => ({ label, value: label.toLowerCase() }))
const visibility = items(['Private', 'Team', 'Public'])
const roles = items(['Viewer', 'Editor', 'Admin'])
const team = document.body.hasAttribute('data-team') || new URLSearchParams(location.search).get('team') === '1'

// Only this local experiment exposes the bridge and the last committed settings.
window.agent = createAgent()
window.saved = null

function Picker({ label, choices, value, change }) {
  return (
    <Select items={choices} value={value} onValueChange={change}>
      <SelectLabel className="visibility-label">{label}</SelectLabel>
      <SelectTrigger className="visibility">
        <SelectValue />
        <span aria-hidden="true">⌄</span>
      </SelectTrigger>
      <SelectContent className="options">
        {choices.map(({ label, value }) =>
          <SelectItem className="option" key={value} value={value}>{label}</SelectItem>
        )}
      </SelectContent>
    </Select>
  )
}

function Settings() {
  const [draft, setDraft] = useState({
    name: 'Apollo', visibility: 'private', notifications: true, weekly: false,
    ...(team && { ada: 'viewer', jules: 'viewer' })
  })
  const [status, setStatus] = useState('No changes')

  const change = field => value => {
    setDraft(current => ({ ...current, [field]: value }))
    setStatus('Unsaved changes')
  }

  function save() {
    window.saved = { ...draft }
    setStatus('Saved')
  }

  return (
    <main>
      <header>
        <small>ORBIT / WORKSPACE</small>
        <h1>Project settings</h1>
        <p>Manage how your team works together.</p>
      </header>
      <section>
        <div className="field">
          <label htmlFor="project">Project name</label>
          <Input id="project" value={draft.name} onValueChange={change('name')} />
        </div>
        <div className="field">
          <Picker label="Visibility" choices={visibility} value={draft.visibility}
            change={change('visibility')} />
        </div>
        <div className="field">
          <label className="choice">
            Notifications
            <Switch checked={draft.notifications} onCheckedChange={change('notifications')}>
              <SwitchThumb className="thumb" />
            </Switch>
          </label>
        </div>
        <div className="field">
          <label className="choice">
            Weekly report
            <Checkbox checked={draft.weekly} onCheckedChange={change('weekly')}>
              <CheckboxIndicator aria-hidden="true">✓</CheckboxIndicator>
            </Checkbox>
          </label>
        </div>
        {team && <>
          {Object.entries({ ada: 'Ada Chen', jules: 'Jules Park' }).map(([key, person]) =>
            <div className="field" key={key}>
              <div role="group" aria-labelledby={key}>
                <strong id={key}>{person}</strong>
                <Picker label="Role" choices={roles} value={draft[key]} change={change(key)} />
              </div>
            </div>
          )}
          <div className="field">
            <label className="choice">
              Billing
              <Checkbox disabled checked={false} />
            </label>
          </div>
        </>}
      </section>
      <footer>
        <output role="status">{status}</output>
        <Button className="save" onClick={save}>Save changes</Button>
      </footer>
    </main>
  )
}

createRoot(document.getElementById('root')).render(<Settings />)
