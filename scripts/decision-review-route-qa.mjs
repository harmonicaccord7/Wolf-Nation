import assert from 'node:assert/strict'
import fs from 'node:fs'
import vm from 'node:vm'
import { createRequire } from 'node:module'
import ts from 'typescript'
import React from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import * as scenarios from '../lib/tools/decision-scenarios.ts'
import * as events from '../lib/tools/decision-events.ts'

const require=createRequire(import.meta.url)
function unit(path,imports={},runtime={}){
  const compiled=ts.transpileModule(fs.readFileSync(path,'utf8'),{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022,jsx:ts.JsxEmit.ReactJSX,esModuleInterop:true}}).outputText
  const module={exports:{}}
  vm.runInNewContext(compiled,{module,exports:module.exports,console,Date,URL,Request,Response,require:name=>imports[name]??(name.endsWith('.css')?{}:require(name)),...runtime},{filename:path})
  return module.exports
}
const reply=unit('lib/studio-access.ts',{'./supabase/server':{}}).reply
const columns=unit('lib/data/decision-scenarios.ts',{'../supabase/server':{},'../tools/decision-scenarios':scenarios}).scenarioColumns
const owner='11111111-1111-1111-1111-111111111111',id='44444444-4444-4444-4444-444444444444'
const context={id:'eeeeeeee-eeee-eeee-eeee-eeeeeeeeeeee',slug:'cpi-2026-10-20',kind:'cpi',title:'Synthetic event fixture',scheduledAt:'2026-10-20T12:30:00Z',precision:'minute',provider:'BLS',sourceUrl:'https://www.bls.gov/schedule/news_release/bls.ics',checkedAt:'2026-10-19T07:30:00Z',sequence:0,reviewAt:'2026-10-22T00:00:00Z'}
const plan={id,name:'Synthetic plan',asset:'CUSTOM',inputs:{price:100,budget:1000,feePercent:0,movePercent:20,stagedPrice:95,strike:100,premium:5,contractUnits:100},reference:null,calculation_version:'decision-lab-1.0',created_at:'2026-10-19T08:00:00Z',event_reference:context,review:null}
const note='I checked the official source and compared my assumptions.',review={note,created_at:'2026-10-22T00:00:00Z'}
function fixture({user={id:owner},source=plan,sourceError=null,insertError=null,inserted=review,existing=review}={}){
  const queries=[]
  const db={auth:{getUser:async()=>({data:{user}})},from(table){
    const q={table,filters:[]};queries.push(q)
    const chain={select(value){q.select=value;return chain},eq(key,value){q.filters.push([key,value]);return chain},insert(value){q.insert=value;return chain},
      maybeSingle:async()=>table==='decision_scenarios'?{data:source,error:sourceError}:{data:existing,error:null},
      single:async()=>({data:inserted,error:insertError})}
    return chain
  }}
  const {POST}=unit('app/api/account/scenarios/review/route.ts',{
    '../../../../../lib/supabase/server':{createClient:async()=>db},'../../../../../lib/studio-access':{reply},
    '../../../../../lib/data/decision-scenarios':{scenarioColumns:columns},'../../../../../lib/tools/decision-scenarios':scenarios,'../../../../../lib/tools/decision-events':events,
  })
  return {queries,run:async(body={scenarioId:id,note},headers={})=>POST(new Request('https://kaporal.example/api/account/scenarios/review',{method:'POST',headers:{'content-type':'application/json',...headers},body:JSON.stringify(body)}))}
}
const unsigned=fixture({user:null});let response=await unsigned.run()
assert.equal(response.status,401);assert.equal(response.headers.get('cache-control'),'no-store');assert.equal(unsigned.queries.length,0)
const cross=fixture();assert.equal((await cross.run(undefined,{origin:'https://elsewhere.example'})).status,403);assert.equal(cross.queries.length,0)
for(const body of [{scenarioId:id,note,profile_id:owner},{scenarioId:'bad',note},{scenarioId:id,note:' '},{scenarioId:id,note:'x'.repeat(2001)},[],null])assert.equal((await fixture().run(body)).status,400)
assert.equal((await fixture().run(undefined,{'content-length':'9000'})).status,400)
assert.equal((await fixture({source:null}).run()).status,404)
assert.equal((await fixture({sourceError:{message:'Synthetic outage'}}).run()).status,503)
assert.equal((await fixture({source:{...plan,event_reference:null}}).run()).status,409)
const success=fixture();response=await success.run()
assert.equal(response.status,201);assert.equal(response.headers.get('cache-control'),'no-store')
assert.deepEqual(await response.json(),{review:{note,createdAt:review.created_at}})
assert.deepEqual(success.queries[0].filters,[['id',id],['profile_id',owner]])
assert.deepEqual(JSON.parse(JSON.stringify(success.queries[1].insert)),{scenario_id:id,profile_id:owner,note})
assert.equal((await fixture({insertError:{message:'review_not_due'},inserted:null}).run()).status,409)
assert.equal((await fixture({inserted:{note,created_at:'2026-10-21T00:00:00Z'}}).run()).status,503)
const replay=fixture({source:{...plan,review}});assert.equal((await replay.run()).status,200);assert.equal(replay.queries.length,1)
assert.equal((await fixture({source:{...plan,review}}).run({scenarioId:id,note:'A changed note'})).status,409)
const raced=fixture({insertError:{code:'23505'},inserted:null});assert.equal((await raced.run()).status,200)
assert.deepEqual(raced.queries.at(-1).filters,[['scenario_id',id],['profile_id',owner]])
assert.equal((await fixture({insertError:{code:'23505'},inserted:null,existing:{...review,note:'Changed'}}).run()).status,409)

const saved=scenarios.savedScenario({...plan,review:{...review,note:'<script>plain private text</script>\nTwo lines.'}})
assert.ok(saved)
const {ScenarioLibrary}=unit('components/tools/ScenarioLibrary.tsx',{'next/link':({href,children,...props})=>React.createElement('a',{href,...props},children),'../../lib/tools/decision-scenarios':scenarios,'../../lib/tools/decision-events':events})
const html=renderToStaticMarkup(React.createElement(ScenarioLibrary,{initialScenarios:[saved]}))
assert.match(html,/&lt;script&gt;plain private text&lt;\/script&gt;/)
assert.doesNotMatch(html,/<script>/)
assert.match(html,/not verified market results/)
assert.match(html,/BLS calendar/)
console.log('Decision review route QA passed: actual handlers/rendering with isolated data stubs, auth/origin/body rejection, owner predicates, no-store, idempotent conflicts, due-time errors and escaped immutable user notes. No genuine session or inbox acceptance implied.')
