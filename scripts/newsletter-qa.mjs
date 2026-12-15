import assert from 'node:assert/strict'
import { renderEdition, sendEdition } from '../lib/newsletter-delivery.ts'
const fixture={delivery_id:'test-delivery',issue_key:'test-issue',title:'QA <script>fixture</script>',body:{blocks:[{type:'paragraph',text:'A source-backed educational test <img onerror=alert(1)>'}]},email:'recipient@example.test',unsubscribe_token:'a'.repeat(64),attempt:1}
const rendered=renderEdition(fixture)
assert.ok(!rendered.html.includes('<script>'))
assert.ok(!rendered.html.includes('<img'))
assert.ok(rendered.text.includes('/newsletter/unsubscribe?token=d.'))
const calls=[]
const provider=async(url,options)=>{calls.push({url,...options});return new Response(JSON.stringify({id:'provider-test-id'}),{status:200})}
assert.equal((await sendEdition(fixture,'test-key','Test <test@example.test>',provider)).accepted,true)
await sendEdition({...fixture,attempt:2},'test-key','Test <test@example.test>',provider)
assert.equal(calls[0].body,calls[1].body,'retry must use exactly the same payload')
assert.equal(calls[0].headers['Idempotency-Key'],calls[1].headers['Idempotency-Key'])
assert.deepEqual(JSON.parse(calls[0].body).to,['recipient@example.test'])
assert.equal((await sendEdition(fixture,'test-key','Test',async()=>new Response('{}',{status:429}))).retryable,true)
assert.equal((await sendEdition(fixture,'test-key','Test',async()=>new Response('{}',{status:422}))).retryable,false)
assert.equal((await sendEdition(fixture,'test-key','Test',async()=>{throw new Error('timeout')})).error,'provider_response_uncertain')
console.log('Newsletter QA passed: escaped edition, unsubscribe link, stable retry body/key, one recipient, rate limits, permanent errors and uncertain delivery. No email sent.')

// Exercise the actual editor route with an isolated, same-date backlog.
import { readFileSync } from 'node:fs'
import vm from 'node:vm'
import ts from 'typescript'
const route = ts.transpileModule(readFileSync('app/api/studio/newsletter/issue/route.ts','utf8'), {
  compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022}
}).outputText
const editions = Array.from({length:111},(_,id)=>({id,status:id===1?'approved':'draft',issue_date:'2026-01-01'}))
const db = {from(){
  let rows = [...editions]
  return {
    select(){return this},
    eq(key,value){rows=rows.filter(row=>row[key]===value);return this},
    order(key,{ascending}){rows.sort((a,b)=>a[key]===b[key]?0:(a[key]>b[key]?1:-1)*(ascending?1:-1));return this},
    range(a,b){return {data:rows.slice(a,b+1),count:rows.length}}
  }
}}
let allowed=false
const api={}
vm.runInNewContext(route,{exports:api,URL,require:()=>({
  studioAccess:async()=>allowed?{db,role:'researcher'}:{error:{status:401}},
  reply:(body,status=200)=>({body,status})
})})
const list = query=>api.GET({url:'https://example.test/?'+query})
assert.equal((await list('state=approved')).status,401)
allowed=true
for(const invalid of ['page=-1','page=0.1','state=unknown']) assert.equal((await list(invalid)).status,400)
const pages = await Promise.all([0,1,2,3].map(page=>list('page='+page)))
assert.deepEqual(pages.flatMap(p=>p.body.issues.map(x=>x.id)),editions.map(x=>x.id).reverse())
assert.equal((await list('state=approved')).body.issues[0].id,1)
assert.equal((await list('state=draft&page=3')).body.total,110)
assert.equal((await api.PATCH({json:async()=>({id:'1',updatedAt:'test',status:'published'})})).status,403)
console.log('Editorial backlog QA passed: 111 editions, filtered totals, access and publication gates.')
