// MOD-354: the Work pane, the list view. A column of a toolbar (search, epic select, Show done, Refresh), the notes, the state
// chips, then the table: one row per item, parents with a toggle and a progress bar, leaves with a lozenge, a card, a worker and a
// cost. Drawn in character cells from the host's elements; no `$` here: register.ts builds the view and the handlers.
// MOD-388 (#538): the List and Board switch and the state chips are never plain (secondary off, primary on), so a press keeps their width;
// the detail status row has a gap and wraps, its trail cut to its own width; `Reading the issues…` shows only once something is loaded;
// an empty filter result offers Clear filters beside `No work matches.`; the footer reads Close; a selected leaf has a blue marker.
// MOD-404 (#567): on a remote surface a status is a pill Svg, a progress bar is a thin Svg bar and a board card has a rounded border; one drawing holds at most 240 Svgs, then each element draws its terminal form.
// MOD-403 (#566): on a remote surface a row never wraps (nowrap), a Markdown sits alone or in a fixed-width box, labels align in boxes not spaces, and gaps are half a line.
// MOD-402 (#564): on a remote surface each line of controls is one Markdown with its links: the toolbar (Filter opens the search and the epic
// select on their own line), the state chips, the stacked board's column line, and each lane head (toggle and title, then the bar); the stacked
// board opens on the first column with cards, and the terminal keeps its Buttons, Input and Select.
// MOD-397 (#554): on a remote surface the type mark is a 14 px SVG icon (a rounded square in the type colour with a white glyph), not a text glyph; the terminal keeps the glyphs.
// MOD-396 (#553): in stack mode (below 100 columns) a Column select picks the one board column each lane shows; mobile keeps stacking every column.
// MOD-395 (#552): a bold Work heading starts the toolbar, and the notes fold behind one dim `N notes · show` line.
// MOD-393 (#548): a progress bar is two coloured boxes (no █ or ░, which show gaps on the desktop), a stacked board heading counts the folded
// cards too (`laneCount`), and a chip that is off with a count of 0 is dim.
// MOD-392 (#547): on a remote surface the controls that were plain Buttons are Markdown links (`press`), so the desktop draws no box around
// a title or a toggle; the footer Close is drawn on the terminal and on mobile only, the desktop and vscode panes have their own close.
import type { RenderNode } from 'claude-code'

import type { Scheme } from './live'
import type { PaneTable } from './pane'
import { modelGlyph, type GlyphMap } from './glyph'
import { ACTION_LABEL, boardCounts, boardLayout, BOARD_COLS, BOARD_LABEL, firstCol, keySlug, leafOfCard, linkHref, LOZENGE, laneCount, mdEscape, mdLink, barSvg, pictureKinds, PICTURE_BUDGET, pillSvg, progressCells, SELECTED_BG, STATE_LABEL, SURFACE_BG, TIER_COLOR, TRACK_BG, TYPE_MARK, markColor, twoLines, typeIcon, workLayout, WORK_STATES, type BoardCol, type BoardLane, type WorkAction, type WorkEvent, type WorkItem, type WorkModel, type WorkRow, type WorkState, type WorkType, type WorkUi } from './work'

export type WorkView = {
  model: WorkModel
  /** workRows(model, ui), made by register.ts */
  rows: readonly WorkRow[]
  ui: WorkUi
  /** e.props.bodyColumns */
  columns: number
  scheme: Scheme
  /** 'Updated 4 min ago' */
  updated?: string
  notes: readonly string[]
  /** MOD-395: the notes are drawn open */
  notesOpen: boolean
  /** MOD-402 (#564): on a remote surface the search and the epic select show under the toolbar's Filter link */
  filterOpen: boolean
  /** a read of the issues is running */
  reading: boolean
  /** owner/name, for the issue links */
  repo?: string
  /** MOD-357: the list (the table) or the board */
  view: 'list' | 'board'
  /** MOD-387 (#537): the modelGlyphs map, or 'off'; the badge beside the worker is drawn only with a map */
  glyphs?: GlyphMap | 'off'
  /** MOD-396: the board column each lane shows in stack mode, Working when absent */
  stackCol?: BoardCol
  /** MOD-357: workBoard(model, ui), given when the view is the board */
  lanes?: readonly BoardLane[]
  /** MOD-356: the open leaf, its ancestors root first, its action, whether it was asked, the Unblock question and its ledger events */
  detail?: { item: WorkItem; trail: readonly WorkItem[]; action?: WorkAction; asked: boolean; confirming: boolean; activity: readonly WorkEvent[] }
}

export type WorkHandlers = {
  /** MOD-357: the List and Board switch */
  view: (v: 'list' | 'board') => void
  /** open or close a parent */
  toggle: (key: string) => void
  /** show a parent's hidden done children */
  show: (parent: string) => void
  /** a state filter on or off */
  chip: (state: WorkState) => void
  query: (text: string) => void
  /** 'all' or a root's key */
  root: (value: string) => void
  showDone: () => void
  clear: () => void
  /** MOD-395: fold or unfold the notes */
  notes: () => void
  /** MOD-402 (#564): show or hide the search and the epic select on a remote surface */
  filter: () => void
  /** MOD-396: pick the column a stacked lane shows */
  col: (c: BoardCol) => void
  refresh: () => void
  close: () => void
  /** MOD-356: open a leaf's detail, or close it with undefined */
  select: (key: string | undefined) => void
  /** MOD-356: the action button of an item */
  act: (key: string) => void
  /** MOD-356: the Unblock question: true is Unblock, false is Cancel */
  confirm: (key: string, yes: boolean) => void
}

// A cell is cut with an ellipsis to its width and padded to it; a row's prefix is measured in code points.
const cells = (text: string) => [...text].length
const cut = (text: string, w: number): string => (cells(text) <= w ? text : `${[...text].slice(0, Math.max(0, w - 1)).join('')}…`)
const fit = (text: string, w: number): string => {
  const c = cut(text, w)
  return c + ' '.repeat(Math.max(0, w - cells(c)))
}
const indentOf = (depth: number): string => '  '.repeat(Math.min(depth, 6))
const doneFg = (scheme: Scheme): string => LOZENGE.done[scheme].fg

/** MOD-402 (#564): one control of a line on a remote surface: a link when onPress is set, else plain text; bold wraps it. */
type LinePart = { id: string; label: string; onPress?: () => void; bold?: boolean; /** MOD-403: a link the surface opens itself, not pressable here */ href?: string }

export function workTree(p: PaneTable, v: WorkView, hd: WorkHandlers): RenderNode {
  const { Box, Text, Button, Link, Markdown } = p.t
  // MOD-392 (#547): a control is a native Button on the terminal; on a remote surface it is a Markdown link, which draws no box
  const remote = p.surface !== 'terminal'
  // only remote surfaces have an Svg element; the terminal's table has none
  const Svg = remote ? p.t.Svg : undefined
  // MOD-434 (#623): a phone's table has no Input or Select (the mobile app draws no field yet); the terminal, desktop and vscode tables have both
  const fields = p.surface !== 'mobile'
  const Input = fields ? p.t.Input : undefined
  const Select = fields ? p.t.Select : undefined
  // MOD-404 (#567): one drawing holds at most PICTURE_BUDGET pictures, then an Svg draws as its alt text; each Svg asks first and draws its terminal form when told no
  // (MOD-500: the list plans its kinds first, so this stays the last guard)
  let pictures = 0
  const picture = (): boolean => Svg !== undefined && pictures++ < PICTURE_BUDGET
  const press = (key: string, label: string, onPress: () => void, o: { dim?: boolean } = {}): RenderNode =>
    remote ? (
      <Markdown key={key} text={mdLink(label, linkHref(key))} pressableLinks={[linkHref(key)]} onLinkPress={() => onPress()} dimColor={o.dim} />
    ) : (
      <Button key={key} plain label={label} onPress={onPress} {...(o.dim ? { dimColor: true } : {})} />
    )
  // MOD-402 (#564): one Markdown holds a whole line of controls; each part with onPress is a link answered by onLinkPress
  const pressLine = (key: string, parts: LinePart[], o: { sep?: string; dim?: boolean } = {}): RenderNode => {
    const hrefOf = (part: LinePart): string => linkHref(`${key}-${part.id}`)
    const text = parts
      .map(part => {
        const label = part.onPress ? mdLink(part.label, hrefOf(part)) : part.href !== undefined ? mdLink(part.label, part.href) : mdEscape(part.label)
        return part.bold ? `**${label}**` : label
      })
      .join(o.sep ?? ' · ')
    const pressable = parts.filter(part => part.onPress !== undefined)
    return (
      <Markdown
        key={key}
        text={text}
        pressableLinks={pressable.map(hrefOf)}
        onLinkPress={(link: { href: string }) => pressable.find(part => hrefOf(part) === link.href)?.onPress?.()}
        dimColor={o.dim}
      />
    )
  }
  // MOD-397 (#554): the type mark: the glyph on the terminal; on a remote surface the 14 px icon, then a space
  // MOD-500 (#704): `on` is false when the list's picture plan left the type marks out
  const markNode = (type: WorkType, on = true): RenderNode =>
    Svg && on && picture() ? (
      <Box flexDirection="row" flexWrap="nowrap">
        <Svg source={typeIcon(type, v.scheme)} alt={type} width={14} height={14} />
        <Text> </Text>
      </Box>
    ) : (
      <Text color={markColor(type, v.scheme)}>{TYPE_MARK[type].glyph} </Text>
    )
  // MOD-404 (#567): the status lozenge as a pill Svg (the caller has asked picture())
  const pillNode = (state: WorkState): RenderNode | null => {
    const pill = pillSvg(state, v.scheme)
    return Svg ? <Svg source={pill.source} alt={STATE_LABEL[state]} width={pill.width} height={18} /> : null
  }
  const side = v.columns >= 116
  // MOD-403 (#566): a gap counts in lines in the editor, so a remote column gap is half a line
  const gap = remote ? 0.5 : 1
  const L = workLayout(v.detail !== undefined && side ? v.columns - 42 : v.columns)
  // MOD-402 (#564): the board's layout is read here too: a remote stacked board that picks its column hides the chips line
  const B = boardLayout(v.detail !== undefined && side ? v.columns - 42 : v.columns)
  const picking = v.view === 'board' && B.mode === 'stack' && p.surface !== 'mobile'
  const filtered = v.ui.query.trim() !== '' || v.ui.states.size > 0 || v.ui.root !== undefined
  const narrowSurface = p.surface === 'mobile'
  const roots = v.model.roots
  // MOD-387 (#537): the model's badge beside the worker in the list, the board card and the detail; '' when there is none to draw
  const badge = (it: WorkItem): string => (it.model === undefined || it.model === '–' || v.glyphs === undefined || v.glyphs === 'off' ? '' : modelGlyph(it.model, v.glyphs))

  // the terminal's List and Board switch: two Buttons, the current one primary (MOD-388)
  const viewSwitch = (view: 'list' | 'board', label: string): RenderNode => (
    <Button key={`work-view-${view}`} label={label} variant={v.view === view ? 'primary' : 'secondary'} onPress={() => hd.view(view)} />
  )
  // the search box and the epic select: the terminal toolbar holds them; a remote surface shows them under Filter (MOD-402)
  const searchInput = Input ? <Input key="work-search" placeholder="Search work" value={v.ui.query} submitLabel="Search" onSubmit={(text: string) => hd.query(text)} /> : null
  const epicSelect = Select ? (
    <Select
      key="work-epic"
      label="Epic"
      options={[{ value: 'all', label: 'All' }, ...roots.map(r => ({ value: r.key, label: r.group ? 'No epic' : `#${r.number} ${r.title}` }))]}
      value={v.ui.root ?? 'all'}
      onSelect={(value: string) => hd.root(value)}
    />
  ) : null
  const terminalToolbar = (
    <Box key="work-toolbar" flexDirection="row" flexWrap="wrap" columnGap={2}>
      <Text key="work-title" bold>
        Work
      </Text>
      {viewSwitch('list', 'List')}
      {viewSwitch('board', 'Board')}
      {narrowSurface ? null : searchInput}
      {narrowSurface || roots.length < 2 ? null : epicSelect}
      {press('work-done', v.ui.showDone ? '☑ Show done' : '☐ Show done', hd.showDone)}
      {v.reading && v.model.total > 0 ? <Text dimColor>Reading the issues…</Text> : v.updated ? <Text dimColor>{v.updated}</Text> : null}
      <Button key="work-refresh" label="Refresh" onPress={hd.refresh} />
    </Box>
  )
  // MOD-402 (#564): on a remote surface the toolbar is one line of links (Work, the views, Filter, Show done, Refresh, the status);
  // Filter opens a second line with the search and the epic select; a phone has no Filter
  const filterOn = v.ui.query.trim() !== '' || v.ui.root !== undefined
  const status = v.reading && v.model.total > 0 ? 'Reading the issues…' : v.updated
  const remoteToolbar = (
    <Box key="work-toolbar" flexDirection="column" gap={gap}>
      {pressLine('work-bar', [
        { id: 'title', label: 'Work', bold: true },
        v.view === 'list' ? { id: 'list', label: 'List', bold: true } : { id: 'list', label: 'List', onPress: () => hd.view('list') },
        v.view === 'board' ? { id: 'board', label: 'Board', bold: true } : { id: 'board', label: 'Board', onPress: () => hd.view('board') },
        ...(narrowSurface ? [] : [{ id: 'filter', label: filterOn ? 'Filter (on)' : 'Filter', onPress: hd.filter }]),
        { id: 'done', label: v.ui.showDone ? '☑ Show done' : '☐ Show done', onPress: hd.showDone },
        { id: 'refresh', label: 'Refresh', onPress: hd.refresh },
        ...(status !== undefined ? [{ id: 'status', label: status }] : []),
      ])}
      {v.filterOpen && !narrowSurface ? (
        <Box key="work-filters" flexDirection="column" gap={gap}>
          {searchInput}
          {roots.length < 2 ? null : epicSelect}
        </Box>
      ) : null}
    </Box>
  )
  const toolbar = remote ? remoteToolbar : terminalToolbar

  // MOD-393 (#548): 8 cells, the done part in the done colour and the rest in the track colour, then the count
  // MOD-500 (#704): `id` is the row's key slug, so each bar's boxes have their own keys; `on` is false when the list's picture plan left the bars out
  const bar = (id: string, done: number, leaves: number, on = true): RenderNode => {
    // MOD-404 (#567): on a remote surface the bar is a 64 x 6 Svg, then the count
    if (Svg && on && picture()) {
      return (
        <Box flexDirection="row" flexWrap="nowrap" alignItems="center">
          <Svg source={barSvg(done, leaves, v.scheme)} alt={`${done} of ${leaves} done`} width={64} height={6} />
          <Text>{` ${done}/${leaves}`}</Text>
        </Box>
      )
    }
    const n = progressCells(done, leaves)
    return (
      <Box flexDirection="row" flexWrap="nowrap">
        {n > 0 ? (
          <Box key={`work-bar-done-${id}`} width={n} backgroundColor={doneFg(v.scheme)}>
            <Text>{' '.repeat(n)}</Text>
          </Box>
        ) : null}
        {8 - n > 0 ? (
          <Box key={`work-bar-track-${id}`} width={8 - n} backgroundColor={TRACK_BG[v.scheme]}>
            <Text>{' '.repeat(8 - n)}</Text>
          </Box>
        ) : null}
        <Text>{` ${done}/${leaves}`}</Text>
      </Box>
    )
  }

  // MOD-402 (#564): on a remote surface the chips are one line of links; a chip that is off with a count of 0 is plain text
  const chipLine = (): RenderNode =>
    pressLine('work-chips', [
      ...WORK_STATES.map((s): LinePart => {
        const on = v.ui.states.has(s)
        const count = v.model.counts[s]
        return { id: s, label: `${STATE_LABEL[s]} ${count}`, bold: on, ...(on || count > 0 ? { onPress: () => hd.chip(s) } : {}) }
      }),
      ...(filtered ? [{ id: 'clear', label: 'Clear filters', onPress: hd.clear }] : []),
    ])
  const summary = (
    <Box key="work-summary" flexDirection="row" flexWrap="wrap" columnGap={2}>
      {remote
        ? chipLine()
        : WORK_STATES.map(s => {
            const on = v.ui.states.has(s)
            return (
              <Box key={`work-state-${s}`} flexDirection="row" flexWrap="nowrap">
                <Text color={LOZENGE[s][v.scheme].fg}>■ </Text>
                <Button key={`work-chip-${s}`} label={`${STATE_LABEL[s]} ${v.model.counts[s]}`} variant={on ? 'primary' : 'secondary'} {...(!on && v.model.counts[s] === 0 ? { dimColor: true } : {})} onPress={() => hd.chip(s)} />
              </Box>
            )
          })}
      {!remote && filtered ? press('work-clear', 'Clear filters', hd.clear) : null}
    </Box>
  )

  // MOD-403 (#566): on a remote surface each label sits in a box of its cell's width, since padding drifts in a proportional font
  const label = (text: string, w: number, o: { end?: boolean } = {}): RenderNode => (
    <Box width={w} {...(o.end ? { justifyContent: 'flex-end' as const } : {})}>
      {text !== '' ? (
        <Text dimColor bold>
          {cut(text, w)}
        </Text>
      ) : null}
    </Box>
  )
  const header = remote ? (
    <Box key="work-header" flexDirection="row" flexWrap="nowrap">
      {label('WORK', L.work)}
      {label(L.status > 2 ? 'STATUS' : '', L.status)}
      {L.card ? label('CARD', L.card) : null}
      {L.worker ? label('WORKER', L.worker) : null}
      {L.cost ? label('COST', L.cost, { end: true }) : null}
    </Box>
  ) : (
    <Box key="work-header" flexDirection="row" flexWrap="nowrap">
      <Text dimColor>{fit('WORK', L.work)}</Text>
      {/* MOD-390 (#540): at a dot-wide status the label is left out, a cut word reads worse than none */}
      <Text dimColor>{fit(L.status > 2 ? 'STATUS' : '', L.status)}</Text>
      {L.card ? <Text dimColor>{fit('CARD', L.card)}</Text> : null}
      {L.worker ? <Text dimColor>{fit('WORKER', L.worker)}</Text> : null}
      {L.cost ? <Text dimColor>{'COST'.padStart(L.cost)}</Text> : null}
    </Box>
  )
  // MOD-390 (#540): one dim rule under the header, the full width of the cells; not drawn on a remote surface (MOD-403)
  const headerRule = (
    <Text key="work-header-rule" dimColor>
      {'─'.repeat(L.work + L.status + L.card + L.worker + L.cost)}
    </Text>
  )

  // MOD-500 (#704): one drawing holds at most PICTURE_BUDGET pictures, so the list counts what its rows would ask for, once, and each
  // kind is drawn on every row or on none (pills first, then bars, then type marks); a kind left out draws its terminal form
  const plan = (() => {
    const n = { marks: 0, pills: 0, bars: 0 }
    for (const r of v.rows) {
      if (r.kind !== 'item') continue
      const parent = r.item.children.length > 0
      if (!r.item.group) n.marks++
      if (!parent && L.status >= 12) n.pills++
      if (parent && L.card) n.bars++
    }
    return pictureKinds(n)
  })()

  const itemRow = (it: WorkItem, depth: number, open: boolean | undefined): RenderNode => {
    const k = keySlug(it.key)
    const parent = it.children.length > 0
    const indent = indentOf(depth)
    const numText = it.number !== undefined ? `#${it.number}` : ''
    // the prefix before the title: indent, toggle (or two spaces), the type glyph and a space, then `#n ` when numbered
    const prefixW = indent.length + 2 + 2 + (numText !== '' ? cells(numText) + 1 : 0)
    const titleW = Math.max(4, L.work - prefixW)
    const doneLeaf = !parent && it.state === 'done'
    const mark = it.group ? null : TYPE_MARK[it.type]
    const lozenge = parent ? null : LOZENGE[it.state][v.scheme]
    // MOD-390 (#540): only an epic and the No epic group are bold; below 28 columns a leaf's status is a dot
    const bold = it.type === 'epic' || it.group === true
    const dot = L.status < 12
    const hover = { backgroundColor: v.scheme === 'light' ? '#f1f2f4' : '#2c333a' }
    const selected = !parent && v.detail !== undefined && v.detail.item.key === it.key
    return (
      <Box key={`work-row-${k}`} flexDirection="row" flexWrap="nowrap" hover={hover} {...(selected ? { backgroundColor: SELECTED_BG[v.scheme] } : {})}>
        {remote ? (
          // MOD-403 (#566): the toggle, the mark and the head are boxes of fixed widths; the head is one Markdown with the number and the title
          <Box width={L.work} overflow="hidden" flexDirection="row" flexWrap="nowrap">
            {indent.length > 0 ? <Box width={indent.length} /> : null}
            <Box width={2}>{parent ? press(`work-toggle-${k}`, open ? '▾' : '▸', () => hd.toggle(it.key)) : selected ? <Text color="#1d7afc">▌</Text> : null}</Box>
            {mark ? markNode(it.type, plan.marks) : <Box width={2} />}
            <Box width={Math.max(4, L.work - indent.length - 4)} overflow="hidden">
              {pressLine(
                `work-row-head-${k}`,
                [
                  ...(numText !== '' ? [{ id: 'number', label: numText, ...(v.repo !== undefined ? { href: `https://github.com/${v.repo}/issues/${it.number}` } : {}) }] : []),
                  parent ? { id: 'title', label: cut(it.title, titleW), bold } : { id: 'open', label: cut(it.title, titleW), onPress: () => hd.select(it.key) },
                ],
                { sep: ' ', dim: doneLeaf },
              )}
            </Box>
          </Box>
        ) : (
          <Box width={L.work} overflow="hidden" flexDirection="row" flexWrap="nowrap">
            <Text>{indent}</Text>
            {parent ? press(`work-toggle-${k}`, open ? '▾' : '▸', () => hd.toggle(it.key)) : selected ? <Text color="#1d7afc">▌ </Text> : <Text>{'  '}</Text>}
            {parent ? <Text>{' '}</Text> : null}
            {mark ? markNode(it.type, plan.marks) : <Text>{'  '}</Text>}
            {numText !== '' ? (
              v.repo !== undefined ? (
                <Link key={`work-issue-${k}`} href={`https://github.com/${v.repo}/issues/${it.number}`} label={numText} />
              ) : (
                <Text dimColor>{numText}</Text>
              )
            ) : null}
            {numText !== '' ? <Text>{' '}</Text> : null}
            {parent ? (
              <Text bold={bold} wrap="truncate-end">
                {cut(it.title, titleW)}
              </Text>
            ) : (
              press(`work-open-${k}`, cut(it.title, titleW), () => hd.select(it.key), { dim: doneLeaf })
            )}
          </Box>
        )}
        <Box width={L.status}>
          {lozenge ? (
            dot ? (
              <Text color={lozenge.fg}>● </Text>
            ) : Svg && plan.pills && picture() ? (
              pillNode(it.state)
            ) : (
              <Text bold color={lozenge.fg} backgroundColor={lozenge.bg}>
                {` ${STATE_LABEL[it.state].toUpperCase()} `}
              </Text>
            )
          ) : L.mode === 'narrow' && parent && !dot ? (
            <Text dimColor>{`${it.done}/${it.leaves}`}</Text>
          ) : null}
        </Box>
        {L.card ? (
          <Box width={L.card} overflow="hidden" flexDirection="row" flexWrap="nowrap">
            {parent ? (
              bar(k, it.done, it.leaves, plan.bars)
            ) : (
              <Text wrap="truncate-end">{it.card ?? ''}</Text>
            )}
          </Box>
        ) : null}
        {L.worker ? (
          <Box width={L.worker} overflow="hidden" flexDirection="row" flexWrap="nowrap">
            {!parent ? workerCell(it) : null}
          </Box>
        ) : null}
        {L.cost ? (
          <Box width={L.cost} overflow="hidden">
            <Text>{(!parent && typeof it.usd === 'number' ? `$${it.usd.toFixed(2)}` : '').padStart(L.cost)}</Text>
          </Box>
        ) : null}
      </Box>
    )
  }

  const workerCell = (it: WorkItem): RenderNode => {
    if (it.model !== undefined) {
      const dot = it.tier !== undefined ? TIER_COLOR[it.tier] : undefined
      const text = [it.model, it.attempt].filter((x): x is string => x !== undefined && x !== '').join(' · ') + (it.state === 'working' && it.running !== undefined ? ` · ${it.running}` : '')
      const glyph = badge(it)
      return (
        <Box flexDirection="row" flexWrap="nowrap">
          {glyph !== '' ? <Text>{`${glyph} `}</Text> : dot ? <Text color={dot}>● </Text> : <Text dimColor>● </Text>}
          <Text wrap="truncate-end">{text}</Text>
        </Box>
      )
    }
    const dim = it.slot ? 'waiting for a slot' : it.onDisk ? 'worktree on disk' : it.by !== undefined && it.by.length > 0 ? `by ${it.by.join(', ')}` : ''
    return <Text dimColor wrap="truncate-end">{dim}</Text>
  }

  const rowNode = (r: WorkRow, i: number): RenderNode => {
    if (r.kind === 'item') return itemRow(r.item, r.depth, r.open)
    if (r.kind === 'hidden') {
      const k = keySlug(r.parent)
      if (remote) {
        // MOD-403 (#566): the link sits alone, pushed in by a padding, not by spaces
        return (
          <Box key={`work-hidden-${k}`} flexDirection="column" paddingLeft={indentOf(r.depth).length + 2}>
            {press(`work-show-${k}`, `${r.n} done hidden · show`, () => hd.show(r.parent), { dim: true })}
          </Box>
        )
      }
      return (
        <Box key={`work-hidden-${k}`} flexDirection="row" flexWrap="nowrap">
          <Text>{`${indentOf(r.depth)}  `}</Text>
          {press(`work-show-${k}`, `${r.n} done hidden · show`, () => hd.show(r.parent), { dim: true })}
        </Box>
      )
    }
    if (r.kind === 'older') {
      return (
        <Box key={`work-older-${keySlug(r.parent)}`} flexDirection="row" flexWrap="nowrap">
          <Text dimColor>{`${indentOf(r.depth)}  ${r.n} older done not shown`}</Text>
        </Box>
      )
    }
    return (
      <Box key={`work-more-${i}`} flexDirection="row" flexWrap="nowrap">
        <Text dimColor>{`… ${r.n} more rows: narrow the list with search or a filter`}</Text>
      </Box>
    )
  }

  const empty = (): RenderNode => {
    if (v.model.total === 0 && v.reading) return <Text dimColor>Reading the issues…</Text>
    if (v.model.total === 0) {
      return (
        <Box flexDirection="column">
          <Text bold>No work breakdown yet</Text>
          <Text dimColor>Import one with /delegation tree import &lt;file&gt;, or start one with /delegation land epic &lt;title&gt;.</Text>
        </Box>
      )
    }
    if (!filtered) return <Text>Everything here is done.</Text>
    if (remote) {
      return pressLine('work-clear-empty', [
        { id: 'text', label: 'No work matches.' },
        { id: 'clear', label: 'Clear filters', onPress: hd.clear },
      ])
    }
    return (
      <Box flexDirection="row" flexWrap="nowrap" columnGap={2}>
        <Text>No work matches.</Text>
        {press('work-clear-empty', 'Clear filters', hd.clear)}
      </Box>
    )
  }

  const table = (
    <Box key="work-table" flexDirection="column">
      {header}
      {remote ? null : headerRule}
      {v.rows.map((r, i) => rowNode(r, i))}
      {v.rows.length === 0 ? empty() : null}
    </Box>
  )

  // MOD-357: the board: a lane per epic, a card per leaf in the column of its state.
  const board = (): RenderNode => {
    const lanes = v.lanes ?? []
    const stack = B.mode === 'stack'
    const counts = boardCounts(lanes) // MOD-389 (#539)
    const pick: BoardCol = v.stackCol ?? firstCol(counts) // MOD-402 (#564): the first column with cards, until one is picked
    const card = (it: WorkItem): RenderNode => {
      const k = keySlug(it.key)
      const w = Math.max(4, B.col - 2)
      const [line1, line2] = twoLines(it.title, w)
      const selected = v.detail !== undefined && v.detail.item.key === it.key
      const lozenge = LOZENGE[it.state][v.scheme]
      const by = it.by ?? []
      const cost = typeof it.usd === 'number' ? ` · $${it.usd.toFixed(2)}` : ''
      const glyph = badge(it)
      return (
        <Box
          key={`work-card-${k}`}
          flexDirection="column"
          backgroundColor={selected ? SELECTED_BG[v.scheme] : SURFACE_BG[v.scheme]}
          paddingLeft={1}
          paddingRight={1}
          {...(remote ? { borderStyle: 'round' as const, borderColor: selected ? '#1d7afc' : TRACK_BG[v.scheme] } : {})}
        >
          {remote ? press(`work-open-${k}`, cut(it.title, 2 * w), () => hd.select(it.key), { dim: it.state === 'done' }) : <Button key={`work-open-${k}`} plain {...(it.state === 'done' ? { dimColor: true } : {})} label={line1} onPress={() => hd.select(it.key)} />}
          {!remote && line2 !== '' ? <Text dimColor={it.state === 'done'}>{line2}</Text> : null}
          <Box flexDirection="row" flexWrap="nowrap" justifyContent="space-between">
            <Box flexDirection="row" flexWrap="nowrap">
              {markNode(it.type)}
              {it.number !== undefined ? (
                v.repo !== undefined ? (
                  <Link key={`work-issue-${k}`} href={`https://github.com/${v.repo}/issues/${it.number}`} label={`#${it.number}`} />
                ) : (
                  <Text dimColor>{`#${it.number}`}</Text>
                )
              ) : null}
            </Box>
            {it.card !== undefined ? <Text dimColor>{it.card}</Text> : null}
          </Box>
          {(it.state === 'working' || it.state === 'review') && it.model !== undefined ? (
            <Box flexDirection="row" flexWrap="nowrap">
              {glyph !== '' ? <Text>{`${glyph} `}</Text> : it.tier !== undefined ? <Text color={TIER_COLOR[it.tier]}>● </Text> : <Text dimColor>● </Text>}
              <Text wrap="truncate-end">{[it.model, it.attempt].filter((x): x is string => x !== undefined && x !== '').join(' · ') + cost}</Text>
            </Box>
          ) : null}
          {it.state === 'blocked' ? (
            <Box flexDirection="row" flexWrap="nowrap">
              {Svg && picture() ? (
                pillNode('blocked')
              ) : (
                <Text bold color={lozenge.fg} backgroundColor={lozenge.bg}>
                  {` ${STATE_LABEL.blocked.toUpperCase()} `}
                </Text>
              )}
              {by.length > 0 ? <Text dimColor>{` by ${by.join(', ')}`}</Text> : null}
            </Box>
          ) : null}
          {it.state === 'queued' && it.slot ? <Text dimColor>waiting for a slot</Text> : null}
          {it.state === 'queued' && it.onDisk ? <Text dimColor>worktree on disk</Text> : null}
        </Box>
      )
    }
    const lane = (l: BoardLane): RenderNode => {
      const r = l.root
      const k = keySlug(r.key)
      const mark = r.group ? null : TYPE_MARK[r.type]
      const body = (c: BoardCol): RenderNode[] => {
        const out: RenderNode[] = l.cols[c].map(card)
        if (c === 'done' && l.doneHidden > 0) out.push(press(`work-show-${k}`, `${l.doneHidden} done · show`, () => hd.show(r.key), { dim: true }))
        if (l.more[c] > 0) out.push(<Text key={`work-more-${k}-${c}`} dimColor>{`+${l.more[c]} more`}</Text>)
        return out
      }
      const title = r.group ? 'No epic' : cut(r.title, Math.max(4, B.col * (stack ? 1 : 2)))
      const picked = l.open && picking ? body(pick) : []
      return (
        <Box key={`work-lane-${k}`} flexDirection="column" gap={gap}>
          {remote ? (
            // MOD-403 (#566): one row: the mark, the head (the toggle, the number and the title) in a box of fixed width, then the bar
            <Box key={`work-lane-top-${k}`} flexDirection="row" flexWrap="nowrap">
              {mark ? markNode(r.type) : null}
              <Box width={Math.max(8, (stack ? B.col : 2 * B.col) - 16)} overflow="hidden">
                {pressLine(
                  `work-lane-head-${k}`,
                  [
                    { id: 'toggle', label: l.open ? '▾' : '▸', onPress: () => hd.toggle(r.key) },
                    ...(r.number !== undefined ? [{ id: 'number', label: `#${r.number}` }] : []),
                    { id: 'title', label: title, bold: true },
                  ],
                  { sep: ' ' },
                )}
              </Box>
              {bar(k, r.done, r.leaves)}
            </Box>
          ) : (
            <Box flexDirection="row" flexWrap="nowrap">
              {press(`work-toggle-${k}`, l.open ? '▾' : '▸', () => hd.toggle(r.key))}
              <Text>{' '}</Text>
              {mark ? markNode(r.type) : null}
              {r.number !== undefined ? (
                v.repo !== undefined ? (
                  <Link key={`work-issue-${k}`} href={`https://github.com/${v.repo}/issues/${r.number}`} label={`#${r.number}`} />
                ) : (
                  <Text dimColor>{`#${r.number}`}</Text>
                )
              ) : null}
              {r.number !== undefined ? <Text>{' '}</Text> : null}
              <Text bold wrap="truncate-end">
                {title}
              </Text>
              <Text>{'  '}</Text>
              {bar(k, r.done, r.leaves)}
            </Box>
          )}
          {!l.open ? null : picking ? (
            <Box key={`work-col-${k}-${pick}`} flexDirection="column" gap={gap} width={B.col}>
              {picked.length > 0 ? picked : <Text dimColor>{`None in ${BOARD_LABEL[pick]}`}</Text>}
            </Box>
          ) : stack ? (
            <Box flexDirection="column" gap={gap}>
              {BOARD_COLS.map(c => {
                const nodes = body(c)
                if (nodes.length === 0) return null
                return (
                  <Box key={`work-colbox-${k}-${c}`} flexDirection="column">
                    <Text dimColor>{`${BOARD_LABEL[c].toUpperCase()} · ${laneCount(l, c)}`}</Text>
                    <Box key={`work-col-${k}-${c}`} flexDirection="column" gap={gap} width={B.col}>
                      {nodes}
                    </Box>
                  </Box>
                )
              })}
            </Box>
          ) : (
            <Box flexDirection="row" flexWrap="nowrap" columnGap={2}>
              {BOARD_COLS.map(c => {
                const nodes = body(c)
                return (
                  <Box key={`work-col-${k}-${c}`} flexDirection="column" gap={gap} width={B.col}>
                    {nodes.length > 0 ? nodes : <Text dimColor>—</Text>}
                  </Box>
                )
              })}
            </Box>
          )}
        </Box>
      )
    }
    return (
      <Box key="work-board" flexDirection="column" gap={gap}>
        {picking && lanes.length > 0 ? (
          remote ? (
            // MOD-402 (#564): the columns are a line of links; the picked one is bold text with no link
            pressLine(
              'work-board-col',
              BOARD_COLS.map((c): LinePart => ({ id: c, label: `${BOARD_LABEL[c]} ${counts[c]}`, bold: c === pick, onPress: c === pick ? undefined : () => hd.col(c) })),
            )
          ) : Select ? (
            <Select
              key="work-board-col"
              label="Column"
              options={BOARD_COLS.map(c => ({ value: c, label: `${BOARD_LABEL[c]} · ${counts[c]}` }))}
              value={pick}
              onSelect={(value: string) => hd.col(value as BoardCol)}
            />
          ) : null
        ) : null}
        {stack || lanes.length === 0 ? null : (
          <Box key="work-board-header" flexDirection="row" flexWrap="nowrap" columnGap={2}>
            {BOARD_COLS.map(c =>
              remote ? (
                // MOD-403 (#566): the label sits in a box of the column's width, not padded with spaces
                <Box key={`work-board-head-${c}`} width={B.col}>
                  <Text dimColor bold>
                    {cut(`${BOARD_LABEL[c].toUpperCase()} ${counts[c]}`, B.col)}
                  </Text>
                </Box>
              ) : (
                <Text key={`work-board-head-${c}`} dimColor>
                  {fit(`${BOARD_LABEL[c].toUpperCase()} ${counts[c]}`, B.col)}
                </Text>
              ),
            )}
          </Box>
        )}
        {lanes.map(lane)}
        {lanes.length === 0 ? empty() : null}
      </Box>
    )
  }
  const main = (): RenderNode => (v.view === 'board' ? board() : table)

  const lozengeOf = (it: WorkItem): RenderNode | null => {
    const l = LOZENGE[it.state][v.scheme]
    if (Svg && picture()) return pillNode(it.state)
    return (
      <Text bold color={l.fg} backgroundColor={l.bg}>
        {` ${STATE_LABEL[it.state].toUpperCase()} `}
      </Text>
    )
  }

  // MOD-356: the detail of one leaf: where it sits, its status and action, its fields, its activity from the ledger.
  const detailNode = (d: NonNullable<WorkView['detail']>): RenderNode => {
    const it = d.item
    const k = keySlug(it.key)
    const width = side ? 40 : v.columns
    const mark = it.number === undefined ? null : TYPE_MARK[it.type]
    const trailText = cut(d.trail.map(t => (t.group ? 'No epic' : t.title)).join(' / '), Math.max(4, width - 10))
    const parentItem = d.trail[d.trail.length - 1]
    const field = (name: string, value: RenderNode): RenderNode => (
      <Box key={`work-field-${name.toLowerCase().replace(/ /g, '-')}`} flexDirection="row" flexWrap="nowrap">
        {remote ? (
          <Box width={12}>
            <Text dimColor>{name}</Text>
          </Box>
        ) : (
          <Text dimColor>{fit(name, 12)}</Text>
        )}
        {value}
      </Box>
    )
    const dash = <Text>—</Text>
    const typeName = it.number === undefined ? 'Card' : it.type.charAt(0).toUpperCase() + it.type.slice(1)
    const by = it.by ?? []
    const glyph = badge(it)
    const closeLabel = side ? 'Close' : v.view === 'board' ? '← Back to board' : '← Back to list'
    const queuedNote = it.state === 'queued' && it.slot ? ' waiting for a slot' : it.state === 'queued' && it.onDisk ? ' worktree on disk' : ''
    return (
      <Box key="work-detail" flexDirection="column" gap={gap} width={width}>
        {remote ? (
          // MOD-403 (#566): the Close link and the trail are one Markdown, alone on its line
          pressLine('work-detail-head', [
            { id: 'close', label: closeLabel, onPress: () => hd.select(undefined) },
            { id: 'trail', label: trailText },
          ])
        ) : (
          <Box flexDirection="row" flexWrap="nowrap" columnGap={1}>
            <Text dimColor wrap="wrap">
              {trailText}
            </Text>
            <Button key="work-detail-close" label={closeLabel} onPress={() => hd.select(undefined)} />
          </Box>
        )}
        <Box flexDirection="row" flexWrap="nowrap">
          {mark ? markNode(it.type) : <Text>{'  '}</Text>}
          {it.number !== undefined ? (
            v.repo !== undefined ? (
              <Link key="work-detail-issue" href={`https://github.com/${v.repo}/issues/${it.number}`} label={`#${it.number}`} />
            ) : (
              <Text dimColor>{`#${it.number}`}</Text>
            )
          ) : null}
          {it.number !== undefined ? <Text>{' '}</Text> : null}
          <Text bold wrap="wrap">
            {it.title}
          </Text>
        </Box>
        <Box key="work-detail-status" flexDirection="row" columnGap={1} flexWrap="wrap">
          {lozengeOf(it)}
          {queuedNote !== '' ? <Text dimColor>{queuedNote}</Text> : null}
          {d.asked ? (
            <Text key={`work-asked-${k}`} dimColor italic>
              Asked · waiting for the session
            </Text>
          ) : d.confirming ? (
            <Box key={`work-confirm-${k}`} flexDirection="row" flexWrap="nowrap" columnGap={1}>
              <Text>{by.length > 0 ? `Still waiting on ${by.join(', ')}. Unblock anyway?` : 'Unblock anyway?'}</Text>
              <Button key={`work-confirm-yes-${k}`} variant="primary" label="Unblock" onPress={() => hd.confirm(it.key, true)} />
              <Button key={`work-confirm-no-${k}`} label="Cancel" onPress={() => hd.confirm(it.key, false)} />
            </Box>
          ) : d.action !== undefined ? (
            <Button key={`work-act-${k}`} variant="primary" label={ACTION_LABEL[d.action]} onPress={() => hd.act(it.key)} />
          ) : null}
        </Box>
        <Box key="work-fields" flexDirection="column">
          {field('Type', <Text>{typeName}</Text>)}
          {field('Card', it.card !== undefined ? <Text>{it.card}</Text> : dash)}
          {field(
            'Worker',
            it.model !== undefined ? (
              <Box flexDirection="row" flexWrap="nowrap">
                {glyph !== '' ? <Text>{`${glyph} `}</Text> : it.tier !== undefined ? <Text color={TIER_COLOR[it.tier]}>● </Text> : <Text dimColor>● </Text>}
                <Text>{it.model}</Text>
              </Box>
            ) : (
              dash
            ),
          )}
          {field('Attempt', it.attempt !== undefined && it.attempt !== '' ? <Text>{it.attempt}</Text> : dash)}
          {it.state === 'working' ? field('Running', it.running !== undefined ? <Text>{it.running}</Text> : dash) : null}
          {field('Cost', typeof it.usd === 'number' ? <Text>{`$${it.usd.toFixed(2)}`}</Text> : dash)}
          {it.state === 'blocked'
            ? field(
                'Blocked by',
                by.length > 0 ? (
                  remote ? (
                    // MOD-403 (#566): the ids are one Markdown in a box of fixed width
                    <Box width={Math.max(8, width - 12)}>
                      {pressLine(
                        'work-by',
                        by.map((id): LinePart => {
                          const target = leafOfCard(v.model, id)
                          return target !== undefined ? { id: keySlug(id), label: id, onPress: () => hd.select(target.key) } : { id: keySlug(id), label: id }
                        }),
                        { sep: ', ' },
                      )}
                    </Box>
                  ) : (
                    <Box flexDirection="row" flexWrap="wrap" columnGap={1}>
                      {by.map(id => {
                        const target = leafOfCard(v.model, id)
                        return target !== undefined ? press(`work-by-${keySlug(id)}`, id, () => hd.select(target.key)) : <Text key={`work-by-${keySlug(id)}`}>{id}</Text>
                      })}
                    </Box>
                  )
                ) : (
                  dash
                ),
              )
            : null}
          {field('Parent', parentItem !== undefined ? <Text>{parentItem.group ? 'No epic' : `#${parentItem.number} ${parentItem.title}`}</Text> : dash)}
        </Box>
        <Box key="work-activity" flexDirection="column">
          <Text bold>Activity</Text>
          {d.activity.length === 0 ? (
            <Text dimColor>{it.card !== undefined ? 'No activity recorded for this item.' : 'No card yet.'}</Text>
          ) : (
            d.activity.map((e, i) => (
              <Box key={`work-event-${i}`} flexDirection="row" flexWrap="nowrap">
                <Text dimColor>● </Text>
                <Text>{e.text}</Text>
                <Text dimColor>{`  ${e.ago}`}</Text>
              </Box>
            ))
          )}
        </Box>
      </Box>
    )
  }

  // MOD-392 (#547): the desktop and vscode panes have their own close, so the footer is drawn on the terminal and on mobile only
  const footer =
    p.surface === 'desktop' || p.surface === 'vscode' ? null : (
      <Box key="work-footer" flexDirection="row" flexWrap="nowrap">
        <Button key="work-close" label="Close" role="dismiss" onPress={hd.close} />
      </Box>
    )

  if (v.detail !== undefined && !side) {
    return (
      <Box key="work-pane" flexDirection="column" gap={gap}>
        {detailNode(v.detail)}
        {footer}
      </Box>
    )
  }

  return (
    <Box key="work-pane" flexDirection="column" gap={gap}>
      {toolbar}
      {v.notes.length > 0 ? (
        <Box flexDirection="column">
          {press('work-notes', v.notesOpen ? 'hide notes' : `${v.notes.length} note${v.notes.length === 1 ? '' : 's'} · show`, hd.notes, { dim: true })}
          {v.notesOpen
            ? v.notes.map((n, i) => (
                <Text key={`work-note-${i}`} dimColor wrap="wrap">
                  {n}
                </Text>
              ))
            : null}
        </Box>
      ) : null}
      {remote && picking ? null : summary}
      {v.detail !== undefined ? (
        <Box flexDirection="row" flexWrap="nowrap" columnGap={2}>
          {main()}
          {detailNode(v.detail)}
        </Box>
      ) : (
        main()
      )}
      {footer}
    </Box>
  )
}
