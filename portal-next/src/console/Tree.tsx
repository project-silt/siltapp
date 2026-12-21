// A decoded chain value as nested, collapsible rows. Everything from the chain is rendered as text.
import { nodeText } from "@silt/lib/tree.mjs"

type N = any
export function Tree({ node, name, depth = 0 }: { node: N; name?: string; depth?: number }) {
	const label = name !== undefined ? <span className="t-name">{name}</span> : null
	const tag = node.type && !["u8", "u16", "u32", "u64", "u128", "bool", "str", "compact"].includes(node.type) ? <span className="t-type">{node.type}</span> : null
	switch (node.k) {
		case "struct":
			if (!node.fields.length) return <div className="t-row">{label}{tag}<span className="t-val">{"{ }"}</span></div>
			return <Group head={<>{label}{tag}</>} open={depth < 2}>{node.fields.map((f: any, i: number) => <Tree key={i} node={f.node} name={f.name} depth={depth + 1} />)}</Group>
		case "enum":
			if (!node.fields.length) return <div className="t-row">{label}{tag}<span className="t-val t-variant">{node.variant}</span></div>
			if (node.option && node.fields.length === 1 && ["num", "bool", "text", "account", "bytes"].includes(node.fields[0].node.k)) return <div className="t-row">{label}<span className="t-val t-variant">Some</span><Leaf node={node.fields[0].node} /></div>
			return <Group head={<>{label}{tag}<span className="t-val t-variant">{node.variant}</span></>} open={depth < 2}>{node.fields.map((f: any, i: number) => <Tree key={i} node={f.node} name={f.name} depth={depth + 1} />)}</Group>
		case "list":
			if (!node.items.length) return <div className="t-row">{label}<span className="t-val t-dim">empty list</span></div>
			return <Group head={<>{label}<span className="t-dim">{node.len} item{node.len === 1 ? "" : "s"}</span></>} open={depth < 1 && node.items.length <= 20}>
				{node.items.map((c: any, i: number) => <Tree key={i} node={c} name={String(i)} depth={depth + 1} />)}
				{node.truncated && <div className="t-row t-dim">… {node.len - node.items.length} more not shown</div>}
			</Group>
		case "tuple": return <Group head={<>{label}<span className="t-dim">tuple</span></>} open={depth < 2}>{node.items.map((c: any, i: number) => <Tree key={i} node={c} name={String(i)} depth={depth + 1} />)}</Group>
		case "unknown": return <div className="t-row">{label}<span className="t-val t-dim">{node.note}</span></div>
		default: return <div className="t-row">{label}{tag}<Leaf node={node} /></div>
	}
}
function Group({ head, open, children }: { head: React.ReactNode; open: boolean; children: React.ReactNode }) {
	return <details className="t-group" open={open}><summary className="t-row">{head}</summary><div className="t-kids">{children}</div></details>
}
function Leaf({ node }: { node: N }) {
	if (node.k === "num") return <span className="t-val t-num">{node.v}{node.silt && <span className="t-reading"> = {node.silt}</span>}</span>
	if (node.k === "account") return <span className="t-val t-addr">{node.v}</span>
	if (node.k === "bytes") return <span className="t-val t-hex">{nodeText(node)}</span>
	return <span className="t-val">{nodeText(node)}</span>
}
