import {createServer} from 'node:http'
import './bundle.mjs'
import app from '../dist/server/index.js'
createServer(async(req,res)=>{const r=await app.fetch(new Request('http://localhost'+req.url),{});res.writeHead(r.status,Object.fromEntries(r.headers));res.end(Buffer.from(await r.arrayBuffer()))}).listen(Number(process.argv[process.argv.indexOf('--port')+1])||3000,'127.0.0.1')
