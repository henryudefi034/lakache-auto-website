// Exercises the real staff page with a disposable in-browser Supabase fixture.
const {chromium}=require('playwright');
const {readFileSync}=require('node:fs');
const assert=require('node:assert/strict');
const origin='https://crm-preview.example.test';
const name='Synthetic International Customer With a Very Long Name';
const recent=new Date().toISOString();
const rows={
  crm_buyers:[{id:'buyer-one',full_name:name,email:'long-synthetic-international-test@example.test',destination_country:'Nigeria',buyer_type:'Individual buyer',verification_status:'unverified',created_at:recent}],
  crm_inquiries:[
    {id:'inquiry-one',buyer_id:'buyer-one',vehicle_interest:'2025 Toyota Highlander XLE International Acquisition',status:'contacted',follow_up_at:'2025-01-01T12:00:00Z',assigned_to:'staff-test',reference:'LA-TEST-001',created_at:recent},
    {id:'inquiry-two',buyer_id:'buyer-one',vehicle_interest:'2024 Toyota Venza',status:'new',reference:'LA-TEST-002',created_at:recent}],
  crm_acquisition_requests:[{inquiry_id:'inquiry-one'}],
  crm_acquisition_candidates:[{id:'candidate-one',inquiry_id:'inquiry-one',vehicle:'Synthetic Highlander — QA ONLY',vin:'00000000000000000',currency:'USD',shipping_estimate:1200,mileage:4810,mileage_unit:'mi',condition_summary:'Synthetic condition',purchase_method:'Auction',vehicle_features:[{label:'Synthetic heated seats',detail:'Illustrative feature only'}],title_status:'QA title',private_note:'PRIVATE_SENTINEL',photos:["data:image/jpeg;base64,/9j/4AAQSkZJRgABAQAAAQABAAD/2wBDAAgGBgcGBQgHBwcJCQgKDBQNDAsLDBkSEw8UHRofHh0aHBwgJC4nICIsIxwcKDcpLDAxNDQ0Hyc5PTgyPC4zNDL/2wBDAQkJCQwLDBgNDRgyIRwhMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjL/wAARCAAIAAwDASIAAhEBAxEB/8QAHwAAAQUBAQEBAQEAAAAAAAAAAAECAwQFBgcICQoL/8QAtRAAAgEDAwIEAwUFBAQAAAF9AQIDAAQRBRIhMUEGE1FhByJxFDKBkaEII0KxwRVS0fAkM2JyggkKFhcYGRolJicoKSo0NTY3ODk6Q0RFRkdISUpTVFVWV1hZWmNkZWZnaGlqc3R1dnd4eXqDhIWGh4iJipKTlJWWl5iZmqKjpKWmp6ipqrKztLW2t7i5usLDxMXGx8jJytLT1NXW19jZ2uHi4+Tl5ufo6erx8vP09fb3+Pn6/8QAHwEAAwEBAQEBAQEBAQAAAAAAAAECAwQFBgcICQoL/8QAtREAAgECBAQDBAcFBAQAAQJ3AAECAxEEBSExBhJBUQdhcRMiMoEIFEKRobHBCSMzUvAVYnLRChYkNOEl8RcYGRomJygpKjU2Nzg5OkNERUZHSElKU1RVVldYWVpjZGVmZ2hpanN0dXZ3eHl6goOEhYaHiImKkpOUlZaXmJmaoqOkpaanqKmqsrO0tba3uLm6wsPExcbHyMnK0tPU1dbX2Nna4uPk5ebn6Onq8vP09fb3+Pn6/9oADAMBAAIRAxEAPwDQooor0jgP/9k=", "data:image/jpeg;base64,/9j/4AAQSkZJRgABAQAAAQABAAD/2wBDAAgGBgcGBQgHBwcJCQgKDBQNDAsLDBkSEw8UHRofHh0aHBwgJC4nICIsIxwcKDcpLDAxNDQ0Hyc5PTgyPC4zNDL/2wBDAQkJCQwLDBgNDRgyIRwhMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjL/wAARCAAIAAwDASIAAhEBAxEB/8QAHwAAAQUBAQEBAQEAAAAAAAAAAAECAwQFBgcICQoL/8QAtRAAAgEDAwIEAwUFBAQAAAF9AQIDAAQRBRIhMUEGE1FhByJxFDKBkaEII0KxwRVS0fAkM2JyggkKFhcYGRolJicoKSo0NTY3ODk6Q0RFRkdISUpTVFVWV1hZWmNkZWZnaGlqc3R1dnd4eXqDhIWGh4iJipKTlJWWl5iZmqKjpKWmp6ipqrKztLW2t7i5usLDxMXGx8jJytLT1NXW19jZ2uHi4+Tl5ufo6erx8vP09fb3+Pn6/8QAHwEAAwEBAQEBAQEBAQAAAAAAAAECAwQFBgcICQoL/8QAtREAAgECBAQDBAcFBAQAAQJ3AAECAxEEBSExBhJBUQdhcRMiMoEIFEKRobHBCSMzUvAVYnLRChYkNOEl8RcYGRomJygpKjU2Nzg5OkNERUZHSElKU1RVVldYWVpjZGVmZ2hpanN0dXZ3eHl6goOEhYaHiImKkpOUlZaXmJmaoqOkpaanqKmqsrO0tba3uLm6wsPExcbHyMnK0tPU1dbX2Nna4uPk5ebn6Onq8vP09fb3+Pn6/9oADAMBAAIRAxEAPwDoaKKK5DY//9k="],acquisition_estimate:10000,service_fee:1500}],
  crm_acquisition_quote_drafts:[{id:'draft-one',inquiry_id:'inquiry-one',candidate_id:'candidate-one',vehicle:'Synthetic Highlander — QA ONLY',vin:'00000000000000000',purchase_usd:'10000',auction_usd:'500',inland_usd:'250',service_usd:'1500',shipping_usd:'1200',other_usd:'0',created_at:'2026-12-21T00:00:00Z'}],
  crm_acquisition_numbered_quotes:[{id:'quote-test',inquiry_id:'inquiry-one',buyer_id:'buyer-one',quote_number:'LAQ-2026-0123456789ABCDEF',source_estimate_id:'draft-one',candidate_id:'candidate-one',vehicle:'Synthetic Highlander — QA ONLY',vin:'00000000000000000',purchase_usd:'10000',auction_usd:'500',inland_usd:'250',service_usd:'1500',shipping_usd:'1200',other_usd:'0',lakache_total_usd:'13450.00',validity_hours:48,ngn_per_usd:null,fx_date:null,indicative_total_ngn:null,prepared_at:'2026-12-21T00:00:00Z'}],
  crm_admins:[{user_id:'staff-test'}],crm_activities:[]
};
const sdk='const rows='+JSON.stringify(rows)+';let lookupCount=0;window.supabase={createClient(){return {auth:{getUser:async()=>({data:{user:{id:"staff-test",email:"staff@example.test",user_metadata:{full_name:"Synthetic Admin"}}}}),mfa:{listFactors:async()=>({data:{all:[],totp:[]}}),enroll:async()=>({data:{id:"synthetic-factor",totp:{secret:"SYNTHETICSETUPKEY"}}}),challengeAndVerify:async({code})=>code==="123456"?({data:{}}):({error:{}}),getAuthenticatorAssuranceLevel:async()=>({data:{currentLevel:"aal2"}})},onAuthStateChange(){},signOut:async()=>({error:null})},rpc:async(name,args)=>name==="crm_qa_verified_recipient_handoff"&&args.p_quote==="quote-test"&&args.p_email==="recipient@example.test"?({data:++lookupCount===1?[]:[{access_reference:"11111111-2222-4333-8444-555555555555",access_expires_at:new Date(Date.now()+600000).toISOString()}]}):name==="crm_acquisition_prepare_quote"&&args.p_source==="draft-one"&&args.p_inquiry==="inquiry-one"&&args.p_buyer==="buyer-one"&&args.p_candidate==="candidate-one"?({data:"LAQ-2026-0123456789ABCDEF"}):({error:{}}),from(table){const q={insert(value){if(table!=="crm_acquisition_customer_quote_snapshots")return Promise.resolve({error:{}});rows[table]=[{...value,reviewed_at:"2026-12-21T00:00:00Z"}];rows.crm_acquisition_candidates[0].mileage=9999;rows.crm_acquisition_candidates[0].purchase_method="Buy Now";rows.crm_acquisition_candidates[0].vehicle_features=[];return Promise.resolve({data:null})},select(){return q},eq(){return q},in(){return q},order(){return q},limit(){return q},maybeSingle:async()=>({data:rows[table]?.[0]||null}),then(resolve,reject){return Promise.resolve({data:rows[table]||[],error:null}).then(resolve,reject)}};return q}}}};';
const fixtureConfig='window.LAKACHE_CRM_CONFIG={url:"https://syntheticonly.supabase.co",publishableKey:"sb_publishable_synthetic_only",staffMfaEnrollmentEnabled:true,acquisitionEnabled:true,quoteDraftEnabled:true,transactionDashboardEnabled:true,numberedQuotePreparationEnabled:true,numberedQuoteReviewEnabled:true,customerQuotePreviewEnabled:true,acquisitionOrigin:"https://crm-preview.example.test",acquisitionProjectUrl:"https://syntheticonly.supabase.co"};';
const files=new Set(['crm.html','crm.css','crm-acquisition.css','crm-acquisition.js','crm.js']);
async function overlap(page){
  const card=page.locator('#buyers .record').first();
  const link=await card.locator('.buyer-link').boundingBox();
  const edit=await card.getByRole('button',{name:'Edit',exact:true}).boundingBox();
  assert(link&&edit,'both buyer actions must be visible');
  assert(link.x+link.width<=edit.x+1||edit.x+edit.width<=link.x+1||link.y+link.height<=edit.y+1||edit.y+edit.height<=link.y+1,'buyer name overlaps Edit');
}
async function noOverflow(page,width){
  const sizes=await page.evaluate(()=>[document.documentElement.scrollWidth,window.innerWidth]);
  assert(sizes[0]<=sizes[1]+1,'horizontal page overflow at '+width+': '+sizes);
}
(async()=>{
 const browser=await chromium.launch({headless:true});
 try{
  for(const width of [320,375,390,430,768,1440]){
    const context=await browser.newContext({viewport:{width,height:900},isMobile:width<850,hasTouch:width<850});
    try{
      await context.route('**/*',async route=>{
        const u=new URL(route.request().url()),file=u.pathname.slice(1);
        if(u.origin===origin&&files.has(file))return route.fulfill({body:readFileSync(file),contentType:file.endsWith('.css')?'text/css':file.endsWith('.html')?'text/html':'application/javascript'});
        if(u.origin===origin&&file==='crm-config.js')return route.fulfill({body:fixtureConfig,contentType:'application/javascript'});
        if(u.hostname==='cdn.jsdelivr.net'&&u.pathname.endsWith('/supabase.min.js'))return route.fulfill({body:sdk,contentType:'application/javascript'});
        if(u.hostname==='fonts.googleapis.com')return route.fulfill({body:'',contentType:'text/css'});
        return route.abort();
      });
      const page=await context.newPage(), errors=[];
      page.on('pageerror',e=>errors.push(e.message));
      await page.goto(origin+'/crm.html');
      await page.locator('#inquiries .record').first().waitFor();
      await page.locator('#buyers .record').first().waitFor();
      assert.equal(await page.locator('#inquiries .record').count(),2);
      assert.equal(await page.locator('#total').innerText(),'2');
      assert.equal(await page.locator('#stage-total').innerText(),'2 loaded');
      assert.equal(await page.locator('#stage-bar span').count(),2);
      assert.match(await page.locator('#inquiry-activity').innerText(),/2 created in last 7 days/);
      assert.match(await page.locator('#buyer-activity').innerText(),/1 registered in last 7 days/);
      assert.match(await page.locator('#verification-legend').innerText(),/Unverified\s*1/);
      assert.equal(await page.locator('#followup-donut strong').innerText(),'1');
      await page.getByRole('button',{name:'Filter by stage: New (1)',exact:true}).click();
      assert.equal(await page.locator('#inquiries .record').count(),1);
      assert.match(await page.locator('#inquiries .record').innerText(),/Venza/);
      await page.locator('#pipeline-status').evaluate(el=>{el.value='all';el.dispatchEvent(new Event('change'))});
      assert.equal(await page.locator('#inquiries .record').count(),2);
      if(width===1440){
        await page.locator('#workspace-search-input').fill('Highlander');
        await page.locator('#workspace-search button').click();
        assert.equal(await page.locator('#inquiries .record').count(),1);
        await page.locator('#filter').fill('');
        assert.equal(await page.locator('#inquiries .record').count(),2);
      }
      if(width===1440){
        await page.getByRole('button',{name:'Set up MFA',exact:true}).click();
        await page.getByRole('button',{name:'Begin authenticator setup'}).click();
        await page.getByText('SYNTHETICSETUPKEY',{exact:true}).waitFor();
        await page.locator('#crm-mfa-enrollment input[name=code]').fill('123456');
        await page.getByRole('button',{name:'Verify and finish'}).click();
        await page.getByText('Authenticator verified. Your current session has MFA enabled.').waitFor();
        assert.equal(await page.getByText('SYNTHETICSETUPKEY',{exact:true}).count(),0);
        await page.locator('#crm-mfa-enrollment').getByRole('button',{name:'Close'}).click();
      }
      const more=page.locator('#workspace-more');
      const secondary=page.locator('#workspace-secondary');
      assert(await page.locator('#add-inquiry').isVisible());
      assert(await page.locator('#add-buyer').isVisible());
      if(width<850){
        assert(await more.isVisible());
        assert(!(await secondary.isVisible()));
        await more.click();
        assert.equal(await more.getAttribute('aria-expanded'),'true');
        for(const id of ['#refresh','#export-followups','#crm-mfa-setup-action']){
          assert(await page.locator(id).isVisible());
          assert((await page.locator(id).boundingBox()).height>=44);
        }
        await page.locator('#refresh').click();
        await page.locator('#inquiries .record').first().waitFor();
        assert.equal(await page.locator('#total').innerText(),'2');
        await page.locator('#refresh').focus();
        await page.keyboard.press('Escape');
        assert(!(await secondary.isVisible()));
        assert.equal(await more.getAttribute('aria-expanded'),'false');
        assert(await more.evaluate(e=>e===document.activeElement));
        await page.emulateMedia({colorScheme:'dark'});
        await more.click();
        assert(await secondary.isVisible());
        await noOverflow(page,width);
        await more.click();
        await page.emulateMedia({colorScheme:'light'});
      }else{
        assert(!(await more.isVisible()));
        assert(await secondary.isVisible());
      }
      await noOverflow(page,width);
      await overlap(page);
      const recommendation=page.locator('#inquiries .record').first().getByRole('button',{name:'Recommendations',exact:true});
      assert.equal(await recommendation.evaluate(b=>getComputedStyle(b).backgroundColor),'rgb(185, 28, 28)');
      const buyerAction=page.locator('#buyers .buyer-link').first();
      assert.equal(await buyerAction.evaluate(b=>getComputedStyle(b).color),'rgb(22, 75, 135)');
      await recommendation.click();
      const modal=page.locator('dialog.acquisition-dialog');
      const historyButton=modal.getByRole('button',{name:'Transaction history',exact:true});
      await historyButton.waitFor();
      assert.equal(await historyButton.evaluate(b=>getComputedStyle(b).backgroundColor),'rgb(237, 245, 255)');
      await modal.evaluate(d=>d.scrollTop=d.scrollHeight);
      const headerBox=await modal.locator('.acq-header').boundingBox(),historyBox=await historyButton.boundingBox();
      assert(headerBox&&historyBox&&historyBox.y>=headerBox.y&&historyBox.y+historyBox.height<=headerBox.y+headerBox.height+1,'history navigation should stay in sticky header');
      await historyButton.click();
      await modal.getByText('Prepared — not issued',{exact:true}).waitFor();
      assert.equal(await modal.locator('.transaction-history .record button').count(),1);
      await modal.getByRole('button',{name:'Review numbered quotation',exact:true}).click();
      await modal.getByText('Total Lakache charges',{exact:true}).waitFor();
      await modal.getByText('USD 13,450.00',{exact:true}).waitFor();
      await modal.getByText('Issuance disabled. The 48-hour validity period has not started.',{exact:true}).waitFor();
      assert(await modal.evaluate(d=>d.scrollWidth<=d.clientWidth+1),'numbered review overflows at '+width);
      if(width===1440){
        const printPopup=page.waitForEvent('popup');
        await modal.getByRole('button',{name:'Print internal numbered review / Save as PDF'}).click();
        const printed=await printPopup;
        await printed.getByText('INTERNAL DRAFT — NOT ISSUED · DO NOT SEND OR PAY',{exact:true}).waitFor();
        assert.match(await printed.locator('body').innerText(),/LAQ-2026-0123456789ABCDEF/);
        assert.match(await printed.locator('body').innerText(),/USD 13,450.00/);
        await printed.close();
      }
      await modal.getByText('Save the reviewed vehicle presentation and resolve all pre-issuance checks first.',{exact:true}).waitFor();
      await modal.getByRole('button',{name:'Preview customer quotation',exact:true}).click();
      const customer=modal.locator('.customer-quote-preview');
      await customer.getByText('Your vehicle quotation',{exact:true}).waitFor();
      assert.equal(await customer.locator('.customer-quote-price strong').innerText(),'USD 13,450.00');
      assert.match(await customer.innerText(),/Destination customs and clearing are not included/);
      assert.match(await customer.innerText(),/4,810 mi/);
      assert.match(await customer.innerText(),/Before we buy or bid on the vehicle/);
      assert.match(await customer.innerText(),/Estimated maximum to Lakache Auto/);
      await customer.getByText('Synthetic heated seats',{exact:true}).click();
      await customer.getByText('Illustrative feature only',{exact:true}).waitFor();
      assert.ok(!(await customer.innerText()).includes('PRIVATE_SENTINEL'));
      const image=customer.locator('.customer-quote-gallery>img');
      await image.waitFor();
      assert.equal(await image.evaluate(img=>img.naturalWidth>0),true);
      await customer.getByRole('button',{name:'Show vehicle photo 2'}).click();
      assert.match(await image.getAttribute('alt'),/photo 2/);
      assert.equal(await customer.getByRole('button',{name:'Show vehicle photo 2'}).getAttribute('aria-pressed'),'true');
      assert(await modal.evaluate(d=>d.scrollWidth<=d.clientWidth+1),'customer quote preview overflows at '+width);
      assert.equal(await customer.getByRole('button',{name:/accept quotation|make payment|issue quotation/i}).count(),0);
      const savePresentation=customer.getByRole('button',{name:'Save reviewed presentation',exact:true});
      assert.equal(await savePresentation.isDisabled(),true);
      const consent=customer.getByRole('checkbox',{name:/reviewed these details/});
      const consentLabel=customer.locator('.customer-quote-review-consent');
      assert.equal(await consentLabel.evaluate(el=>getComputedStyle(el).display),'flex');
      assert((await consentLabel.boundingBox()).height>=44,'review label must have a large clickable area');
      await consentLabel.locator('span').click();
      assert.equal(await consent.isChecked(),true);
      await savePresentation.click();
      await modal.getByText(/Reviewed vehicle presentation saved ·/).waitFor();
      await modal.getByRole('button',{name:'Preview customer quotation',exact:true}).click();
      await customer.getByText(/Reviewed presentation saved. To change/).waitFor();
      assert.match(await customer.innerText(),/4,810 mi/);
      assert.match(await customer.innerText(),/Before we buy or bid on the vehicle/);
      assert.match(await customer.innerText(),/Estimated maximum to Lakache Auto/);
      await customer.getByText('Synthetic heated seats',{exact:true}).click();
      await customer.getByText('Illustrative feature only',{exact:true}).waitFor();
      assert.ok(!(await customer.innerText()).includes('9,999 mi'));
      assert.equal(await customer.getByRole('button',{name:'Save reviewed presentation'}).count(),0);
      await customer.getByRole('button',{name:'Back to numbered quotation'}).click();
      await modal.getByText('Issuance disabled. The 48-hour validity period has not started.',{exact:true}).waitFor();
      const sharing=modal.locator('.record').filter({has:page.getByRole('heading',{name:'Quotation sharing rehearsal — QA only'})});
      const verify=sharing.getByRole('button',{name:'Verify authorized test access'});
      const confirm=sharing.getByRole('checkbox');
      const mail=sharing.getByRole('link',{name:'Open test email draft'});
      const wa=sharing.getByRole('link',{name:'Open test WhatsApp draft'});
      assert.equal(await confirm.isEnabled(),false);
      const recipient=sharing.getByRole('textbox',{name:'Authorized test email'});
      await recipient.fill('recipient@example.test');
      await verify.click();
      await sharing.getByText('No verified test access is available.',{exact:false}).waitFor();
      assert.equal(await mail.isVisible(),false);
      assert.equal(await sharing.getByRole('textbox',{name:'Test sharing message'}).isVisible(),false);
      await verify.click();
      await sharing.getByText('Matching test access verified.',{exact:false}).waitFor();
      assert.equal(await confirm.isChecked(),false);
      await confirm.check();
      await mail.waitFor();
      const draft=await sharing.getByRole('textbox',{name:'Test sharing message'}).inputValue();
      assert.match(draft,/TEST ONLY/);
      assert.match(draft,/https:\/\/crm-preview\.example\.test\/crm-customer-quote#quote=11111111-2222-4333-8444-555555555555/);
      assert.match(draft,/LAQ-2026-0123456789ABCDEF/);
      assert.match(draft,/No payment is due/);
      assert.ok(!(draft.includes('PRIVATE_SENTINEL')));
      assert.equal(new URL(await mail.getAttribute('href')).searchParams.get('body'),draft);
      assert.equal(new URL(await wa.getAttribute('href')).searchParams.get('text'),draft);
      assert.equal(decodeURIComponent(new URL(await mail.getAttribute('href')).pathname),'recipient@example.test');
      await recipient.fill('changed@example.test');
      assert.equal(await confirm.isEnabled(),false);
      assert.equal(await mail.isVisible(),false);
      assert(await modal.evaluate(d=>d.scrollWidth<=d.clientWidth+1),'sharing rehearsal overflows at '+width);
      await modal.getByRole('button',{name:'Back to transaction history'}).click();
      await modal.getByText('Prepared — not issued',{exact:true}).waitFor();
      assert(await modal.evaluate(d=>d.scrollWidth<=d.clientWidth+1),'transaction dialog overflows at '+width);
      await modal.getByRole('button',{name:'Back to recommendations',exact:true}).click();
      await historyButton.waitFor();
      if(width===1440){
        await modal.getByRole('button',{name:'Quotation estimate',exact:true}).click();
        const method=modal.locator('[name=shipping_method]'),shippingCost=modal.locator('[name=shipping_usd]');
        assert.equal(await method.inputValue(),'shared_container');
        await method.selectOption('dedicated_container');assert.equal(await shippingCost.inputValue(),'');
        await shippingCost.fill('2500');await method.selectOption('shared_container');assert.equal(await shippingCost.inputValue(),'');
        const reserve=modal.getByRole('button',{name:'Reserve quotation number',exact:true});
        await reserve.waitFor();
        page.once('dialog',d=>d.dismiss());
        await reserve.click();
        assert(await reserve.isEnabled(),'dismissed confirmation leaves action available');
        page.once('dialog',d=>d.accept());
        await reserve.click();
        await modal.getByText('LAQ-2026-0123456789ABCDEF · Number reserved. View transaction history for status.',{exact:true}).waitFor();
        assert(await modal.getByRole('button',{name:'Number reserved',exact:true}).isDisabled());
        assert.equal(await modal.getByRole('button',{name:'Number reserved',exact:true}).evaluate(b=>getComputedStyle(b).backgroundColor),'rgb(220, 252, 231)');
      }
      await modal.getByRole('button',{name:'Close',exact:true}).click();
      const mobile=width<=850;
      if(mobile){
        assert(await page.locator('#mobile-menu').isVisible());
        assert(!(await page.locator('#crm-workspace-nav').isVisible()));
        assert(!(await page.locator('#crm-filter-fields').locator('select').first().isVisible()));
        assert(await page.locator('#filter').isVisible());
        assert(await page.locator('#inquiries .inquiry-meta small').first().isVisible());
        await page.locator('#mobile-filters').click();
        await page.locator('#pipeline-status').selectOption('new');
        assert.equal(await page.locator('#inquiries .record').count(),1);
        await page.locator('#mobile-filters').click();
        assert.match(await page.locator('#mobile-filters').innerText(),/1 active/);
        assert.equal(await page.locator('#inquiries .record').count(),1);
        await page.locator('#mobile-due').click();
        assert.equal(await page.locator('#inquiries .record').count(),1);
        assert.match(await page.locator('#inquiries .record').innerText(),/Highlander/);
        await page.locator('#mobile-menu').click();
      }else{
        assert(!(await page.locator('#mobile-menu').isVisible()));
        assert(await page.locator('#crm-workspace-nav').isVisible());
        assert(await page.locator('#pipeline-status').isVisible());
      }
      await page.locator('#buyer-directory').click();
      assert.equal(await page.locator('.buyer-table-wrap').isVisible(),!mobile);
      assert.equal(await page.locator('#buyers').isVisible(),mobile);
      const buyer=mobile?page.locator('#buyers .record').first():page.locator('#buyer-table-body tr').first();
      if(mobile){await overlap(page);assert.equal(await page.locator('#mobile-menu').getAttribute('aria-expanded'),'false')}
      await noOverflow(page,width);
      await buyer.getByRole('button',{name:'Edit',exact:true}).click();
      await page.locator('#editor').waitFor();
      assert.equal(await page.locator('#record-fields [name=full_name]').inputValue(),name);
      await page.locator('#cancel').click();
      await buyer.getByRole('button',{name,exact:true}).click();
      await page.locator('#buyer-profile').waitFor();
      assert.match(await page.locator('#buyer-profile-name').innerText(),/Synthetic International/);
      assert.equal(await page.locator('#profile-stage-bar span').count(),2);
      await noOverflow(page,width);
      assert.deepEqual(errors,[],'page errors at '+width);
      console.log('Staff CRM responsive checks passed at '+width+'px');
    }finally{await context.close()}
  }
 }finally{await browser.close()}
})().catch(e=>{console.error(e);process.exitCode=1});



