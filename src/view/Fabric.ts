import { MeshStandardMaterial, NoColorSpace, RepeatWrapping, SRGBColorSpace, TextureLoader } from 'three'
import type { Color, LoadingManager, MeshStandardMaterialParameters, Texture } from 'three'

export type Kind = 'felt' | 'wood'
const KINDS: Kind[] = ['felt', 'wood']
const BUMP: Record<Kind, number> = { felt: 0.9, wood: 0.5 }

const maps = new Map<string, Texture>()
export function loadFabrics(manager: LoadingManager) {
  const loader = new TextureLoader(manager)
  for (const kind of KINDS) for (const suffix of ['', '_n']) {
    const map = loader.load(`${import.meta.env.BASE_URL}assets/textures/${kind}${suffix}.webp`)
    map.wrapS = map.wrapT = RepeatWrapping
    map.colorSpace = suffix ? NoColorSpace : SRGBColorSpace
    map.anisotropy = 4
    maps.set(kind + suffix, map)
  }
}
/** The picture of a fabric, to paint with. */
export const weave = (kind: Kind) => maps.get(kind)!.image as CanvasImageSource
/** Its bumps, repeated this many times across and up. */
export function bumps(kind: Kind, across: number, up = across) { const map = maps.get(kind + '_n')!.clone(); map.repeat.set(across, up); return map }

export interface Cloth extends MeshStandardMaterialParameters { /** Texture repeats for each unit of the mesh's own UVs. */ tile?: number }
/** A piece of fabric in any colour. */
export function fabric(kind: Kind, color: string | Color, { tile = 1, ...rest }: Cloth = {}) {
  const map = maps.get(kind)!.clone()
  map.repeat.setScalar(tile)
  const material = new MeshStandardMaterial({ color, map, normalMap: bumps(kind, tile), roughness: kind === 'wood' ? 0.45 : 0.95, envMapIntensity: kind === 'wood' ? 1 : 0.4, ...rest })
  material.normalScale.setScalar(BUMP[kind])
  return material
}
