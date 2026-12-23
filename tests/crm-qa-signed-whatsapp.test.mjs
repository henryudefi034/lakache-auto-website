import test from 'node:test';
import assert from 'node:assert/strict';
import {payload,META_ENDPOINT,TEMPLATE} from '../supabase/functions/crm-qa-signed-whatsapp/message.mjs';
test('fixed test sender and staging utility template with only recipient',()=>{assert.equal(META_ENDPOINT,'https://graph.facebook.com/v25.0/1430148176848443/messages');assert.deepEqual(payload('+15555550100'),{messaging_product:'whatsapp',recipient_type:'individual',to:'15555550100',type:'template',template:{name:TEMPLATE,language:{code:'en_US'}}});});
test('invalid recipient rejected',()=>{for(const value of [null,'+1','abc','15555550100','+15555550100?x=1'])assert.throws(()=>payload(value));});
