import { departmentLabels, names, role } from './data'
import { activity, title } from './campus'
import './commons.css'

function element(tag, cls, text) {
  const e = document.createElement(tag)
  e.className = cls
  if (text) e.textContent = text
  return e
}
const status = {
  unknown: 'Unconfirmed',
  idle: 'Idle',
  waiting: 'Waiting',
  work: 'Working',
}
function seat(id) {
  const b = element('button', 'seat')
  b.dataset.seat = id
  const col = id < 7 ? id : id < 16 ? id - 7 : id < 24 ? id - 16 : id - 24
  const count = id < 7 ? 7 : id < 16 ? 9 : 8
  const row = id < 7 ? 0 : id < 16 ? 1 : id < 24 ? 2 : 3
  b.style.left = 50 + ((col + 0.5) / count - 0.5) * 85 + '%'
  b.style.top = [35, 56, 68, 80.5][row] + '%'
  b.style.setProperty('--x', (100 * id) / 31 + '%')
  b.classList.add(id < 2 ? 'director' : id < 7 ? 'supervisor' : 'helper')
  b.append(element('span', 'sprite'))
  return b
}
function plaque(label) {
  const button = element('button', 'entrance')
  const model = element('span', 'model')
  const plate = element('span', 'plate')
  plate.append(element('strong', '', label), element('small', ''))
  button.append(model, plate)
  return button
}
function setText(node, text) {
  if (node.textContent !== text) node.textContent = text
}
function floor(enter) {
  const bay = element('div', 'bay')
  const door = plaque()
  const crew = element('div', 'crew')
  const seats = Array.from({ length: 32 }, (_, i) => seat(i))
  const hover = element('output', 'seat-info')
  hover.hidden = true
  function reveal(e) {
    const button = e.target.closest('.seat')
    if (!button || button.disabled) return
    hover.textContent = button.getAttribute('aria-label')
    hover.hidden = false
  }
  crew.onpointerover = crew.onfocusin = reveal
  crew.onpointerout = crew.onfocusout = () => {
    hover.hidden = true
  }
  crew.append(...seats)
  bay.append(door, crew, hover)
  return {
    bay,
    door,
    update(o, slot, live, available, duplicate) {
      const open = o.id && o.state !== 'queued'
      const bySeat = new Map(o.agents.map((a) => [a.id, a]))
      bay.dataset.slot = slot
      bay.dataset.state = o.state
      if (o.id) door.dataset.office = o.id
      else delete door.dataset.office
      door.disabled = !open
      door.onclick = () => enter(o.id)
      setText(door.querySelector('strong'), duplicate ? title(o) : o.name)
      door.title = title(o)
      setText(
        door.querySelector('small'),
        o.id
          ? activity(o)
          : available
            ? 'No confirmed run'
            : 'Activity unconfirmed',
      )
      crew.hidden = o.state === 'queued'
      for (const [id, b] of seats.entries()) {
        const a = bySeat.get(id)
        const s = open ? a?.status || (live ? 'unknown' : 'idle') : 'unknown'
        b.dataset.status = s
        b.dataset.source = a?.source || ''
        b.dataset.talking = String(a?.to != null || !!a?.reports?.length)
        b.disabled = !open
        b.setAttribute(
          'aria-label',
          [
            names[id],
            a?.sourceRole || role(id),
            status[s],
            a?.task,
            a?.source === 'vault'
              ? 'AI Brain'
              : a?.source === 'web'
                ? 'Web'
                : '',
          ]
            .filter(Boolean)
            .join(' · '),
        )
        b.onclick = () => enter(o.id, id)
        if (b === document.activeElement || b.matches(':hover'))
          reveal({ target: b })
      }
    },
  }
}

function deskDialog(enter) {
  const dialog = element('dialog', 'reception-card')
  dialog.id = 'reception-card'
  dialog.setAttribute('aria-labelledby', 'desk-name')
  const close = element('button', 'dismiss', '×')
  close.setAttribute('aria-label', 'Close reception')
  close.onclick = () => dialog.close()
  const heading = element('h2', '')
  heading.id = 'desk-name'
  const info = element('div', 'desk-info')
  dialog.append(
    close,
    element('small', '', 'AI Brain · Reception'),
    heading,
    info,
  )
  document.body.append(dialog)
  let signature
  return {
    dialog,
    show(project, runs, live, index) {
      const next = JSON.stringify([
        project,
        live,
        index,
        runs.map((o) => [
          o.id,
          activity(o),
          o.agents
            .filter((a) => a.source === 'vault')
            .map((a) => [a.id, a.occupant, a.task, a.status]),
        ]),
      ])
      if (dialog.open && signature === next) return
      signature = next
      heading.textContent = project
      dialog.querySelector('small').textContent =
        ['Robin', 'Sage', 'Mika'][index] + ' · AI Brain reception'
      const description = live
        ? 'Directory only. No live receptionist feed.'
        : 'Fictional demo · Reception routes requests to workers.'
      info.replaceChildren(element('p', '', description))
      if (!runs.length) info.append(element('p', '', 'No confirmed team.'))
      for (const o of runs) {
        const b = element('button', 'route', title(o) + ' · ' + activity(o))
        b.disabled = o.state === 'queued'
        b.onclick = () => {
          dialog.close()
          enter(o.id)
        }
        info.append(b)
        if (b.disabled) continue
        const readers = o.agents.filter(
          (a) => a.source === 'vault' && a.status === 'work',
        )
        info.append(
          element(
            'h3',
            '',
            readers.length ? 'Reading AI Brain' : 'No recorded vault reads',
          ),
        )
        for (const a of readers) {
          const read = element('button', 'route', names[a.id] + ' · ' + a.task)
          read.onclick = () => {
            dialog.close()
            enter(o.id, a.id)
          }
          info.append(read)
        }
      }
      if (!dialog.open) dialog.showModal()
    },
  }
}

export function campusView(container, enter) {
  const root = element('div', 'districts')
  const heading = element('div', 'map-caption')
  heading.setAttribute('aria-live', 'polite')
  const map = element('div', 'district-map')
  const center = element('div', 'brain-center')
  const hq = plaque('Headquarters')
  hq.dataset.office = 'hq'
  hq.onclick = () => enter('hq')
  hq.querySelector('small').textContent = 'AI Brain'
  const lane = element('div', 'walkways')
  for (let i = 0; i < 3; i++) lane.append(element('span', 'line'))
  center.append(hq)
  const reception = deskDialog(enter)
  const desks = [0, 2, 1].map((id, i) => {
    const b = element('button', 'reception')
    b.dataset.slot = id
    b.style.left = (i === 0 ? 28 : i === 1 ? 50 : 72) + '%'
    b.style.top = (i === 1 ? 66 : 57) + '%'
    center.append(b)
    return b
  })
  const overflow = element('div', 'other-offices')
  const key = element('div', 'campus-key')
  for (const [cls, text] of [
    ['working', 'Working'],
    ['waiting', 'Waiting'],
    ['reading', 'AI Brain'],
    ['talking', 'Exchange'],
    ['standby', 'Idle'],
  ])
    key.append(element('span', cls, text))
  map.append(lane, center)
  root.append(heading, map, key, overflow)
  container.append(root)
  const env = container.querySelector('#environment-door')
  if (env) env.classList.add('map-environment')
  const floors = new Map()
  let activeDesk
  reception.dialog.onclose = () => {
    activeDesk = undefined
  }
  return function draw(offices, live, connected, selected, incomplete) {
    const configured = departmentLabels()
    const labels =
      configured.length === 3
        ? configured
        : offices.slice(0, 3).map((o) => o.name)
    const matches = labels.map((label) =>
      offices.filter((o) => o.name === label),
    )
    const primary = labels.map(
      (name, i) =>
        matches[i].find((o) => o.state === 'running') ||
        matches[i][0] || { name, state: 'empty', agents: [] },
    )
    const used = new Set()
    const show = (o, slot, where) => {
      const key = o.id || 'vacant-' + slot
      if (used.has(key)) return
      used.add(key)
      if (!floors.has(key)) floors.set(key, floor(enter))
      const item = floors.get(key)
      item.bay.dataset.place = where === map ? String(slot) : 'extra'
      item.update(
        o,
        slot,
        live,
        connected,
        offices.filter((team) => team.name === o.name).length > 1,
      )
      if (item.bay.parentNode !== where) where.append(item.bay)
    }
    primary.forEach((o, i) => show(o, i, map))
    for (const o of offices)
      if (!used.has(o.id)) {
        const i = labels.indexOf(o.name)
        show(o, i === -1 ? 3 : i, overflow)
      }
    for (const [id, item] of floors)
      if (!used.has(id)) {
        item.bay.remove()
        floors.delete(id)
      }
    overflow.hidden = !overflow.childElementCount
    map.dataset.count = primary.length
    setText(
      heading,
      !live
        ? 'Demo · Select a person or enter an office'
        : !connected
          ? 'Feed offline · Activity unconfirmed'
          : incomplete
            ? 'Activity incomplete · Awaiting team evidence'
            : !offices.length
              ? 'No confirmed swarms'
              : overflow.hidden
                ? 'Live · Select a person or enter an office'
                : 'Live · More offices below',
    )
    setText(key.lastElementChild, live ? 'Unconfirmed' : 'Idle')
    for (const b of desks) {
      const index = Number(b.dataset.slot)
      const name = labels[index]
      const runs = matches[index] || []
      b.disabled = !name
      b.dataset.reading = String(
        runs.some((o) =>
          o.agents.some((a) => a.source === 'vault' && a.status === 'work'),
        ),
      )
      b.setAttribute('aria-label', (name || 'Unassigned') + ' reception')
      b.title = b.getAttribute('aria-label')
      b.onclick = () => {
        activeDesk = index
        reception.show(name, runs, live, index)
      }
    }
    if (reception.dialog.open) {
      if (
        labels[activeDesk] !== reception.dialog.querySelector('h2').textContent
      )
        reception.dialog.close()
      else
        reception.show(
          labels[activeDesk],
          matches[activeDesk],
          live,
          activeDesk,
        )
    }
    if (selected) {
      const door = floors.get(selected)?.door
      ;(door && !door.disabled ? door : hq).focus({ preventScroll: true })
    }
  }
}
