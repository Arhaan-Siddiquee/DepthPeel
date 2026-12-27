import { test, expect, type Page } from '@playwright/test'
import JSZip from 'jszip'
import { readFile, writeFile, mkdir } from 'node:fs/promises'
import { createServer } from 'node:http'
import { execFileSync } from 'node:child_process'
import { createRequire } from 'node:module'
import path from 'node:path'
const validator = createRequire(import.meta.url)('gltf-validator')
const btn = (p: Page, name: string) => p.getByRole('button', { name, exact: true })
async function ready(p: Page) {
  p.on('pageerror', (e) => console.error(e))
  p.on('console', (m) => {
    if (m.type() === 'error') console.log(m.text().slice(0, 250))
  })
  await p.goto('/')
  await expect(p.locator('.art canvas')).toBeVisible()
  await expect(p.getByText('Saved locally')).toBeVisible()
}
async function getFile(p: Page, format: string) {
  await btn(p, 'Export').click()
  await btn(p, format).click()
  const pending = p.waitForEvent('download', { timeout: 30000 })
  await btn(p, 'Download ' + format).click()
  const download = await pending
  console.log(format, download.suggestedFilename())
  return readFile(await download.path())
}
async function stroke(p: Page) {
  const r = (await p.locator('.paint').boundingBox())!
  await p.mouse.move(r.x + r.width * 0.55, r.y + r.height * 0.2)
  await p.mouse.down()
  await p.mouse.move(r.x + r.width * 0.45, r.y + r.height * 0.3, { steps: 6 })
  await p.mouse.up()
}
test('non-destructive brush, eraser, OpenCV, local persistence and ZIP round trip', async ({ page: p }) => {
  await ready(p)
  await btn(p, 'Add layer').click()
  await stroke(p)
  const cut = async () => {
    const d = p.waitForEvent('download')
    await btn(p, 'Transparent PNG').click()
    return readFile(await (await d).path())
  }
  const painted = await cut()
  await btn(p, 'Eraser').click()
  await stroke(p)
  expect((await cut()).equals(painted)).toBeFalsy()
  await p.keyboard.press('Control+z')
  expect((await cut()).equals(painted)).toBeTruthy()
  await btn(p, 'Inpainting').click()
  await btn(p, 'Reconstruct').click()
  await expect(p.getByRole('alert')).toContainText('pixels changed')
  console.log(await p.getByRole('alert').innerText())
  await expect(p.getByLabel('Compare')).toBeVisible()
  await p.getByRole('combobox').selectOption('NS')
  await btn(p, 'Reprocess').click()
  await expect(p.locator('.loading')).toHaveCount(0)
  await expect(p.getByRole('alert')).toContainText('pixels changed')
  await btn(p, 'Scene settings').click()
  await p.getByRole('spinbutton', { name: 'Density value' }).fill('0.53')
  await btn(p, 'Save (Ctrl S)').click()
  await expect(p.getByText('Project saved on this device')).toBeVisible()
  await p.reload()
  await expect(p.locator('.tile')).toHaveCount(6)
  await expect(p.getByLabel('Density value')).toHaveValue('0.53')
  const archive = await getFile(p, 'Project')
  const zip = await JSZip.loadAsync(archive)
  expect((await zip.file('layers/0.png')!.async('nodebuffer')).equals(painted)).toBeTruthy()
  expect(zip.file('background.png')).toBeTruthy()
  const context = await p
    .context()
    .browser()!
    .newContext({
      ignoreHTTPSErrors: !!process.env.TEST_PROXY,
      proxy: process.env.TEST_PROXY ? { server: process.env.TEST_PROXY, bypass: '127.0.0.1' } : undefined,
    })
  const fresh = await context.newPage()
  await fresh.goto(p.url())
  await expect(fresh.locator('.tile')).toHaveCount(5)
  await fresh
    .locator('input[type=file]')
    .last()
    .setInputFiles({ name: 'scene.zip', mimeType: 'application/zip', buffer: archive })
  await expect(fresh.locator('.tile')).toHaveCount(6)
  await btn(fresh, 'Mask editor').click()
  const reexport = await JSZip.loadAsync(await getFile(fresh, 'Project'))
  expect(
    (await reexport.file('masks/0.u8')!.async('nodebuffer')).equals(
      await zip.file('masks/0.u8')!.async('nodebuffer'),
    ),
  ).toBeTruthy()
  await context.close()
})
test('3D atmosphere, parallax, GLB, external glTF and extracted viewer', async ({ page: p }, testInfo) => {
  await ready(p)
  const frame = async () => {
    await p.waitForTimeout(600)
    return p.locator('.art canvas').screenshot()
  }
  const original = await frame()
  await p.getByLabel('Density value').fill('0.7')
  expect((await frame()).equals(original)).toBeFalsy()
  await btn(p, 'Preview (P)').click()
  await p.mouse.move(100, 100)
  const left = await frame()
  await p.mouse.move(1200, 600)
  expect((await frame()).equals(left)).toBeFalsy()
  await btn(p, 'Exit preview').click()
  const glb = await getFile(p, 'GLB')
  const validation = await validator.validateBytes(new Uint8Array(glb))
  console.log(
    'GLB',
    glb.length,
    validation.issues.numErrors,
    validation.issues.numWarnings,
    validation.issues.messages.slice(0, 2),
  )
  expect(validation.issues.numErrors).toBe(0)
  const loaderPath = testInfo.outputPath('reader')
  execFileSync(process.execPath, [
    '--input-type=module',
    '-e',
    `import {build} from 'vite';await build({configFile:false,publicDir:false,logLevel:"silent",build:{outDir:${JSON.stringify(loaderPath)},lib:{entry:"tests/browser/read-glb.ts",name:"reader",formats:["iife"],fileName:()=>"reader.js"}}})`,
  ])
  await p.addScriptTag({ path: loaderPath + '/reader.js' })
  await p.route('**/review.glb', (route) => route.fulfill({ contentType: 'model/gltf-binary', body: glb }))
  const loaded = await p.evaluate(() =>
    (window as unknown as { reader: typeof import('./read-glb') }).reader.inspect('/review.glb'),
  )
  console.log('GLTFLoader decoded textured transparent meshes', loaded)
  expect(loaded).toBeGreaterThanOrEqual(5)
  const json = JSON.parse(glb.subarray(20, 20 + glb.readUInt32LE(12)).toString())
  expect(json.meshes.length).toBeGreaterThanOrEqual(5)
  expect(json.images.length).toBeGreaterThanOrEqual(5)
  expect(json.materials[0].alphaMode).toBe('BLEND')
  expect(
    new Set(json.nodes.map((n: { translation?: number[] }) => n.translation?.[2])).size,
  ).toBeGreaterThanOrEqual(5)
  const gltf = await JSZip.loadAsync(await getFile(p, 'glTF'))
  const external = await validator.validateBytes(await gltf.file('scene.gltf')!.async('uint8array'), {
    externalResourceFunction: (uri: string) => gltf.file(uri)!.async('uint8array'),
  })
  console.log('glTF', external.issues.numErrors, external.issues.numWarnings)
  expect(external.issues.numErrors).toBe(0)
  const dir = testInfo.outputPath('viewer')
  await mkdir(dir, { recursive: true })
  await writeFile(dir + '/view.zip', await getFile(p, 'Web viewer'))
  execFileSync('unzip', ['-q', 'view.zip'], { cwd: dir })
  const server = createServer(async (req, res) => {
    const url = req.url === '/' ? '/index.html' : req.url!
    if (!/^\/[a-zA-Z0-9./]+$/.test(url) || url.includes('..')) {
      res.writeHead(400).end()
      return
    }
    try {
      const bytes = await readFile(path.join(dir, url))
      res.setHeader(
        'Content-Type',
        url.endsWith('.js')
          ? 'text/javascript'
          : url.endsWith('.css')
            ? 'text/css'
            : url.endsWith('.png')
              ? 'image/png'
              : url.endsWith('.json')
                ? 'application/json'
                : 'text/html',
      )
      res.end(bytes)
    } catch {
      res.writeHead(404).end()
    }
  })
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve))
  try {
    const port = (server.address() as { port: number }).port
    await p.goto('http://127.0.0.1:' + port)
    const c = p.locator('canvas')
    await expect(c).toBeVisible()
    await p.mouse.move(80, 80)
    await p.waitForTimeout(800)
    const a = await c.screenshot()
    await p.mouse.move(1350, 500)
    await p.waitForTimeout(800)
    expect((await c.screenshot()).equals(a)).toBeFalsy()
  } finally {
    server.close()
  }
})
test('PNG ingestion, real ONNX inference and normalized depth', async ({ page: p }) => {
  await ready(p)
  const buffer = Buffer.from(
    await p
      .locator('.assets canvas')
      .first()
      .evaluate((c: HTMLCanvasElement) => c.toDataURL('image/png').split(',')[1]),
    'base64',
  )
  await p
    .locator('input[type=file]')
    .first()
    .setInputFiles({ name: 'proof.png', mimeType: 'image/png', buffer })
  await expect(p.getByRole('dialog')).toContainText('370 × 232')
  const started = Date.now()
  await btn(p, 'Estimate depth').click()
  await expect(p.locator('.loading')).toHaveCount(0, { timeout: 170000 })
  console.log(
    'Inference with download',
    Date.now() - started,
    'ms',
    await p.locator('.depthasset').allTextContents(),
    await p.getByRole('alert').allTextContents(),
  )
  await expect(p.locator('.depthasset')).toContainText('WASM')
  await btn(p, 'Depth').click()
  const stats = await p.locator('.art canvas').evaluate((c: HTMLCanvasElement) => {
    const d = c
      .getContext('2d')!
      .getImageData(0, 0, c.width, c.height)
      .data.filter((_, i) => i % 4 === 0)
    return [c.width, c.height, Math.min(...d), Math.max(...d), new Set(d).size]
  })
  console.log(stats)
  expect(stats.slice(0, 4)).toEqual([370, 232, 0, 255])
  expect(stats[4]).toBeGreaterThan(80)
  await p.getByLabel('Planes value').fill('4')
  await btn(p, 'Generate planes').click()
  await expect(p.locator('.tile')).toHaveCount(4)
  const project = await JSZip.loadAsync(await getFile(p, 'Project'))
  expect((await project.file('original.png')!.async('nodebuffer')).equals(buffer)).toBeTruthy()
})
test('honors EXIF rotation and keeps the source editable when model access fails', async ({ page: p }) => {
  await ready(p)
  const bytes = Buffer.from(
    await p
      .locator('.assets canvas')
      .first()
      .evaluate((c: HTMLCanvasElement) => c.toDataURL('image/jpeg').split(',')[1]),
    'base64',
  )
  const exif = Buffer.from(
    'ffe100224578696600004d4d002a00000008000101120003000000010006000000000000',
    'hex',
  )
  const jpeg = Buffer.concat([bytes.subarray(0, 2), exif, bytes.subarray(2)])
  await p.route('https://huggingface.co/**', (route) => route.abort())
  await p
    .locator('input[type=file]')
    .first()
    .setInputFiles({ name: 'portrait.jpg', mimeType: 'image/jpeg', buffer: jpeg })
  await expect(p.getByRole('dialog')).toContainText('232 × 370')
  await btn(p, 'Estimate depth').click()
  await expect(p.getByRole('alert')).toBeVisible()
  await expect(p.locator('.depthasset')).toHaveCount(0)
  await expect(p.locator('.tile')).toHaveCount(1)
  await expect(p.locator('.art canvas')).toHaveAttribute('width', '232')
})
test('adaptive panels and transforms', async ({ page: p }) => {
  await ready(p)
  await btn(p, 'Select Foreground').click()
  await p.getByLabel('Position X value').fill('0.25')
  await p.getByLabel('Opacity value').fill('0.5')
  await p.setViewportSize({ width: 390, height: 844 })
  await btn(p, 'Inspector').click()
  await expect(p.getByLabel('Position X value')).toHaveValue('0.25')
  await btn(p, 'Inspector').click()
  await btn(p, 'Tools').click()
  await expect(btn(p, 'Import image')).toBeVisible()
  await expect(p.locator('header')).toBeInViewport()
})
