
import { mkdir, readFile, writeFile } from 'node:fs/promises';

const file = name => new URL('./' + name, import.meta.url);
const dataUrl = async (name, type) => 'data:' + type + ';base64,' + (await readFile(file(name))).toString('base64');

let html = await readFile(file('index.html'), 'utf8');
let css = await readFile(file('style.css'), 'utf8');
let js = await readFile(file('app.js'), 'utf8');
const spriteNames = ['bear', 'drowsy', 'hungry', 'sleep', 'bored', 'sick', 'joy', 'cookie', 'petting', 'syrup', 'playing'];
const spriteEntries = await Promise.all(spriteNames.map(async name => [
  name, await dataUrl('assets/' + name + '.png', 'image/png')
]));
const sprites = Object.fromEntries(spriteEntries);
for (const [name, url] of spriteEntries) html = html.replaceAll('assets/' + name + '.png', url);
for (const [path, type] of [['assets/forest.png','image/png'], ['assets/shadow.svg','image/svg+xml']]) {
  css = css.replaceAll(path, await dataUrl(path, type));
}
const embedded = 'const inlineSprites = ' + JSON.stringify(sprites) + ';\n';
js = js.replace('const spriteSources = ', embedded + 'const spriteSources = ')
  .replace("'assets/' + m.sprite + '.png'", 'inlineSprites[m.sprite]');
html = html.replace(/<link rel="stylesheet" href="style\.css(?:\?[^"]*)?">/, '<style>\n' + css + '</style>')
  .replace(/<script defer src="app\.js(?:\?[^"]*)?"><\/script>/, '')
  .replace('</body>', '<script>\n' + js + '</script>\n</body>');
const output = new URL('./dist/', import.meta.url);
await mkdir(output, { recursive: true });
await writeFile(new URL('Pedobeer.html', output), html);
console.log('dist/Pedobeer.html generated.');
