import test from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import {readFileSync} from 'node:fs';
const js=readFileSync('crm-customer-quote.js','utf8'),html=readFileSync('crm-customer-quote.html','utf8'),css=readFileSync('crm-customer-quote.css','utf8');
const start=js.indexOf(' const wideAgreement='),end=js.indexOf(' function resetReview()',start);
const nodes=new Map();
function node(id){const n={id,children:[],parentElement:null,classList:{s:new Set(),contains(v){return this.s.has(v)},toggle(v,b){if(b)this.s.add(v);else this.s.delete(v)}},append(...items){for(const i of items) this.insertBefore(i,null)},prepend(i){this.insertBefore(i,this.children[0])},insertBefore(i,ref){if(i.parentElement)i.parentElement.children.splice(i.parentElement.children.indexOf(i),1);const index=ref?this.children.indexOf(ref):this.children.length;this.children.splice(index,0,i);i.parentElement=this},after(i){const p=this.parentElement;p.insertBefore(i,p.children[p.children.indexOf(this)+1]||null)}};nodes.set(id,n);return n;}
const by=id=>nodes.get(id)||node(id);
const flow=by('review-flow'),doc=by('agreement-document'),sidebar=by('agreement-sidebar'),summary=by('agreement-summary-card'),terms=by('agreement-terms-card'),shipping=by('shipping'),action=by('review-action-panel'),help=by('assistance'),right=by('quote-right');
right.append(flow,help);flow.append(doc,sidebar);doc.append(shipping,summary,terms);sidebar.append(action);
const mq={matches:true,addEventListener(_,fn){this.change=fn}},events={};
const ctx=vm.createContext({by,reviewStep:0,window:{matchMedia:q=>{assert.equal(q,'screen and (min-width:801px)');return mq},addEventListener:(name,fn)=>events[name]=fn}});
vm.runInContext(js.slice(start,end),ctx);
const mode=(step,reference=false)=>{ctx.reviewStep=step;vm.runInContext('setReviewView('+reference+')',ctx)};
function order(parent){return parent.children.map(n=>n.id)}
function original(){assert.deepEqual(order(doc),['shipping','agreement-summary-card','agreement-terms-card']);assert.deepEqual(order(sidebar),['review-action-panel']);assert.deepEqual(order(right),['review-flow','assistance']);}
function wide(){assert.deepEqual(order(doc),['shipping','agreement-terms-card']);assert.deepEqual(order(sidebar),['agreement-summary-card','review-action-panel','assistance']);assert.deepEqual(order(right),['review-flow']);}
test('independent desktop columns, mobile flow, print restoration, reference and sign-out state',()=>{
 mode(1);original();
 for(const step of [2,3,4]){mode(step);wide();events.beforeprint();original();events.afterprint();wide();}
 mq.matches=false;mq.change();original();mq.matches=true;mq.change();wide();
 mode(4,true);original();mode(4,false);wide();mode(0);original();
 assert.match(css,/grid-template-areas:"heading heading" "document sidebar"/);
 assert.match(css,/#agreement-sidebar\{grid-area:sidebar;display:grid;grid-template-columns:minmax\(0,1fr\);gap:18px/);
 assert.match(css,/grid-template-areas:"heading" "shipping" "summary" "terms" "action"/);
 for(const id of ['agreement-sidebar','agreement-summary-card','agreement-terms-card','assistance'])assert.equal(html.split('id="'+id+'"').length-1,1);
});
