// Silt Console's connection to the node: safe read-only methods only (the page never submits; sending goes through Silt Wallet).
import { useEffect, useRef, useState } from "react"
import { Rpc } from "@silt/lib/rpc.mjs"
import { readRegistry } from "@silt/lib/meta.mjs"
import type { ConsoleNet } from "./network"

// The only node methods this page may call. Anything else (author_*, unsafe methods) throws before it is sent.
export const SAFE_METHODS = new Set([
	"state_getMetadata", "state_getStorage", "state_getKeysPaged", "state_queryStorageAt", "state_getRuntimeVersion",
	"chain_getBlockHash", "chain_getHeader", "chain_getBlock", "chain_getFinalizedHead", "system_chain", "system_health",
])
export type Registry = any
export type Chain = {
	rpc: (method: string, params?: any[]) => Promise<any>
	registryAt: (hash: string | null) => Promise<Registry>
	reg: Registry
	head: { number: number; hash: string }
	specVersion: number
	net: ConsoleNet
}
export type ChainState = { status: "connecting" } | { status: "error"; message: string } | { status: "ready"; chain: Chain }

export function makeSafeRpc(raw: { call: (m: string, p?: any[]) => Promise<any> }) {
	let tail: Promise<unknown> = Promise.resolve() // one read in flight at a time
	return (method: string, params: any[] = []) => {
		if (!SAFE_METHODS.has(method)) return Promise.reject(new Error(`The page does not call ${method}.`))
		const run = () => Promise.race([raw.call(method, params), new Promise((_, rej) => setTimeout(() => rej(new Error("The node did not answer in time.")), 20000))]) as Promise<any>
		const p = tail.then(run, run)
		tail = p.catch(() => {})
		return p
	}
}

export function useChain(net: ConsoleNet | null): ChainState {
	const [state, setState] = useState<ChainState>({ status: "connecting" })
	const rpcRef = useRef<any>(null)
	useEffect(() => {
		if (!net) return
		let dead = false
		const raw = new Rpc(net.endpoint)
		rpcRef.current = raw
		const rpc = makeSafeRpc(raw)
		const regs = new Map<number, Promise<Registry>>()
		const registryAt = async (hash: string | null) => {
			const rv = await rpc("state_getRuntimeVersion", hash ? [hash] : [])
			if (!regs.has(rv.specVersion)) regs.set(rv.specVersion, rpc("state_getMetadata", hash ? [hash] : []).then(readRegistry))
			try { return await regs.get(rv.specVersion)! } catch (e) { regs.delete(rv.specVersion); throw e }
		}
		;(async () => {
			try {
				const g = await rpc("chain_getBlockHash", [0])
				if (g !== net.genesis) throw new Error(`This node is not the ${net.label.toLowerCase()} chain (its genesis does not match).`)
				const hash = await rpc("chain_getFinalizedHead")
				const header = await rpc("chain_getHeader", [hash])
				const rv = await rpc("state_getRuntimeVersion", [hash])
				const reg = await registryAt(hash)
				if (!dead) setState({ status: "ready", chain: { rpc, registryAt, reg, head: { number: parseInt(header.number, 16), hash }, specVersion: rv.specVersion, net } })
			} catch (e: any) { if (!dead) setState({ status: "error", message: e?.message ?? "Could not connect." }) }
		})()
		return () => { dead = true; raw.close() }
	}, [net])
	return state
}
