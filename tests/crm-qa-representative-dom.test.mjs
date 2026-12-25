import test from 'node:test';import assert from 'node:assert/strict';import {readFileSync} from 'node:fs';import vm from 'node:vm';
const source=readFileSync('crm-customer-quote.js','utf8');
const start=source.indexOf(' const localSupport='),end=source.indexOf(' function helpFocus()',start);
assert.ok(start>0&&end>start);
const nodes=new Map();const make=(tag,text='')=>({tag,textContent:text,children:[],hidden:false,append(x){this.children.push(x)},replaceChildren(){this.children=[]}});
const by=id=>{if(!nodes.has(id))nodes.set(id,make(id));return nodes.get(id)};
const ctx=vm.createContext({localPage:false,localDb:false,cfg:{support:{name:'Do not leak',phone:'+12025550199'}},by,el:make});
vm.runInContext(source.slice(start,end),ctx);
const render=v=>{ctx.rep=v;vm.runInContext('renderSupport(rep)',ctx)};
test('no unverified contact; assigned representative links and print fields; unsafe URLs and reset',()=>{
 assert.equal(by('support-actions').children.length,0);assert.equal(by('access-support').children.length,0);
 render({name:'QA Representative',phone:'+12025550101',whatsapp:'+12025550101',email:'support@example.test'});
 assert.equal(by('support-name').textContent,'QA Representative · Lakache Auto');const hrefs=by('support-actions').children.map(x=>x.href);for(const href of ['tel:+12025550101','https://wa.me/12025550101','mailto:support@example.test'])assert.ok(hrefs.includes(href));assert.equal(by('access-support').children.length,0);assert.match(by('support-print').textContent,/support@example.test/);
 render({name:'Next QA',phone:'javascript:bad',whatsapp:'javascript:bad',email:'x@example.test?body=evil'});assert.equal(by('support-actions').children.length,0);assert.equal(by('support-print').hidden,true);
 render(null);assert.equal(by('support-name').textContent,'Your Lakache Auto representative');assert.equal(by('header-phone').textContent,'');assert.equal(by('support-print').textContent,'');
});
