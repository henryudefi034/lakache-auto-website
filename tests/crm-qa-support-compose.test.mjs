import test from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import {readFileSync} from 'node:fs';
const source=readFileSync('crm-customer-quote.js','utf8');
const html=readFileSync('crm-customer-quote.html','utf8');
const start=source.indexOf(' const localSupport='),end=source.indexOf(' function helpFocus()',start);
const nodes=new Map(),copies=[];
const make=(tag,text='')=>({tag,textContent:text,children:[],value:'',hidden:false,events:{},append(x){this.children.push(x)},replaceChildren(){this.children=[]},removeAttribute(k){delete this[k]},addEventListener(event,fn){this.events[event]=fn},focus(){},scrollIntoView(){},select(){this.selected=true},click(){return this.events.click?.()}});
const by=id=>{if(!nodes.has(id))nodes.set(id,make(id));return nodes.get(id)};
const ctx=vm.createContext({localPage:false,localDb:false,cfg:{support:{name:'Do not leak',email:'wrong@example.test'}},by,el:make,shown:false,navigator:{clipboard:{writeText:async s=>copies.push(s)}}});
vm.runInContext(source.slice(start,end),ctx);
const render=v=>{ctx.rep=v;vm.runInContext('renderSupport(rep)',ctx)};
test('all 3 email-only actions open an editable composer, preserve drafts and clear when authorization changes',async()=>{
 assert.equal(by('support-actions').children.length,0);assert.equal(by('access-support').children.length,0);
 by('quote-number').textContent='LAQ-SYNTHETIC';
 ctx.shown=true;render({name:'Henry Udefi',email:'sales@lakacheautos.com'});
 const actions=by('support-actions').children;
 assert.deepEqual(actions.map(x=>x.textContent),['Email support','Ask a question','Request video walkthrough']);
 for(const action of actions){
  action.click();
  assert.equal(by('support-composer').hidden,false);
  assert.equal(by('support-composer-heading').textContent,action.textContent);
  assert.equal(by('support-recipient').value,'sales@lakacheautos.com');
  assert.match(by('support-subject').value,/LAQ-SYNTHETIC/);
  assert.match(by('support-mail-app').href,/^mailto:sales@lakacheautos.com\?subject=/);
  assert.match(by('support-message').value,/LAQ-SYNTHETIC/);
 }
 by('support-message').value='Custom test question';by('support-message').events.input();
 assert.match(by('support-mail-app').href,/Custom%20test%20question/);
 render({name:'Henry Udefi',email:'sales@lakacheautos.com'});
 assert.equal(by('support-message').value,'Custom test question');
 await by('support-copy-message').click();assert.match(copies.at(-1),/Custom test question/);
 await by('support-copy-address').click();assert.equal(copies.at(-1),'sales@lakacheautos.com');
 ctx.navigator.clipboard.writeText=async()=>{throw Error('denied')};await by('support-copy-message').click();assert.equal(by('support-message').selected,true);assert.match(by('support-feedback').textContent,/manually/);
 render({name:'Other',email:'bad@example.test?body=bad'});assert.equal(by('support-composer').hidden,true);assert.equal(by('support-message').value,'');assert.equal(by('support-actions').children.length,0);assert.equal(by('support-mail-app').href,undefined);
 ctx.shown=false;render(null);assert.equal(by('support-recipient').value,'');assert.equal(by('support-print').textContent,'');assert.equal(by('access-support').children.length,0);
 assert.match(html,/href="https:\/\/mail.google.com\/" target="_blank" rel="noopener noreferrer"/);assert.match(html,/support-feedback" role="status"/);
});
