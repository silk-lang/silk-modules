"""Reader scenarios shared by the original Silk oracle and the Silk tests."""

def label(text, row, x=0.0, **kw):
    d = {'role': 'Label', 'value': text, 'row': row, 'x': x}
    d.update(kw)
    return d

def run(text, row, x=0.0):
    lengths = [len(c.encode()) for c in text]
    words = []
    space = True
    for i, c in enumerate(text):
        sp = c == ' '
        if space and not sp:
            words.append(i)
        space = sp
    return {'role': 'TextRun', 'value': text, 'row': row, 'x': x, 'lengths': lengths, 'words': words}

def box(role, kids, **kw):
    d = {'role': role, 'kids': kids}
    d.update(kw)
    return d

def control(role, text, row, x=0.0, **kw):
    d = {'role': role, 'label': text, 'row': row, 'x': x, 'actions': ['Focus', 'Click']}
    d.update(kw)
    return d

ARTICLE = {
    1: box('Window', [2], label='Article'),
    2: box('Main', [3, 7, 15, 19, 20, 21, 23, 24]),
    3: box('Heading', [4], level=2),
    4: box('Label', [5, 6], value='Café menu'),
    5: run('Café ', 0, 0),
    6: run('menu', 0, 48),
    7: box('Paragraph', [8, 11]),
    8: box('Label', [9, 10], value='The quick brown fox jumps '),
    9: run('The quick brown ', 1, 0),
    10: run('fox jumps ', 2, 0),
    11: box('Link', [12], actions=['Focus', 'Click']),
    12: box('Label', [13, 14], value='over the lazy dog'),
    13: run('over the ', 2, 80),
    14: run('lazy dog', 3, 0),
    15: box('Paragraph', [16, 17, 18]),
    16: label('naïve: end! (a-b) & c', 4),
    17: {'role': 'Image', 'label': 'Logo', 'row': 4, 'x': 200, 'w': 20},
    18: {'role': 'Link', 'label': 'Help', 'row': 4, 'x': 260, 'w': 30, 'actions': ['Focus']},
    19: label('Hidden text', 5, hidden=True),
    20: box('Group', [22]),
    22: label('Footer text', 6),
    21: box('Blockquote', [25]),
    25: label('Quoted words', 7),
    23: control('Button', 'Share', 8, description='Opens a menu', expanded=False),
    24: label('  ', 9),
}

FORM = {
    1: box('Window', [2, 30], label='Settings'),
    2: box('Main', [3, 4, 5, 6, 7, 10, 11, 12]),
    3: control('TextInput', 'Name', 0, placeholder='Your name'),
    4: control('PasswordInput', 'Password', 1, required=True),
    5: control('CheckBox', 'Remember me', 2, toggled='False'),
    6: control('ComboBox', 'Size', 3, value='Medium', expanded=False),
    7: box('RadioGroup', [8, 9], label='Color'),
    8: control('RadioButton', 'Red', 4, toggled='True', pos=1, size=2),
    9: control('RadioButton', 'Blue', 5, toggled='False', pos=2, size=2),
    10: control('Button', 'Disabled', 6, disabled=True),
    11: box('ListBox', [13, 14, 15], label='Fruits', actions=['Focus']),
    13: {'role': 'ListBoxOption', 'label': 'Apple', 'row': 7, 'selected': True, 'pos': 1, 'size': 3},
    14: {'role': 'ListBoxOption', 'label': 'Banana', 'row': 8, 'selected': False, 'pos': 2, 'size': 3},
    15: {'role': 'ListBoxOption', 'label': 'Cherry', 'row': 9, 'selected': False, 'pos': 3, 'size': 3},
    12: box('Paragraph', [17, 16]),
    17: label('Email address', 10),
    16: {'role': 'EmailInput', 'labelledBy': [17], 'value': 'me@x.org', 'row': 11, 'invalid': True,
         'actions': ['Focus', 'Click']},
    30: box('Dialog', [31, 34], label='Preferences', modal=True),
    31: box('Group', [32, 33], label='Theme'),
    32: control('Switch', 'Dark', 12, toggled='False'),
    33: {'role': 'Slider', 'label': 'Volume', 'value': '50', 'row': 13, 'actions': ['Focus']},
    34: control('Button', 'Close', 14),
}

TABLE = {
    1: box('Window', [2], label='Data'),
    2: box('Main', [3, 30, 50, 55, 57, 59, 61]),
    3: box('Table', [4], label='Scores'),
    4: box('RowGroup', [5, 10, 15]),
    5: box('Row', [6, 8]),
    6: box('ColumnHeader', [7]),
    7: label('Name', 0),
    8: box('ColumnHeader', [9]),
    9: label('Points', 0, 100),
    10: box('Row', [11, 13]),
    11: box('RowHeader', [12]),
    12: label('Ann', 1),
    13: box('Cell', [14]),
    14: label('10', 1, 100),
    15: box('Row', [16, 18]),
    16: box('RowHeader', [17]),
    17: label('Bob', 2),
    18: box('Cell', [19]),
    19: control('CheckBox', 'Paid', 2, 100, toggled='True'),
    30: box('List', [31, 33]),
    31: box('ListItem', [32]),
    32: label('One', 3),
    33: box('ListItem', [34, 35]),
    34: label('Two', 4),
    35: box('List', [36]),
    36: box('ListItem', [37]),
    37: label('Two A', 5),
    50: box('Navigation', [51, 53], label='Site'),
    51: box('Link', [52], actions=['Focus', 'Click'], visited=True),
    52: label('Docs', 6),
    53: box('Search', [54]),
    54: control('SearchInput', 'Find', 7),
    55: box('Complementary', [56]),
    56: label('Aside', 8),
    57: box('Region', [58], label='News'),
    58: label('Headline', 9),
    59: box('Article', [60]),
    60: label('Story', 10),
    61: box('Figure', [62], label='Chart'),
    62: {'role': 'Image', 'label': 'Bars', 'row': 11},
}

LIVE = {
    1: box('Window', [2], label='Live'),
    2: box('Main', [3, 5, 8, 10]),
    3: box('Status', [4], live='Polite'),
    4: label('Ready', 0),
    5: box('Alert', [6, 7], live='Assertive', atomic=True),
    6: label('Errors:', 1),
    7: label('none', 1, 80),
    8: box('Log', [9], live='Polite'),
    9: label('first', 2),
    10: control('Button', 'Go', 3),
}

GRID = {
    1: box('Window', [2]),
    2: box('Grid', [3, 8], label='Inbox', rows=2, cols=2),
    3: box('Row', [4, 6]),
    4: box('GridCell', [5], actions=['Focus']),
    5: label('From', 0),
    6: box('GridCell', [7], actions=['Focus']),
    7: label('Subject', 0, 100),
    8: box('Row', [9, 11]),
    9: box('GridCell', [10], actions=['Focus'], selected=False),
    10: label('Ann', 1),
    11: box('GridCell', [12], actions=['Focus']),
    12: label('Hello', 1, 100),
}

DOWN = ('key', 'ArrowDown')
UP = ('key', 'ArrowUp')
RIGHT = ('key', 'ArrowRight')
LEFT = ('key', 'ArrowLeft')
VO = 'control+alt'

def keys(code, n, mods=''):
    return [('key', code, mods)] * n

SCENARIOS = {}

SCENARIOS['articleNvda'] = {'flavor': 'Nvda', 'page': ARTICLE, 'steps': [
    ('full', 1),
    *keys('ArrowDown', 10), *keys('ArrowUp', 2),
    ('key', 'Home', 'control'), ('key', 'End', 'control'), ('key', 'Home', 'control'),
    *keys('ArrowRight', 6), *keys('ArrowRight', 5, 'control'), *keys('ArrowLeft', 3, 'control'),
    ('key', 'ArrowDown'), ('key', 'End'), ('key', 'Home'), ('key', 'ArrowLeft'),
    *keys('ArrowRight', 4, 'control'),
    ('down', 'CapsLock'), ('key', 'ArrowUp'), ('key', 'Tab'), ('up', 'CapsLock'),
    ('key', 'KeyT', 'control+alt'),
    ('key', 'ArrowDown', 'control+alt'),
    ('key', 'KeyK'), ('key', 'KeyK'), ('key', 'KeyK'), ('key', 'KeyK', 'shift'), ('key', 'KeyG'), ('key', 'KeyH', 'shift'),
    ('key', 'KeyL'), ('key', 'KeyB'), ('key', 'Digit2'), ('key', 'Digit3'), ('key', 'KeyX'),
    ('key', 'KeyK'), ('key', 'Enter'), ('key', 'Space'),
    ('down', 'ControlLeft'), ('up', 'ControlLeft'),
    ('key', 'KeyZ', '', 'z'), ('key', 'Digit9', '', '9'), ('key', 'Semicolon', '', ';'),
    ('key', 'ArrowDown', 'control+alt'),
    ('perform', 'Command.SayAll'), ('spoken',), ('spoken',), ('spoken',), ('key', 'KeyQ', '', 'q'),
    ('perform', 'Command.SayAll'), *[('spoken',)] * 9,
    ('perform', 'Command.Top'), ('perform', 'Command.NextItem'), ('perform', 'Command.NextItem'),
    ('perform', 'Command.PreviousItem'), ('perform', 'Command.CurrentFocus'),
    ('key', 'ArrowDown', 'control+alt'), ('key', 'ArrowUp', 'control+alt'),
]}

SCENARIOS['articleVoiceOver'] = {'flavor': 'VoiceOver', 'page': ARTICLE, 'steps': [
    ('full', 1),
    *keys('ArrowRight', 13, VO), *keys('ArrowLeft', 4, VO),
    ('key', 'ArrowDown', VO), ('key', 'ArrowUp', VO), ('key', 'Home', VO), ('key', 'End', VO),
    ('key', 'Home', VO),
    ('key', 'KeyL', VO + '+meta'), ('key', 'KeyL', VO + '+meta'), ('key', 'KeyG', VO + '+meta'),
    ('key', 'KeyH', VO + '+meta+shift'), ('key', 'KeyB', VO + '+meta'), ('key', 'KeyX', VO + '+meta'),
    ('key', 'KeyF2', VO), ('key', 'F2', VO), ('key', 'F3', VO), ('key', 'F4', VO),
    ('key', 'Space', VO), ('key', 'KeyH'), ('key', 'ArrowDown'),
    ('key', 'KeyA', VO), ('spoken',), ('spoken',),
    ('perform', 'Command.NextCharacter'), ('perform', 'Command.NextWord'), ('perform', 'Command.LineEnd'),
    ('perform', 'Command.ToggleMode'),
]}

SCENARIOS['articleOthers'] = {'flavor': 'Jaws', 'page': ARTICLE, 'steps': [
    ('full', 1),
    *keys('ArrowDown', 9), ('key', 'KeyU'), ('key', 'KeyU'), ('key', 'KeyH', 'shift'), ('key', 'KeyR'),
    ('key', 'KeyQ'),
    ('flavor', 'Narrator'),
    ('key', 'Home', 'control'), *keys('ArrowDown', 9), ('key', 'KeyK', 'shift'), ('key', 'KeyD'),
    ('key', 'ArrowRight'), ('key', 'ArrowRight', 'control'),
    ('flavor', 'Orca'),
    ('key', 'Home', 'control'), *keys('ArrowDown', 9), ('key', 'KeyH', 'shift'), ('key', 'KeyK'), ('key', 'KeyG'),
    ('key', 'KeyM'), ('key', 'KeyM', 'shift'),
    ('key', 'ArrowRight'), ('key', 'ArrowLeft'),
]}

SCENARIOS['formNvda'] = {'flavor': 'Nvda', 'page': FORM, 'steps': [
    ('full', 1),
    ('key', 'KeyF'), ('key', 'KeyF'), ('key', 'KeyF'), ('key', 'KeyF'), ('key', 'KeyE'), ('key', 'KeyE'),
    ('key', 'KeyX'), ('key', 'KeyR'), ('key', 'KeyR'), ('key', 'KeyC'), ('key', 'KeyB'), ('key', 'KeyB', 'shift'),
    *keys('ArrowDown', 16), ('key', 'Home', 'control'),
    ('key', 'KeyE'), ('key', 'Enter'), ('key', 'Escape'),
    ('set', 3, {}),
    ('set', 3, {3: {'value': 'a'}}),
    ('set', 3, {3: {'value': 'ab'}}),
    ('set', 3, {3: {'value': 'a'}}),
    ('set', 3, {3: {'value': 'a.'}}),
    ('key', 'KeyH', '', 'h'),
    ('key', 'Escape'),
    ('set', 4, {4: {'value': 'x'}}),
    ('set', 4, {4: {'value': 'xy'}}),
    ('set', 5, {}),
    ('set', 5, {5: {'toggled': 'True'}}),
    ('set', 5, {5: {'toggled': 'Mixed'}}),
    ('set', 6, {}),
    ('set', 6, {6: {'expanded': True}}),
    ('set', 6, {6: {'value': 'Large', 'expanded': False}}),
    ('key', 'Escape'),
    ('set', 11, {11: {'active': 14}}),
    ('set', 11, {14: {'selected': True}, 13: {'selected': False}}),
    ('set', 11, {11: {'active': 15}}),
    ('set', 16, {}),
    ('set', 32, {}),
    ('set', 32, {32: {'toggled': 'True'}}),
    ('set', 33, {}),
    ('key', 'Escape'),
    ('set', 33, {33: {'value': '60'}}),
    ('set', 34, {}),
    ('down', 'Insert'), ('key', 'Space'), ('up', 'Insert'),
    ('set', 3, {}),
    ('key', 'Space', 'control+alt'),
    ('set', 5, {}),
    ('key', 'Enter'),
    ('perform', 'Command.ElementsList { kind: Kind.FormField }'),
    ('key', 'ArrowDown'), ('key', 'ArrowUp'), ('key', 'ArrowUp'),
    ('key', 'KeyE', '', 'e'), ('key', 'KeyM', '', 'm'), ('key', 'Backspace', '', 'Backspace'),
    ('key', 'Tab'), ('key', 'Tab', 'shift'), ('key', 'ArrowRight'), ('key', 'ArrowLeft'),
    ('key', 'Enter'),
    ('key', 'F7', 'control+alt'), ('key', 'Escape'),
    ('key', 'KeyQ', 'control+alt'),
    ('perform', 'Command.TableMove { rows: 1, columns: 0 }'),
]}

FORM_FOCUS = [
    ('full', 1),
    ('set', 3, {}),
    ('set', 3, {3: {'value': 'a'}}),
    ('set', 3, {3: {'value': 'ab'}}),
    ('set', 3, {3: {'value': 'a'}}),
    ('key', 'Escape'),
    ('set', 4, {}),
    ('set', 5, {}),
    ('set', 5, {5: {'toggled': 'True'}}),
    ('set', 6, {}),
    ('set', 6, {6: {'expanded': True}}),
    ('set', 8, {}),
    ('set', 9, {8: {'toggled': 'False'}, 9: {'toggled': 'True'}}),
    ('set', 11, {11: {'active': 14}}),
    ('set', 11, {14: {'selected': True}, 13: {'selected': False}}),
    ('set', 16, {}),
    ('set', 32, {}),
    ('set', 32, {32: {'toggled': 'True'}}),
    ('set', 33, {}),
    ('set', 34, {}),
    ('set', 10, {}),
    ('set', 1, {}),
]

SCENARIOS['formVoiceOver'] = {'flavor': 'VoiceOver', 'page': FORM, 'steps': [
    *FORM_FOCUS,
    *keys('ArrowRight', 6, VO),
    ('key', 'Space', VO),
    ('key', 'KeyJ', VO + '+meta'), ('key', 'KeyJ', VO + '+meta+shift'),
    ('key', 'KeyU', VO), ('key', 'ArrowRight'), ('key', 'ArrowRight'), ('key', 'ArrowDown'),
    ('key', 'ArrowRight'), ('key', 'ArrowRight'), ('key', 'Enter'),
    ('key', 'KeyU', VO), ('key', 'Escape'),
]}
SCENARIOS['formJaws'] = {'flavor': 'Jaws', 'page': FORM, 'steps': [
    *FORM_FOCUS,
    ('key', 'Home', 'control'), *keys('ArrowDown', 8), ('key', 'KeyA'), ('key', 'KeyA', 'shift'),
    ('key', 'F5', 'control+alt'), ('key', 'ArrowDown'), ('key', 'Escape'),
    ('key', 'KeyZ', 'control+alt'),
]}
SCENARIOS['formNarrator'] = {'flavor': 'Narrator', 'page': FORM, 'steps': [
    *FORM_FOCUS,
    ('key', 'Home', 'control'), *keys('ArrowDown', 8),
    ('key', 'F5', 'control+alt'), ('key', 'Escape'),
    ('key', 'KeyR', 'control+alt'),
]}
SCENARIOS['formOrca'] = {'flavor': 'Orca', 'page': FORM, 'steps': [
    *FORM_FOCUS,
    ('key', 'Home', 'control'), *keys('ArrowDown', 8),
    ('key', 'KeyF', 'alt+shift'), ('key', 'ArrowDown'), ('key', 'Escape'),
    ('key', 'KeyA', 'control+alt'), ('key', 'Slash', 'control+alt'),
]}

TABLE_WALK = [
    ('full', 1),
    *keys('ArrowDown', 14), ('key', 'Home', 'control'),
    ('key', 'KeyT'), ('key', 'KeyT', 'shift'),
    ('key', 'ArrowDown', 'control+alt'), ('key', 'ArrowRight', 'control+alt'),
    ('key', 'ArrowDown', 'control+alt'), ('key', 'ArrowDown', 'control+alt'),
    ('key', 'ArrowLeft', 'control+alt'), ('key', 'ArrowLeft', 'control+alt'),
    ('key', 'ArrowUp', 'control+alt'), ('key', 'ArrowUp', 'control+alt'), ('key', 'ArrowUp', 'control+alt'),
    ('key', 'KeyL'), ('key', 'KeyL'), ('key', 'KeyL'), ('key', 'KeyI'), ('key', 'KeyI'), ('key', 'KeyI', 'shift'),
    ('key', 'KeyD'), ('key', 'KeyD'), ('key', 'KeyD'), ('key', 'KeyD'), ('key', 'KeyD'), ('key', 'KeyD', 'shift'),
    ('key', 'KeyR'), ('key', 'KeyM'), ('key', 'Semicolon'), ('key', 'KeyG'),
    ('key', 'KeyT'), ('key', 'ArrowDown'), ('key', 'ArrowUp', 'control+alt'),
]

SCENARIOS['tableNvda'] = {'flavor': 'Nvda', 'page': TABLE, 'steps': [
    *TABLE_WALK,
    ('key', 'F7', 'control+alt'), *keys('ArrowRight', 5), ('key', 'ArrowDown'), ('key', 'Enter'),
    ('key', 'F7', 'control+alt'), ('key', 'ArrowLeft'), ('key', 'ArrowLeft'), ('key', 'KeyN', '', 'N'),
    ('key', 'Enter'),
    ('perform', 'Command.Jump { kind: Kind.ComboBox, forward: true }'),
    ('perform', 'Command.Jump { kind: Kind.Edit, forward: false }'),
    ('perform', 'Command.Activate'),
]}
SCENARIOS['tableVoiceOver'] = {'flavor': 'VoiceOver', 'page': TABLE, 'steps': [
    ('full', 1),
    *keys('ArrowRight', 18, VO),
    ('key', 'Home', VO), ('key', 'KeyT', VO + '+meta'), ('key', 'ArrowRight', VO),
    ('key', 'ArrowDown', 'control+alt'), ('key', 'KeyX', VO + '+meta'), ('key', 'KeyN', VO + '+meta'),
    ('key', 'KeyN', VO + '+meta'), ('key', 'KeyU', VO), *keys('ArrowLeft', 2), ('key', 'Escape'),
    ('perform', 'Command.TableMove { rows: 0, columns: 1 }'),
]}
SCENARIOS['tableJaws'] = {'flavor': 'Jaws', 'page': TABLE, 'steps': TABLE_WALK}
SCENARIOS['tableNarrator'] = {'flavor': 'Narrator', 'page': TABLE, 'steps': TABLE_WALK}
SCENARIOS['tableOrca'] = {'flavor': 'Orca', 'page': TABLE, 'steps': TABLE_WALK}

SCENARIOS['liveNvda'] = {'flavor': 'Nvda', 'page': LIVE, 'steps': [
    ('full', 10),
    ('set', 10, {4: {'value': 'Saving'}}),
    ('set', 10, {7: {'value': '2 found'}}),
    ('set', 10, {8: {'kids': [9, 11]}, 11: label('second', 3)}),
    ('set', 10, {8: {'kids': [9, 11, 12, 13]}, 12: label('third', 4), 13: label('fourth', 5)}),
    ('set', 10, {8: {'kids': [9, 11, 12, 13, 14]}, 14: box('Group', [15, 16]), 15: label('fifth', 6),
                 16: label('sixth', 7)}),
    ('set', 10, {10: {'label': 'Go now'}}),
    ('set', 10, {4: {'value': 'Saved'}, 9: {'value': 'changed'}}),
    ('set', 10, {9: {'hidden': True, 'value': 'gone'}}),
    ('set', 10, {5: {'kids': [6]}}),
    ('set', 10, {5: {'kids': [6, 17]}, 17: label('fresh', 1, 80)}),
    ('perform', 'Command.Bottom'),
    ('set', 10, {8: {'kids': [9, 11, 12, 13, 14, 18]}, 18: label('tail', 8)}),
    ('perform', 'Command.CurrentLine'),
    ('set', 10, {2: {'kids': [3, 5, 10]}}),
    ('perform', 'Command.CurrentLine'),
]}

SCENARIOS['gridNvda'] = {'flavor': 'Nvda', 'page': GRID, 'steps': [
    ('full', 1),
    ('key', 'ArrowDown'), ('key', 'ArrowDown'), ('key', 'Title', 'control+alt'), ('key', 'KeyT', 'control+alt'),
    ('set', 9, {}),
    ('set', 9, {9: {'selected': True}}),
    ('key', 'ArrowRight', 'control+alt'),
    ('set', 11, {}),
    ('key', 'Escape'),
    ('key', 'ArrowUp', 'control+alt'),
    ('key', 'KeyT', 'shift'),
]}
SCENARIOS['gridVoiceOver'] = {'flavor': 'VoiceOver', 'page': GRID, 'steps': [
    ('full', 1),
    *keys('ArrowRight', 4, VO),
    ('set', 9, {}),
    ('set', 11, {}),
    ('key', 'F2', VO),
    ('key', 'KeyQ', VO),
]}
