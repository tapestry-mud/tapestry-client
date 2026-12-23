import { create } from 'zustand'
import type { RoomInfo } from '../types/gmcp'
import type { RoomNode } from '../types/game'
import { useCharStore } from './charStore'

const DIR_OFFSETS: Record<string, { dx: number; dy: number; dz: number }> = {
  north: { dx: 0, dy: 1, dz: 0 },  south: { dx: 0, dy: -1, dz: 0 },
  east:  { dx: 1, dy: 0, dz: 0 },  west:  { dx: -1, dy: 0, dz: 0 },
  up:    { dx: 0, dy: 0, dz: 1 },  down:  { dx: 0, dy: 0, dz: -1 },
}

const DIR_NORMALIZE: Record<string, string> = {
  n: 'north', s: 'south', e: 'east', w: 'west', u: 'up', d: 'down',
}

// Coordinates are derived from visited exits. Rebuild old caches too: the
// previous client stored every abbreviated move at the same coordinates.
function layoutRooms(rooms: Map<string, RoomNode>): Map<string, RoomNode> {
  const edges = new Map<string, { to: string; dx: number; dy: number; dz: number }[]>()
  for (const id of rooms.keys()) { edges.set(id, []) }
  for (const [id, room] of rooms) {
    for (const [direction, to] of Object.entries(room.exits)) {
      const offset = DIR_OFFSETS[DIR_NORMALIZE[direction] ?? direction]
      if (!offset || !rooms.has(to)) { continue }
      const { dx, dy, dz } = offset
      edges.get(id)!.push({ to, dx, dy, dz })
      // Use one-way exits for geometry without creating a return exit.
      edges.get(to)!.push({ to: id, dx: -dx, dy: -dy, dz: -dz })
    }
  }
  const placed = new Map<string, RoomNode>()
  for (const [component, first] of rooms) {
    if (placed.has(component)) { continue }
    const root = { ...first, component, x: 0, y: 0, z: 0 }
    placed.set(component, root)
    const queue = [root]
    for (let i = 0; i < queue.length; i++) {
      const from = queue[i]
      for (const { to, dx, dy, dz } of edges.get(from.num)!) {
        if (placed.has(to)) { continue }
        const node = { ...rooms.get(to)!, component, x: from.x + dx, y: from.y + dy, z: from.z + dz }
        placed.set(to, node)
        queue.push(node)
      }
    }
  }
  return placed
}

function normalizeExits(exits: Record<string, { id: string; name: string }>): { ids: Record<string, string>; names: Record<string, string> } {
  const ids: Record<string, string> = {}
  const names: Record<string, string> = {}
  for (const [dir, dest] of Object.entries(exits)) {
    const normalized = DIR_NORMALIZE[dir] ?? dir
    ids[normalized] = dest.id
    names[normalized] = dest.name
  }
  return { ids, names }
}

function normalizeDoors(
  doors: Record<string, { isClosed: boolean; isLocked: boolean }> | null | undefined
): Record<string, { isClosed: boolean; isLocked: boolean }> {
  if (!doors) { return {} }
  const result: Record<string, { isClosed: boolean; isLocked: boolean }> = {}
  for (const [dir, state] of Object.entries(doors)) {
    result[DIR_NORMALIZE[dir] ?? dir] = state
  }
  return result
}

function mapStorageKey(charName: string): string {
  return `tapestry:map:${charName}`
}

function saveMapToStorage(charName: string, graph: Map<string, RoomNode>): void {
  if (!charName) { return }
  try {
    localStorage.setItem(mapStorageKey(charName), JSON.stringify([...graph.entries()]))
  } catch {
    // A full or disabled browser cache must not prevent movement.
  }
}

interface RoomCurrent {
  num: string
  name: string
  area: string
  environment: string
  description: string
  weatherExposed: boolean
  timeExposed: boolean
  doors: Record<string, { isClosed: boolean; isLocked: boolean }>
  exits: Record<string, string>
  exitNames: Record<string, string>
}

interface RoomStoreState {
  current: RoomCurrent
  mapGraph: Map<string, RoomNode>
  lastDirection: string | null
  updateRoom: (data: RoomInfo) => void
  setLastDirection: (dir: string | null) => void
  removeExit: (direction: string) => void
  loadMapForCharacter: (charName: string) => void
}

const defaultCurrent: RoomCurrent = {
  num: '', name: '', area: '', environment: '',
  description: '', weatherExposed: false, timeExposed: false, doors: {}, exits: {}, exitNames: {},
}

export const useRoomStore = create<RoomStoreState>()((set) => ({
  current: defaultCurrent,
  mapGraph: new Map<string, RoomNode>(),
  lastDirection: null,

  updateRoom: (data) =>
    set((s) => {
      const { ids: exits, names: exitNames } = normalizeExits(data.exits)
      const doors = normalizeDoors(data.doors)
      let graph = s.mapGraph
      const known = graph.get(data.num)
      if (!known || known.name !== data.name || JSON.stringify(known.exits) !== JSON.stringify(exits)
        || JSON.stringify(known.exitNames) !== JSON.stringify(exitNames)) {
        const rooms = new Map(graph)
        rooms.set(data.num, { num: data.num, name: data.name, x: 0, y: 0, z: 0, exits, exitNames })
        graph = layoutRooms(rooms)
        saveMapToStorage(useCharStore.getState().name, graph)
      }

      return {
        current: {
          num: data.num,
          name: data.name,
          area: data.area,
          environment: data.environment,
          description: data.description ?? '',
          weatherExposed: data.weatherExposed ?? false,
          timeExposed: data.timeExposed ?? false,
          doors,
          exits,
          exitNames,
        },
        mapGraph: graph,
        lastDirection: null,
      }
    }),

  setLastDirection: (command) => {
    const word = command?.trim().toLowerCase() ?? ''
    const dir = DIR_NORMALIZE[word] ?? word
    set({ lastDirection: Object.hasOwn(DIR_OFFSETS, dir) ? dir : null })
  },

  removeExit: (direction) =>
    set((s) => {
      const exits = { ...s.current.exits }
      const exitNames = { ...s.current.exitNames }
      delete exits[direction]
      delete exitNames[direction]
      const graph = new Map(s.mapGraph)
      const node = graph.get(s.current.num)
      if (node) {
        const nodeExits = { ...node.exits }
        const nodeExitNames = { ...node.exitNames }
        delete nodeExits[direction]
        delete nodeExitNames[direction]
        graph.set(s.current.num, { ...node, exits: nodeExits, exitNames: nodeExitNames })
      }
      return { current: { ...s.current, exits, exitNames }, mapGraph: graph }
    }),

  loadMapForCharacter: (charName) => {
    if (!charName) { return }
    try {
      const raw = localStorage.getItem(mapStorageKey(charName))
      if (!raw) { return }
      const entries = JSON.parse(raw) as [string, RoomNode][]
      set({ mapGraph: layoutRooms(new Map(entries)) })
    } catch {
      // corrupt storage -- start fresh
    }
  },
}))
