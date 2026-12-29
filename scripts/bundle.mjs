import {build} from 'esbuild'
import fs from 'node:fs'
const client=(await build({entryPoints:['src/app.js'],bundle:true,write:false,format:'iife',minify:true})).outputFiles[0].text
fs.writeFileSync('observer/index.html',fs.readFileSync('observer/template.html','utf8').replace('/*css*/',()=>fs.readFileSync('src/main.css','utf8')).replace('/*js*/',()=>client))
await build({entryPoints:['src/worker.js'],bundle:true,outfile:'dist/server/index.js',format:'esm',target:'es2022',loader:{'.html':'text','.txt':'text','.css':'text','.webp':'binary'},minify:true})
