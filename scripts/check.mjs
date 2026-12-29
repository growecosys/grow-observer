import app from '../dist/server/index.js'
import {DatabaseSync} from 'node:sqlite'
import {readFileSync} from 'node:fs'
import {privateKeyToAccount,generatePrivateKey} from 'viem/accounts'
import assert from 'node:assert/strict'
const db=new DatabaseSync(':memory:')
db.exec(readFileSync('drizzle/0000_contributions.sql','utf8'))
let store
const env={DB:{prepare(sql){const s=db.prepare(sql);return{bind(...a){return {first:()=>s.get(...a),run:()=>({meta:s.run(...a)}),all:()=>({results:s.all(...a)})}}}},batch:xs=>xs.map(x=>x.run())},REVIEWER_EMAIL:'owner@example.org',EVIDENCE:{put:(id,bytes)=>store=bytes}}
let cookie='',url='https://grow.test'
async function req(path,data,status=200,h={}){const form=data instanceof FormData
 const r=await app.fetch(new Request(url+path,{method:data?'POST':'GET',headers:{cookie,Origin:url,...(form?{}:{'Content-Type':'application/json'}),...h},body:form?data:JSON.stringify(data)}),env)
 assert.equal(r.status,status,path)
 if(r.headers.get('set-cookie'))cookie=r.headers.get('set-cookie').split(';')[0]
 return r.json()}
let a=privateKeyToAccount(generatePrivateKey())
let {message,nonce}=await req('/api/challenge',{wallet:a.address})
const signature=await a.signMessage({message})
await req('/api/verify',{nonce,signature})
await req('/api/verify',{nonce,signature},401)
await req('/api/contributions',new FormData(),409)
await req('/api/profile',{name:'Test Person',email:'test@example.org'})
let f=new FormData()
for(let [k,v] of Object.entries({page:'strategy',section:'infra',body:'Test',links:'https://example.org'}))f.set(k,v)
f.set('image',new Blob([readFileSync('src/logo.webp')],{type:'image/webp'}),'test.webp')
const result=await req('/api/contributions',f,201)
assert.ok(result.id&&store)
const rpc={id:1,jsonrpc:'2.0',method:'tools/call',params:{name:'list_contributions',arguments:{state:'pending'}}}
assert.ok((await req('/mcp',rpc)).result.isError)
const list=await req('/mcp',rpc,200,{'oai-authenticated-user-email':'owner@example.org','oai-authenticated-user-id':'test'})
assert.ok(JSON.stringify(list).includes(result.id))
assert.ok(!JSON.stringify(list).includes('test@example.org'))
await req('/api/logout',{})
console.log('OK: wallet, replay, profile, contribution, attachment, private queue, logout')
import {guide,fields} from '../src/method.js'
import {targetExists} from '../src/targets.js'
import {pages,plans} from '../src/data.js'
assert.ok(pages.method)
for(const [id,...strings] of guide){
  assert.ok(targetExists('method',id))
  for(const s of strings)assert.equal(s.split('|').length,2)
}
assert.ok(targetExists('method','worksheet'))
assert.equal(fields.length,9)
assert.ok(!plans[0][3].includes('cupuaçu'))
assert.ok(plans[0].join(' ').includes('REC-01.P01'))
assert.ok(targetExists('strategy','de01'))
console.log('OK: bilingual method, worksheet and separate contribution targets')
