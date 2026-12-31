import { createContext, useContext, useMemo } from 'react'
import { Background, Controls, Handle, MarkerType, Position, ReactFlow, type Connection, type Edge, type EdgeChange, type Node, type NodeChange, type NodeProps } from '@xyflow/react'
import { Check, TriangleAlert } from 'lucide-react'
import { ICONS } from './ui'
import { BLOCKS, describe, HEIGHT, WIDTH, type Block, type Link, type Port } from './workflow'

type Look = { selected?: string | null; bad?: Set<string>; done?: Set<string>; at?: string | null }
const Looks = createContext<Look>({})
type BlockNode = Node<{ block: Block }, 'block'>

function BlockCard({ data: { block } }: NodeProps<BlockNode>) {
  const look = useContext(Looks)
  const { name, ports } = BLOCKS[block.type]
  const Icon = ICONS[block.type]
  const here = look.at === block.id
  const faded = look.done && !look.done.has(block.id) && !here
  return (
    <div style={{ width: WIDTH, height: HEIGHT }} className={`flex items-center gap-3 rounded-2xl px-4 transition ${here ? 'bg-sun' : 'bg-white'} ${faded ? 'opacity-45' : ''} ${look.selected === block.id ? 'ring-4 ring-sun' : ''}`}>
      {block.type !== 'form' && <Handle type="target" position={Position.Top} />}
      <span className={`grid size-10 shrink-0 place-items-center rounded-xl ${block.type === 'form' || here ? 'bg-ink text-white' : 'bg-ink/8'} ${here ? 'pulse' : ''}`}><Icon size={19} aria-hidden /></span>
      <span className="min-w-0"><span className="block font-semibold">{name}</span><span className="line-clamp-2 text-sm leading-tight wrap-anywhere text-ink/75">{describe(block)}</span></span>
      {look.done?.has(block.id) && <span className="absolute -top-2.5 -right-2.5 grid size-7 place-items-center rounded-full bg-good text-white"><Check size={16} aria-label="Done" /></span>}
      {look.bad?.has(block.id) && <span className="absolute -top-2.5 -right-2.5 grid size-7 place-items-center rounded-full bg-sun"><TriangleAlert size={15} aria-label="Has a problem" /></span>}
      {ports.map((p) => <Handle key={p} id={p} type="source" position={Position.Bottom} style={ports.length > 1 ? { left: (p === 'yes' || p === 'refused') ? '76%' : '24%' } : undefined} title={p === 'next' ? 'Drag to the next block' : p} />)}
    </div>
  )
}
const nodeTypes = { block: BlockCard }

export function Canvas({ blocks, links, edit, ...look }: Look & {
  blocks: Block[]; links: Link[]
  edit?: { onNodes: (c: NodeChange<BlockNode>[]) => void; onEdges: (c: EdgeChange[]) => void; onConnect: (c: Connection) => void; onPick: (id: string | null) => void }
}) {
  const nodes = useMemo<BlockNode[]>(() => blocks.map((b) => ({ id: b.id, type: 'block', position: { x: b.x, y: b.y }, width: WIDTH, height: HEIGHT, selected: look.selected === b.id, data: { block: b }, ariaLabel: `${BLOCKS[b.type].name}: ${describe(b)}` })), [blocks, look.selected])
  const edges = useMemo<Edge[]>(() => links.map((l) => ({ id: linkId(l), source: l.from, sourceHandle: l.port, target: l.to, label: l.port === 'next' ? undefined : l.port, labelBgPadding: [8, 4], labelBgBorderRadius: 8, markerEnd: { type: MarkerType.ArrowClosed, color: '#a79fd0' }, animated: look.at === l.to })), [links, look.at])
  return (
    <Looks value={look}>
      <ReactFlow nodes={nodes} edges={edges} nodeTypes={nodeTypes} fitView fitViewOptions={{ padding: '7%', maxZoom: 1 }} minZoom={0.2} maxZoom={1.6}
        nodesDraggable={!!edit} nodesConnectable={!!edit} elementsSelectable={!!edit} deleteKeyCode={edit ? ['Backspace', 'Delete'] : null}
        onNodesChange={edit && ((c) => edit.onNodes(c.toArray()))} onEdgesChange={edit && ((c) => edit.onEdges(c.toArray()))} onConnect={edit?.onConnect} onNodeClick={(_, n) => edit?.onPick(n.id)} onPaneClick={() => edit?.onPick(null)}
        isValidConnection={(c) => c.source !== c.target} className="bg-night!">
        <Background color="#4a3d85" gap={22} size={1.6} />
        <Controls showInteractive={false} />
      </ReactFlow>
    </Looks>
  )
}
export const linkId = (l: { from: string; port: Port; to: string }) => `${l.from} ${l.port} ${l.to}`
