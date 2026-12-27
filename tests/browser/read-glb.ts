import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js'
import { Mesh } from 'three'
export async function inspect(url: string) {
  const scene = (await new GLTFLoader().loadAsync(url)).scene
  let meshes = 0
  scene.traverse((child) => {
    if (child instanceof Mesh && child.material.transparent && child.material.map?.image?.width > 0)
      meshes++
  })
  return meshes
}
